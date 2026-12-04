import { Canvas, advance, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import { PerformanceMonitor } from '@react-three/drei'
import * as THREE from 'three'
import { bakeWall, type Carve, type CastImg, type Zone } from './heightfield'
const RELIEFS = import.meta.glob('../assets/relief/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
const imgs: Record<string, HTMLImageElement> = {}
export const loadReliefs = () => Promise.all(Object.entries(RELIEFS).map(([k, url]) => new Promise<void>((res) => { const i = new Image(); i.onload = () => res(); i.onerror = () => res(); i.src = url; imgs[k.split('/').pop()!.replace('.png', '')] = i })))
import { plasterTile, PLASTER_TILE } from './plaster'

/* One plaster wall drawn by a single shader over the whole screen. Its bas-reliefs (carved
   from Audubon and Redouté plates) live in a baked height texture laid over the page; the
   pointer leaves a fading trail that brings them out of the plaster, and ink floods it at the end. */

/** ?capture: the page is stepped frame by frame by a recorder (see test/rec.mjs) */
const REDUCED = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
export const CAPTURE = typeof location !== 'undefined' && location.search.includes('capture')
export const stepWorld = (seconds: number) => advance(seconds)

/** 0..1, how far the menu is open; the App eases it */
export const menuAmt = { current: 0 }

export const pointer = { x: -1, y: -1, px: -1, py: -1, active: 0 } // screen pixels

/** Stop drawing the wall while something covers the whole screen (the open menu). */
export const wall = { pause: (_on: boolean) => {} }
function FrameCtl() {
  const setFrameloop = useThree((s) => s.setFrameloop)
  useEffect(() => { wall.pause = (on: boolean) => { if (!CAPTURE) setFrameloop(on ? 'never' : 'always') }; return () => { wall.pause = () => {} } }, [setFrameloop])
  return null
}

function readLayout() {
  const s = window.scrollY
  const rect = (el: HTMLElement) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top + s, w: r.width, h: r.height } }
  const zones: Zone[] = [...document.querySelectorAll<HTMLElement>('[data-roots]')].map((el) => ({
    ...rect(el), show: Number(el.dataset.show ?? 0), density: Number(el.dataset.density ?? 1), from: el.dataset.roots || 'top',
  }))
  const carves: Carve[] = [...document.querySelectorAll<HTMLElement>('[data-carve]')].map((el) => ({
    ...rect(el), text: el.dataset.carve!, scale: Number(el.dataset.scale ?? 0.6), group: el.dataset.group, font: el.dataset.font ?? `300 {s} 'Noto Serif Display Variable', Georgia, serif`,
  }))
  const casts: CastImg[] = [...document.querySelectorAll<HTMLElement>('[data-cast]')].filter((el) => imgs[el.dataset.cast!]?.width).map((el) => ({
    ...rect(el), img: imgs[el.dataset.cast!], show: Number(el.dataset.show ?? 0), flip: el.dataset.flip === '1',
  }))
  const drop = document.querySelector<HTMLElement>('[data-ink]')
  const d = drop ? rect(drop) : { x: 0, y: 0, w: 0, h: 0 }
  return { zones, carves, casts, docW: document.documentElement.clientWidth, docH: document.documentElement.scrollHeight, drop: [d.x + d.w / 2, d.y + d.h / 2] as [number, number] }
}

const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`

const TRAIL = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uPrev; uniform vec2 uRes; uniform vec2 uA; uniform vec2 uB; uniform float uR; uniform float uPow; uniform float uShift; uniform float uDecay;
float seg(vec2 p, vec2 a, vec2 b){ vec2 pa = p-a, ba = b-a; float h = clamp(dot(pa,ba)/max(dot(ba,ba),1e-4), 0., 1.); return length(pa - ba*h); }
void main(){
  vec2 uv = vUv + vec2(0., uShift);            // keep the trail stuck to the wall as the page scrolls
  float prev = (uv.y < 0. || uv.y > 1.) ? 0. : texture2D(uPrev, uv).r;
  // a touch of blur so the trail spreads like something soaking into plaster
  vec2 px = 1.5 / uRes;
  float blur = (texture2D(uPrev, uv+vec2(px.x,0.)).r + texture2D(uPrev, uv-vec2(px.x,0.)).r + texture2D(uPrev, uv+vec2(0.,px.y)).r + texture2D(uPrev, uv-vec2(0.,px.y)).r) * .25;
  prev = mix(prev, blur, .35) * uDecay;
  vec2 p = vUv * uRes;
  float d = seg(p, uA, uB);
  float brush = exp(-d*d / (uR*uR)) * uPow;
  gl_FragColor = vec4(min(1., prev + brush), 0., 0., 1.);
}`

const WALL = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uH; uniform sampler2D uTrail; uniform sampler2D uP;
uniform vec2 uRes; uniform float uScroll; uniform vec2 uDoc; uniform float uS; uniform float uTime;
uniform vec2 uInkC; uniform float uInkR; uniform float uWords; uniform float uDpr; uniform float uAll; uniform float uGrow; uniform float uMenu;

float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float a = .5, s = 0.; for(int i=0;i<5;i++){ s += a*vn(p); p *= 2.02; a *= .5; } return s; }

// how much of the relief shows here: the pointer's trail, or a patch that is always out.
// Worked out once per pixel (it changes slowly), not for every height sample.
float revealAt(vec2 pg, vec2 scr){
  float trail = texture2D(uTrail, vec2(scr.x, uRes.y - scr.y) / uRes).r;
  float jag = texture2D(uP, pg / 700.).r - .5;
  float show = texture2D(uH, pg / uDoc).b;
  if (pg.y < uRes.y * 1.05) show *= smoothstep(0., .18, pg.x / uRes.x - (1. - uGrow * 1.25) + jag * .25);
  else show *= smoothstep(1.08, .62, scr.y / uRes.y + jag * .3);
  return max(smoothstep(0., 1., max(trail, show)), uAll);
}
float REV; float RISE;
// page pixel -> height in page pixels
float height(vec2 pg){
  vec4 t = texture2D(uH, pg / uDoc);
  // the reliefs: a faint ghost of each is always in the plaster, the pointer brings it out
  float relief = t.a * 26. * max(REV, .07) + t.r * 6.5 * REV;
  float words = t.g * 7. * RISE * uWords;
  float grit = (texture2D(uP, pg / ${PLASTER_TILE}.).r - .5) * 1.5;
  return relief + words + grit;
}

void main(){
  vec2 scr = vec2(vUv.x, 1. - vUv.y) * uRes;           // screen px, y down
  vec2 pg = vec2(scr.x, scr.y + uScroll - uMenu * 70.);   // page px (the wall slides a little when the menu opens)
  REV = revealAt(pg, scr);
  RISE = smoothstep(.98, .5, scr.y / uRes.y);
  float e = 1.2;
  float hc = height(pg);
  float hx = height(pg + vec2(e, 0.)) - height(pg - vec2(e, 0.));
  float hy = height(pg + vec2(0., e)) - height(pg - vec2(0., e));
  vec3 n = normalize(vec3(-hx / (2.*e), hy / (2.*e), 1.));   // y flipped: screen y runs down
  vec3 L = normalize(vec3(-.55, .62, .56));                  // soft light from the upper left
  float flatL = dot(vec3(0., 0., 1.), L);
  float diff = dot(n, L) - flatL;

  // soft shadow: walk toward the light and see if the relief rises above the ray
  vec2 dir = normalize(vec2(L.x, -L.y));   // toward the light, in page pixels (y down)
  float occ = 0.;
  for (int i = 1; i <= 4; i++) {
    float s = float(i) * 4.2;
    float hh = height(pg + dir * s);
    occ = max(occ, (hh - hc - s * .67) / 6.);
  }
  float shadow = 1. - clamp(occ, 0., 1.) * .2;

  // plaster albedo: cool grey with faint clouding and hairline veins
  float alb = texture2D(uP, pg / ${(PLASTER_TILE * 2.3).toFixed(1)}).g - .5;
  vec3 base = vec3(.872, .871, .866) + alb * .07;

  // ink: a drop that spreads into the wall at the end of the page
  vec2 dv = pg - uInkC; float r = length(dv);
  float edge = 0.;
  if (uInkR > .5 && r < uInkR * 1.6 + 160.) {
    vec2 dirv = dv / max(r, 1.);
    edge = uInkR * (1. + .42*(fbm(dirv * 2.2 + uInkR * .0009) - .5)) + 34.*(fbm(dv*.022) - .5) + 10.*(vn(dv*.09) - .5);
  }
  else edge = uInkR;
  float ink = uInkR > .5 ? 1. - smoothstep(edge - 1.5, edge + 1.5, r) : 0.;
  float rr = r - uInkR;
  // specks thrown ahead of the spreading edge
  if (uInkR > .5 && rr > 0. && rr < 220.) ink = max(ink, smoothstep(.83, .86, vn(pg * .045)) * smoothstep(200., 30., rr) * step(.55, vn(pg*.011)));
  float ring = uInkR > .5 ? .05 * sin(rr*.14 - uTime*2.) * exp(-max(rr,0.)*.012) * step(0., rr) : 0.;
  base = mix(base * (1. - ring), vec3(.045), ink);

  vec3 col = base * (1. + diff * 1.05) * shadow;
  // glossy ink: a soft highlight on its relief
  vec3 H = normalize(L + vec3(0., 0., 1.));
  col += ink * pow(max(dot(n, H), 0.), 60.) * .35;
  // grain
  col += (h2(scr * uDpr + fract(uTime) * 61.) - .5) * .012;
  col *= 1. - uMenu * .1;
  gl_FragColor = vec4(col, 1.);
}`

function Wall({ layout, ink, grow, words }: { layout: ReturnType<typeof readLayout>; ink: React.RefObject<number>; grow: React.RefObject<number>; words: number }) {
  const { gl, size, viewport } = useThree()
  const baked = useMemo(() => bakeWall(layout.docW, layout.docH, layout.zones, layout.carves, layout.casts), [layout])
  const trailRes = useMemo(() => [Math.round(size.width / 2), Math.round(size.height / 2)] as const, [size])
  const targets = useMemo(() => {
    const mk = () => new THREE.WebGLRenderTarget(trailRes[0], trailRes[1], { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false })
    return [mk(), mk()]
  }, [trailRes])
  useEffect(() => () => targets.forEach((t) => t.dispose()), [targets])
  const trail = useMemo(() => {
    const m = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: TRAIL,
      uniforms: { uPrev: { value: null }, uRes: { value: new THREE.Vector2(...trailRes) }, uA: { value: new THREE.Vector2(-999, -999) }, uB: { value: new THREE.Vector2(-999, -999) }, uR: { value: 40 }, uPow: { value: 0 }, uShift: { value: 0 }, uDecay: { value: 0.985 } },
    })
    const scene = new THREE.Scene()
    scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m))
    return { m, scene, cam: new THREE.Camera() }
  }, [trailRes])
  const plaster = useMemo(() => plasterTile(), [])
  const wall = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: VERT, fragmentShader: WALL, depthTest: false,
        uniforms: {
          uP: { value: plaster }, uH: { value: baked.tex }, uTrail: { value: targets[0].texture }, uRes: { value: new THREE.Vector2() }, uScroll: { value: 0 },
          uDoc: { value: new THREE.Vector2(layout.docW, layout.docH) }, uS: { value: baked.S }, uTime: { value: 0 },
          uInkC: { value: new THREE.Vector2(...layout.drop) }, uInkR: { value: 0 }, uWords: { value: words }, uDpr: { value: 1 }, uGrow: { value: 0 }, uMenu: { value: 0 }, uAll: { value: location.search.includes('all') ? 1 : 0 },
        },
      }),
    [baked, targets, layout, words, plaster],
  )
  const state = useRef({ i: 0, lastScroll: window.scrollY, ax: -999, ay: -999 })
  useFrame((st, dt) => {
    const s = state.current
    const sc = window.scrollY
    const shift = (sc - s.lastScroll) / window.innerHeight
    s.lastScroll = sc
    // trail pass (half resolution, y up in texture space)
    const k = 0.5
    const bx = pointer.x * k, by = (window.innerHeight - pointer.y) * k
    const speed = Math.hypot(pointer.x - pointer.px, pointer.y - pointer.py)
    const ax = s.ax < -900 ? bx : s.ax, ay = s.ay < -900 ? by : s.ay
    trail.m.uniforms.uPrev.value = targets[s.i].texture
    trail.m.uniforms.uA.value.set(ax, ay)
    trail.m.uniforms.uB.value.set(bx, by)
    trail.m.uniforms.uR.value = Math.min(window.innerWidth, 1400) * 0.07 * 0.5
    trail.m.uniforms.uPow.value = pointer.x < 0 || REDUCED ? 0 : Math.min(0.6, 0.06 + speed * 0.02) * Math.min(2, dt * 60)
    trail.m.uniforms.uShift.value = -shift
    trail.m.uniforms.uDecay.value = Math.pow(0.992, dt * 60)
    s.ax = bx; s.ay = by
    pointer.px = pointer.x; pointer.py = pointer.y
    gl.setRenderTarget(targets[1 - s.i])
    gl.render(trail.scene, trail.cam)
    gl.setRenderTarget(null)
    s.i = 1 - s.i
    const u = wall.uniforms
    u.uTrail.value = targets[s.i].texture
    u.uRes.value.set(window.innerWidth, window.innerHeight)
    u.uScroll.value = sc
    u.uTime.value = st.clock.elapsedTime
    u.uInkR.value = ink.current ?? 0
    u.uGrow.value = grow.current ?? 1
    u.uMenu.value = menuAmt.current
    u.uDpr.value = viewport.dpr
  })
  return (
    <mesh frustumCulled={false} material={wall}>
      <planeGeometry args={[2, 2]} />
    </mesh>
  )
}

export default function World({ ink, grow, onReady }: { ink: React.RefObject<number>; grow: React.RefObject<number>; onReady: () => void }) {
  const [layout, setLayout] = useState<ReturnType<typeof readLayout> | null>(null)
  const maxDpr = 1.25
  const [dpr, setDpr] = useState(maxDpr)
  useEffect(() => {
    let t = 0
    const measure = () => setLayout(readLayout())
    Promise.all([document.fonts.load(`300 100px 'Noto Serif Display Variable'`), document.fonts.ready, loadReliefs()]).finally(() => requestAnimationFrame(measure))
    const re = () => { clearTimeout(t); t = window.setTimeout(measure, 250) }
    let lastW = window.innerWidth
    const ro = new ResizeObserver(() => { if (window.innerWidth !== lastW || document.documentElement.scrollHeight !== (layout?.docH ?? 0)) { lastW = window.innerWidth; re() } })
    ro.observe(document.body)
    const mv = (e: PointerEvent) => { pointer.x = e.clientX; pointer.y = e.clientY; if (pointer.px < 0) { pointer.px = e.clientX; pointer.py = e.clientY } }
    const tm = (e: TouchEvent) => { const t = e.touches[0]; if (t) { pointer.x = t.clientX; pointer.y = t.clientY } }
    const out = () => { pointer.x = -1; pointer.y = -1; pointer.px = -1 }
    window.addEventListener('pointermove', mv)
    window.addEventListener('pointerdown', mv)
    window.addEventListener('touchmove', tm, { passive: true })
    document.documentElement.addEventListener('pointerleave', out)
    return () => { ro.disconnect(); window.removeEventListener('pointermove', mv); window.removeEventListener('pointerdown', mv); window.removeEventListener('touchmove', tm); document.documentElement.removeEventListener('pointerleave', out) }
  }, [])
  return (
    <div className="world" aria-hidden="true">
      <Canvas
        frameloop={CAPTURE ? 'never' : 'always'}
        dpr={CAPTURE ? 1 : dpr}
        orthographic
        gl={{ antialias: false, alpha: false, powerPreference: 'high-performance' }}
        onCreated={({ gl }) => gl.setClearColor('#dededb')}
      >
        {!CAPTURE && <PerformanceMonitor onDecline={() => setDpr(1)} onIncline={() => setDpr(maxDpr)} />}
        {layout && <Wall layout={layout} ink={ink} grow={grow} words={1} />}
        {layout && <Ready onReady={onReady} />}
        <FrameCtl />
      </Canvas>
    </div>
  )
}

function Ready({ onReady }: { onReady: () => void }) {
  const done = useRef(false)
  useFrame(() => {
    if (!done.current) { done.current = true; requestAnimationFrame(onReady) }
  })
  return null
}
