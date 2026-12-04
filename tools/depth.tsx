// Renders a scan as a bas-relief height map: nearer = brighter, orthographic, black ground.
// ?f=<file in /relief/>&a=<yaw deg>&p=<pitch deg>
import { createRoot } from 'react-dom/client'
import { Canvas, useThree } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { Suspense, useLayoutEffect, useMemo } from 'react'
import * as THREE from 'three'
const q = new URLSearchParams(location.search)
const url = '/tools/relief-src/' + q.get('f')
const yaw = (+(q.get('a') ?? 0) * Math.PI) / 180, pitch = (+(q.get('p') ?? 0) * Math.PI) / 180
const mat = new THREE.ShaderMaterial({
  uniforms: { uNear: { value: 0 }, uFar: { value: 1 } },
  vertexShader: `varying float vZ; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.); vZ = -mv.z; gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `varying float vZ; uniform float uNear, uFar; void main(){ float d = clamp((uFar - vZ)/(uFar-uNear), 0., 1.); gl_FragColor = vec4(vec3(pow(d, .75)), 1.); }`,
})
function Model() {
  const { scene } = useGLTF(url)
  const { camera, size } = useThree()
  const obj = useMemo(() => { const s = scene.clone(true); s.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; m.material = q.get('mode') === 'normal' ? new THREE.MeshNormalMaterial({ normalMap: (m.material as THREE.MeshStandardMaterial).normalMap }) : mat }); const g = new THREE.Group(); g.add(s); g.rotation.set(pitch, yaw, 0); return g }, [scene])
  useLayoutEffect(() => {
    obj.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(obj), c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3())
    const cam = camera as THREE.OrthographicCamera
    const aspect = size.width / size.height
    const half = Math.max(sz.y / 2, sz.x / 2 / aspect) * 1.04
    cam.left = -half * aspect; cam.right = half * aspect; cam.top = half; cam.bottom = -half
    cam.position.set(c.x, c.y, c.z + 50); cam.lookAt(c); cam.near = 0.01; cam.far = 200; cam.updateProjectionMatrix()
    mat.uniforms.uNear.value = 50 - sz.z / 2; mat.uniforms.uFar.value = 50 + sz.z / 2
    ;(window as any).__done = true
  }, [obj, camera, size])
  return <primitive object={obj} />
}
createRoot(document.getElementById('r')!).render(
  <Canvas orthographic gl={{ preserveDrawingBuffer: true, antialias: true }} dpr={1} onCreated={({ gl }) => gl.setClearColor('#000')}>
    <Suspense fallback={null}><Model /></Suspense>
  </Canvas>)
