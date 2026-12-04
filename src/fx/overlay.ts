import { gsap } from './motion'

/* One small WebGL layer above the page and below the menu text. It draws two things:
   the menu's backdrop, a dark plaster wreath of the same reliefs with light glowing
   through hairline cracks, opening out of the top right corner and turning as you scroll;
   and the black ink splatter that covers the screen when you pick a menu line. */

const RELIEFS = import.meta.glob('../assets/relief/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
const CAPTURE = typeof location !== 'undefined' && location.search.includes('capture')

const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`
// noise, Voronoi and the crack pattern, shared by the bake and the live pass
const COMMON = `
precision highp float;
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

`

/* Bake: the backdrop (relief normals, cracks, halo) never changes, it only turns. So it is
   computed once into a texture and the live pass just samples and lights it. */
const BAKE_H = COMMON + `
uniform sampler2D uW; uniform float uWS; uniform float uBS; uniform float uN;
void main(){
  vec2 q = (gl_FragCoord.xy / uN - .5) * uBS;
  vec2 uv = q / uWS + .5;
  float r = 0.;
  if (uv.x > 0. && uv.x < 1. && uv.y > 0. && uv.y < 1.) r = texture2D(uW, uv).r;
  vec2 ck = crack(q);
  float h = clamp((r * 30. + (fbm(q * .012) - .5) * 4. - ck.x * 2.5 + 4.) / 40., 0., .9999);
  float hi = floor(h * 255.) / 255.;
  gl_FragColor = vec4(hi, (h - hi) * 255., ck.x, ck.y);
}`

const BAKE_N = `
precision highp float;
uniform sampler2D uA; uniform float uBS; uniform float uN;
float H(vec2 uv){ vec4 t = texture2D(uA, uv); return (t.r + t.g / 255.) * 40.; }
void main(){
  vec2 uv = gl_FragCoord.xy / uN;
  float d = 1. / uN, e = uBS / uN;
  float hx = H(uv + vec2(d, 0.)) - H(uv - vec2(d, 0.));
  float hy = H(uv + vec2(0., d)) - H(uv - vec2(0., d));
  vec3 n = normalize(vec3(-hx / (2. * e), -hy / (2. * e), 1.));
  vec4 t = texture2D(uA, uv);
  gl_FragColor = vec4(n.xy * .5 + .5, t.b, t.a);
}`

const FRAG = COMMON + `
uniform vec2 uRes; uniform float uTime; uniform float uOpen; uniform float uSpin; uniform vec2 uPtr;
uniform vec2 uSC; uniform float uSR; uniform float uSOut; uniform float uSeed; uniform sampler2D uB; uniform float uBS; uniform float uDpr;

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
    float edge = R + 70. * (vn(vec2(ang * 3.2, uSeed)) * .7 + vn(vec2(ang * 9., uSeed)) * .3 - .5) * smoothstep(0., .25, uOpen) + 18. * (vn(dv * .02) - .5);
    float m = 1. - smoothstep(edge - 2., edge + 2., rr);
    if (m > 0.) {
      vec2 c = res * .5;
      vec2 q = rot(uSpin) * (scr - c);
      vec4 b = texture2D(uB, q / uBS + .5);
      vec2 nxy = b.xy * 2. - 1.;
      vec3 n = vec3(nxy, sqrt(max(0., 1. - dot(nxy, nxy))));
      n.y = -n.y;
      // the light turns a little less than the wreath does, so it slides over the forms
      vec3 L = normalize(vec3(rot(-uSpin * .35) * vec2(-.6, .55), .5));
      vec3 Lq = L;
      float d = max(dot(n, Lq), 0.);
      vec3 c0 = vec3(.062, .061, .059) * (.45 + 1.6 * d);
      vec3 H = normalize(Lq + vec3(0., 0., 1.));
      c0 += pow(max(dot(n, H), 0.), 40.) * .05;
      // light through the cracks, stronger near the pointer and breathing slowly
      float near = exp(-pow(length(scr - uPtr) / 340., 2.));
      float pulse = .75 + .25 * sin(uTime * .9 + q.x * .006 + q.y * .004);
      vec3 warm = vec3(1., .93, .8);
      c0 += warm * b.z * (.55 * pulse + .9 * near);
      c0 += warm * b.w * (.045 + .12 * near);
      c0 *= 1. - .45 * pow(length((scr - c) / res), 2.);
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
    edge += uSR * .55 * pow(vn(vec2(ang * 7.5, uSeed * 3.)), 7.);
    edge += 22. * (vn(dv * .018) * .65 + vn(dv * .05) * .35 - .5);
    float ink = 1. - smoothstep(edge - 1.5, edge + 1.5, r);
    float rr = r - edge;
    if (rr > 0.) {
      vec2 g = scr / 26.; vec2 id = floor(g); vec2 o = h22(id + uSeed);
      float dd = length(fract(g) - o);
      float rad = .08 + .3 * h2(id * 1.7 + uSeed);
      float on = step(.62, h2(id + 4.1)) * smoothstep(uSR * .55, 0., rr);
      ink = max(ink, (1. - smoothstep(rad - .03, rad + .03, dd)) * on);
    }
    if (uSOut > 0.) {
      float n2 = vn(scr * .006 + uSeed) * .55 + vn(scr * .013) * .25 + .2 * vn(scr * .05);
      ink *= smoothstep(uSOut * 1.15 - .06, uSOut * 1.15 + .06, n2);
    }
    col = mix(col, vec3(.035, .034, .033), ink);
    a = max(a, ink);
  }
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

let bakeH: WebGLProgram | null = null
let bakeN: WebGLProgram | null = null
let wreathTex: WebGLTexture | null = null
const rt: { tex: WebGLTexture; fbo: WebGLFramebuffer }[] = []
let bakedFor = 0        // diagonal (css px) the backdrop was baked for; 0 = not yet
let bakeSide = 1
let wreathReady = false
const BN = 2048

function compile(src: string, type: number) {
  const s = gl!.createShader(type)!
  gl!.shaderSource(s, src); gl!.compileShader(s)
  if (!gl!.getShaderParameter(s, gl!.COMPILE_STATUS)) throw new Error(gl!.getShaderInfoLog(s) ?? 'shader')
  return s
}
function link(frag: string) {
  const p = gl!.createProgram()!
  gl!.attachShader(p, compile(VERT, gl!.VERTEX_SHADER)); gl!.attachShader(p, compile(frag, gl!.FRAGMENT_SHADER))
  gl!.bindAttribLocation(p, 0, 'p'); gl!.linkProgram(p)
  return p
}
function texParams() {
  const g = gl!
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR)
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE)
}

function init() {
  if (gl || failed) return !!gl
  canvas = document.createElement('canvas')
  canvas.className = 'fx'
  canvas.setAttribute('aria-hidden', 'true')
  document.body.appendChild(canvas)
  gl = canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false })
  if (!gl) { failed = true; canvas.remove(); return false }
  try { prog = link(FRAG); bakeH = link(BAKE_H); bakeN = link(BAKE_N) } catch (e) { console.warn(e); failed = true; return false }
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  ;['uRes', 'uTime', 'uOpen', 'uSpin', 'uPtr', 'uSC', 'uSR', 'uSOut', 'uSeed', 'uB', 'uBS', 'uDpr'].forEach((k) => (U[k] = gl!.getUniformLocation(prog!, k)))
  // the wreath height map (blank until the reliefs load) and the baked backdrop it feeds
  wreathTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, wreathTex)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 1, 1, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, new Uint8Array([0])); texParams()
  for (let i = 0; i < 2; i++) {
    const tex = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, BN, BN, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); texParams()
    const fbo = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
    rt.push({ tex, fbo })
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  const imgs = Object.values(RELIEFS).map((u) => { const i = new Image(); i.src = u; return i })
  Promise.all(imgs.map((i) => new Promise((r) => { i.onload = r; i.onerror = r }))).then(() => {
    const w = bakeWreath(imgs)
    gl!.bindTexture(gl!.TEXTURE_2D, wreathTex)
    gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.LUMINANCE, gl!.LUMINANCE, gl!.UNSIGNED_BYTE, w)
    wreathReady = true; bakedFor = 0
    bake(window.innerWidth, window.innerHeight)
  })
  window.addEventListener('pointermove', (e) => { fx.ptr = [e.clientX, e.clientY] })
  window.addEventListener('wheel', (e) => { if (fx.open > 0.5) fx.spinV += e.deltaY * 0.00012 }, { passive: true })
  let ty = 0
  window.addEventListener('touchstart', (e) => { ty = e.touches[0]?.clientY ?? 0 }, { passive: true })
  window.addEventListener('touchmove', (e) => { const y = e.touches[0]?.clientY ?? 0; if (fx.open > 0.5) fx.spinV += (ty - y) * 0.0004; ty = y }, { passive: true })
  t0 = performance.now()
  return true
}

/** Bake the backdrop for a screen this size: heights into one texture, then normals from them.
    Runs once when the reliefs load, and again only if the window grows or shrinks a lot. */
function bake(cssW: number, cssH: number) {
  if (!gl || !wreathReady) return
  const side = Math.ceil(Math.hypot(cssW, cssH) + 8)
  if (bakedFor && side <= bakedFor * 1.12 && side >= bakedFor * 0.7) return
  const g = gl
  g.viewport(0, 0, BN, BN)
  g.useProgram(bakeH)
  g.bindFramebuffer(g.FRAMEBUFFER, rt[0].fbo)
  g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, wreathTex)
  g.uniform1i(g.getUniformLocation(bakeH!, 'uW'), 0)
  g.uniform1f(g.getUniformLocation(bakeH!, 'uWS'), Math.max(cssW, cssH) * 1.18)
  g.uniform1f(g.getUniformLocation(bakeH!, 'uBS'), side)
  g.uniform1f(g.getUniformLocation(bakeH!, 'uN'), BN)
  g.drawArrays(g.TRIANGLES, 0, 3)
  g.useProgram(bakeN)
  g.bindFramebuffer(g.FRAMEBUFFER, rt[1].fbo)
  g.bindTexture(g.TEXTURE_2D, rt[0].tex)
  g.uniform1i(g.getUniformLocation(bakeN!, 'uA'), 0)
  g.uniform1f(g.getUniformLocation(bakeN!, 'uBS'), side)
  g.uniform1f(g.getUniformLocation(bakeN!, 'uN'), BN)
  g.drawArrays(g.TRIANGLES, 0, 3)
  g.bindFramebuffer(g.FRAMEBUFFER, null)
  bakedFor = side; bakeSide = side
}

const active = () => fx.open > 0.001 || fx.sr > 0.5

/** Draw one frame at time t (seconds). The recorder calls this directly. */
export function renderFx(t: number, dt = 1 / 60) {
  if (!gl || !canvas || !prog) return
  const on = active()
  canvas.style.visibility = on ? 'visible' : 'hidden'
  if (!on) return
  if (fx.open > 0.001) bake(window.innerWidth, window.innerHeight)
  const dpr = Math.min(window.devicePixelRatio || 1, CAPTURE ? 1 : 1.25)
  const w = Math.round(window.innerWidth * dpr), h = Math.round(window.innerHeight * dpr)
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
  gl.useProgram(prog)
  gl.viewport(0, 0, w, h)
  // the wreath keeps a slow drift and coasts after a scroll
  fx.spin += (0.02 + fx.spinV * 60) * dt
  fx.spinV *= Math.pow(0.93, dt * 60)
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, rt[1].tex)
  gl.uniform1i(U.uB, 0)
  gl.uniform1f(U.uBS, bakeSide)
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
