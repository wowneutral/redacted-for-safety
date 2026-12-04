import * as THREE from 'three'

/* A tileable plaster tile baked once: R = fine surface height (trowel waves, dents, grit),
   G = albedo (soft clouding and hairline veins). Sampling it is far cheaper than noise
   in the shader, which matters because the wall samples it many times per pixel. */

function hash(x: number, y: number, s: number) {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295
}

function valueNoise(n: number, cells: number, seed: number) {
  const out = new Float32Array(n * n)
  const w = (a: number) => ((a % cells) + cells) % cells
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const fx = (i / n) * cells, fy = (j / n) * cells
      const x0 = Math.floor(fx), y0 = Math.floor(fy)
      const tx = fx - x0, ty = fy - y0
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty)
      const a = hash(w(x0), w(y0), seed), b = hash(w(x0 + 1), w(y0), seed)
      const c = hash(w(x0), w(y0 + 1), seed), d = hash(w(x0 + 1), w(y0 + 1), seed)
      out[j * n + i] = a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy
    }
  }
  return out
}

export const PLASTER_TILE = 900 // page pixels one tile covers

export function plasterTile() {
  const n = 512
  const L = [3, 6, 13, 29, 64, 140].map((c, k) => valueNoise(n, c, k + 5))
  const data = new Uint8Array(n * n * 4)
  for (let i = 0; i < n * n; i++) {
    const height = L[1][i] * 0.5 + L[2][i] * 0.25 + L[3][i] * 0.13 + L[4][i] * 0.08 + L[5][i] * 0.04
    const warp = L[0][i] * 0.6 + L[1][i] * 0.3 + L[2][i] * 0.1
    const vein = Math.max(0, 1 - Math.abs(warp - 0.5) * 70) * (0.4 + L[3][i] * 0.6)
    const cloud = (L[0][i] - 0.5) * 0.6 + (L[2][i] - 0.5) * 0.4
    data[i * 4] = Math.min(255, Math.max(0, height * 255))
    data[i * 4 + 1] = Math.min(255, Math.max(0, 128 + cloud * 90 - vein * 70))
    data[i * 4 + 2] = 0
    data[i * 4 + 3] = 255
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.magFilter = THREE.LinearFilter
  t.generateMipmaps = true
  t.needsUpdate = true
  return t
}
