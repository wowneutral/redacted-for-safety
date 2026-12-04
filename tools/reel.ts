import '@fontsource-variable/noto-serif-display'
import '@fontsource-variable/inter-tight'

/* The RFS showreel, rendered frame by frame: a raking light travels over the plaster
   reliefs (Audubon and Redouté plates carved into the wall), ink floods one of them,
   the wall goes dark and cracks with light, and the crest closes it out.
   window.__render(t) draws the frame at t seconds; the recorder screenshots each one. */

const R = import.meta.glob('./relief-hd/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
const url = (k: string) => Object.entries(R).find(([p]) => p.endsWith(`/${k}.png`))![1]

const FRAG = `
precision highp float;
uniform vec2 uRes; uniform float uTime;
uniform sampler2D uTex; uniform float uAsp;
uniform vec2 uCam; uniform float uZoom; uniform float uRot;
uniform float uAz; uniform float uEl; uniform vec2 uSpot; uniform float uSpotR; uniform float uAmb;
uniform vec2 uFocus; uniform float uDof; uniform float uExp; uniform float uDepth;
uniform vec2 uInkC; uniform float uInkR; uniform float uDark; uniform float uCrack; uniform float uDust; uniform float uWarm;

float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 h22(vec2 p){ return fract(sin(vec2(dot(p, vec2(127.1,311.7)), dot(p, vec2(269.5,183.3)))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float a = .5, s = 0.; for(int i=0;i<5;i++){ s += a*vn(p); p *= 2.03; a *= .5; } return s; }
vec2 vor(vec2 x){
  vec2 n = floor(x), f = fract(x); vec2 mg, mr; float md = 8.;
  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 g = vec2(float(i),float(j)); vec2 o = h22(n+g); vec2 r = g + o - f; float d = dot(r,r); if(d<md){ md=d; mr=r; mg=g; } }
  md = 8.;
  for(int j=-2;j<=2;j++) for(int i=-2;i<=2;i++){ vec2 g = mg + vec2(float(i),float(j)); vec2 o = h22(n+g); vec2 r = g + o - f; if(dot(mr-r,mr-r)>1e-5) md = min(md, dot(.5*(mr+r), normalize(r-mr))); }
  return vec2(md, h2(n+mg));
}
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

vec2 crack(vec2 q){
  q *= 1400.;
  vec2 w = q + 70. * (vec2(fbm(q * .0035), fbm(q * .0035 + 7.3)) - .5) + 7. * (vec2(vn(q * .09), vn(q * .09 + 3.)) - .5);
  vec2 a = vor(w / 260. + 3.1);
  float wid = .006 + .016 * vn(w * .012);
  float on = step(.45, a.y) * smoothstep(.38, .62, fbm(q * .0045));
  float ca = (1. - smoothstep(0., wid, a.x)) * on;
  vec2 b = vor(w / 96. + 9.7);
  float cb = (1. - smoothstep(0., .014, b.x)) * step(.82, b.y) * smoothstep(.5, .7, fbm(q * .006 + 2.)) * .55;
  return vec2(max(ca, cb), exp(-a.x * 34.) * on);
}

// height in relief units (the plate is 1 unit tall)
float hgt(vec2 u){
  float r = 0.;
  if (u.x > 0. && u.x < uAsp && u.y > 0. && u.y < 1.) r = texture2D(uTex, vec2(u.x / uAsp, u.y)).r;
  float grit = (vn(u * 260.) + .5 * vn(u * 520.) - .75) * .0005 + (vn(u * 40.) - .5) * .0016;
  return r * uDepth + grit;
}

void main(){
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  float ppu = uRes.y * uZoom;                         // screen pixels per relief unit
  vec2 u = uCam + rot(uRot) * (px - uRes * .5) / ppu;
  // depth of field: soften the normals away from the focus point
  float blur = uDof * smoothstep(.0, .55, length((px - uFocus) / uRes.y));
  float e = (1.2 + blur * 7.) / ppu;
  float hc = hgt(u);
  float hx = hgt(u + vec2(e, 0.)) - hgt(u - vec2(e, 0.));
  float hy = hgt(u + vec2(0., e)) - hgt(u - vec2(0., e));
  vec3 n = normalize(vec3(-hx / (2. * e), hy / (2. * e), 1.));
  vec2 ld = vec2(cos(uAz), sin(uAz));                 // light direction across the wall (screen space, y up)
  vec3 L = normalize(vec3(ld * cos(uEl), sin(uEl)));
  // turn the light into relief space so it stays fixed on screen while the camera rotates
  vec3 Lr = vec3(rot(-uRot) * L.xy, L.z);
  float d = max(dot(n, Lr), 0.);
  // shadows: march toward the light
  vec2 dir = normalize(rot(-uRot) * ld) * vec2(1., -1.);
  float occ = 0.;
  for (int i = 1; i <= 6; i++) {
    float s = float(i) * 4. / ppu;
    float hh = hgt(u + dir * s);
    occ = max(occ, (hh - hc - s * tan(uEl)) * ppu / 4.);
  }
  float sh = 1. - clamp(occ, 0., 1.) * .4;
  // spotlight on screen
  float spot = exp(-pow(length((px - uSpot) / uRes.y) / uSpotR, 2.));
  float light = uAmb + spot;
  vec3 alb = mix(vec3(.86, .855, .84), vec3(.06, .059, .057), uDark) + (fbm(u * 30.) - .5) * .03;
  vec3 col = alb * (.3 + 1.15 * d * sh) * light;
  vec3 H = normalize(Lr + vec3(0., 0., 1.));
  col += pow(max(dot(n, H), 0.), 30.) * .06 * light * (1. - uDark * .5);

  // ink: a pool that spreads with a ragged edge; glossy, the relief still shows through its sheen
  if (uInkR > 0.) {
    vec2 dv = (u - uInkC); float r = length(dv);
    vec2 dirv = dv / max(r, 1e-4);
    float edge = uInkR * (1. + .4 * (fbm(dirv * 2.3 + 4.) - .5)) + .02 * (fbm(dv * 40.) - .5);
    float ink = 1. - smoothstep(edge - .002, edge + .002, r);
    float rr = r - uInkR;
    if (rr > 0. && rr < .12) ink = max(ink, smoothstep(.82, .86, vn(u * 160.)) * smoothstep(.1, .01, rr) * step(.55, vn(u * 40.)));
    vec3 inkc = vec3(.03) + pow(max(dot(n, H), 0.), 60.) * .55 * light + d * .03;
    col = mix(col, inkc, ink);
  }
  // kintsugi light through the cracks when the wall is dark
  if (uDark > 0.) {
    vec2 ck = crack(u);
    vec3 warm = vec3(1., .9, .74);
    col += warm * (ck.x * (.6 + .9 * spot) + ck.y * .08) * uCrack * uDark;
  }
  // dust caught in the light
  if (uDust > 0.) {
    for (int k = 0; k < 2; k++) {
      vec2 g = px / (40. + float(k) * 26.) + vec2(uTime * .08 * (1. + float(k)), -uTime * .25 * (1. + float(k) * .6));
      vec2 id = floor(g); vec2 o = h22(id + float(k) * 7.);
      float dd = length(fract(g) - o);
      float sz = .03 + .05 * h2(id * 3.1);
      float tw = .5 + .5 * sin(uTime * 2. + h2(id) * 6.28);
      col += vec3(1., .95, .86) * (1. - smoothstep(sz * .4, sz, dd)) * step(.86, h2(id + 2.)) * spot * uDust * tw * .5;
    }
  }
  // grade: a touch warm, vignette, grain
  col *= mix(vec3(1.), vec3(1.04, 1., .93), uWarm);
  vec2 q = px / uRes - .5;
  col *= 1. - .55 * dot(q, q) * 1.6;
  col *= uExp;
  col += (h2(px + fract(uTime * 7.) * 91.) - .5) * .035;
  gl_FragColor = vec4(pow(max(col, 0.), vec3(.95)), 1.);
}`

type Shot = {
  t0: number; t1: number; tex: string
  cam: [number, number, number, number][] // x, y, zoom, rot at start and end
  az: [number, number]; el: [number, number]
  spot: [number, number, number, number]; spotR: number; amb: number
  dof?: number; focus?: [number, number]; depth?: number
  ink?: [number, number, number, number, number] // cx, cy, start t, end t, radius
  dark?: number; crack?: [number, number]; dust?: number; warm?: number; fadeIn?: number; fadeOut?: number
}

const S: Shot[] = [
  { t0: 0, t1: 4.6, tex: 'hummingbird', cam: [[0.5, 0.5, 1.0, 0.03], [0.47, 0.5, 1.14, -0.02]], az: [3.3, 2.5], el: [0.14, 0.5], spot: [0.2, 0.4, 0.6, 0.48], spotR: 0.6, amb: 0.3, dof: 0.5, focus: [0.5, 0.48], dust: 0.6, fadeIn: 1.4 },
  { t0: 4.6, t1: 9, tex: 'parrots', cam: [[0.42, 0.42, 1.22, -0.05], [0.52, 0.48, 1.4, 0.03]], az: [2.2, 1.3], el: [0.34, 0.42], spot: [0.4, 0.45, 0.6, 0.5], spotR: 0.7, amb: 0.34, dof: 0.6, focus: [0.5, 0.5], dust: 0.4 },
  { t0: 9, t1: 12.6, tex: 'squirrels', cam: [[0.56, 0.42, 1.2, 0.04], [0.5, 0.34, 1.45, 0.0]], az: [0.3, -0.2], el: [0.22, 0.36], spot: [0.62, 0.38, 0.52, 0.44], spotR: 0.55, amb: 0.24, dof: 0.8, focus: [0.5, 0.45], dust: 1 },
  { t0: 12.6, t1: 16.4, tex: 'rose', cam: [[0.5, 0.32, 1.3, 0.0], [0.48, 0.3, 1.55, -0.05]], az: [2.5, 2.1], el: [0.42, 0.52], spot: [0.45, 0.42, 0.55, 0.45], spotR: 0.8, amb: 0.4, dof: 0.9, focus: [0.48, 0.42], warm: 0.6 },
  { t0: 16.4, t1: 20.4, tex: 'iris', cam: [[0.5, 0.46, 1.0, 0.0], [0.5, 0.43, 1.1, 0.03]], az: [2.3, 2.0], el: [0.42, 0.36], spot: [0.5, 0.42, 0.52, 0.48], spotR: 0.75, amb: 0.4, ink: [0.55, 0.2, 17.4, 20.4, 0.75], dof: 0.4, focus: [0.5, 0.5] },
  { t0: 20.4, t1: 23.6, tex: 'wreath', cam: [[0.5, 0.5, 1.1, 0.0], [0.5, 0.5, 1.25, 0.25]], az: [2.4, 2.0], el: [0.3, 0.3], spot: [0.4, 0.4, 0.6, 0.55], spotR: 0.6, amb: 0.4, dark: 1, crack: [0.2, 1.4], dof: 0.4, focus: [0.5, 0.5] },
  { t0: 23.6, t1: 28, tex: 'wreath', cam: [[0.5, 0.5, 0.95, 0.4], [0.5, 0.5, 1.0, 0.52]], az: [2.0, 1.8], el: [0.3, 0.3], spot: [0.5, 0.5, 0.5, 0.5], spotR: 0.5, amb: 0.12, dark: 1, crack: [0.5, 0.25], fadeIn: 0.9, fadeOut: 1.4 },
]
export const DURATION = 28

const lerp = (a: number, b: number, k: number) => a + (b - a) * k
const ease = (k: number) => k * k * (3 - 2 * k)
const clamp = (x: number) => Math.min(1, Math.max(0, x))

const canvas = document.getElementById('c') as HTMLCanvasElement
const gl = canvas.getContext('webgl', { preserveDrawingBuffer: true, antialias: false })!
const prog = gl.createProgram()!
const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s)); return s }
gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec2 p; void main(){ gl_Position = vec4(p,0.,1.); }'))
gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG))
gl.linkProgram(prog); gl.useProgram(prog)
const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf)
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
const U = (k: string) => gl.getUniformLocation(prog, k)

const tex: Record<string, { t: WebGLTexture; asp: number }> = {}
function upload(key: string, src: TexImageSource, w: number, h: number) {
  const t = gl.createTexture()!
  gl.bindTexture(gl.TEXTURE_2D, t)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, gl.LUMINANCE, gl.UNSIGNED_BYTE, src)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  tex[key] = { t, asp: w / h }
}
const load = (k: string) => new Promise<HTMLImageElement>((res) => { const i = new Image(); i.onload = () => res(i); i.src = url(k) })

function wreath(imgs: HTMLImageElement[]) {
  const N = 1600
  const c = document.createElement('canvas'); c.width = c.height = N
  const g = c.getContext('2d')!
  g.fillStyle = '#000'; g.fillRect(0, 0, N, N); g.globalCompositeOperation = 'lighten'
  const ring = (count: number, Rr: number, size: number, off: number) => {
    for (let i = 0; i < count; i++) {
      const im = imgs[(i + off) % imgs.length], a = (i / count) * Math.PI * 2 + off, k = size / Math.max(im.width, im.height)
      g.save(); g.translate(N / 2 + Math.cos(a) * Rr, N / 2 + Math.sin(a) * Rr); g.rotate(a + Math.PI / 2)
      g.drawImage(im, (-im.width * k) / 2, (-im.height * k) / 2, im.width * k, im.height * k); g.restore()
    }
  }
  ring(9, 640, 380, 0); ring(7, 430, 290, 3)
  return c
}

const ready = (async () => {
  const keys = ['hummingbird', 'parrots', 'squirrels', 'rose', 'iris', 'bluejay', 'lily']
  const imgs = await Promise.all(keys.map(load))
  keys.forEach((k, i) => upload(k, imgs[i], imgs[i].width, imgs[i].height))
  const w = wreath(imgs); upload('wreath', w, w.width, w.height)
  await document.fonts.load("300 40px 'Noto Serif Display Variable'"); await document.fonts.load("400 14px 'Inter Tight Variable'")
  await document.fonts.ready
})()

const caps: [string, number, number][] = [['t1', 5.2, 8.6], ['t2', 13.3, 16.0], ['t3', 17.8, 20.1], ['t4', 24.4, 27.4]]

function render(t: number) {
  const W = canvas.clientWidth, H = canvas.clientHeight
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H }
  gl.viewport(0, 0, W, H)
  const s = S.find((x) => t >= x.t0 && t < x.t1) ?? S[S.length - 1]
  const k = clamp((t - s.t0) / (s.t1 - s.t0)), ke = ease(k)
  const c = s.cam[0].map((v, i) => lerp(v, s.cam[1][i], ke))
  const T = tex[s.tex]
  gl.bindTexture(gl.TEXTURE_2D, T.t)
  gl.uniform1i(U('uTex'), 0)
  gl.uniform1f(U('uAsp'), T.asp)
  gl.uniform2f(U('uRes'), W, H)
  gl.uniform1f(U('uTime'), t)
  gl.uniform2f(U('uCam'), c[0] * T.asp, c[1])
  gl.uniform1f(U('uZoom'), c[2])
  gl.uniform1f(U('uRot'), c[3])
  gl.uniform1f(U('uAz'), lerp(s.az[0], s.az[1], ke))
  gl.uniform1f(U('uEl'), lerp(s.el[0], s.el[1], ke))
  gl.uniform2f(U('uSpot'), lerp(s.spot[0], s.spot[2], ke) * W, lerp(s.spot[1], s.spot[3], ke) * H)
  gl.uniform1f(U('uSpotR'), s.spotR)
  gl.uniform1f(U('uAmb'), s.amb)
  gl.uniform1f(U('uDof'), s.dof ?? 0)
  gl.uniform2f(U('uFocus'), (s.focus?.[0] ?? 0.5) * W, (s.focus?.[1] ?? 0.5) * H)
  gl.uniform1f(U('uDepth'), s.depth ?? 0.032)
  const inkR = s.ink ? s.ink[4] * Math.pow(clamp((t - s.ink[2]) / (s.ink[3] - s.ink[2])), 1.6) : 0
  gl.uniform2f(U('uInkC'), (s.ink?.[0] ?? 0) * T.asp, s.ink?.[1] ?? 0)
  gl.uniform1f(U('uInkR'), inkR)
  gl.uniform1f(U('uDark'), s.dark ?? 0)
  gl.uniform1f(U('uCrack'), s.crack ? lerp(s.crack[0], s.crack[1], ke) : 0)
  gl.uniform1f(U('uDust'), s.dust ?? 0)
  gl.uniform1f(U('uWarm'), s.warm ?? 0.3)
  // dip to black at every cut
  const fi = s.fadeIn ?? 0.45, fo = s.fadeOut ?? 0.35
  const exp = Math.min(clamp((t - s.t0) / fi), clamp((s.t1 - t) / fo))
  gl.uniform1f(U('uExp'), ease(exp))
  gl.drawArrays(gl.TRIANGLES, 0, 3)
  // titles write themselves in from the left, then fade
  for (const [id, a, b] of caps) {
    const el = document.getElementById(id)!
    const p = clamp((t - a) / 1.6), o = clamp((b - t) / 0.6)
    el.style.setProperty('--p', ease(p).toFixed(4))
    el.style.opacity = String(t < a ? 0 : ease(o))
  }
  const cr = document.getElementById('crest')!
  cr.style.opacity = String(ease(clamp((t - 23.9) / 1.2)) * ease(clamp((27.6 - t) / 0.8)))
}

;(window as unknown as { __render: (t: number) => Promise<void>; __dur: number }).__render = async (t: number) => { await ready; render(t) }
;(window as unknown as { __dur: number }).__dur = DURATION
if (!location.search.includes('rec')) {
  ready.then(() => { const t0 = performance.now(); const loop = () => { render(((performance.now() - t0) / 1000) % DURATION); requestAnimationFrame(loop) }; loop() })
}
