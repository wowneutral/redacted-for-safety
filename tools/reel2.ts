import '@fontsource-variable/noto-serif-display'
import '@fontsource-variable/inter-tight'

/* The RFS showreel, filmed in 3D. One long plaster wall holds the reliefs side by side
   (Audubon's hummingbirds, parrots and squirrels, Redouté's rose and iris) and the RFS crest.
   A camera skims low across it: a raking light passes and the hummingbirds rise out of the
   plaster, the camera glides past the parrots, a drop of ink falls and floods the carving
   around the squirrels, the flowers turn in the light, the wall cracks with light, and the
   crest rises out of the dark. The wall is ray-marched as a height field, so the camera can
   move through it with real parallax and shadow. window.__render(t) draws the frame at t. */

const R = import.meta.glob('./relief-hd/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
const url = (k: string) => Object.entries(R).find(([p]) => p.endsWith(`/${k}.png`))![1]

const WALL_W = 5 // the wall is 5 units wide, 1 tall

const FRAG = `
precision highp float;
uniform vec2 uRes; uniform float uTime;
uniform sampler2D uWall;
uniform vec3 uRo; uniform vec3 uTa; uniform float uFov; uniform float uRoll;
uniform float uAz; uniform float uEl; uniform vec2 uSpot; uniform float uSpotR; uniform float uAmb; uniform float uWarm;
uniform vec2 uRiseC; uniform float uRiseR; uniform float uCrest;
uniform vec2 uInkC; uniform float uInkR; uniform float uInkL;
uniform vec3 uDrop; uniform float uDropR;
uniform float uDark; uniform vec2 uCrackC; uniform float uCrackR; uniform float uExp; uniform float uDust;

const float DEPTH = .02;
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 h22(vec2 p){ return fract(sin(vec2(dot(p, vec2(127.1,311.7)), dot(p, vec2(269.5,183.3)))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float a = .5, s = 0.; for(int i=0;i<4;i++){ s += a*vn(p); p *= 2.03; a *= .5; } return s; }
vec2 vor(vec2 x){
  vec2 n = floor(x), f = fract(x); vec2 mg, mr; float md = 8.;
  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 g = vec2(float(i),float(j)); vec2 o = h22(n+g); vec2 r = g + o - f; float d = dot(r,r); if(d<md){ md=d; mr=r; mg=g; } }
  md = 8.;
  for(int j=-2;j<=2;j++) for(int i=-2;i<=2;i++){ vec2 g = mg + vec2(float(i),float(j)); vec2 o = h22(n+g); vec2 r = g + o - f; if(dot(mr-r,mr-r)>1e-5) md = min(md, dot(.5*(mr+r), normalize(r-mr))); }
  return vec2(md, h2(n+mg));
}

// how far the relief has risen out of the plaster here (a wave spreading from uRiseC)
float riseAt(vec2 p){
  float d = length(p - uRiseC) + (vn(p * 9.) - .5) * .12;
  float k = smoothstep(uRiseR, uRiseR - .22, d);
  if (p.x > 4.05) k = uCrest;                     // the crest has its own timing
  return k;
}
float base(vec2 p){
  float r = 0.;
  if (p.x > 0. && p.x < ${WALL_W}. && p.y > 0. && p.y < 1.) r = texture2D(uWall, vec2(p.x / ${WALL_W}., p.y)).r;
  return r;
}
float H(vec2 p){
  float h = base(p) * DEPTH * riseAt(p);
  h += (vn(p * 140.) + .5 * vn(p * 300.) - .75) * .0006 + (vn(p * 12.) - .5) * .0016;
  return h;
}
// the ink fills the carving up to a level, inside a ragged spreading pool
float inkMask(vec2 p){
  if (uInkR <= 0.) return 0.;
  vec2 d = p - uInkC;
  float r = length(d) / (1. + .35 * (fbm(normalize(d) * 2.2 + 3.) - .5));
  return 1. - smoothstep(uInkR - .01, uInkR, r);
}
float HI(vec2 p){
  float h = H(p);
  float m = inkMask(p);
  return m > 0. ? max(h, uInkL * m) : h;
}

vec2 crack(vec2 q){
  q *= 1400.;
  vec2 w = q + 80. * (vec2(fbm(q * .0035), fbm(q * .0035 + 7.3)) - .5) + 7. * (vec2(vn(q * .09), vn(q * .09 + 3.)) - .5);
  vec2 a = vor(w / 260. + 3.1);
  float wid = .008 + .016 * vn(w * .012);
  float on = step(.55, a.y) * smoothstep(.35, .6, fbm(q * .004));
  return vec2((1. - smoothstep(0., wid, a.x)) * on, exp(-a.x * 30.) * on);
}

void main(){
  vec2 uv = (gl_FragCoord.xy - uRes * .5) / uRes.y;
  // camera
  vec3 fw = normalize(uTa - uRo);
  vec3 up0 = vec3(sin(uRoll), 0., cos(uRoll));
  vec3 rt = normalize(cross(fw, vec3(0., 1., 0.) * 0. + vec3(0., 0., 1.)));
  if (length(cross(fw, vec3(0.,0.,1.))) < .01) rt = vec3(1., 0., 0.);
  vec3 up = normalize(cross(rt, fw));
  rt = normalize(rt * cos(uRoll) + up * sin(uRoll)); up = normalize(cross(rt, fw));
  vec3 rd = normalize(fw * uFov + uv.x * rt + uv.y * up);
  vec3 ro = uRo;

  vec3 col = vec3(.0);
  float tHit = 1e9;
  vec3 P = vec3(0.);
  bool hit = false;
  if (rd.z < -1e-4) {
    float top = DEPTH * 1.05 + .003, bot = -.004;
    float t0 = max(0., (ro.z - top) / -rd.z), t1 = (ro.z - bot) / -rd.z;
    float dt = (t1 - t0) / 72.;
    float t = t0, prevT = t0;
    for (int i = 0; i < 72; i++) {
      vec3 p = ro + rd * t;
      if (p.z <= HI(p.xy)) { hit = true; break; }
      prevT = t; t += dt;
    }
    if (hit) {
      float a = prevT, b = t;
      for (int i = 0; i < 6; i++) { float m = (a + b) * .5; vec3 p = ro + rd * m; if (p.z <= HI(p.xy)) b = m; else a = m; }
      tHit = b; P = ro + rd * b;
    }
  }

  // the falling drop of ink: a glossy black sphere
  float tDrop = 1e9;
  if (uDropR > 0.) {
    vec3 oc = ro - uDrop; float bq = dot(oc, rd), c = dot(oc, oc) - uDropR * uDropR, disc = bq * bq - c;
    if (disc > 0.) tDrop = -bq - sqrt(disc);
    if (tDrop < 0.) tDrop = 1e9;
  }

  vec3 L = normalize(vec3(cos(uAz) * cos(uEl), sin(uAz) * cos(uEl), sin(uEl)));
  vec3 warm = mix(vec3(1.), vec3(1.05, .98, .88), uWarm);
  if (hit && tHit < tDrop) {
    float e = .0012;
    vec3 n = normalize(vec3(-(HI(P.xy + vec2(e, 0.)) - HI(P.xy - vec2(e, 0.))) / (2. * e), -(HI(P.xy + vec2(0., e)) - HI(P.xy - vec2(0., e))) / (2. * e), 1.));
    // soft shadow toward the light
    float sh = 1.;
    float s = .004;
    for (int i = 0; i < 14; i++) {
      vec3 q = P + L * s + vec3(0., 0., .0006);
      float dz = q.z - HI(q.xy);
      sh = min(sh, clamp(dz / (s * .25) + .5, 0., 1.));
      s += .006 + s * .25;
      if (q.z > DEPTH * 1.1) break;
    }
    // cavity: darker in the folds
    float cav = clamp(.5 + (H(P.xy) - (H(P.xy + vec2(.008, 0.)) + H(P.xy - vec2(.008, 0.)) + H(P.xy + vec2(0., .008)) + H(P.xy - vec2(0., .008))) * .25) * 160., .55, 1.2);
    float spot = exp(-pow(length(P.xy - uSpot) / uSpotR, 2.));
    float light = uAmb + spot;
    float d = max(dot(n, L), 0.);
    vec3 alb = mix(vec3(.86, .855, .84), vec3(.06, .058, .055), uDark) * (1. + (fbm(P.xy * 6.) - .5) * .06);
    col = alb * (.22 + 1.25 * d * sh) * light * cav * warm;
    vec3 V = -rd, Hh = normalize(L + V);
    col += pow(max(dot(n, Hh), 0.), 40.) * .05 * light * sh;
    // ink: a black, glossy surface sitting in the grooves
    float im = inkMask(P.xy) * step(H(P.xy), uInkL + .0002);
    if (im > 0.) {
      // liquid: rings travel out from where the drop landed, and the surface mirrors a soft room
      float rr = length(P.xy - uInkC);
      float ring = sin(rr * 160. - uTime * 9.) * exp(-rr * 7.) * .35;
      vec3 ni = normalize(vec3(normalize(P.xy - uInkC + 1e-5) * ring, 1.));
      vec3 R = reflect(rd, ni);
      float fres = .04 + .96 * pow(1. - max(dot(ni, V), 0.), 5.);
      vec3 env = mix(vec3(.05, .048, .045), vec3(.5, .48, .44), smoothstep(-.2, .9, R.y + R.z * .3));
      vec3 inkc = vec3(.012) + env * (.08 + fres * .6) + pow(max(dot(R, L), 0.), 120.) * 1.6 * light;
      // a bright meniscus where the ink meets the plaster
      float edge = smoothstep(.0012, 0., abs(H(P.xy) - uInkL));
      inkc += edge * .18 * light;
      col = mix(col, inkc, im);
    }
    // cracks with light behind them
    if (uDark > 0. && uCrackR > 0.) {
      float reach = smoothstep(uCrackR, uCrackR - .25, length(P.xy - uCrackC) + (vn(P.xy * 6.) - .5) * .2);
      vec2 ck = crack(P.xy * 1.1);
      col += vec3(1., .88, .7) * (ck.x * 1.4 + ck.y * .06) * reach * uDark;
    }
    // haze with distance
    col = mix(col, vec3(.0), clamp((tHit - 1.2) * .25, 0., .7));
  } else if (tDrop < 1e9) {
    vec3 p = ro + rd * tDrop; vec3 n = normalize(p - uDrop);
    vec3 R = reflect(rd, n);
    float spot = exp(-pow(length(p.xy - uSpot) / uSpotR, 2.));
    col = vec3(.015) + pow(max(dot(R, L), 0.), 60.) * 1.4 * (uAmb + spot) + .1 * pow(1. - max(dot(n, -rd), 0.), 3.);
  }

  // dust caught in the light
  if (uDust > 0.) {
    vec2 px = gl_FragCoord.xy;
    for (int k = 0; k < 2; k++) {
      vec2 g = px / (34. + float(k) * 24.) + vec2(uTime * .1 * (1. + float(k)), uTime * .22 * (1. + float(k) * .6));
      vec2 id = floor(g); vec2 o = h22(id + float(k) * 7.);
      float dd = length(fract(g) - o);
      float sz = .025 + .05 * h2(id * 3.1);
      float tw = .5 + .5 * sin(uTime * 2. + h2(id) * 6.28);
      col += vec3(1., .95, .86) * (1. - smoothstep(sz * .4, sz, dd)) * step(.88, h2(id + 2.)) * uDust * tw * .45 * smoothstep(.0, .4, dot(col, vec3(.33)));
    }
  }
  vec2 q = gl_FragCoord.xy / uRes - .5;
  col *= 1. - .6 * dot(q, q) * 1.5;
  col *= uExp;
  col += (h2(gl_FragCoord.xy + fract(uTime * 7.) * 91.) - .5) * .03;
  gl_FragColor = vec4(pow(max(col, 0.), vec3(.95)), 1.);
}`

/* ---------- the timeline ---------- */
type V3 = [number, number, number]
type Key = { t: number; ro: V3; ta: V3; fov?: number; roll?: number }
const lerp = (a: number, b: number, k: number) => a + (b - a) * k
const ease = (k: number) => k * k * (3 - 2 * k)
const clamp = (x: number) => Math.min(1, Math.max(0, x))
const seg = (t: number, a: number, b: number) => ease(clamp((t - a) / (b - a)))

// wall layout: plate centres along x (y = .5); the crest sits at x = 4.55
const X = { hum: 0.5, par: 1.3, squ: 2.1, rose: 2.9, iris: 3.62, crest: 4.55 }

const SHOTS: { t0: number; t1: number; a: Key; b: Key }[] = [
  // 1. a raking light; the hummingbirds rise out of the plaster as it passes
  { t0: 0, t1: 5.2, a: { t: 0, ro: [X.hum - 0.38, 0.02, 0.5], ta: [X.hum + 0.02, 0.5, 0.0], fov: 1.6 }, b: { t: 0, ro: [X.hum - 0.22, 0.1, 0.52], ta: [X.hum + 0.04, 0.52, 0.0], fov: 1.75 } },
  // 2. glide along the wall past the parrots
  { t0: 5.2, t1: 10, a: { t: 0, ro: [X.par - 0.62, 0.12, 0.4], ta: [X.par - 0.12, 0.52, 0.0], fov: 1.6, roll: -0.04 }, b: { t: 0, ro: [X.par + 0.18, 0.16, 0.4], ta: [X.par + 0.55, 0.54, 0.0], fov: 1.6, roll: 0.03 } },
  // 3. over the squirrels: a drop of ink falls and floods the carving
  { t0: 10, t1: 15.2, a: { t: 0, ro: [X.squ - 0.02, 0.12, 0.78], ta: [X.squ + 0.02, 0.5, 0.0], fov: 1.9 }, b: { t: 0, ro: [X.squ + 0.06, 0.2, 0.66], ta: [X.squ + 0.03, 0.48, 0.0], fov: 2.0 } },
  // 4. the rose and the iris turn in the light
  { t0: 15.2, t1: 19.6, a: { t: 0, ro: [X.rose - 0.3, 0.12, 0.48], ta: [X.rose + 0.04, 0.6, 0.0], fov: 1.7, roll: 0.05 }, b: { t: 0, ro: [X.iris - 0.08, 0.1, 0.5], ta: [X.iris + 0.06, 0.56, 0.0], fov: 1.7, roll: -0.03 } },
  // 5. the light goes; the wall cracks open with light behind it
  { t0: 19.6, t1: 23.2, a: { t: 0, ro: [X.par + 0.4, -0.25, 1.15], ta: [X.par + 0.5, 0.5, 0.0], fov: 1.5 }, b: { t: 0, ro: [X.par + 0.55, -0.12, 1.0], ta: [X.par + 0.55, 0.5, 0.0], fov: 1.6 } },
  // 6. the crest rises out of the dark
  { t0: 23.2, t1: 29, a: { t: 0, ro: [X.crest - 0.14, -0.02, 1.2], ta: [X.crest, 0.39, 0.0], fov: 1.9 }, b: { t: 0, ro: [X.crest + 0.03, 0.06, 1.3], ta: [X.crest, 0.39, 0.0], fov: 2.0 } },
]
export const DURATION = 29

function state(t: number) {
  const s = SHOTS.find((x) => t >= x.t0 && t < x.t1) ?? SHOTS[SHOTS.length - 1]
  const k = seg(t, s.t0, s.t1)
  const ro = s.a.ro.map((v, i) => lerp(v, s.b.ro[i], k)) as V3
  const ta = s.a.ta.map((v, i) => lerp(v, s.b.ta[i], k)) as V3
  const fov = lerp(s.a.fov ?? 1.7, s.b.fov ?? 1.7, k)
  const roll = lerp(s.a.roll ?? 0, s.b.roll ?? 0, k)
  const u: Record<string, number | number[]> = {
    uRo: ro, uTa: ta, uFov: fov, uRoll: roll,
    uAz: 2.6, uEl: 0.35, uSpot: [ta[0], ta[1]], uSpotR: 0.45, uAmb: 0.35, uWarm: 0.4,
    uRiseC: [0, 0], uRiseR: 99, uCrest: 0, uInkC: [0, 0], uInkR: 0, uInkL: 0, uDrop: [0, 0, 0], uDropR: 0,
    uDark: 0, uCrackC: [0, 0], uCrackR: 0, uDust: 0,
  }
  // fade through black at each cut
  const fi = s.t0 === 0 ? 1.4 : 0.45, fo = s.t1 === DURATION ? 1.5 : 0.4
  u.uExp = Math.min(ease(clamp((t - s.t0) / fi)), ease(clamp((s.t1 - t) / fo)))
  const lt = t - s.t0
  if (s === SHOTS[0]) {
    // a low beam crosses from left to right; the relief rises behind it
    const k1 = seg(t, 0.3, 4.6)
    u.uAz = lerp(3.4, 2.4, k1); u.uEl = lerp(0.1, 0.42, k1)
    u.uSpot = [lerp(X.hum - 0.6, X.hum + 0.4, k1), 0.5]; u.uSpotR = 0.4; u.uAmb = 0.12
    u.uRiseC = [X.hum - 0.55, 0.45]; u.uRiseR = lerp(0, 1.2, seg(t, 0.6, 4.4))
    u.uDust = 0.8
  } else if (s === SHOTS[1]) {
    u.uAz = lerp(2.3, 1.7, k); u.uEl = 0.3; u.uSpot = [lerp(X.par - 0.4, X.par + 0.5, k), 0.5]; u.uSpotR = 0.6; u.uAmb = 0.3; u.uDust = 0.4
  } else if (s === SHOTS[2]) {
    u.uAz = 2.5; u.uEl = 0.55; u.uSpot = [X.squ, 0.48]; u.uSpotR = 0.55; u.uAmb = 0.3
    // the drop falls for 1.1 s, then the pool spreads and fills the carving
    const fall = clamp((lt - 0.4) / 1.1)
    if (fall < 1) { u.uDrop = [X.squ + 0.05, 0.42, lerp(0.55, 0.0, fall * fall)]; u.uDropR = 0.016 }
    const spread = clamp((lt - 1.5) / 3.4)
    u.uInkC = [X.squ + 0.05, 0.42]; u.uInkR = spread > 0 ? 0.03 + 0.42 * Math.pow(spread, 0.7) : 0
    u.uInkL = 0.0015 + 0.0075 * spread
  } else if (s === SHOTS[3]) {
    u.uAz = lerp(2.9, 1.9, k); u.uEl = lerp(0.3, 0.45, k); u.uSpot = [lerp(X.rose, X.iris, k), 0.55]; u.uSpotR = 0.5; u.uAmb = 0.3; u.uWarm = 0.8; u.uDust = 0.6
  } else if (s === SHOTS[4]) {
    u.uDark = seg(t, 19.6, 20.6); u.uAmb = lerp(0.35, 0.12, u.uDark as number); u.uAz = 2.2; u.uEl = 0.4
    u.uSpot = [X.par + 0.5, 0.45]; u.uSpotR = 0.7
    u.uCrackC = [X.par + 0.45, 0.5]; u.uCrackR = lerp(0, 1.6, seg(t, 20.2, 23.0))
  } else {
    // dark plaster, one warm raking light crossing the crest as it rises
    u.uDark = 0.72; u.uAmb = 0.16; u.uWarm = 1; u.uEl = lerp(0.12, 0.42, seg(t, 23.4, 27)); u.uAz = lerp(3.3, 2.3, seg(t, 23.4, 27.5))
    u.uSpot = [lerp(X.crest - 0.4, X.crest + 0.05, seg(t, 23.4, 26.5)), 0.5]; u.uSpotR = 0.5
    u.uCrest = seg(t, 23.6, 26.2)
  }
  return u
}

/* ---------- setup ---------- */
const canvas = document.getElementById('c') as HTMLCanvasElement
const gl = canvas.getContext('webgl', { preserveDrawingBuffer: true, antialias: false })!
const prog = gl.createProgram()!
const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s)); return s }
gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec2 p; void main(){ gl_Position = vec4(p,0.,1.); }'))
gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG))
gl.bindAttribLocation(prog, 0, 'p'); gl.linkProgram(prog); gl.useProgram(prog)
const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf)
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
const U = (k: string) => gl.getUniformLocation(prog, k)
const load = (k: string) => new Promise<HTMLImageElement>((res) => { const i = new Image(); i.onload = () => res(i); i.src = url(k) })

/** The RFS crest as a height map: the shield gently domed, its lines and letters raised. */
function crestHeight(size: number) {
  const c = document.createElement('canvas'); c.width = c.height = size
  const g = c.getContext('2d')!
  g.fillStyle = '#000'; g.fillRect(0, 0, size, size)
  const k = size / 76, ox = (size - 60 * k) / 2
  const shield = (inset: number) => { const p = new Path2D(); const a = 4 + inset, b = 56 - inset, top = 3.5 + inset * 1.0
    p.moveTo(ox + a * k, top * k); p.lineTo(ox + b * k, top * k); p.lineTo(ox + b * k, 40 * k)
    p.bezierCurveTo(ox + b * k, (57 - inset) * k, ox + 43 * k, (67.5 - inset) * k, ox + 30 * k, (72.5 - inset * 1.1) * k)
    p.bezierCurveTo(ox + 17 * k, (67.5 - inset) * k, ox + a * k, (57 - inset) * k, ox + a * k, 40 * k); p.closePath(); return p }
  g.globalCompositeOperation = 'lighter'
  const layer = (blur: number, alpha: number, draw: () => void) => { g.save(); g.filter = `blur(${blur}px)`; g.globalAlpha = alpha; draw(); g.restore() }
  layer(size * 0.03, 0.35, () => { g.fillStyle = '#fff'; g.fill(shield(0)) })
  layer(size * 0.004, 0.7, () => { g.strokeStyle = '#fff'; g.lineWidth = 1.4 * k; g.stroke(shield(0)); g.lineWidth = 0.7 * k; g.stroke(shield(4)) })
  layer(size * 0.004, 0.75, () => { g.fillStyle = '#fff'; g.font = `350 ${20 * k}px 'Noto Serif Display Variable'`; g.textAlign = 'center'; g.fillText('RFS', ox + 30.4 * k, 41 * k); g.fillRect(ox + 15 * k, 46.5 * k, 30 * k, 3.4 * k) })
  layer(size * 0.012, 0.25, () => { g.fillStyle = '#fff'; g.font = `350 ${20 * k}px 'Noto Serif Display Variable'`; g.textAlign = 'center'; g.fillText('RFS', ox + 30.4 * k, 41 * k) })
  return c
}

const ready = (async () => {
  await document.fonts.load("350 40px 'Noto Serif Display Variable'"); await document.fonts.load("400 14px 'Inter Tight Variable'"); await document.fonts.ready
  const keys = ['hummingbird', 'parrots', 'squirrels', 'rose', 'iris'] as const
  const imgs = await Promise.all(keys.map(load))
  const PX = 1024
  const c = document.createElement('canvas'); c.width = PX * WALL_W; c.height = PX
  const g = c.getContext('2d')!
  g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height)
  g.globalCompositeOperation = 'lighten'
  g.filter = 'blur(2px)'
  const cx = [X.hum, X.par, X.squ, X.rose, X.iris]
  imgs.forEach((im, i) => {
    const bw = 0.78 * PX, bh = 0.94 * PX, s = Math.min(bw / im.width, bh / im.height)
    // the plates' y runs down the page; the wall's y runs up, so flip them
    g.save(); g.translate(cx[i] * PX, PX / 2); g.scale(1, -1)
    g.drawImage(im, (-im.width * s) / 2, (-im.height * s) / 2, im.width * s, im.height * s); g.restore()
  })
  const cr = crestHeight(Math.round(0.9 * PX))
  g.save(); g.translate(X.crest * PX, PX / 2); g.scale(1, -1); g.drawImage(cr, -cr.width / 2, -cr.height / 2); g.restore()
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, gl.LUMINANCE, gl.UNSIGNED_BYTE, c)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
})()

const caps: [string, number, number][] = [['t1', 6.0, 9.6], ['t2', 11.6, 14.8], ['t3', 16.0, 19.2], ['t4', 25.4, 28.5]]

function render(t: number) {
  const W = canvas.clientWidth, Hh = canvas.clientHeight
  if (canvas.width !== W || canvas.height !== Hh) { canvas.width = W; canvas.height = Hh }
  gl.viewport(0, 0, W, Hh)
  gl.uniform2f(U('uRes'), W, Hh)
  gl.uniform1f(U('uTime'), t)
  gl.uniform1i(U('uWall'), 0)
  for (const [k, v] of Object.entries(state(t))) {
    const loc = U(k)
    if (Array.isArray(v)) v.length === 3 ? gl.uniform3f(loc, v[0], v[1], v[2]) : gl.uniform2f(loc, v[0], v[1])
    else gl.uniform1f(loc, v)
  }
  gl.drawArrays(gl.TRIANGLES, 0, 3)
  for (const [id, a, b] of caps) {
    const el = document.getElementById(id)!
    el.style.setProperty('--p', ease(clamp((t - a) / 1.6)).toFixed(4))
    el.style.opacity = String(t < a ? 0 : ease(clamp((b - t) / 0.6)))
  }
}

;(window as unknown as { __render: (t: number) => Promise<void>; __dur: number }).__render = async (t: number) => { await ready; render(t) }
;(window as unknown as { __dur: number }).__dur = DURATION
if (!location.search.includes('rec')) {
  ready.then(() => { const t0 = performance.now(); const loop = () => { render(((performance.now() - t0) / 1000) % DURATION); requestAnimationFrame(loop) }; loop() })
}
