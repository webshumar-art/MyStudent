import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type {
  HideSeekAbility,
  HideSeekGameEntity,
  HideSeekGameSnapshot,
  HideSeekInput,
  HideSeekProp,
} from '../../../../games/hideAndSeek/protocol.ts';
import { HIDE_SEEK_QUALITY, HIDE_SEEK_RULES, type HideSeekQuality } from '../../../../games/hideAndSeek/config.ts';
import { HIDE_SEEK_WORLD } from '../../../../games/hideAndSeek/world.ts';
import { moveCharacter, type MotionBody, type MotionInput } from '../../../../games/hideAndSeek/simulation.ts';

export interface GameSceneProps {
  snapshot: HideSeekGameSnapshot;
  onInput(input: HideSeekInput): void;
  onTag(entityId: string): void;
  onTransform(propType: HideSeekProp | null): void;
  onAbility(ability: HideSeekAbility): void;
  quality?: HideSeekQuality;
  isConnected: boolean;
}

const PROP_TYPES: HideSeekProp[] = ['CRATE', 'BARREL', 'TOPIARY', 'STATUE'];
const ABILITY_KEYS: Record<string, HideSeekAbility> = { '1': 'SPRINT', '2': 'DECOY', '3': 'CAMOUFLAGE', '4': 'TRACKER' };
const ABILITY_ROLES: Record<HideSeekAbility, 'HIDER' | 'SEEKER'> = {
  SPRINT: 'HIDER', DECOY: 'HIDER', CAMOUFLAGE: 'HIDER', TRACKER: 'SEEKER',
};
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const smoothAngle = (a: number, b: number, t: number) => {
  const delta = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + delta * t;
};

interface VisualEntity {
  root: THREE.Group;
  type: string;
  legs: THREE.Group[];
  arms: THREE.Group[];
  baseMaterials: Array<{ material: THREE.Material; opacity: number; transparent: boolean }>;
  phase: number;
}

interface VisualEffect {
  root: THREE.Group;
  expiresAt: number;
}

function material(color: THREE.ColorRepresentation, roughness = 0.84, extra: THREE.MeshStandardMaterialParameters = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness, ...extra });
}

function mesh(geometry: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const item = new THREE.Mesh(geometry, mat);
  item.position.set(x, y, z);
  item.castShadow = true;
  item.receiveShadow = true;
  return item;
}

function box(w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0) {
  return mesh(new THREE.BoxGeometry(w, h, d), mat, x, y, z);
}

function cylinder(rt: number, rb: number, h: number, mat: THREE.Material, x = 0, y = 0, z = 0, radial = 12) {
  return mesh(new THREE.CylinderGeometry(rt, rb, h, radial), mat, x, y, z);
}

function addFence(scene: THREE.Scene, x: number, z: number, length: number, rotation = 0, mat?: THREE.Material) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = rotation;
  const wood = mat ?? material('#e6aa62');
  group.add(box(length, 0.14, 0.14, wood, 0, 0.72, 0));
  group.add(box(length, 0.14, 0.14, wood, 0, 0.3, 0));
  const count = Math.max(3, Math.floor(length / 0.8));
  for (let i = 0; i <= count; i += 1) {
    const px = -length / 2 + (length * i) / count;
    group.add(box(0.12, 1, 0.14, wood, px, 0.45, 0));
  }
  scene.add(group);
}

function createPropModel(type: HideSeekProp, scale = 1): THREE.Group {
  const root = new THREE.Group();
  const wood = material(type === 'CRATE' ? '#bb7745' : '#8e5b39');
  const lightWood = material('#d99a5d');
  const metal = material('#657d8a', 0.42, { metalness: 0.35 });
  const leaf = material('#58a66a');
  const cream = material('#f2e1b8');
  if (type === 'CRATE') {
    root.add(box(1.08, 1.05, 1.08, wood, 0, 0.53, 0));
    for (let i = -1; i <= 1; i += 1) {
      root.add(box(0.12, 1.06, 1.1, lightWood, i * 0.34, 0.53, 0.56));
      root.add(box(1.1, 1.06, 0.12, lightWood, 0.56, 0.53, i * 0.34));
    }
    const braceA = box(1.48, 0.13, 0.14, lightWood, 0, 0.53, 0.58);
    braceA.rotation.z = Math.PI / 4;
    const braceB = box(1.48, 0.13, 0.14, lightWood, 0, 0.53, 0.58);
    braceB.rotation.z = -Math.PI / 4;
    root.add(braceA, braceB);
  } else if (type === 'BARREL') {
    root.add(cylinder(0.52, 0.44, 1.18, wood, 0, 0.59, 0, 12));
    root.add(cylinder(0.49, 0.49, 0.08, metal, 0, 0.27, 0, 12));
    root.add(cylinder(0.52, 0.52, 0.08, metal, 0, 0.89, 0, 12));
    root.add(cylinder(0.43, 0.43, 0.035, lightWood, 0, 1.19, 0, 12));
  } else if (type === 'TOPIARY') {
    root.add(cylinder(0.23, 0.28, 0.42, material('#c57d47'), 0, 0.21, 0, 10));
    root.add(cylinder(0.09, 0.12, 0.32, material('#795137'), 0, 0.58, 0, 8));
    const ballA = mesh(new THREE.SphereGeometry(0.48, 12, 10), leaf, 0, 0.99, 0);
    const ballB = mesh(new THREE.SphereGeometry(0.33, 12, 10), material('#6dbd73'), 0.2, 1.28, 0.03);
    const ballC = mesh(new THREE.SphereGeometry(0.27, 12, 10), material('#47985d'), -0.22, 1.31, 0.02);
    root.add(ballA, ballB, ballC);
  } else {
    root.add(cylinder(0.38, 0.42, 0.18, material('#768fa0'), 0, 0.09, 0, 12));
    const body = mesh(new THREE.SphereGeometry(0.43, 12, 10), material('#9cb2bd'), 0, 0.62, 0);
    body.scale.set(0.72, 1.12, 0.66);
    root.add(body);
    const head = mesh(new THREE.SphereGeometry(0.31, 12, 10), material('#bacbd0'), 0, 1.26, 0.02);
    root.add(head);
    root.add(mesh(new THREE.SphereGeometry(0.13, 10, 8), cream, 0, 1.29, 0.29));
    const armA = cylinder(0.12, 0.17, 0.54, material('#899faa'), -0.37, 0.69, 0, 8);
    armA.rotation.z = -0.35;
    const armB = cylinder(0.12, 0.17, 0.54, material('#899faa'), 0.37, 0.69, 0, 8);
    armB.rotation.z = 0.35;
    root.add(armA, armB);
  }
  root.scale.setScalar(scale);
  return root;
}

function createAvatar(): VisualEntity {
  const root = new THREE.Group();
  const skin = material('#f4bd8f');
  const shirt = material('#ed6b56');
  const shorts = material('#3e6fac');
  const hair = material('#49352e');
  const white = material('#fff6dd');
  const eyes = material('#283746', 0.5);
  const torso = mesh(new THREE.CapsuleGeometry(0.32, 0.62, 4, 8), shirt, 0, 0.94, 0);
  torso.scale.set(1, 0.78, 0.8);
  root.add(torso);
  root.add(mesh(new THREE.SphereGeometry(0.31, 14, 12), skin, 0, 1.57, 0));
  const hairCap = mesh(new THREE.SphereGeometry(0.325, 14, 9, 0, Math.PI * 2, 0, Math.PI * 0.62), hair, 0, 1.66, -0.03);
  root.add(hairCap);
  root.add(mesh(new THREE.SphereGeometry(0.075, 8, 8), hair, 0.17, 1.78, 0.04));
  root.add(mesh(new THREE.SphereGeometry(0.055, 8, 8), white, -0.12, 1.6, 0.274));
  root.add(mesh(new THREE.SphereGeometry(0.055, 8, 8), white, 0.12, 1.6, 0.274));
  root.add(mesh(new THREE.SphereGeometry(0.027, 8, 8), eyes, -0.12, 1.59, 0.316));
  root.add(mesh(new THREE.SphereGeometry(0.027, 8, 8), eyes, 0.12, 1.59, 0.316));
  root.add(mesh(new THREE.SphereGeometry(0.055, 8, 6), material('#e27c69'), 0, 1.47, 0.3));
  root.add(box(0.19, 0.16, 0.13, material('#f6ca57'), 0, 1.19, 0.3));
  const legs: THREE.Group[] = [];
  for (const x of [-0.17, 0.17]) {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.57, 0);
    pivot.add(cylinder(0.14, 0.12, 0.55, shorts, 0, -0.13, 0, 8));
    pivot.add(mesh(new THREE.SphereGeometry(0.13, 8, 6), material('#f3eee0'), 0, -0.42, 0.08));
    root.add(pivot);
    legs.push(pivot);
  }
  const arms: THREE.Group[] = [];
  for (const x of [-0.39, 0.39]) {
    const pivot = new THREE.Group();
    pivot.position.set(x, 1.19, 0);
    const arm = cylinder(0.11, 0.13, 0.56, shirt, 0, -0.2, 0, 8);
    arm.rotation.z = x < 0 ? -0.12 : 0.12;
    pivot.add(arm);
    pivot.add(mesh(new THREE.SphereGeometry(0.115, 8, 6), skin, 0, -0.49, 0));
    root.add(pivot);
    arms.push(pivot);
  }
  const mats: VisualEntity['baseMaterials'] = [];
  root.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      object.castShadow = true;
      object.receiveShadow = true;
      const list = Array.isArray(object.material) ? object.material : [object.material];
      list.forEach((mat) => mats.push({ material: mat, opacity: mat.opacity, transparent: mat.transparent }));
    }
  });
  return { root, type: 'AVATAR', legs, arms, baseMaterials: mats, phase: Math.random() * 6 };
}

function createEntityVisual(entity: HideSeekGameEntity, highFoliage: boolean): VisualEntity {
  if (entity.renderType === 'AVATAR') return createAvatar();
  const root = createPropModel(entity.renderType, entity.renderType === 'TOPIARY' && !highFoliage ? 0.88 : 1);
  const mats: VisualEntity['baseMaterials'] = [];
  root.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      const list = Array.isArray(object.material) ? object.material : [object.material];
      list.forEach((mat) => mats.push({ material: mat, opacity: mat.opacity, transparent: mat.transparent }));
    }
  });
  return { root, type: entity.renderType, legs: [], arms: [], baseMaterials: mats, phase: Math.random() * 6 };
}

function buildWorld(scene: THREE.Scene, quality: HideSeekQuality) {
  const high = quality === 'HIGH';
  const grass = material('#83bd70');
  const grassAlt = material('#8ac779');
  const pathMat = material('#e9c992');
  const stone = material('#bea982');
  const wood = material('#d39a59');
  const darkWood = material('#885b3b');
  const green = material('#4b9257');
  const leaves = ['#4e9d5e', '#67ad63', '#7dbb68'].map((c) => material(c));
  const ground = mesh(new THREE.PlaneGeometry(HIDE_SEEK_WORLD.halfSize * 2, HIDE_SEEK_WORLD.halfSize * 2), grass, 0, -0.12, 0);
  ground.rotation.x = -Math.PI / 2;
  ground.castShadow = false;
  scene.add(ground);
  const border = mesh(new THREE.PlaneGeometry(100, 100), material('#d9c89b'), 0, -0.17, 0);
  border.rotation.x = -Math.PI / 2;
  border.castShadow = false;
  scene.add(border);
  // Anillo de flores alrededor del patio y suaves manchas de césped.
  for (let i = 0; i < 20; i += 1) {
    const angle = (i / 20) * Math.PI * 2;
    const flowerBed = mesh(new THREE.CircleGeometry(1.5 + (i % 3) * 0.25, 16), i % 2 ? grassAlt : grass, Math.cos(angle) * 32.2, -0.095, Math.sin(angle) * 32.2);
    flowerBed.rotation.x = -Math.PI / 2;
    scene.add(flowerBed);
  }
  // Caminos de losas que conectan los puntos principales del parque.
  const path = (x: number, z: number, w: number, d: number, yaw = 0) => {
    const p = box(w, 0.08, d, pathMat, x, -0.035, z);
    p.rotation.y = yaw;
    p.castShadow = false;
    scene.add(p);
  };
  path(0, 0, 3.2, 51); path(0, 0, 50, 3.2);
  path(-14, -4, 2.6, 17, -0.52); path(14, -3, 2.6, 18, 0.5);
  path(-13, 13, 2.5, 19, 0.48); path(14, 14, 2.5, 19, -0.5);
  path(-14, -23, 17, 2.5); path(14, -23, 18, 2.5);
  path(-15, 24, 18, 2.5); path(15, 24, 19, 2.5);
  // Kiosco abierto de lectura, con pilares y tejado a cuatro aguas.
  const pavilion = new THREE.Group();
  pavilion.position.set(-14, 0, -14.5);
  pavilion.add(box(11.5, 0.32, 8.5, material('#c77e4c'), 0, 0.18, 0));
  pavilion.add(box(12.3, 0.22, 9.3, material('#edc47b'), 0, 0.42, 0));
  for (const x of [-5.15, 5.15]) for (const z of [-3.7, 3.7]) {
    pavilion.add(box(0.34, 3.6, 0.34, material('#f5dca5'), x, 2.2, z));
    pavilion.add(box(0.48, 0.16, 0.48, darkWood, x, 0.58, z));
  }
  pavilion.add(box(12.8, 0.38, 9.8, material('#d85e4e'), 0, 4.2, 0));
  for (let i = 0; i < 3; i += 1) pavilion.add(box(10.8 - i * 2.2, 0.18, 8 - i * 1.55, i % 2 ? material('#ee815d') : material('#e46c53'), 0, 4.48 + i * 0.2, 0));
  pavilion.add(box(0.3, 1.3, 0.3, material('#f6dc9a'), 0, 3.35, 0));
  pavilion.add(box(3.8, 0.12, 0.16, darkWood, 0, 1.32, 2.7));
  pavilion.add(box(3.8, 0.12, 0.16, darkWood, 0, 0.8, 2.7));
  for (let x = -1.7; x <= 1.7; x += 0.56) pavilion.add(box(0.12, 0.8, 0.14, wood, x, 1.03, 2.7));
  scene.add(pavilion);
  // Casita/kiosco de lectura con tejado cónico y toldo rayado.
  const hut = new THREE.Group(); hut.position.set(14, 0, -13);
  hut.add(cylinder(4.5, 4.5, 0.22, material('#f0d59d'), 0, 0.13, 0, 24));
  hut.add(cylinder(3.9, 4.15, 3.1, material('#f6e5c7'), 0, 1.75, 0, 20));
  hut.add(box(2.1, 2.25, 0.22, material('#7c533d'), 0, 1.35, 4.04));
  hut.add(box(1.3, 0.32, 0.25, material('#f5d875'), 0, 2.72, 4.09));
  hut.add(mesh(new THREE.ConeGeometry(4.8, 2.7, 20), material('#59a9a1'), 0, 4.62, 0));
  hut.add(cylinder(0.16, 0.16, 0.62, material('#f5d875'), 0, 6.23, 0, 8));
  hut.add(box(2.8, 0.13, 0.12, material('#e28255'), 0, 2.93, 4.16));
  scene.add(hut);
  // Clubhouse, front porch, ventanas and a gabled silhouette.
  const club = new THREE.Group(); club.position.set(24, 0, 12.5);
  club.add(box(9.2, 4.8, 8.5, material('#e7aa68'), 0, 2.4, 0));
  club.add(box(9.8, 0.24, 8.9, material('#f7d596'), 0, 0.18, 0));
  club.add(box(9.8, 0.45, 9.1, material('#c76c4c'), 0, 4.9, 0));
  const roofA = box(5.4, 0.42, 10, material('#bd5e4d'), -2.25, 6.42, 0); roofA.rotation.z = -0.52;
  const roofB = box(5.4, 0.42, 10, material('#d66d50'), 2.25, 6.42, 0); roofB.rotation.z = 0.52;
  club.add(roofA, roofB);
  club.add(box(1.7, 3.3, 0.28, darkWood, 0, 1.82, 4.32));
  for (const x of [-3.05, 3.05]) {
    club.add(box(1.25, 1.1, 0.18, material('#93d4d1'), x, 3.15, 4.35));
    club.add(box(0.14, 1.2, 0.22, material('#f7e1b1'), x, 3.15, 4.47));
    club.add(box(1.35, 0.14, 0.24, material('#f7e1b1'), x, 3.15, 4.48));
  }
  club.add(box(5.7, 0.18, 2.2, wood, 0, 0.62, 5.05));
  for (const x of [-2.5, 2.5]) club.add(box(0.18, 1.35, 0.18, material('#fff0ca'), x, 0.7, 5.75));
  scene.add(club);
  // Fuente redonda y estanque sereno.
  const fountain = new THREE.Group(); fountain.position.set(0, 0, 4);
  fountain.add(cylinder(3.65, 3.9, 0.58, stone, 0, 0.29, 0, 32));
  fountain.add(cylinder(3.05, 3.15, 0.08, material('#79cfe0', 0.22, { metalness: 0.08 }), 0, 0.6, 0, 32));
  fountain.add(cylinder(0.78, 1.1, 1.05, material('#d8c49b'), 0, 0.96, 0, 18));
  fountain.add(cylinder(0.38, 0.58, 0.68, material('#eee0bd'), 0, 1.75, 0, 16));
  fountain.add(cylinder(0.6, 0.78, 0.12, material('#eee0bd'), 0, 2.1, 0, 20));
  fountain.add(mesh(new THREE.SphereGeometry(0.26, 12, 8), material('#8be3ed', 0.18, { emissive: '#36b4c7', emissiveIntensity: 0.32 }), 0, 2.42, 0));
  scene.add(fountain);
  const pond = new THREE.Group(); pond.position.set(13, 0, 14.5);
  pond.add(mesh(new THREE.CircleGeometry(5.4, 32), material('#67c7d2', 0.2, { metalness: 0.08 }), 0, -0.03, 0));
  const pondRing = mesh(new THREE.RingGeometry(5.15, 5.65, 32), material('#c2a979'), 0, -0.005, 0);
  pondRing.rotation.x = -Math.PI / 2; pond.add(pondRing);
  for (let i = 0; i < 9; i += 1) {
    const a = i * 2.399;
    const rock = mesh(new THREE.SphereGeometry(0.38 + (i % 2) * 0.12, 8, 6), material('#9eae91'), Math.cos(a) * 4.95, 0.1, Math.sin(a) * 4.95);
    rock.scale.y = 0.55; pond.add(rock);
  }
  for (let i = 0; i < 4; i += 1) {
    const lily = mesh(new THREE.CircleGeometry(0.46, 12), material(i % 2 ? '#6ab77a' : '#83c77c'), -1.7 + i * 0.95, 0.025, Math.sin(i * 4) * 1.1);
    lily.rotation.x = -Math.PI / 2; pond.add(lily);
    if (i % 2 === 0) pond.add(mesh(new THREE.SphereGeometry(0.12, 8, 6), material('#f2d879'), lily.position.x, 0.11, lily.position.z));
  }
  scene.add(pond);
  // Árboles colocados según los colliders del mapa.
  HIDE_SEEK_WORLD.trees.forEach((tree, index) => {
    const t = new THREE.Group(); t.position.set(tree.x, 0, tree.z); t.scale.setScalar(tree.scale);
    t.add(cylinder(0.32, 0.48, 2.45, material('#9a6848'), 0, 1.2, 0, 9));
    t.add(mesh(new THREE.SphereGeometry(1.55, high ? 12 : 8, high ? 10 : 7), leaves[index % leaves.length], 0, 3.05, 0));
    t.add(mesh(new THREE.SphereGeometry(1.14, high ? 12 : 8, high ? 10 : 7), leaves[(index + 1) % leaves.length], -0.68, 3.55, 0.13));
    t.add(mesh(new THREE.SphereGeometry(1.1, high ? 12 : 8, high ? 10 : 7), leaves[(index + 2) % leaves.length], 0.65, 3.52, -0.12));
    if (high) for (let j = 0; j < 3; j += 1) {
      const fruit = mesh(new THREE.SphereGeometry(0.11, 7, 6), material(j % 2 ? '#f2cb60' : '#e98262'), Math.cos(j * 2.1) * 1.2, 3.15 + j * 0.35, Math.sin(j * 2.1) * 1.2);
      t.add(fruit);
    }
    scene.add(t);
  });
  // Bancos, jardineras y objetos decorativos del patio.
  HIDE_SEEK_WORLD.benches.forEach((point, i) => {
    const bench = new THREE.Group(); bench.position.set(point.x, 0, point.z); bench.rotation.y = i % 2 ? Math.PI / 2 : 0;
    bench.add(box(2.8, 0.18, 0.72, wood, 0, 0.75, 0));
    bench.add(box(2.8, 0.85, 0.16, wood, 0, 1.22, -0.27));
    for (const x of [-1.05, 1.05]) {
      bench.add(box(0.15, 0.68, 0.18, darkWood, x, 0.38, 0));
      bench.add(box(0.15, 0.12, 0.8, darkWood, x, 0.23, 0));
    }
    scene.add(bench);
  });
  HIDE_SEEK_WORLD.planters.forEach((point, i) => {
    const planter = new THREE.Group(); planter.position.set(point.x, 0, point.z);
    planter.add(box(i % 2 ? 2.2 : 2.8, 0.58, 1.15, material('#c88357'), 0, 0.29, 0));
    planter.add(box(i % 2 ? 2 : 2.6, 0.12, 0.94, material('#70563c'), 0, 0.61, 0));
    for (let j = 0; j < 5; j += 1) {
      planter.add(mesh(new THREE.SphereGeometry(0.35, 8, 7), leaves[(i + j) % leaves.length], -0.8 + j * 0.4, 0.91 + (j % 2) * 0.1, (j % 2 ? 0.25 : -0.25)));
      if (j % 2 === 0) planter.add(mesh(new THREE.SphereGeometry(0.095, 7, 6), material('#f1b3a0'), -0.8 + j * 0.4, 1.18, (j % 2 ? 0.25 : -0.25)));
    }
    scene.add(planter);
  });
  HIDE_SEEK_WORLD.crates.forEach((p) => { const g = createPropModel('CRATE', p.scale); g.position.set(p.x, 0, p.z); scene.add(g); });
  HIDE_SEEK_WORLD.barrels.forEach((p) => { const g = createPropModel('BARREL', p.scale); g.position.set(p.x, 0, p.z); scene.add(g); });
  addFence(scene, -27, -9, 8, 0, wood); addFence(scene, -27, -4.2, 7, 0, wood);
  addFence(scene, 29, 15.5, 7, Math.PI / 2, wood); addFence(scene, 29, 25, 6, Math.PI / 2, wood);
  // Cartel ilustrado del mapa.
  const sign = new THREE.Group(); sign.position.set(0, 0, 29.3);
  sign.add(box(2.9, 1.8, 0.2, material('#f4d98f'), 0, 2.3, 0));
  sign.add(box(2.48, 1.38, 0.12, material('#85b9a4'), 0, 2.3, 0.13));
  sign.add(box(0.16, 2.45, 0.16, darkWood, -0.86, 1.13, 0)); sign.add(box(0.16, 2.45, 0.16, darkWood, 0.86, 1.13, 0));
  sign.add(mesh(new THREE.CircleGeometry(0.34, 12), material('#f4d875'), -0.62, 2.48, 0.22));
  sign.add(box(0.72, 0.12, 0.08, material('#f2e6c3'), 0.32, 2.65, 0.22));
  sign.add(box(1.12, 0.12, 0.08, material('#f2e6c3'), 0.12, 2.32, 0.22));
  scene.add(sign);
  // Luces cálidas de sendero.
  for (const [x, z] of [[-2, -20], [2, -20], [-2, 20], [2, 20], [-20, 2], [20, 2]] as const) {
    const lamp = new THREE.Group(); lamp.position.set(x, 0, z);
    lamp.add(cylinder(0.09, 0.14, 2.25, darkWood, 0, 1.12, 0, 8));
    lamp.add(box(0.7, 0.14, 0.7, darkWood, 0, 2.35, 0));
    lamp.add(mesh(new THREE.SphereGeometry(0.23, 8, 7), material('#fff0ae', 0.4, { emissive: '#f6c75c', emissiveIntensity: 0.35 }), 0, 2.58, 0));
    scene.add(lamp);
  }
}

function setOpacity(visual: VisualEntity, faded: boolean) {
  visual.baseMaterials.forEach(({ material: mat, opacity, transparent }) => {
    mat.transparent = faded || transparent;
    mat.opacity = faded ? Math.min(opacity, 0.48) : opacity;
    mat.depthWrite = !faded;
  });
}

function disposeObject(root: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  root.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      geometries.add(object.geometry);
      if (Array.isArray(object.material)) object.material.forEach((mat) => materials.add(mat));
      else materials.add(object.material);
    }
  });
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((mat) => mat.dispose());
}

function snapshotBody(entity: HideSeekGameEntity): MotionBody {
  return {
    x: entity.x, y: entity.y, z: entity.z, yaw: entity.yaw,
    velocityX: entity.velocityX, velocityY: 0, velocityZ: entity.velocityZ,
    grounded: entity.y <= 0.001, jumpWasDown: false,
  };
}

export function GameScene({ snapshot, onInput, onTag, onTransform, onAbility, quality = 'MEDIUM', isConnected }: GameSceneProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const snapshotRef = useRef(snapshot);
  const callbacksRef = useRef({ onInput, onTag, onTransform, onAbility });
  const connectedRef = useRef(isConnected);
  const keysRef = useRef(new Set<string>());
  const yawRef = useRef(snapshot.players.find((p) => p.isSelf)?.yaw ?? 0);
  const sequenceRef = useRef(snapshot.self.lastInputSequence);
  const pendingRef = useRef<Array<{ input: HideSeekInput; dt: number }>>([]);
  const predictedRef = useRef<MotionBody | null>(null);
  const renderSelfRef = useRef<THREE.Vector3 | null>(null);
  const sprintUntilRef = useRef(0);
  const cooldownRef = useRef(snapshot.self.abilityReadyAt);
  const transformReadyRef = useRef(snapshot.self.transformReadyAt);
  const containerFocusRef = useRef(false);
  snapshotRef.current = snapshot;
  callbacksRef.current = { onInput, onTag, onTransform, onAbility };
  connectedRef.current = isConnected;
  for (const ability of ['SPRINT', 'DECOY', 'CAMOUFLAGE', 'TRACKER'] as const) {
    cooldownRef.current[ability] = Math.max(cooldownRef.current[ability] ?? 0, snapshot.self.abilityReadyAt[ability] ?? 0);
  }
  transformReadyRef.current = Math.max(transformReadyRef.current, snapshot.self.transformReadyAt);

  useEffect(() => {
    const selfEntity = snapshot.players.find((entity) => entity.isSelf);
    if (!selfEntity) return;
    const lastAck = snapshot.self.lastInputSequence;
    sequenceRef.current = Math.max(sequenceRef.current, lastAck);
    pendingRef.current = pendingRef.current.filter((entry) => entry.input.sequence > lastAck);
    const previous = predictedRef.current;
    let corrected = snapshotBody(selfEntity);
    for (const entry of pendingRef.current) {
      corrected = moveCharacter(corrected, entry.input, entry.dt, {
        role: snapshot.self.role,
        propType: snapshot.self.propType,
        sprintActive: Date.now() < sprintUntilRef.current,
        canMove: snapshot.phase !== 'RESULTS' && (snapshot.phase === 'SEEKING' || snapshot.self.role === 'HIDER'),
      });
    }
    if (previous && Math.hypot(previous.x - corrected.x, previous.z - corrected.z) > 1.5 && renderSelfRef.current) {
      renderSelfRef.current.set(corrected.x, corrected.y, corrected.z);
    }
    predictedRef.current = corrected;
    if (!renderSelfRef.current) renderSelfRef.current = new THREE.Vector3(corrected.x, corrected.y, corrected.z);
    if (!document.pointerLockElement) yawRef.current = corrected.yaw;
  }, [snapshot]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: quality !== 'LOW', alpha: false, powerPreference: 'high-performance' });
    } catch (error) {
      console.error('No se pudo iniciar la escena WebGL de Hide & Seek.', error);
      return;
    }
    const profile = HIDE_SEEK_QUALITY[quality];
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, profile.pixelRatio));
    renderer.setSize(host.clientWidth || 1, host.clientHeight || 1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = profile.shadows;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.setAttribute('aria-label', 'Escena 3D de Hide & Seek. Haz clic para jugar.');
    renderer.domElement.tabIndex = 0;
    renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;outline:none;touch-action:none;cursor:crosshair';
    host.insertBefore(renderer.domElement, host.firstChild);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#b8e5ef');
    scene.fog = new THREE.Fog('#b8e5ef', quality === 'LOW' ? 54 : 65, quality === 'HIGH' ? 115 : 96);
    const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 180);
    camera.position.set(0, 6, 10);
    const hemi = new THREE.HemisphereLight('#e5fbff', '#748d50', 2.25);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight('#fff0cc', 3.0);
    sun.position.set(-28, 42, -24);
    sun.castShadow = profile.shadows;
    sun.shadow.mapSize.set(quality === 'HIGH' ? 2048 : 1024, quality === 'HIGH' ? 2048 : 1024);
    sun.shadow.camera.left = -42; sun.shadow.camera.right = 42; sun.shadow.camera.top = 42; sun.shadow.camera.bottom = -42;
    sun.shadow.normalBias = 0.035;
    scene.add(sun);
    const fill = new THREE.DirectionalLight('#d5f4ff', 0.8); fill.position.set(25, 18, 28); scene.add(fill);
    buildWorld(scene, quality);

    const entityVisuals = new Map<string, VisualEntity>();
    const effects = new Map<string, VisualEffect>();
    const targetSelf = new THREE.Vector3();
    const cameraTarget = new THREE.Vector3();
    const cameraDesired = new THREE.Vector3();
    const clock = new THREE.Clock();
    let raf = 0;
    let lastInputAt = 0;
    let animationTime = 0;
    const onResize = () => {
      const width = Math.max(1, host.clientWidth); const height = Math.max(1, host.clientHeight);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    resizeObserver?.observe(host);
    window.addEventListener('resize', onResize);
    onResize();

    const isGameFocused = () => document.pointerLockElement === renderer.domElement || containerFocusRef.current;
    const onPointerDown = (event: PointerEvent) => {
      if (!connectedRef.current) return;
      containerFocusRef.current = true;
      renderer.domElement.focus({ preventScroll: true });
      try {
        const request = renderer.domElement.requestPointerLock?.();
        if (request && typeof (request as Promise<void>).catch === 'function') void (request as Promise<void>).catch(() => undefined);
      } catch { /* Pointer lock no está disponible en algunos navegadores. */ }
      if (event.button === 0) {
        const current = snapshotRef.current;
        if (current.self.role !== 'SEEKER' || current.phase !== 'SEEKING') return;
        const self = current.players.find((entity) => entity.isSelf);
        if (!self) return;
        const target = current.players
          .filter((entity) => !entity.isSelf && entity.role === 'HIDER' && entity.connected)
          .map((entity) => ({ entity, distance: Math.hypot(entity.x - self.x, entity.z - self.z) }))
          .filter(({ distance }) => distance <= HIDE_SEEK_RULES.tagRadius)
          .sort((a, b) => a.distance - b.distance)[0];
        if (target) callbacksRef.current.onTag(target.entity.entityId);
      }
    };
    const onMouseMove = (event: MouseEvent) => {
      if (document.pointerLockElement !== renderer.domElement || !connectedRef.current) return;
      yawRef.current += event.movementX * 0.0027;
      yawRef.current = Math.atan2(Math.sin(yawRef.current), Math.cos(yawRef.current));
      camera.userData.pitch = clamp((camera.userData.pitch ?? 0.24) - event.movementY * 0.0019, -0.05, 0.72);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isGameFocused() || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (/^(ArrowUp|ArrowDown|ArrowLeft|ArrowRight|Space|ShiftLeft|ShiftRight|KeyW|KeyA|KeyS|KeyD|KeyQ|Digit[1-4])$/.test(event.code)) event.preventDefault();
      keysRef.current.add(event.code);
      if (!connectedRef.current) return;
      const current = snapshotRef.current;
      if (event.code === 'KeyQ' && current.self.role === 'HIDER' && Date.now() >= transformReadyRef.current) {
        const currentType = current.self.propType;
        const next = currentType === null ? PROP_TYPES[0] : PROP_TYPES[(PROP_TYPES.indexOf(currentType) + 1) % PROP_TYPES.length];
        transformReadyRef.current = Date.now() + HIDE_SEEK_RULES.transformCooldownMs;
        callbacksRef.current.onTransform(next);
      }
      const ability = ABILITY_KEYS[event.code.replace('Numpad', '')] ?? (event.code.startsWith('Digit') ? ABILITY_KEYS[event.code.slice(-1)] : undefined);
      if (ability && ABILITY_ROLES[ability] === current.self.role && Date.now() >= (cooldownRef.current[ability] ?? 0)) {
        cooldownRef.current = { ...cooldownRef.current, [ability]: Date.now() + HIDE_SEEK_RULES.abilities[ability].cooldownMs };
        if (ability === 'SPRINT') sprintUntilRef.current = Date.now() + HIDE_SEEK_RULES.abilities.SPRINT.durationMs;
        callbacksRef.current.onAbility(ability);
      }
    };
    const onKeyUp = (event: KeyboardEvent) => { keysRef.current.delete(event.code); };
    const onWindowBlur = () => { keysRef.current.clear(); containerFocusRef.current = false; };
    const onPointerLockChange = () => { if (document.pointerLockElement !== renderer.domElement) containerFocusRef.current = false; };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('pointerlockchange', onPointerLockChange);
    window.addEventListener('keydown', onKeyDown, { passive: false });
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);

    const addEffect = (effect: HideSeekGameSnapshot['effects'][number]) => {
      if (effects.has(effect.id)) return;
      const root = new THREE.Group();
      root.position.set(effect.x, effect.y, effect.z);
      const ring = mesh(new THREE.TorusGeometry(0.68, 0.09, 8, 24), material('#f6d66d', 0.4, { emissive: '#edb950', emissiveIntensity: 0.24 }), 0, 0.08, 0);
      ring.rotation.x = Math.PI / 2;
      const ghost = mesh(new THREE.SphereGeometry(0.35, 10, 8), material('#fff0ae', 0.5, { transparent: true, opacity: 0.65, emissive: '#ffd86b', emissiveIntensity: 0.26 }), 0, 0.85, 0);
      ghost.scale.set(0.8, 1.25, 0.8);
      root.add(ring, ghost);
      scene.add(root);
      effects.set(effect.id, { root, expiresAt: effect.expiresAt });
    };

    const animate = () => {
      raf = window.requestAnimationFrame(animate);
      const delta = Math.min(clock.getDelta(), 0.1);
      animationTime += delta;
      const now = Date.now();
      const current = snapshotRef.current;
      const selfEntity = current.players.find((entity) => entity.isSelf);
      if (selfEntity && connectedRef.current) {
        if (!predictedRef.current) predictedRef.current = snapshotBody(selfEntity);
        const keys = keysRef.current;
        const forward = Number(keys.has('KeyW') || keys.has('ArrowUp')) - Number(keys.has('KeyS') || keys.has('ArrowDown'));
        const strafe = Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'));
        const jump = keys.has('Space');
        const wantsSprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
        const input: HideSeekInput = {
          sequence: sequenceRef.current + 1,
          forward, strafe, yaw: yawRef.current, jump, sprint: wantsSprint,
        };
        const canMove = current.phase !== 'RESULTS' && (current.phase === 'SEEKING' || current.self.role === 'HIDER');
        const motionInput: MotionInput = { forward, strafe, yaw: yawRef.current, jump, sprint: wantsSprint };
        predictedRef.current = moveCharacter(predictedRef.current, motionInput, delta, {
          role: current.self.role,
          propType: current.self.propType,
          sprintActive: now < sprintUntilRef.current,
          canMove,
        });
        yawRef.current = predictedRef.current.yaw;
        if (!renderSelfRef.current) renderSelfRef.current = new THREE.Vector3(predictedRef.current.x, predictedRef.current.y, predictedRef.current.z);
        const blend = 1 - Math.exp(-delta * 10);
        renderSelfRef.current.lerp(new THREE.Vector3(predictedRef.current.x, predictedRef.current.y, predictedRef.current.z), blend);
        if (now - lastInputAt >= 50) {
          lastInputAt = now;
          sequenceRef.current += 1;
          input.sequence = sequenceRef.current;
          pendingRef.current.push({ input, dt: Math.max(0.001, delta) });
          if (pendingRef.current.length > 60) pendingRef.current.splice(0, pendingRef.current.length - 60);
          callbacksRef.current.onInput(input);
        }
      } else if (!connectedRef.current) {
        keysRef.current.clear();
      }

      const selfPosition = renderSelfRef.current;
      if (selfEntity && selfPosition) {
        targetSelf.set(selfPosition.x, selfPosition.y, selfPosition.z);
        cameraTarget.set(targetSelf.x, targetSelf.y + 1.18, targetSelf.z);
        const yaw = yawRef.current;
        const pitch = camera.userData.pitch ?? 0.24;
        const distance = 7.6;
        cameraDesired.set(
          cameraTarget.x + Math.sin(yaw) * Math.cos(pitch) * distance,
          cameraTarget.y + 2.2 + Math.sin(pitch) * distance,
          cameraTarget.z + Math.cos(yaw) * Math.cos(pitch) * distance,
        );
        camera.position.lerp(cameraDesired, 1 - Math.exp(-delta * 5.5));
        camera.lookAt(cameraTarget);
      }

      const liveIds = new Set(current.players.map((entity) => entity.entityId));
      for (const [id, visual] of entityVisuals) if (!liveIds.has(id)) {
        scene.remove(visual.root);
        disposeObject(visual.root);
        entityVisuals.delete(id);
      }
      for (const entity of current.players) {
        let visual = entityVisuals.get(entity.entityId);
        if (!visual || visual.type !== entity.renderType) {
          if (visual) { scene.remove(visual.root); disposeObject(visual.root); }
          visual = createEntityVisual(entity, profile.foliage >= 0.9);
          visual.root.position.set(entity.x, entity.y, entity.z);
          entityVisuals.set(entity.entityId, visual);
          scene.add(visual.root);
        }
        const isSelf = Boolean(entity.isSelf);
        let groundY = visual.root.position.y;
        if (isSelf && selfPosition) {
          visual.root.position.set(selfPosition.x, selfPosition.y, selfPosition.z);
          groundY = selfPosition.y;
          visual.root.rotation.y = entity.renderType === 'AVATAR' ? yawRef.current + Math.PI : yawRef.current;
        } else {
          // Extrapolación corta y limitada para que el snapshot no arrastre avatares detrás.
          const maxSpeed = entity.sprinting ? HIDE_SEEK_RULES.sprintSpeed : entity.renderType === 'AVATAR' ? HIDE_SEEK_RULES.seekerSpeed : HIDE_SEEK_RULES.propSpeed;
          const lead = Math.min(0.075, HIDE_SEEK_RULES.snapshotTickMs / 1000 * 1.5);
          const vx = clamp(entity.velocityX * lead, -maxSpeed * 0.1, maxSpeed * 0.1);
          const vz = clamp(entity.velocityZ * lead, -maxSpeed * 0.1, maxSpeed * 0.1);
          const tx = entity.x + vx; const tz = entity.z + vz;
          const follow = 1 - Math.exp(-delta * 13);
          visual.root.position.x += (tx - visual.root.position.x) * follow;
          visual.root.position.y += (entity.y - visual.root.position.y) * follow;
          visual.root.position.z += (tz - visual.root.position.z) * follow;
          groundY = visual.root.position.y;
          visual.root.rotation.y = smoothAngle(visual.root.rotation.y, entity.yaw + (entity.renderType === 'AVATAR' ? Math.PI : 0), follow);
        }
        const running = entity.isSelf ? now < sprintUntilRef.current && (keysRef.current.has('ShiftLeft') || keysRef.current.has('ShiftRight')) : entity.sprinting;
        const moving = entity.isSelf
          ? Math.hypot(predictedRef.current?.velocityX ?? 0, predictedRef.current?.velocityZ ?? 0) > 0.08
          : entity.moving;
        const stride = moving ? (running ? 11 : 7) : 1.3;
        visual.legs.forEach((leg, index) => { leg.rotation.x = moving ? Math.sin(animationTime * stride + visual!.phase + index * Math.PI) * (running ? 0.62 : 0.43) : Math.sin(animationTime * 1.4 + visual!.phase + index) * 0.035; });
        visual.arms.forEach((arm, index) => { arm.rotation.x = moving ? -Math.sin(animationTime * stride + visual!.phase + index * Math.PI) * (running ? 0.64 : 0.42) : Math.sin(animationTime * 1.2 + visual!.phase + index) * 0.035; });
        const bob = entity.renderType === 'AVATAR' && moving ? Math.abs(Math.sin(animationTime * stride * 2)) * 0.055 : 0;
        visual.root.position.y = groundY + bob;
        setOpacity(visual, entity.camouflaged || !entity.connected);
      }
      for (const effect of current.effects) addEffect(effect);
      for (const [id, effect] of effects) {
        if (effect.expiresAt <= now) { scene.remove(effect.root); disposeObject(effect.root); effects.delete(id); continue; }
        const life = clamp((effect.expiresAt - now) / HIDE_SEEK_RULES.abilities.DECOY.durationMs, 0, 1);
        const wobble = Math.sin(animationTime * 3.8 + id.length) * 0.12;
        effect.root.rotation.y += delta * 0.8;
        effect.root.scale.setScalar(0.85 + (1 - life) * 0.42 + wobble);
        effect.root.position.y = 0.05 + Math.sin(animationTime * 2.8 + id.length) * 0.12;
      }
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      window.cancelAnimationFrame(raf);
      resizeObserver?.disconnect();
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      if (document.pointerLockElement === renderer.domElement) document.exitPointerLock();
      const geometries = new Set<THREE.BufferGeometry>();
      const materials = new Set<THREE.Material>();
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          geometries.add(object.geometry);
          if (Array.isArray(object.material)) object.material.forEach((mat) => materials.add(mat));
          else materials.add(object.material);
        }
      });
      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach((mat) => mat.dispose());
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [quality]);

  return (
    <div ref={hostRef} className="hide-seek-game-scene" style={{ position: 'relative', width: '100%', height: '100%', minHeight: 280, overflow: 'hidden', background: '#b8e5ef' }}>
      <div
        aria-live="polite"
        role="status"
        style={{
          position: 'absolute', inset: 0, zIndex: 2, display: isConnected ? 'none' : 'grid',
          placeItems: 'center', padding: 24, pointerEvents: 'none',
          background: 'rgba(19, 44, 56, 0.54)', color: '#fff7df', textAlign: 'center',
          font: '600 16px/1.5 system-ui, sans-serif', textShadow: '0 2px 8px rgba(0,0,0,.35)',
        }}
      >
        <span><strong style={{ display: 'block', fontSize: 21 }}>Reconectando…</strong>La partida está pausada mientras vuelve la conexión.</span>
      </div>
    </div>
  );
}
