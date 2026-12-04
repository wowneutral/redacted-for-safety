"""Turn a public-domain natural-history plate into a plaster bas-relief height map.

mask: the subject, found as everything that differs from the (locally estimated) paper
height: Poisson inflation of the mask (a sculpted, pillowy body) compressed like a bas-relief,
        plus the engraving's own strokes (feathers, veins, bark) as fine carving,
        plus grooves along colour edges so overlapping forms (bird on branch) read separately.
"""
import sys, json
import numpy as np, cv2
from scipy import ndimage as ndi
from scipy.sparse import diags, csr_matrix
from scipy.sparse.linalg import spsolve

def lab(img):
    return cv2.cvtColor(img, cv2.COLOR_BGR2LAB).astype(np.float32)

def subject_mask(img, crop, thr, keep_small, hole_max=900, white_bg=False):
    h, w = img.shape[:2]
    L = lab(img)
    # paper estimate: start from the colour of the margins, then fit a smooth (quadratic)
    # illumination surface through every pixel that looks like paper, and iterate
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    X = np.stack([np.ones_like(xx), xx / w, yy / h, (xx / w) ** 2, (yy / h) ** 2, xx * yy / (w * h)], -1).reshape(-1, 6)
    Lf = L.reshape(-1, 3)
    ring = np.zeros((h, w), bool); b = int(0.1 * min(h, w)); ring[:b] = ring[-b:] = True; ring[:, :b] = ring[:, -b:] = True
    paper = np.median(L[ring], axis=0)
    bgL = np.broadcast_to(paper, L.shape).reshape(-1, 3)
    for _ in range(3):
        dd = np.linalg.norm(Lf - bgL, axis=1)
        sel = dd < np.percentile(dd, 45)
        coef, *_ = np.linalg.lstsq(X[sel][::7], Lf[sel][::7], rcond=None)
        bgL = X @ coef
    d = np.linalg.norm(Lf - bgL, axis=1).reshape(h, w)
    if white_bg:
        d = np.linalg.norm(L - np.array([250, 128, 128], np.float32), axis=2)
    d = cv2.GaussianBlur(d, (0, 0), 1.2)
    m = d > thr
    x0, y0, x1, y1 = [int(v) for v in (crop[0] * w, crop[1] * h, crop[2] * w, crop[3] * h)]
    box = np.zeros_like(m); box[y0:y1, x0:x1] = True
    m &= box
    m = ndi.binary_closing(m, iterations=1)
    # fill only small holes (specks inside a feather), never the paper between branches
    holes = ndi.binary_fill_holes(m) & ~m
    hl, hn = ndi.label(holes)
    if hn:
        hs = ndi.sum(holes, hl, range(1, hn + 1))
        m |= np.isin(hl, 1 + np.where(hs < hole_max)[0])
    m = ndi.binary_opening(m, iterations=1)
    lab_, n = ndi.label(m)
    if n:
        sizes = ndi.sum(m, lab_, range(1, n + 1))
        keep = np.isin(lab_, 1 + np.where(sizes >= keep_small)[0])
        m = keep
    return m, d

def poisson_inflate(mask, scale=4):
    """Solve lap(u) = -1 inside the mask, u = 0 outside, on a reduced grid."""
    h, w = mask.shape
    sm = cv2.resize(mask.astype(np.uint8), (w // scale, h // scale), interpolation=cv2.INTER_AREA) > 0
    idx = -np.ones(sm.shape, int)
    ys, xs = np.nonzero(sm)
    idx[ys, xs] = np.arange(len(ys))
    N = len(ys)
    rows, cols, vals = [], [], []
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        yy, xx = ys + dy, xs + dx
        ok = (yy >= 0) & (yy < sm.shape[0]) & (xx >= 0) & (xx < sm.shape[1])
        nb = np.full(N, -1)
        nb[ok] = idx[yy[ok], xx[ok]]
        good = nb >= 0
        rows.append(np.arange(N)[good]); cols.append(nb[good]); vals.append(-np.ones(good.sum()))
    A = csr_matrix((np.concatenate(vals), (np.concatenate(rows), np.concatenate(cols))), shape=(N, N))
    A = A + diags(np.full(N, 4.0))
    u = spsolve(A.tocsc(), np.ones(N))
    out = np.zeros(sm.shape, np.float32); out[ys, xs] = u
    out = cv2.resize(out, (w, h), interpolation=cv2.INTER_CUBIC)
    out[~mask] = 0
    return np.maximum(out, 0) * scale * scale

def build(src, out, crop=(0.04, 0.04, 0.96, 0.82), thr=24, keep_small=400, body=1.0, detail=0.22, groove=0.3, invert_detail=False, white_bg=False, hole_max=900):
    img = cv2.imread(src)
    H0, W0 = img.shape[:2]
    img = img[int(crop[1] * H0):int(crop[3] * H0), int(crop[0] * W0):int(crop[2] * W0)]
    m, d = subject_mask(img, (0.005, 0.005, 0.995, 0.995), thr, keep_small, hole_max, white_bg)
    # soften the silhouette so the relief rises from the wall instead of being cut out of it
    mf = cv2.GaussianBlur(m.astype(np.float32), (0, 0), 1.5)
    u = poisson_inflate(m)
    # dome profile + bas-relief compression: thin stems stay crisp, big masses stay low
    k = np.percentile(u[m], 92) if m.any() else 1
    hb = np.sqrt(np.clip(u / k, 0, None))
    hb = np.tanh(hb * 1.25)
    # engraving strokes: a band-pass of luminance, darker ink cut slightly deeper
    L = lab(img)[..., 0] / 255.0
    hi = L - cv2.GaussianBlur(L, (0, 0), 6)
    hi = cv2.GaussianBlur(hi, (0, 0), 0.7)
    if invert_detail: hi = -hi
    # colour edges inside the subject become shallow grooves between overlapping forms
    lb = lab(img)
    gx = sum(cv2.Sobel(cv2.GaussianBlur(lb[..., c], (0, 0), 2.0), cv2.CV_32F, 1, 0) ** 2 for c in range(3))
    gy = sum(cv2.Sobel(cv2.GaussianBlur(lb[..., c], (0, 0), 2.0), cv2.CV_32F, 0, 1) ** 2 for c in range(3))
    ed = np.sqrt(gx + gy)
    ed = np.clip(ed / (np.percentile(ed[m], 97) + 1e-3), 0, 1) if m.any() else ed * 0
    ed = cv2.GaussianBlur(ed, (0, 0), 1.0)
    inner = cv2.GaussianBlur(ndi.binary_erosion(m, iterations=3).astype(np.float32), (0, 0), 2)
    h = body * hb * mf + detail * hi * 3.0 * mf - groove * ed * inner * 0.5
    h = cv2.GaussianBlur(h, (0, 0), 0.8)
    h = np.clip(h, 0, None)
    h /= max(np.percentile(h[m], 99.5), 1e-3) if m.any() else 1
    h = np.clip(h, 0, 1)
    # trim to the subject's bounding box with a margin
    ys, xs = np.nonzero(h > 0.02)
    pad = 12
    y0, y1 = max(ys.min() - pad, 0), min(ys.max() + pad, h.shape[0])
    x0, x1 = max(xs.min() - pad, 0), min(xs.max() + pad, h.shape[1])
    h = h[y0:y1, x0:x1]
    cv2.imwrite(out, (h * 255).astype(np.uint8))
    return out, h.shape

if __name__ == '__main__':
    cfg = json.loads(sys.argv[3]) if len(sys.argv) > 3 else {}
    print(build(sys.argv[1], sys.argv[2], **cfg))
