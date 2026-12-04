import { gsap } from './motion'

/* One small WebGL layer above the page and below the menu text. It draws two things:
   the menu's backdrop, a dark plaster wreath of the same reliefs with light glowing
   through hairline cracks, opening out of the top right corner and turning as you scroll;
   and the black ink splatter that covers the screen when you pick a menu line. */

const RELIEFS = import.meta.glob('../assets/relief/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
const CAPTURE = typeof location !== 'undefined' && location.search.includes('capture')

const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`
const FRAG = `
precision highp float;
uniform vec2 uRes; uniform float uTime; uniform float uOpen; uniform float uSpin; uniform vec2 uPtr;
uniform vec2 uSC; uniform float uSR; uniform float uSOut; uniform float uSeed; uniform sampler2D uW; uniform float uDpr;

float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 h22(vec2 p){ return fract(sin(vec2(dot(p, vec2(127.1,311.7)), dot(p, vec2(269.5,183.3)))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float a = .5, s = 0.; for(int i=0;i<5;i++){ s += a*vn(p); p *= 2.03; a *= .5; } return s; }
// distance to the nearest Voronoi edge, and the id of the cell
vec2 vor(vec2 x){
  vec2 n = floor(x), f = fract(x); vec2 mg, mr; float md = 8.;
  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 g = vec2(float(i),float(j)); vec2 o = h22(n+g); vec2 r = g + o - f; float d = dot(r,r); if(d<md){ md=d; mr=r; mg=g; } }
  md = 8.;
  for(int j=-2;j<=2;j++) for(int i=-2;i<=2;i++){ vec2 g = mg + vec2(float(i),float(j)); vec2 o = h22(n+g); vec2 r = g + o - f; if(dot(mr-r,mr-r)>1e-5) md = min(md, dot(.5*(mr+r), normalize(r-mr))); }
  return vec2(md, h2(n+mg));
}
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

// cracks: cell walls of a warped Voronoi, jittered so they run jagged like real fissures;
// only some walls open, and they fade in and out across the wall. y = soft halo.
vec2 crack(vec2 q){
  vec2 w = q + 70. * (vec2(fbm(q * .0035), fbm(q * .0035 + 7.3)) - .5) + 7. * (vec2(vn(q * .09), vn(q * .09 + 3.)) - .5);
  vec2 a = vor(w / 260. + 3.1);
  float wid = .006 + .016 * vn(w * .012);
  float on = step(.45, a.y) * smoothstep(.38, .62, fbm(q * .0045));
  float ca = (1. - smoothstep(0., wid, a.x)) * on;
  vec2 b = vor(w / 96. + 9.7);
  float cb = (1. - smoothstep(0., .014, b.x)) * step(.82, b.y) * smoothstep(.5, .7, fbm(q * .006 + 2.)) * .55;
  return vec2(max(ca, cb), exp(-a.x * 34.) * on);
}
float crackAt(vec2 q){ return crack(q).x; }

float hgt(vec2 q){
  float S = max(uRes.x, uRes.y) * 1.18;
  vec2 uv = q / S + .5;
  float r = 0.;
  if (uv.x > 0. && uv.x < 1. && uv.y > 0. && uv.y < 1.) r = texture2D(uW, uv).r;
  return r * 30. + (fbm(q * .012) - .5) * 4. - crackAt(q) * 2.5;
}

void main(){
  vec2 scr = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uDpr;   // css px, y down
  vec2 res = uRes / uDpr;
  vec3 col = vec3(0.); float a = 0.;

  // ---- menu backdrop, opening from the top right corner ----
  if (uOpen > 0.001) {
    vec2 corner = vec2(res.x, 0.);
    vec2 dv = scr - corner; float rr = length(dv);
    float ang = atan(dv.y, -dv.x);
    float R = uOpen * length(res) * 1.12;
    float edge = R + 70. * (fbm(vec2(ang * 3.2, uSeed)) - .5) * smoothstep(0., .25, uOpen) + 18. * (fbm(dv * .02) - .5);
    float m = 1. - smoothstep(edge - 2., edge + 2., rr);
    if (m > 0.) {
      vec2 c = res * .5;
      vec2 q = rot(uSpin) * (scr - c);
      float e = 1.5;
      float h = hgt(q);
      float hx = hgt(q + vec2(e, 0.)) - hgt(q - vec2(e, 0.));
      float hy = hgt(q + vec2(0., e)) - hgt(q - vec2(0., e));
      vec3 n = normalize(vec3(-hx / (2. * e), hy / (2. * e), 1.));
      // the light turns with the wreath a little less than the wreath does, so it slides over the forms
      vec3 L = normalize(vec3(rot(-uSpin * .35) * vec2(-.6, .55), .5));
      float d = max(dot(n, L), 0.);
      vec3 base = vec3(.062, .061, .059) + (fbm(q * .004) - .5) * .02;
      vec3 c0 = base * (.45 + 1.6 * d);
      vec3 H = normalize(L + vec3(0., 0., 1.));
      c0 += pow(max(dot(n, H), 0.), 40.) * .05;
      // light through the cracks, stronger near the pointer and breathing slowly
      vec2 ck = crack(q); float cr = ck.x;
      float near = exp(-pow(length(scr - uPtr) / 340., 2.));
      float pulse = .75 + .25 * sin(uTime * .9 + fbm(q * .003) * 6.);
      vec3 warm = vec3(1., .93, .8);
      c0 += warm * cr * (.55 * pulse + .9 * near);
      // a soft halo around each crack
      c0 += warm * ck.y * (.045 + .12 * near);
      // vignette
      c0 *= 1. - .45 * pow(length((scr - c) / res), 2.);
      // a fine bright rim rides the opening edge
      c0 += warm * exp(-abs(rr - edge) / 5.) * .35 * (1. - smoothstep(.8, 1., uOpen));
      col = c0; a = m;
    }
  }

  // ---- ink splatter ----
  if (uSR > .5) {
    vec2 dv = scr - uSC; float r = length(dv);
    float ang = atan(dv.y, dv.x);
    vec2 dir = dv / max(r, 1.);
    float edge = uSR * (1. + .38 * (fbm(dir * 2.4 + uSeed) - .5));
    // spikes thrown out in a few directions
    edge += uSR * .55 * pow(vn(vec2(ang * 7.5, uSeed * 3.)), 7.);
    edge += 22. * (fbm(dv * .018) - .5);
    float ink = 1. - smoothstep(edge - 1.5, edge + 1.5, r);
    // droplets beyond the edge
    float rr = r - edge;
    if (rr > 0.) {
      vec2 g = scr / 26.; vec2 id = floor(g); vec2 o = h22(id + uSeed);
      float dd = length(fract(g) - o);
      float rad = .08 + .3 * h2(id * 1.7 + uSeed);
      float on = step(.62, h2(id + 4.1)) * smoothstep(uSR * .55, 0., rr);
      ink = max(ink, (1. - smoothstep(rad - .03, rad + .03, dd)) * on);
    }
    // on the way out the ink breaks up into holes
    float n2 = fbm(scr * .006 + uSeed) * .8 + .2 * vn(scr * .05);
    ink *= smoothstep(uSOut * 1.15 - .06, uSOut * 1.15 + .06, n2);
    vec3 inkc = vec3(.035, .034, .033);
    col = mix(col, inkc, ink);
    a = max(a, ink);
  }
  // grain
  col += (h2(scr * uDpr + fract(uTime) * 61.) - .5) * .015 * a;
  gl_FragColor = vec4(col * a, a);
}`

export const fx = (window as unknown as { __fx: object }).__fx = {
  open: 0,
  spin: 0,
  spinV: 0,
  sr: 0,
  sout: 0,
  sc: [0, 0] as [number, number],
  seed: 1,
  ptr: [-999, -999] as [number, number],
}

let gl: WebGLRenderingContext | null = null
let canvas: HTMLCanvasElement | null = null
let prog: WebGLProgram | null = null
const U: Record<string, WebGLUniformLocation | null> = {}
let raf = 0
let last = 0
let t0 = 0
let failed = false

function bakeWreath(imgs: HTMLImageElement[]) {
  const N = 1400
  const c = document.createElement('canvas'); c.width = c.height = N
  const g = c.getContext('2d')!
  g.fillStyle = '#000'; g.fillRect(0, 0, N, N)
  g.globalCompositeOperation = 'lighten'
  const ring = (count: number, R: number, size: number, off: number) => {
    for (let i = 0; i < count; i++) {
      const im = imgs[(i + off) % imgs.length]
      if (!im?.width) continue
      const a = (i / count) * Math.PI * 2 + off
      const k = size / Math.max(im.width, im.height)
      g.save()
      g.translate(N / 2 + Math.cos(a) * R, N / 2 + Math.sin(a) * R)
      g.rotate(a + Math.PI / 2)
      g.drawImage(im, (-im.width * k) / 2, (-im.height * k) / 2, im.width * k, im.height * k)
      g.restore()
    }
  }
  ring(9, 560, 330, 0)
  ring(7, 380, 250, 3)
  g.globalCompositeOperation = 'source-over'
  const out = document.createElement('canvas'); out.width = out.height = N
  const o = out.getContext('2d')!
  o.filter = 'blur(1px)'; o.drawImage(c, 0, 0)
  return out
}

function init() {
  if (gl || failed) return !!gl
  canvas = document.createElement('canvas')
  canvas.className = 'fx'
  canvas.setAttribute('aria-hidden', 'true')
  document.body.appendChild(canvas)
  gl = canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false })
  if (!gl) { failed = true; canvas.remove(); return false }
  const sh = (type: number, src: string) => { const s = gl!.createShader(type)!; gl!.shaderSource(s, src); gl!.compileShader(s); if (!gl!.getShaderParameter(s, gl!.COMPILE_STATUS)) throw new Error(gl!.getShaderInfoLog(s) ?? 'shader'); return s }
  try {
    prog = gl.createProgram()!
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(prog)
  } catch (e) { console.warn(e); failed = true; return false }
  gl.useProgram(prog)
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
  ;['uRes', 'uTime', 'uOpen', 'uSpin', 'uPtr', 'uSC', 'uSR', 'uSOut', 'uSeed', 'uW', 'uDpr'].forEach((k) => (U[k] = gl!.getUniformLocation(prog!, k)))
  // wreath texture: blank until the reliefs load
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 1, 1, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, new Uint8Array([0]))
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  const imgs = Object.values(RELIEFS).map((u) => { const i = new Image(); i.src = u; return i })
  Promise.all(imgs.map((i) => new Promise((r) => { i.onload = r; i.onerror = r }))).then(() => {
    const w = bakeWreath(imgs)
    gl!.bindTexture(gl!.TEXTURE_2D, tex)
    gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.LUMINANCE, gl!.LUMINANCE, gl!.UNSIGNED_BYTE, w)
  })
  window.addEventListener('pointermove', (e) => { fx.ptr = [e.clientX, e.clientY] })
  window.addEventListener('wheel', (e) => { if (fx.open > 0.5) fx.spinV += e.deltaY * 0.00012 }, { passive: true })
  let ty = 0
  window.addEventListener('touchstart', (e) => { ty = e.touches[0]?.clientY ?? 0 }, { passive: true })
  window.addEventListener('touchmove', (e) => { const y = e.touches[0]?.clientY ?? 0; if (fx.open > 0.5) fx.spinV += (ty - y) * 0.0004; ty = y }, { passive: true })
  t0 = performance.now()
  return true
}

const active = () => fx.open > 0.001 || fx.sr > 0.5

/** Draw one frame at time t (seconds). The recorder calls this directly. */
export function renderFx(t: number, dt = 1 / 60) {
  if (!gl || !canvas || !prog) return
  const on = active()
  canvas.style.visibility = on ? 'visible' : 'hidden'
  if (!on) return
  const dpr = Math.min(window.devicePixelRatio || 1, CAPTURE ? 1 : 1.5)
  const w = Math.round(window.innerWidth * dpr), h = Math.round(window.innerHeight * dpr)
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
  gl.viewport(0, 0, w, h)
  // the wreath keeps a slow drift and coasts after a scroll
  fx.spin += (0.02 + fx.spinV * 60) * dt
  fx.spinV *= Math.pow(0.93, dt * 60)
  gl.uniform2f(U.uRes, w, h)
  gl.uniform1f(U.uDpr, dpr)
  gl.uniform1f(U.uTime, t)
  gl.uniform1f(U.uOpen, fx.open)
  gl.uniform1f(U.uSpin, fx.spin)
  gl.uniform2f(U.uPtr, fx.ptr[0], fx.ptr[1])
  gl.uniform2f(U.uSC, fx.sc[0], fx.sc[1])
  gl.uniform1f(U.uSR, fx.sr)
  gl.uniform1f(U.uSOut, fx.sout)
  gl.uniform1f(U.uSeed, fx.seed)
  gl.uniform1i(U.uW, 0)
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT)
  gl.drawArrays(gl.TRIANGLES, 0, 3)
}

function loop(now: number) {
  const dt = Math.min(0.05, (now - (last || now)) / 1000)
  last = now
  renderFx((now - t0) / 1000, dt)
  raf = active() ? requestAnimationFrame(loop) : 0
  if (!raf) last = 0
}
function wake() { if (!CAPTURE && !raf && init()) raf = requestAnimationFrame(loop) }

export function setMenu(open: boolean) {
  init(); wake()
  if (open) fx.seed = 1 + Math.random() * 20
  gsap.to(fx, { open: open ? 1 : 0, duration: open ? 1.25 : 0.9, ease: open ? 'power3.inOut' : 'power2.inOut', onUpdate: wake, overwrite: 'auto' })
}

/** Throw ink from (x, y) until the screen is black. Resolves once it is covered. */
export function splat(x: number, y: number) {
  init(); wake()
  fx.sc = [x, y]; fx.sout = 0; fx.seed = 1 + Math.random() * 20
  const diag = Math.hypot(window.innerWidth, window.innerHeight)
  return new Promise<void>((res) => {
    gsap.fromTo(fx, { sr: 30 }, { sr: diag * 1.25, duration: 0.95, ease: 'power3.in', onUpdate: wake, onComplete: () => res() })
  })
}
/** Let the ink break up and drain away. */
export function unsplat() {
  wake()
  return new Promise<void>((res) => {
    gsap.to(fx, { sout: 1, duration: 1.3, ease: 'power2.inOut', onUpdate: wake, onComplete: () => { fx.sr = 0; fx.sout = 0; res() } })
  })
}
export function fxReady() { return init() }
