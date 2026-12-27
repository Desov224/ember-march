import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bodyMaterial, glowMaterial } from './materials';

interface Entry { url: string; scale?: number; rotationY?: number }
export interface ModelInstance { root: THREE.Object3D; clips: THREE.AnimationClip[]; body: THREE.MeshLambertMaterial; glow: THREE.MeshBasicMaterial }
export interface PropGeo { body?: THREE.BufferGeometry; glow?: THREE.BufferGeometry }

const BASE = `${import.meta.env.BASE_URL}models/`;
const models = new Map<string, { scene: THREE.Object3D; clips: THREE.AnimationClip[]; entry: Entry }>();
const props = new Map<string, PropGeo>();
const isGlow = (m: THREE.Material | THREE.Material[]) => (Array.isArray(m) ? m[0] : m).name.startsWith('glow');

/** Загружает все модели из models/manifest.json. Отсутствующая модель заменяется простой фигурой. */
export async function loadAssets(onProgress: (share: number) => void): Promise<void> {
  const manifest: Record<string, Entry> = await fetch(`${BASE}manifest.json`).then((r) => r.json());
  const loader = new GLTFLoader(), list = Object.entries(manifest).filter(([k]) => k !== '_');
  let done = 0;
  await Promise.all(list.map(async ([name, entry]) => {
    try {
      const g = await loader.loadAsync(BASE + entry.url);
      if (name === 'props') indexProps(g.scene); else { g.scene.traverse((o) => { if (o instanceof THREE.Mesh && o.geometry.attributes.color && !isGlow(o.material)) o.geometry = soften(o.geometry); }); models.set(name, { scene: g.scene, clips: g.animations, entry }); }
    } catch (e) { console.warn(`Модель ${name} не загружена, используется запасная`, e); }
    onProgress(++done / list.length);
  }));
}

/** Мягкие «игрушечные» формы: грани сглаживаются, острые края остаются */
const soften = (g: THREE.BufferGeometry) => toCreasedNormals(g, 1.05);

function indexProps(scene: THREE.Object3D) {
  scene.updateMatrixWorld(true);
  for (const node of scene.children) {
    const out: PropGeo = {};
    node.traverse((o) => { if (o instanceof THREE.Mesh) out[isGlow(o.material) ? 'glow' : 'body'] = isGlow(o.material) ? o.geometry : soften(o.geometry); });
    props.set(node.name, out);
  }
}

export const propGeo = (name: string): PropGeo => props.get(name) ?? props.get('rock') ?? { body: tinted(new THREE.BoxGeometry(1.5, 1.5, 1.5).translate(0, 0.75, 0), '#888888') };

function tinted(g: THREE.BufferGeometry, color: string) {
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  return g.setAttribute('color', new THREE.BufferAttribute(a, 3));
}

export function spawnModel(name: string): ModelInstance {
  const src = models.get(name), body = bodyMaterial(), glow = glowMaterial();
  const prop = props.get(name);
  if (!src && prop) {
    const root = new THREE.Group();
    if (prop.body) { const m = new THREE.Mesh(prop.body, body); m.castShadow = true; root.add(m); }
    if (prop.glow) root.add(new THREE.Mesh(prop.glow, glow));
    return { root, clips: [], body, glow };
  }
  if (!src) {
    const root = new THREE.Group(), m = new THREE.Mesh(tinted(new THREE.CapsuleGeometry(0.42, 0.9, 2, 7).translate(0, 0.9, 0), '#b0a0c0'), body);
    m.castShadow = true;
    root.add(m, new THREE.Mesh(tinted(new THREE.BoxGeometry(0.4, 0.1, 0.1).translate(0, 1.4, 0.4), '#ffe27a'), glow));
    return { root, clips: [], body, glow };
  }
  const root = cloneSkinned(src.scene);
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    // Модели со своими текстурами оставляем как есть, остальные получают общий стиль игры
    const mat = o.material as THREE.MeshStandardMaterial;
    if (isGlow(mat)) o.material = glow;
    else if (!mat.map && o.geometry.attributes.color) o.material = body;
    o.castShadow = !isGlow(mat);
    o.frustumCulled = false;
  });
  const wrap = new THREE.Group();
  root.scale.multiplyScalar(src.entry.scale ?? 1);
  root.rotation.y += src.entry.rotationY ?? 0;
  wrap.add(root);
  return { root: wrap, clips: src.clips, body, glow };
}
