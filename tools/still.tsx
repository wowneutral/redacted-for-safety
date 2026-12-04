// Renders the statue alone on a transparent ground for design mockups. ?a=<deg>&m=gold|ink|porcelain&e=<elev>
import { createRoot } from 'react-dom/client'
import { Canvas } from '@react-three/fiber'
import { useGLTF, Bounds } from '@react-three/drei'
import { Suspense, useMemo } from 'react'
import * as THREE from 'three'
import plato from '../src/assets/plato.glb?url'
import gutenberg from '../src/assets/gutenberg.glb?url'
import horse from '../src/assets/horse.glb?url'
const FILES: Record<string, string> = { plato, gutenberg, horse }
const q = new URLSearchParams(location.search)
const A = (+(q.get('a') ?? 30) * Math.PI) / 180, M = q.get('m') ?? 'gold', E = +(q.get('e') ?? 0.15)
function Horse() {
  const { scene } = useGLTF(FILES[q.get('f') ?? 'plato'])
  const s = useMemo(() => { const c = scene.clone(true); c.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return
    const mat = (m.material as THREE.MeshStandardMaterial).clone()
    if (M === 'gold') { mat.map = null; mat.color = new THREE.Color('#d6a83e'); mat.metalness = 1; mat.metalnessMap = null; mat.roughness = 0.24 }
    if (M === 'ink') { mat.map = null; mat.color = new THREE.Color('#111'); mat.metalness = 0.2; mat.metalnessMap = null; mat.roughness = 0.18 }
    m.material = mat }); return c }, [scene])
  return <group rotation-y={A}><primitive object={s} /></group>
}
function Light() { return <><hemisphereLight args={['#fff', '#999', 1.4]} /><directionalLight position={[-2, 3, 4]} intensity={2} /></> }
createRoot(document.getElementById('r')!).render(
  <Canvas gl={{ alpha: true, preserveDrawingBuffer: true, toneMapping: THREE.ACESFilmicToneMapping }} orthographic camera={{ position: [0, E, 5], zoom: 100, near: 0.01, far: 50 }}>
    <Suspense fallback={null}><Light /><Bounds fit clip margin={1.0}><Horse /></Bounds></Suspense>
  </Canvas>)
