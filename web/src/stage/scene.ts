// The DATES campaign stage: a small three.js scene, loaded on demand (dynamic import) by CampaignStage on capable
// desktops only. Everything here is created once, rendered only while the section is on screen and the tab is
// visible, and released in dispose() (geometries, materials, textures, environment map, WebGL context).
//
// Scene: the three campaign stills (Women, Men, Kids) as lit, gold-framed image planes in a shallow arc; the DATES
// wordmark extruded in 3D from Playfair Display outlines (wordmark.json) in champagne metal; the DATES crest as a
// slowly turning gold coin. The camera follows the mouse and dollies in as the section scrolls past (damped, so it
// trails the input like a scrubbed timeline); the key light follows the pointer, so a sheen moves across the gold.
import {
  ACESFilmicToneMapping, AmbientLight, Color, MeshBasicMaterial, CylinderGeometry, DirectionalLight, ExtrudeGeometry, Group, MathUtils, Mesh,
  MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, PMREMGenerator, PointLight, Raycaster, RepeatWrapping, Scene,
  ShapePath, SRGBColorSpace, Texture, TextureLoader, Vector2, WebGLRenderer, type Material, type Object3D,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import wordmark from './wordmark.json';

export interface StageItem {
  id: string;
  label: string;
  /** Campaign still (16:9); cropped to a 3:4 portrait around focusX (0–1). */
  image: string;
  focusX: number;
}

export interface StageOptions {
  host: HTMLElement;
  items: StageItem[];
  crest: string;
  label: string;
  onHover: (id: string | null) => void;
  onSelect: (id: string) => void;
  onReady: () => void;
  onLost: () => void;
}

export interface StageHandle {
  /** Highlight a frame from outside the canvas (keyboard focus or hover on the matching link). */
  setHover: (id: string | null) => void;
  dispose: () => void;
}

const GOLD = 0xc9a768;
const FOV = 35;
const PLANE_H = 3.05;
const PLANE_W = PLANE_H * 0.75;
const GAP = 0.5;
const white = new Color(0xffffff);

const easeOut = (t: number) => 1 - Math.pow(1 - MathUtils.clamp(t, 0, 1), 4);
/** Frame-rate independent smoothing toward a target (like a scrub lag of ~1/rate seconds). */
const damp = (from: number, to: number, rate: number, dt: number) => MathUtils.lerp(from, to, 1 - Math.exp(-rate * dt));

function wordmarkGroup(material: Material) {
  const group = new Group();
  const glyphs: Mesh[] = [];
  for (const g of wordmark.glyphs) {
    const path = new ShapePath();
    for (const c of g.cmds as (string | number)[][]) {
      const [t, ...n] = c as [string, ...number[]];
      if (t === 'M') path.moveTo(n[0], n[1]);
      else if (t === 'L') path.lineTo(n[0], n[1]);
      else if (t === 'Q') path.quadraticCurveTo(n[0], n[1], n[2], n[3]);
      else if (t === 'C') path.bezierCurveTo(n[0], n[1], n[2], n[3], n[4], n[5]);
    }
    const geo = new ExtrudeGeometry(path.toShapes(), { depth: 0.32, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.022, bevelSegments: 3, curveSegments: 8 });
    geo.computeBoundingBox();
    const bb = geo.boundingBox!;
    const cx = (bb.min.x + bb.max.x) / 2;
    geo.translate(-cx, -0.5, -0.16); // pivot at the letter's centre so each letter can turn on its own
    const mesh = new Mesh(geo, material);
    mesh.position.x = g.x + cx - wordmark.width / 2;
    mesh.userData.baseX = mesh.position.x;
    glyphs.push(mesh);
    group.add(mesh);
  }
  return { group, glyphs };
}

export async function createStage(o: StageOptions): Promise<StageHandle> {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const canvas = renderer.domElement;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', o.label);
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;opacity:0;transition:opacity 900ms cubic-bezier(0.23,1,0.32,1)';

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const env = pmrem.fromScene(room, 0.04).texture;
  room.traverse((m) => { const mesh = m as Mesh; mesh.geometry?.dispose(); (mesh.material as Material | undefined)?.dispose?.(); });
  scene.environment = env;

  const camera = new PerspectiveCamera(FOV, 16 / 9, 0.1, 60);

  // Lights: soft fill, a warm key that follows the pointer, an emerald rim from behind (the campaign's two colours).
  scene.add(new AmbientLight(0xffffff, 0.35));
  const key = new DirectionalLight(0xfff3df, 2.4);
  key.position.set(2, 3, 6);
  scene.add(key);
  const rim = new PointLight(0x2fa37f, 30, 30, 2);
  rim.position.set(-5, 2, -5);
  scene.add(rim);

  // Wordmark
  const gold = new MeshStandardMaterial({ color: GOLD, metalness: 1, roughness: 0.3, envMapIntensity: 0.95 });
  const word = wordmarkGroup(gold);
  word.group.scale.setScalar(1.9);
  word.group.position.set(0, 1.2, -3.4);
  scene.add(word.group);

  // Crest coin
  const loader = new TextureLoader();
  const load = (url: string) => new Promise<Texture>((res, rej) => loader.load(url, res, undefined, rej));
  const [crestTex, ...planeTex] = await Promise.all([load(o.crest), ...o.items.map((it) => load(it.image))]);
  crestTex.colorSpace = SRGBColorSpace;
  crestTex.anisotropy = 4;
  const crestBack = crestTex.clone();
  crestBack.wrapS = RepeatWrapping;
  crestBack.repeat.x = -1; // the back face would otherwise read mirrored
  crestBack.needsUpdate = true;
  // The crest artwork is already painted gold: draw its faces unlit so it keeps its colours; the rim is real metal.
  const coinFace = new MeshBasicMaterial({ map: crestTex, toneMapped: false });
  const coinBack = new MeshBasicMaterial({ map: crestBack, toneMapped: false });
  const coinRim = new MeshStandardMaterial({ color: GOLD, metalness: 1, roughness: 0.22 });
  const coin = new Mesh(new CylinderGeometry(0.62, 0.62, 0.1, 72), [coinRim, coinFace, coinBack]);
  coin.rotation.x = Math.PI / 2;
  const coinPivot = new Group();
  coinPivot.add(coin);
  scene.add(coinPivot);

  // Campaign planes
  const frameMat = new MeshStandardMaterial({ color: GOLD, metalness: 1, roughness: 0.3 });
  const planeGeo = new PlaneGeometry(PLANE_W, PLANE_H);
  const frameGeo = new PlaneGeometry(PLANE_W + 0.07, PLANE_H + 0.07);
  const planes = o.items.map((it, i) => {
    const tex = planeTex[i];
    tex.colorSpace = SRGBColorSpace;
    tex.anisotropy = 4;
    const img = tex.image as { width: number; height: number };
    const rep = Math.min(1, 0.75 / (img.width / img.height));
    tex.repeat.set(rep, 1);
    tex.offset.set(MathUtils.clamp(it.focusX - rep / 2, 0, 1 - rep), 0);
    // Photos are drawn unlit and untouched by tone mapping, so they look exactly like the files; the lighting plays
    // on the gold frames, the wordmark and the crest around them.
    const mat = new MeshBasicMaterial({ map: tex, transparent: true, opacity: 0 });
    mat.toneMapped = false;
    const photo = new Mesh(planeGeo, mat);
    photo.userData.id = it.id;
    const frame = new Mesh(frameGeo, frameMat.clone());
    (frame.material as MeshStandardMaterial).transparent = true;
    (frame.material as MeshStandardMaterial).opacity = 0;
    frame.position.z = -0.012;
    const g = new Group();
    g.add(frame, photo);
    const k = i - (o.items.length - 1) / 2;
    g.position.set(k * (PLANE_W + GAP), -0.78, -Math.abs(k) * 0.4);
    g.rotation.y = -k * 0.2;
    g.userData = { id: it.id, base: g.position.clone(), baseRotY: g.rotation.y, lift: 0, dim: 1, photo, frame };
    scene.add(g);
    return g;
  });

  // Layout follows the host's aspect ratio: pull the camera back until the three frames fit with a margin.
  let baseZ = 11;
  let width = 1;
  let height = 1;
  const resize = () => {
    width = Math.max(1, o.host.clientWidth);
    height = Math.max(1, o.host.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    const fit = 3 * PLANE_W + 2 * GAP + 1.6;
    baseZ = Math.max(10.5, fit / (2 * Math.tan(MathUtils.degToRad(FOV / 2)) * camera.aspect));
    camera.updateProjectionMatrix();
    coinPivot.position.set(Math.min(5.4, (fit / 2) * 1.02), 2.2, -1.2);
  };
  resize();
  o.host.appendChild(canvas);

  // Input
  const pointer = new Vector2(0, 0); // -1..1, for the camera and light
  const ndc = new Vector2(9, 9); // raycast position, off-screen until the pointer enters
  const ray = new Raycaster();
  let hovered: string | null = null;
  let external: string | null = null;
  let down: { x: number; y: number } | null = null;
  const setHovered = (id: string | null) => { if (id !== hovered) { hovered = id; o.onHover(id); } };
  const onMove = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
    ndc.copy(pointer);
  };
  const onLeave = () => { ndc.set(9, 9); pointer.set(0, 0); setHovered(null); };
  const onDown = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY }; };
  const onUp = (e: PointerEvent) => {
    if (down && hovered && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 8) o.onSelect(hovered);
    down = null;
  };
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointerup', onUp);

  // Render only while visible
  let onScreen = false;
  let raf = 0;
  let last = 0;
  let t0 = -1;
  let ready = false;
  const cam = { x: 0, y: 0, z: baseZ, scroll: 0 };
  const tick = (now: number) => {
    raf = 0;
    if (!onScreen || document.hidden) return;
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
    last = now;
    if (t0 < 0) t0 = now;
    const t = (now - t0) / 1000;

    // scroll progress of the section through the viewport, 0 (entering) .. 1 (leaving)
    const r = o.host.getBoundingClientRect();
    const vh = window.innerHeight || 1;
    const sp = MathUtils.clamp((vh - r.top) / (vh + r.height), 0, 1);
    cam.scroll = damp(cam.scroll, sp, 4, dt);
    cam.x = damp(cam.x, pointer.x * 0.9, 2.6, dt);
    cam.y = damp(cam.y, pointer.y * 0.55, 2.6, dt);
    cam.z = damp(cam.z, baseZ + 1.1 - cam.scroll * 2.2, 3, dt);
    camera.position.set(cam.x, cam.y + 0.35 - (cam.scroll - 0.5) * 0.9, cam.z);
    camera.lookAt(0, 0.15, -1);
    key.position.set(pointer.x * 6, 2.5 + pointer.y * 3, 6);

    // hover from the pointer, unless a link outside the canvas is highlighting a frame
    if (ndc.x < 2) {
      ray.setFromCamera(ndc, camera);
      const hit = ray.intersectObjects(planes.map((p) => p.userData.photo as Object3D), false)[0];
      setHovered((hit?.object.userData.id as string | undefined) ?? null);
    }
    const active = external ?? hovered;
    canvas.style.cursor = hovered ? 'none' : '';

    // wordmark: letters rise and turn in, staggered, then breathe
    word.glyphs.forEach((m, i) => {
      const p = easeOut((t - 0.1 - i * 0.08) / 1.6);
      m.position.y = (1 - p) * -0.9;
      m.rotation.x = (1 - p) * 1.1;
      m.rotation.y = Math.sin(t * 0.5 + i * 0.7) * 0.06 * p;
    });
    word.group.rotation.y = Math.sin(t * 0.22) * 0.06 + cam.x * -0.03;

    // coin
    coin.rotation.z = -t * 0.55;
    coinPivot.position.y = 2.2 + Math.sin(t * 0.9) * 0.08;
    coinPivot.scale.setScalar(easeOut((t - 0.6) / 1.2));

    // planes: fly in from depth, then respond to hover
    planes.forEach((g, i) => {
      const u = g.userData;
      const p = easeOut((t - 0.35 - i * 0.14) / 1.5);
      const on = active === u.id;
      u.lift = damp(u.lift, on ? 1 : 0, 7, dt);
      u.dim = damp(u.dim, active && !on ? 0.62 : 1, 6, dt);
      g.position.set(u.base.x, u.base.y - (1 - p) * 1.4 + u.lift * 0.08, u.base.z - (1 - p) * 3 + u.lift * 0.4);
      g.rotation.set((1 - p) * 0.35, u.baseRotY * (1 - u.lift * 0.6) + (1 - p) * -0.4 * Math.sign(u.baseRotY || 1), 0);
      g.scale.setScalar(1 + u.lift * 0.035);
      const pm = u.photo.material as MeshBasicMaterial;
      pm.opacity = p;
      pm.color.copy(white).multiplyScalar(u.dim);
      (u.frame.material as MeshStandardMaterial).opacity = p;
    });

    renderer.render(scene, camera);
    if (!ready) { ready = true; canvas.style.opacity = '1'; o.onReady(); }
    raf = requestAnimationFrame(tick);
  };
  const start = () => { if (!raf && onScreen && !document.hidden) { last = 0; raf = requestAnimationFrame(tick); } };
  const io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; if (onScreen) start(); }, { rootMargin: '100px 0px' });
  io.observe(o.host);
  const ro = new ResizeObserver(() => { resize(); start(); });
  ro.observe(o.host);
  const onVis = () => start();
  document.addEventListener('visibilitychange', onVis);
  const onLost = (e: Event) => { e.preventDefault(); o.onLost(); };
  canvas.addEventListener('webglcontextlost', onLost);

  return {
    setHover: (id) => { external = id; },
    dispose: () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('webglcontextlost', onLost);
      const mats = new Set<Material>();
      scene.traverse((obj) => {
        const m = obj as Mesh;
        if (m.isMesh) { m.geometry.dispose(); (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => mats.add(x)); }
      });
      mats.forEach((m) => m.dispose());
      [crestTex, crestBack, ...planeTex, env].forEach((x) => x.dispose());
      pmrem.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
