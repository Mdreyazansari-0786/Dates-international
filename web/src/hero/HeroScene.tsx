import { useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

export type Figure = 'men' | 'women' | 'kids';

interface Props {
  active: Figure | null;
  onHover: (f: Figure | null) => void;
  onSelect: (f: Figure) => void;
}

/**
 * Lightweight procedural scene: three dress-form mannequins styled for Men, Women and Kids.
 * ~3k triangles total, no external models or HDR downloads, so it loads instantly.
 */
export default function HeroScene(props: Props) {
  return (
    <Canvas
      shadows="percentage"
      dpr={[1, 1.75]}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      camera={{ position: [0, 1.6, 11], fov: 30, near: 0.1, far: 60 }}
      onCreated={({ gl }) => { gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.05; }}
      style={{ position: 'absolute', inset: 0 }}
    >
      <fog attach="fog" args={['#0b0b0b', 9, 22]} />
      <Lights />
      <Rig />
      <Turntable {...props} />
      <mesh rotation-x={-Math.PI / 2} receiveShadow position-y={0}>
        <circleGeometry args={[14, 64]} />
        <meshStandardMaterial color="#141414" roughness={0.55} metalness={0.2} />
      </mesh>
    </Canvas>
  );
}

function Lights() {
  return (
    <>
      <ambientLight intensity={0.35} />
      <hemisphereLight args={['#f4efe6', '#1a1a1a', 0.45]} />
      <spotLight position={[3.5, 7, 5]} angle={0.5} penumbra={0.8} intensity={120} castShadow shadow-mapSize={[1024, 1024]} shadow-bias={-0.0004} color="#fff6e8" />
      <directionalLight position={[-6, 3, -4]} intensity={1.6} color="#c9b48a" />
      <directionalLight position={[6, 2.5, -5]} intensity={1.1} color="#e5e4e2" />
    </>
  );
}

/** Intro dolly, pointer parallax and scroll-driven camera lift. */
function Rig() {
  const { camera, pointer } = useThree();
  const start = useRef(performance.now());
  useFrame((_, dt) => {
    const t = Math.min(1, (performance.now() - start.current) / 2600);
    const ease = 1 - Math.pow(1 - t, 3);
    const scroll = Math.min(1, window.scrollY / window.innerHeight);
    const targetZ = THREE.MathUtils.lerp(11, 6.4, ease) + scroll * 2.2;
    const targetY = 1.45 + scroll * 1.1;
    const targetX = pointer.x * 0.55;
    const k = 1 - Math.pow(0.001, dt);
    camera.position.x += (targetX - camera.position.x) * k;
    camera.position.y += (targetY + pointer.y * 0.18 - camera.position.y) * k;
    camera.position.z += (targetZ - camera.position.z) * k;
    camera.lookAt(0, 1.05 - scroll * 0.2, 0);
  });
  return null;
}

const FIGURES: { id: Figure; x: number; z: number; scale: number; outfit: Outfit }[] = [
  { id: 'men', x: -1.35, z: 0.1, scale: 1.0, outfit: 'tailored' },
  { id: 'women', x: 0, z: -0.35, scale: 0.97, outfit: 'dress' },
  { id: 'kids', x: 1.3, z: 0.25, scale: 0.66, outfit: 'hoodie' },
];

function Turntable({ active, onHover, onSelect }: Props) {
  const group = useRef<THREE.Group>(null);
  useFrame((state) => {
    if (!group.current) return;
    const scroll = Math.min(1, window.scrollY / window.innerHeight);
    group.current.rotation.y = Math.sin(state.clock.elapsedTime * 0.18) * 0.22 + scroll * 0.6;
  });
  return (
    <group ref={group}>
      {FIGURES.map((f) => (
        <Mannequin key={f.id} {...f} active={active === f.id} dimmed={active != null && active !== f.id}
          onOver={() => onHover(f.id)} onOut={() => onHover(null)} onClick={() => onSelect(f.id)} />
      ))}
    </group>
  );
}

type Outfit = 'tailored' | 'dress' | 'hoodie';

const lathe = (pts: [number, number][], seg = 40) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);

function Mannequin({ x, z, scale, outfit, active, dimmed, onOver, onOut, onClick }: {
  x: number; z: number; scale: number; outfit: Outfit; active: boolean; dimmed: boolean; onOver: () => void; onOut: () => void; onClick: () => void;
}) {
  const root = useRef<THREE.Group>(null);
  const ring = useRef<THREE.MeshStandardMaterial>(null);
  const phase = useMemo(() => Math.random() * Math.PI * 2, []);

  const geo = useMemo(() => ({
    torso: lathe([[0.001, 0.86], [0.15, 0.88], [0.17, 0.96], [0.15, 1.08], [0.135, 1.16], [0.16, 1.28], [0.19, 1.38], [0.2, 1.44], [0.12, 1.5], [0.05, 1.52], [0.001, 1.53]]),
    jacket: lathe([[0.18, 0.84], [0.185, 0.96], [0.17, 1.1], [0.185, 1.28], [0.215, 1.4], [0.215, 1.46], [0.13, 1.52], [0.07, 1.54]]),
    dress: lathe([[0.42, 0.34], [0.34, 0.6], [0.22, 0.88], [0.15, 1.04], [0.145, 1.14], [0.17, 1.3], [0.19, 1.42], [0.11, 1.49], [0.06, 1.5]]),
    hoodie: lathe([[0.2, 0.82], [0.2, 0.95], [0.19, 1.12], [0.2, 1.3], [0.225, 1.42], [0.16, 1.5], [0.09, 1.53]]),
    head: new THREE.SphereGeometry(1, 32, 24),
    limb: new THREE.CapsuleGeometry(1, 1, 6, 16),
    podium: new THREE.CylinderGeometry(0.55, 0.6, 0.08, 64),
    ring: new THREE.TorusGeometry(0.58, 0.008, 8, 96),
  }), []);

  const mats = useMemo(() => ({
    skin: new THREE.MeshPhysicalMaterial({ color: '#e7e5e1', roughness: 0.32, metalness: 0.15, clearcoat: 0.7, clearcoatRoughness: 0.25 }),
    ink: new THREE.MeshStandardMaterial({ color: '#121212', roughness: 0.6, metalness: 0.05 }),
    charcoal: new THREE.MeshStandardMaterial({ color: '#2b2b2b', roughness: 0.75 }),
    champagne: new THREE.MeshPhysicalMaterial({ color: '#c9b48a', roughness: 0.42, metalness: 0.35, sheen: 1, sheenColor: new THREE.Color('#fff3da'), sheenRoughness: 0.4 }),
    sage: new THREE.MeshStandardMaterial({ color: '#8b9a7d', roughness: 0.85 }),
    denim: new THREE.MeshStandardMaterial({ color: '#3a4a63', roughness: 0.8 }),
    podium: new THREE.MeshStandardMaterial({ color: '#1c1c1c', roughness: 0.35, metalness: 0.6 }),
  }), []);

  useFrame((state, dt) => {
    const g = root.current;
    if (!g) return;
    const t = state.clock.elapsedTime;
    g.rotation.y = Math.sin(t * 0.5 + phase) * 0.18 + (active ? Math.sin(t * 1.4) * 0.05 : 0);
    const target = active ? 1.04 : dimmed ? 0.97 : 1;
    const s = THREE.MathUtils.damp(g.scale.x / scale, target, 6, dt) * scale;
    g.scale.setScalar(s);
    if (ring.current) ring.current.emissiveIntensity = THREE.MathUtils.damp(ring.current.emissiveIntensity, active ? 2.4 : 0.25, 6, dt);
  });

  const legs = outfit === 'dress' ? mats.skin : outfit === 'tailored' ? mats.charcoal : mats.denim;
  const arms = outfit === 'tailored' ? mats.ink : outfit === 'hoodie' ? mats.sage : mats.skin;

  return (
    <group position={[x, 0, z]}>
      <mesh geometry={geo.podium} position-y={0.04} receiveShadow castShadow material={mats.podium} />
      <mesh geometry={geo.ring} rotation-x={Math.PI / 2} position-y={0.085}>
        <meshStandardMaterial ref={ring} color="#c9b48a" emissive="#c9b48a" emissiveIntensity={0.25} />
      </mesh>
      <group
        ref={root}
        scale={scale}
        position-y={0.08}
        onPointerOver={(e) => { e.stopPropagation(); onOver(); document.body.style.cursor = 'pointer'; }}
        onPointerOut={() => { onOut(); document.body.style.cursor = ''; }}
        onClick={(e) => { e.stopPropagation(); onClick(); }}
      >
        {/* legs */}
        {[-1, 1].map((side) => (
          <mesh key={side} geometry={geo.limb} material={legs} castShadow position={[side * 0.085, 0.45, 0]} scale={[0.062, 0.36, 0.062]} />
        ))}
        {/* torso */}
        <mesh geometry={geo.torso} material={mats.skin} castShadow />
        {outfit === 'tailored' && <mesh geometry={geo.jacket} material={mats.ink} castShadow />}
        {outfit === 'dress' && <mesh geometry={geo.dress} material={mats.champagne} castShadow />}
        {outfit === 'hoodie' && <mesh geometry={geo.hoodie} material={mats.sage} castShadow />}
        {/* arms */}
        {[-1, 1].map((side) => (
          <mesh key={side} geometry={geo.limb} material={arms} castShadow position={[side * 0.235, 1.13, 0.01]} rotation-z={side * 0.12} scale={[0.045, 0.25, 0.045]} />
        ))}
        {/* neck + head */}
        <mesh geometry={geo.limb} material={mats.skin} position-y={1.56} scale={[0.042, 0.04, 0.042]} castShadow />
        <mesh geometry={geo.head} material={mats.skin} position-y={1.71} scale={[0.092, 0.118, 0.1]} castShadow />
        {outfit === 'hoodie' && <mesh geometry={geo.head} material={mats.sage} position={[0, 1.68, -0.035]} scale={[0.115, 0.13, 0.11]} castShadow />}
      </group>
    </group>
  );
}
