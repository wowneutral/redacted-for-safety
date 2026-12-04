import * as THREE from 'three'

/* The wall's hidden relief, baked once per layout into one texture over the whole page:
   R = roots, grown by space colonisation inside each zone and thickened by how many tips
       each branch feeds (the pipe model), then rounded with blurs so it reads as plaster;
   G = words and numerals carved into the wall;
   B = how much of the roots shows without the pointer (soft, noisy patches). */

export type Zone = { x: number; y: number; w: number; h: number; show: number; density: number; from: string }
export type CastImg = { x: number; y: number; w: number; h: number; img: HTMLImageElement; show: number; flip: boolean }
export type Carve = { x: number; y: number; w: number; h: number; text: string; font: string; scale: number; group?: string }

function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

type Node = { x: number; y: number; p: number; n: number; dx: number; dy: number; c: number }

/** Space colonisation: tips grow toward the free attractors nearest them. */
function grow(zone: Zone, scale: number, rand: () => number) {
  const S = scale
  const step = 4 * S
  const reach = 90 * S
  const kill = 10 * S
  const att: { x: number; y: number; on: boolean }[] = []
  const count = Math.round((zone.w * zone.h) / (900 / zone.density))
  for (let i = 0; i < count; i++) {
    // denser toward the zone's middle, thinning to its edges
    const u = rand(), v = rand()
    const ex = Math.min(u, 1 - u) * 2, ey = Math.min(v, 1 - v) * 2
    if (rand() > Math.pow(Math.min(ex, ey), 0.35)) continue
    att.push({ x: (zone.x + u * zone.w) * S, y: (zone.y + v * zone.h) * S, on: true })
  }
  const nodes: Node[] = []
  const cell = reach
  const grid = new Map<number, number[]>()
  const key = (x: number, y: number) => Math.floor(x / cell) * 73856093 ^ Math.floor(y / cell) * 19349663
  const add = (nd: Node) => {
    nodes.push(nd)
    const k = key(nd.x, nd.y)
    const g = grid.get(k)
    if (g) g.push(nodes.length - 1)
    else grid.set(k, [nodes.length - 1])
  }
  // seeds along the side the roots come in from
  const seeds = 2 + Math.round(rand() * 1)
  for (let i = 0; i < seeds; i++) {
    // seeds bunch toward one end of the side, so roots fan out instead of running in rows
    const t = 0.08 + Math.pow(rand(), 1.6) * 0.5 + i * 0.12
    const sx = zone.from === 'left' ? zone.x : zone.from === 'right' ? zone.x + zone.w : zone.x + t * zone.w
    const sy = zone.from === 'top' ? zone.y : zone.from === 'bottom' ? zone.y + zone.h : zone.y + t * zone.h
    add({ x: sx * S, y: sy * S, p: -1, n: 0, dx: 0, dy: 0, c: 0 })
  }
  for (let it = 0; it < 900 && att.some((a) => a.on); it++) {
    for (const nd of nodes) { nd.dx = 0; nd.dy = 0; nd.n = 0 }
    let any = false
    for (const a of att) {
      if (!a.on) continue
      let best = -1, bd = reach * reach
      const cx = Math.floor(a.x / cell), cy = Math.floor(a.y / cell)
      for (let gx = cx - 1; gx <= cx + 1; gx++)
        for (let gy = cy - 1; gy <= cy + 1; gy++) {
          const g = grid.get((gx * 73856093) ^ (gy * 19349663))
          if (!g) continue
          for (const i of g) {
            const d = (nodes[i].x - a.x) ** 2 + (nodes[i].y - a.y) ** 2
            if (d < bd) { bd = d; best = i }
          }
        }
      if (best < 0) continue
      if (bd < kill * kill) { a.on = false; continue }
      const nd = nodes[best], l = Math.sqrt(bd)
      nd.dx += (a.x - nd.x) / l
      nd.dy += (a.y - nd.y) / l
      nd.n++
      any = true
    }
    if (!any) {
      // nothing in reach: start a fresh root at the free attractor nearest each seed (no line drawn)
      const seedsNow = nodes.filter((nd) => nd.p < 0).slice(-seeds)
      for (const sd of seedsNow) {
        let best = -1, bd = Infinity
        for (let i = 0; i < att.length; i++) {
          if (!att[i].on) continue
          const d = (att[i].x - sd.x) ** 2 + (att[i].y - sd.y) ** 2
          if (d < bd) { bd = d; best = i }
        }
        if (best < 0) break
        const a2 = att[best], l = Math.sqrt(bd)
        const k = Math.max(0, (l - reach * 0.7) / l)
        add({ x: sd.x + (a2.x - sd.x) * k, y: sd.y + (a2.y - sd.y) * k, p: -1, n: 0, dx: 0, dy: 0, c: 0 })
      }
      if (!att.some((a2) => a2.on)) break
      continue
    }
    const len = nodes.length
    for (let i = 0; i < len; i++) {
      const nd = nodes[i]
      if (!nd.n) continue
      // a little wander so branches curl like roots
      let dx = nd.dx / nd.n + (rand() - 0.5) * 0.95, dy = nd.dy / nd.n + (rand() - 0.5) * 0.95
      const l = Math.hypot(dx, dy) || 1
      dx /= l; dy /= l
      add({ x: nd.x + dx * step, y: nd.y + dy * step, p: i, n: 0, dx: 0, dy: 0, c: 0 })
    }
    if (nodes.length > 9000) break
  }
  for (let i = nodes.length - 1; i >= 0; i--) {
    const nd = nodes[i]
    nd.c += 1
    if (nd.p >= 0) nodes[nd.p].c += nd.c
  }
  return nodes
}

function soften(src: HTMLCanvasElement, S: number) {
  const c = document.createElement('canvas')
  c.width = src.width
  c.height = src.height
  const g = c.getContext('2d')!
  g.fillStyle = '#000'
  g.fillRect(0, 0, c.width, c.height)
  g.globalCompositeOperation = 'lighter'
  const pass = (blur: number, a: number) => { g.filter = `blur(${blur}px)`; g.globalAlpha = a; g.drawImage(src, 0, 0) }
  pass(11 * S, 0.5)
  pass(4.5 * S, 0.36)
  pass(1.6 * S, 0.26)
  return c
}

export function bakeWall(docW: number, docH: number, zones: Zone[], carves: Carve[], casts: CastImg[] = [], seed = 7) {
  const max = 8192
  const S = Math.min(1100 / docW, max / docH) // texture pixels per page pixel
  const W = Math.ceil(docW * S), H = Math.ceil(docH * S)
  const rand = rng(seed)
  const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, W, H); return [c, g] as const }

  const [roots, rg] = mk()
  rg.strokeStyle = '#fff'
  rg.lineCap = 'round'
  rg.lineJoin = 'round'
  for (const z of zones) {
    const nodes = grow(z, S, rand)
    for (const nd of nodes) {
      if (nd.p < 0) continue
      const pa = nodes[nd.p]
      rg.lineWidth = Math.min(24 * S, (0.7 + Math.pow(nd.c, 0.5) * 0.42) * S)
      rg.beginPath()
      rg.moveTo(pa.x, pa.y)
      rg.lineTo(nd.x, nd.y)
      rg.stroke()
    }
  }
  const rootsSoft = soften(roots, S)

  const [words, wg] = mk()
  wg.fillStyle = '#fff'
  wg.textAlign = 'center'
  wg.textBaseline = 'alphabetic'
  // carves in one group share one size: the largest every member can fit
  const fit = (c: Carve) => {
    const size = c.h * S * c.scale
    wg.font = c.font.replace('{s}', `${size}px`)
    const m = wg.measureText(c.text)
    return m.width > c.w * S * 0.96 ? size * (c.w * S * 0.96) / m.width : size
  }
  const groupSize = new Map<string, number>()
  for (const c of carves) if (c.group) groupSize.set(c.group, Math.min(groupSize.get(c.group) ?? Infinity, fit(c)))
  for (const c of carves) {
    const size = c.group ? groupSize.get(c.group)! : fit(c)
    wg.font = c.font.replace('{s}', `${size}px`)
    const mm = wg.measureText(c.text)
    const asc = mm.actualBoundingBoxAscent, desc = mm.actualBoundingBoxDescent
    wg.fillText(c.text, (c.x + c.w / 2) * S, (c.y + c.h / 2) * S + (asc - desc) / 2)
  }
  const wordsSoft = soften(words, S * 0.6)

  const [show, sg] = mk()
  sg.fillStyle = '#fff'
  for (const z of zones) {
    if (!z.show) continue
    sg.globalAlpha = z.show
    // a few overlapping soft blobs so the visible patch has a ragged, organic edge
    for (let i = 0; i < 7; i++) {
      const cx = (z.x + z.w * (0.25 + rand() * 0.5)) * S, cy = (z.y + z.h * (0.2 + rand() * 0.6)) * S
      const r = Math.min(z.w, z.h) * (0.22 + rand() * 0.2) * S
      sg.filter = `blur(${r * 0.5}px)`
      sg.beginPath()
      sg.ellipse(cx, cy, r, r * (0.8 + rand() * 0.6), rand() * 3, 0, Math.PI * 2)
      sg.fill()
    }
  }

  // casts: bas-reliefs made from museum scans, fitted into their boxes
  const [castC, cg] = mk()
  for (const c of casts) {
    const k = Math.min((c.w * S) / c.img.width, (c.h * S) / c.img.height)
    const w = c.img.width * k, h = c.img.height * k
    const x = (c.x + c.w / 2) * S - w / 2, y = (c.y + c.h) * S - h
    cg.save()
    if (c.flip) { cg.translate(x + w, y); cg.scale(-1, 1); cg.drawImage(c.img, 0, 0, w, h) } else cg.drawImage(c.img, x, y, w, h)
    cg.restore()
    if (c.show) {
      sg.save(); sg.globalAlpha = c.show; sg.filter = `blur(${Math.max(w, h) * 0.06}px)`
      if (c.flip) { sg.translate(x + w, y); sg.scale(-1, 1); sg.drawImage(c.img, 0, 0, w, h) } else sg.drawImage(c.img, x, y, w, h)
      sg.restore()
    }
  }
  const e = cg.getImageData(0, 0, W, H).data
  const a = rootsSoft.getContext('2d')!.getImageData(0, 0, W, H).data
  const b = wordsSoft.getContext('2d')!.getImageData(0, 0, W, H).data
  const d = sg.getImageData(0, 0, W, H).data
  const out = new Uint8Array(W * H * 4)
  for (let i = 0, j = 0; i < out.length; i += 4, j += 4) {
    out[i] = a[j]
    out[i + 1] = b[j]
    out[i + 2] = d[j]
    out[i + 3] = e[j]
  }
  const tex = new THREE.DataTexture(out, W, H, THREE.RGBAFormat)
  tex.flipY = false
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  tex.needsUpdate = true
  return { tex, W, H, S }
}
