// The RFS reel: plaster casts in a hazy room, a raking window light, ink across Plato's eyes.
// Rendered frame by frame: window.__render(seconds) draws exactly that moment.
import '@fontsource-variable/noto-serif-display/wght.css'
import '@fontsource-variable/inter-tight/wght.css'
import { createRoot } from 'react-dom/client'
import { Canvas, useThree } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { Suspense, useEffect, useMemo, useState } from 'react'
import * as THREE from 'three'
import { plasterTile } from '../src/scene/plaster'

const lerp = THREE.MathUtils.lerp, clamp = THREE.MathUtils.clamp
const sm = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
export const DURATION = 24

function heightToNormal(src: THREE.DataTexture, k = 2.4) {
  const n = src.image.width, d = src.image.data as Uint8Array, out = new Uint8Array(n * n * 4)
  const h = (i: number, j: number) => d[(((j + n) % n) * n + ((i + n) % n)) * 4] / 255
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const dx = (h(i + 1, j) - h(i - 1, j)) * k, dy = (h(i, j + 1) - h(i, j - 1)) * k, l = Math.hypot(dx, dy, 1), o = (j * n + i) * 4
    out[o] = (-dx / l * 0.5 + 0.5) * 255; out[o + 1] = (-dy / l * 0.5 + 0.5) * 255; out[o + 2] = (1 / l) * 255; out[o + 3] = 255
  }
  const t = new THREE.DataTexture(out, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true
  return t
}

const plaster = plasterTile()
const plasterN = heightToNormal(plaster)
const wallMat = (color: string, rep: number, rough = 0.95) => {
  const t = plasterN.clone(); t.repeat.set(rep, rep); t.needsUpdate = true
  return new THREE.MeshStandardMaterial({ color, roughness: rough, normalMap: t, normalScale: new THREE.Vector2(0.6, 0.6) })
}

// uniforms the timeline drives
const U = { ink: { value: 0 } }

function Cast({ file, pos, rot = 0, h, redact }: { file: string; pos: [number, number, number]; rot?: number; h: number; redact?: [number, number, number] }) {
  const { scene } = useGLTF('/tools/relief-src/' + file)
  const inv = useMemo(() => new THREE.Matrix4(), [])
  const obj = useMemo(() => {
    const s = scene.clone(true)
    const box = new THREE.Box3().setFromObject(s), sz = box.getSize(new THREE.Vector3())
    const k = h / sz.y
    s.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return
      m.castShadow = m.receiveShadow = true
      const mat = new THREE.MeshStandardMaterial({ color: '#e9e8e3', roughness: 0.88, normalMap: (m.material as THREE.MeshStandardMaterial).normalMap, aoMap: (m.material as THREE.MeshStandardMaterial).aoMap })
      if (redact) {
        const [ey, ew, eh] = redact
        mat.onBeforeCompile = (sh) => {
          sh.uniforms.uInk = U.ink
          sh.uniforms.uInv = { value: inv }
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vL; uniform mat4 uInv;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = (uInv * modelMatrix * vec4(transformed, 1.0)).xyz;')
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vL; uniform float uInk;
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }`)
            .replace('#include <color_fragment>', `#include <color_fragment>
float n1 = vn(vL.xy*160.)*.6 + vn(vL.xy*60.)*.4;
float top = ${ey.toFixed(4)} + ${(eh / 2).toFixed(4)} + (n1-.5)*${(eh * .3).toFixed(4)};
float bot = ${ey.toFixed(4)} - ${(eh / 2).toFixed(4)} + (vn(vL.xy*90.+3.)-.5)*${(eh * .3).toFixed(4)};
float right = -${(ew / 2).toFixed(4)} + uInk * ${ew.toFixed(4)} + (vn(vL.yz*120.)-.5)*${(eh * .4).toFixed(4)};
float inkE = step(bot, vL.y) * step(vL.y, top) * step(-${(ew / 2).toFixed(4)}, vL.x) * step(vL.x, right) * step(0.0, vL.z);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.02), inkE);`)
            .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .28, inkE);')
        }
      }
      m.material = mat
    })
    const g = new THREE.Group(); s.scale.setScalar(k); s.position.y = -box.min.y * k; g.add(s); g.position.set(...pos); g.rotation.y = rot
    g.updateMatrixWorld(true); inv.copy(s.matrixWorld).invert()
    return g
  }, [scene])
  return <primitive object={obj} />
}

// soft shafts of window light: additive planes with a vertical gradient, fading with distance
function Shafts() {
  const mat = useMemo(() => {
    const c = document.createElement('canvas'); c.width = 64; c.height = 256
    const g = c.getContext('2d')!; const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = gr; g.fillRect(0, 0, 64, 256)
    const gx = g.createLinearGradient(0, 0, 64, 0); gx.addColorStop(0, 'rgba(0,0,0,1)'); gx.addColorStop(.5, 'rgba(0,0,0,0)'); gx.addColorStop(1, 'rgba(0,0,0,1)')
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = gx; g.fillRect(0, 0, 64, 256)
    const t = new THREE.CanvasTexture(c)
    return new THREE.MeshBasicMaterial({ map: t, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.3, color: '#dbe6ff', side: THREE.DoubleSide })
  }, [])
  return (
    <group position={[-3.2, 2.6, -2.2]} rotation={[0, 0.5, -0.62]}>
      {[0, 0.55, 1.1, 1.65].map((x, i) => <mesh key={i} material={mat} position={[x, -2.6, 0.2 * i]}><planeGeometry args={[0.7 + (i % 2) * 0.3, 6]} /></mesh>)}
    </group>
  )
}

function Dust() {
  const geo = useMemo(() => {
    const n = 900, p = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) { p[i * 3] = (Math.random() - 0.5) * 7; p[i * 3 + 1] = Math.random() * 3.6; p[i * 3 + 2] = (Math.random() - 0.5) * 5 }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); return g
  }, [])
  return <points geometry={geo}><pointsMaterial size={0.012} color="#e8eefc" transparent opacity={0.5} depthWrite={false} blending={THREE.AdditiveBlending} /></points>
}

type Shot = { t0: number; t1: number; from: number[]; to: number[]; look0: number[]; look1: number[]; fov: number }
const SHOTS: Shot[] = [
  { t0: 0, t1: 5.2, from: [1.3, 1.62, 3.4], to: [0.75, 1.55, 2.1], look0: [0, 1.42, 0], look1: [0, 1.5, 0], fov: 30 },          // push in on Plato
  { t0: 5.2, t1: 9.8, from: [0.32, 1.62, 1.3], to: [0.16, 1.62, 1.08], look0: [0, 1.6, 0], look1: [0, 1.61, 0], fov: 26 },     // his eyes, the ink
  { t0: 9.8, t1: 14.4, from: [-2.6, 1.0, 1.6], to: [-1.2, 1.05, 1.9], look0: [-1.8, 0.75, -0.6], look1: [-1.9, 0.8, -0.6], fov: 32 }, // Penelope, thinking
  { t0: 14.4, t1: 19.4, from: [3.4, 3.0, 5.4], to: [2.2, 1.8, 4.6], look0: [-0.4, 0.9, -0.8], look1: [-0.4, 1.0, -0.8], fov: 36 },    // the room
  { t0: 19.4, t1: 24, from: [0.9, 1.7, 2.6], to: [0.6, 1.62, 1.8], look0: [0, 1.5, 0], look1: [0, 1.52, 0], fov: 30 },            // back to Plato as the ink comes
]
const shotAt = (t: number) => SHOTS.find((s) => t < s.t1) ?? SHOTS[SHOTS.length - 1]

function Rig({ t }: { t: number }) {
  const { camera } = useThree()
  const s = shotAt(t), u = ease(clamp((t - s.t0) / (s.t1 - s.t0), 0, 1))
  const drift = [Math.sin(t * 0.7) * 0.012, Math.sin(t * 0.53 + 1) * 0.01, 0]
  camera.position.set(lerp(s.from[0], s.to[0], u) + drift[0], lerp(s.from[1], s.to[1], u) + drift[1], lerp(s.from[2], s.to[2], u))
  ;(camera as THREE.PerspectiveCamera).fov = s.fov; (camera as THREE.PerspectiveCamera).updateProjectionMatrix()
  camera.lookAt(lerp(s.look0[0], s.look1[0], u), lerp(s.look0[1], s.look1[1], u), lerp(s.look0[2], s.look1[2], u))
  U.ink.value = sm(6.0, 7.6, t)
  return null
}

function Room() {
  const glow = useMemo(() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!; const r = g.createRadialGradient(64, 64, 10, 64, 64, 64); r.addColorStop(0, 'rgba(220,230,250,.6)'); r.addColorStop(1, 'rgba(220,230,250,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c) }, [])
  const floor = useMemo(() => wallMat('#3b3c40', 4, 0.55), [])
  const wall = useMemo(() => wallMat('#8d8f93', 3), [])
  return (
    <>
      <mesh rotation-x={-Math.PI / 2} receiveShadow material={floor}><planeGeometry args={[20, 20]} /></mesh>
      <mesh position={[0, 3, -3.2]} receiveShadow material={wall}><planeGeometry args={[20, 8]} /></mesh>
      <mesh position={[-4.4, 3, 0]} rotation-y={Math.PI / 2} receiveShadow material={wall}><planeGeometry args={[20, 8]} /></mesh>
      {/* the window: a bright opening the light comes through */}
      <mesh position={[-4.38, 2.4, -0.6]} rotation-y={Math.PI / 2}><planeGeometry args={[2.2, 3.2]} /><meshBasicMaterial color="#c9d4e6" /></mesh>
      <mesh position={[-4.3, 2.4, -0.6]} rotation-y={Math.PI / 2}><planeGeometry args={[4.4, 5.6]} /><meshBasicMaterial map={glow} transparent blending={THREE.AdditiveBlending} depthWrite={false} opacity={0.5} /></mesh>
      <mesh position={[-4.37, 2.4, -0.6]} rotation-y={Math.PI / 2}><planeGeometry args={[0.14, 3.2]} /><meshBasicMaterial color="#25262a" /></mesh>
      <mesh position={[-4.37, 2.5, -0.6]} rotation-y={Math.PI / 2}><planeGeometry args={[2.2, 0.14]} /><meshBasicMaterial color="#25262a" /></mesh>
    </>
  )
}

function Scene({ t }: { t: number }) {
  return (
    <>
      <fogExp2 attach="fog" args={['#2a2e35', 0.1]} />
      <color attach="background" args={['#1d2025']} />
      <hemisphereLight args={['#aeb9cc', '#1a1b1e', 0.35]} />
      <directionalLight position={[-6, 4.5, -0.5]} intensity={4.2} color="#eef2fb" castShadow shadow-mapSize={[1024, 1024]} shadow-radius={3} shadow-bias={-0.0005} shadow-normalBias={0.02}
        shadow-camera-left={-5} shadow-camera-right={5} shadow-camera-top={5} shadow-camera-bottom={-5} />
      <pointLight position={[2.5, 2.2, 2.5]} intensity={3} distance={8} color="#ffe6cc" />
      <Rig t={t} />
      <Room />
      <Shafts />
      <Dust />
      <Cast file="column03.glb" pos={[0, 0, 0]} h={1.02} />
      <Cast file="plato.glb" pos={[0, 1.0, 0]} h={0.78} rot={0.35} redact={[0.549, 0.25, 0.066]} />
      <Cast file="penelope.glb" pos={[-1.85, 0, -0.7]} h={1.55} rot={0.6} />
      <Cast file="athena.glb" pos={[1.9, 0, -1.9]} h={1.9} rot={-0.4} />
      <Cast file="column03.glb" pos={[-0.3, 0, -2.4]} h={1.0} />
      <Cast file="epicmetro.glb" pos={[-0.3, 0.98, -2.4]} h={0.62} rot={1.2} />
      <Cast file="hermes.glb" pos={[3.3, 0, 0.6]} h={1.7} rot={-1.0} />
    </>
  )
}

const CAPS: [number, number, string, string][] = [
  [1.6, 4.6, 'Redacted for Safety', 'A student-run group'],
  [6.8, 9.4, 'Coaching and file cutting.', ''],
  [10.6, 14.0, 'By debaters from small schools, for small schools.', ''],
  [15.4, 19.0, 'Five bids this season.', 'More on the way'],
]

function App() {
  const [t, setT] = useState(0)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    ;(window as unknown as { __render: (s: number) => Promise<void> }).__render = (s) => new Promise((res) => { setT(s); requestAnimationFrame(() => requestAnimationFrame(() => res())) })
  }, [])
  // dips to black between shots, ink takes the last seconds
  const dip = Math.max(...SHOTS.slice(1).map((s) => 1 - Math.min(1, Math.abs(t - s.t0) / 0.3)), 1 - sm(0, 1.2, t))
  const inkP = sm(20.4, 22.4, t)
  const cap = CAPS.find(([a, b]) => t > a - 0.6 && t < b + 0.8)
  const capO = cap ? sm(cap[0] - 0.6, cap[0] + 0.4, t) * (1 - sm(cap[1], cap[1] + 0.8, t)) : 0
  const markO = sm(22.2, 23.0, t) * (1 - sm(23.5, 24, t))
  return (
    <>
      <div id="r" style={{ position: 'absolute', inset: 0 }}>
        <Canvas shadows dpr={1} gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.3, preserveDrawingBuffer: true }} camera={{ fov: 30, near: 0.05, far: 60 }}>
          <Suspense fallback={null}><Scene t={t} /><Flag onReady={() => setReady(true)} /></Suspense>
        </Canvas>
      </div>
      <div className="ov vig" />
      <div className="ov grain" />
      {/* the ink that ends the film: a drop that spreads to fill the frame */}
      <svg className="ov" viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice" style={{ opacity: inkP > 0 ? 1 : 0 }}>
        <defs><filter id="e"><feTurbulence type="fractalNoise" baseFrequency=".06" numOctaves="3" seed="3" /><feDisplacementMap in="SourceGraphic" scale="9" /></filter></defs>
        <circle cx="86" cy="46" r={inkP * 120} fill="#060606" filter="url(#e)" />
      </svg>
      <div className="ov fade" style={{ opacity: dip }} />
      {cap && <div className="cap" style={{ opacity: capO, filter: `blur(${(1 - capO) * 6}px)` }}>{cap[3] && <small>{cap[3]}</small>}{cap[2]}</div>}
      <div className="mark" style={{ opacity: markO }}>R<i />S</div>
      <div className="mark-sub" style={{ opacity: markO * 0.9 }}>Redacted for Safety</div>
      {ready && <span id="ready" />}
    </>
  )
}
function Flag({ onReady }: { onReady: () => void }) { useEffect(() => { onReady() }, []); return null }
createRoot(document.getElementById('r')!.parentElement!).render(<App />)
