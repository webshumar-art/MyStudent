import * as THREE from 'three';
import {
  DEFAULT_GAME_APPEARANCE,
  type GameAvatarAppearance,
} from '../../../../games/hideAndSeek/cosmetics.ts';
import type { HideSeekProp } from '../../../../games/hideAndSeek/protocol.ts';

export interface VisualEntity {
  root: THREE.Group;
  type: string;
  legs: THREE.Group[];
  arms: THREE.Group[];
  trailMeshes: THREE.Mesh[];
  baseMaterials: Array<{ material: THREE.Material; opacity: number; transparent: boolean }>;
  phase: number;
  appearanceKey?: string;
}

export function material(
  color: THREE.ColorRepresentation,
  roughness = 0.84,
  extra: THREE.MeshStandardMaterialParameters = {}
) {
  return new THREE.MeshStandardMaterial({ color, roughness, ...extra });
}

export function mesh(geometry: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const item = new THREE.Mesh(geometry, mat);
  item.position.set(x, y, z);
  item.castShadow = true;
  item.receiveShadow = true;
  return item;
}

export function box(w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0) {
  return mesh(new THREE.BoxGeometry(w, h, d), mat, x, y, z);
}

export function cylinder(
  rt: number,
  rb: number,
  h: number,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  radial = 12
) {
  return mesh(new THREE.CylinderGeometry(rt, rb, h, radial), mat, x, y, z);
}

export function detectSoftwareWebGL(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
    if (debugExt) {
      const rendererStr = String(gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL) || '');
      if (/SwiftShader|llvmpipe|Software|Microsoft Basic Render/i.test(rendererStr)) {
        return true;
      }
    }
    const baseRenderer = String(gl.getParameter(gl.RENDERER) || '');
    return /SwiftShader|llvmpipe|Software/i.test(baseRenderer);
  } catch {
    return false;
  }
}

export function disposeObject(root: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  root.traverse((object) => {
    if (object instanceof THREE.Mesh || object instanceof THREE.InstancedMesh) {
      geometries.add(object.geometry);
      if (Array.isArray(object.material)) {
        object.material.forEach((mat) => materials.add(mat));
      } else {
        materials.add(object.material);
      }
    }
  });
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((mat) => mat.dispose());
}

export function createPropModel(type: HideSeekProp, scale = 1): THREE.Group {
  const root = new THREE.Group();
  const wood = material('#bb7745');
  const darkWood = material('#865433');
  const lightWood = material('#d99a5d');
  const metal = material('#657d8a', 0.42, { metalness: 0.35 });
  const leaf = material('#58a66a');
  const cream = material('#f2e1b8');

  switch (type) {
    case 'CRATE': {
      root.add(box(1.08, 1.05, 1.08, wood, 0, 0.53, 0));
      for (let i = -1; i <= 1; i += 1) {
        root.add(box(0.12, 1.06, 1.1, lightWood, i * 0.34, 0.53, 0.56));
        root.add(box(1.1, 1.06, 0.12, lightWood, 0.56, 0.53, i * 0.34));
      }
      const braceA = box(1.42, 0.13, 0.14, lightWood, 0, 0.53, 0.58);
      braceA.rotation.z = Math.PI / 4;
      const braceB = box(1.42, 0.13, 0.14, lightWood, 0, 0.53, 0.58);
      braceB.rotation.z = -Math.PI / 4;
      root.add(braceA, braceB);
      break;
    }
    case 'BARREL': {
      root.add(cylinder(0.5, 0.44, 1.18, darkWood, 0, 0.59, 0, 12));
      root.add(cylinder(0.49, 0.49, 0.08, metal, 0, 0.27, 0, 12));
      root.add(cylinder(0.52, 0.52, 0.08, metal, 0, 0.89, 0, 12));
      root.add(cylinder(0.43, 0.43, 0.035, lightWood, 0, 1.19, 0, 12));
      break;
    }
    case 'TOPIARY': {
      root.add(cylinder(0.24, 0.28, 0.42, material('#c57d47'), 0, 0.21, 0, 10));
      root.add(cylinder(0.09, 0.12, 0.32, material('#795137'), 0, 0.58, 0, 8));
      root.add(mesh(new THREE.SphereGeometry(0.48, 12, 10), leaf, 0, 0.99, 0));
      root.add(mesh(new THREE.SphereGeometry(0.33, 10, 8), material('#6dbd73'), 0.2, 1.28, 0.03));
      root.add(mesh(new THREE.SphereGeometry(0.27, 10, 8), material('#47985d'), -0.22, 1.31, 0.02));
      break;
    }
    case 'STATUE': {
      root.add(cylinder(0.42, 0.48, 0.24, material('#768fa0'), 0, 0.12, 0, 12));
      const body = mesh(new THREE.SphereGeometry(0.42, 12, 10), material('#9cb2bd'), 0, 0.66, 0);
      body.scale.set(0.72, 1.12, 0.66);
      root.add(body);
      root.add(mesh(new THREE.SphereGeometry(0.3, 12, 10), material('#bacbd0'), 0, 1.28, 0.02));
      root.add(mesh(new THREE.SphereGeometry(0.12, 8, 6), cream, 0, 1.3, 0.28));
      break;
    }
    case 'BENCH': {
      root.add(box(1.5, 0.12, 0.58, lightWood, 0, 0.52, 0));
      root.add(box(1.5, 0.46, 0.1, wood, 0, 0.82, -0.24));
      for (const lx of [-0.58, 0.58]) {
        root.add(box(0.1, 0.52, 0.52, metal, lx, 0.26, 0));
      }
      break;
    }
    case 'HYDRANT': {
      const red = material('#dc2626', 0.48);
      root.add(cylinder(0.26, 0.3, 0.18, metal, 0, 0.09, 0, 12));
      root.add(cylinder(0.2, 0.22, 0.68, red, 0, 0.5, 0, 12));
      root.add(mesh(new THREE.SphereGeometry(0.21, 10, 8), red, 0, 0.86, 0));
      root.add(cylinder(0.08, 0.08, 0.14, cream, 0, 1.05, 0, 8));
      const nozzle = cylinder(0.07, 0.07, 0.58, metal, 0, 0.66, 0, 8);
      nozzle.rotation.z = Math.PI / 2;
      root.add(nozzle);
      break;
    }
    case 'TRASH_CAN': {
      const bin = material('#334155', 0.5, { metalness: 0.3 });
      root.add(cylinder(0.36, 0.31, 0.92, bin, 0, 0.46, 0, 14));
      root.add(cylinder(0.4, 0.4, 0.1, material('#1e293b', 0.4), 0, 0.96, 0, 14));
      root.add(box(0.22, 0.06, 0.08, metal, 0, 1.04, 0));
      break;
    }
    case 'CONE': {
      const orange = material('#f97316', 0.55);
      root.add(box(0.68, 0.07, 0.68, material('#1f2937'), 0, 0.035, 0));
      root.add(cylinder(0.06, 0.26, 0.88, orange, 0, 0.49, 0, 14));
      root.add(cylinder(0.14, 0.19, 0.22, material('#f8fafc', 0.4), 0, 0.48, 0, 14));
      break;
    }
    case 'DESK': {
      root.add(box(1.05, 0.09, 0.72, material('#eab378'), 0, 0.76, 0));
      root.add(box(0.92, 0.14, 0.56, darkWood, 0, 0.64, 0));
      for (const [lx, lz] of [[-0.44, -0.28], [0.44, -0.28], [-0.44, 0.28], [0.44, 0.28]] as const) {
        root.add(cylinder(0.035, 0.035, 0.74, metal, lx, 0.37, lz, 8));
      }
      root.add(box(0.4, 0.1, 0.3, material('#3b82f6'), -0.15, 0.85, 0.05));
      break;
    }
    case 'LOCKER': {
      const blue = material('#2563eb', 0.45, { metalness: 0.25 });
      root.add(box(0.76, 1.56, 0.66, blue, 0, 0.78, 0));
      root.add(box(0.64, 0.08, 0.04, material('#93c5fd'), 0, 1.32, 0.34));
      root.add(box(0.06, 0.2, 0.06, metal, 0.24, 0.84, 0.35));
      break;
    }
    case 'SHOPPING_CART': {
      const chrome = material('#cbd5e1', 0.3, { metalness: 0.7 });
      root.add(box(0.74, 0.44, 0.96, chrome, 0, 0.64, 0));
      root.add(box(0.74, 0.06, 0.96, material('#ef4444'), 0, 0.88, 0));
      root.add(cylinder(0.03, 0.03, 0.55, chrome, -0.32, 0.3, -0.4, 8));
      root.add(cylinder(0.03, 0.03, 0.55, chrome, 0.32, 0.3, -0.4, 8));
      root.add(cylinder(0.03, 0.03, 0.55, chrome, -0.32, 0.3, 0.4, 8));
      root.add(cylinder(0.03, 0.03, 0.55, chrome, 0.32, 0.3, 0.4, 8));
      root.add(box(0.76, 0.08, 0.08, material('#dc2626'), 0, 0.98, 0.54));
      break;
    }
    case 'SHELF': {
      root.add(box(1.18, 1.38, 0.56, material('#e2e8f0'), 0, 0.69, 0));
      for (const sy of [0.35, 0.78, 1.18]) {
        root.add(box(1.22, 0.07, 0.62, metal, 0, sy, 0.02));
      }
      root.add(box(0.32, 0.24, 0.24, material('#f59e0b'), -0.3, 0.94, 0.16));
      root.add(box(0.28, 0.28, 0.24, material('#10b981'), 0.25, 0.95, 0.16));
      break;
    }
    case 'LAMP': {
      const iron = material('#1e293b', 0.4, { metalness: 0.5 });
      root.add(cylinder(0.18, 0.26, 0.24, iron, 0, 0.12, 0, 10));
      root.add(cylinder(0.07, 0.1, 1.45, iron, 0, 0.88, 0, 8));
      root.add(mesh(
        new THREE.SphereGeometry(0.24, 12, 10),
        material('#fef08a', 0.3, { emissive: '#f59e0b', emissiveIntensity: 0.45 }),
        0,
        1.72,
        0
      ));
      break;
    }
    case 'SOFA': {
      const fabric = material('#6366f1', 0.85);
      root.add(box(1.42, 0.34, 0.84, fabric, 0, 0.26, 0));
      root.add(box(1.42, 0.54, 0.22, material('#4f46e5', 0.85), 0, 0.64, -0.3));
      root.add(box(0.2, 0.44, 0.82, material('#4f46e5', 0.85), -0.62, 0.48, 0));
      root.add(box(0.2, 0.44, 0.82, material('#4f46e5', 0.85), 0.62, 0.48, 0));
      break;
    }
    case 'BALL_RACK': {
      const frame = material('#0284c7', 0.45, { metalness: 0.3 });
      root.add(box(1.05, 0.08, 0.72, frame, 0, 0.16, 0));
      root.add(box(1.05, 0.75, 0.06, frame, 0, 0.55, -0.34));
      root.add(box(1.05, 0.75, 0.06, frame, 0, 0.55, 0.34));
      for (const [bx, by, col] of [
        [-0.25, 0.46, '#f97316'],
        [0.24, 0.46, '#f8fafc'],
        [0, 0.86, '#facc15'],
      ] as const) {
        root.add(mesh(new THREE.SphereGeometry(0.23, 12, 10), material(col, 0.6), bx, by, 0));
      }
      break;
    }
    case 'KIOSK_STAND': {
      root.add(box(0.86, 0.16, 0.54, metal, 0, 0.08, 0));
      root.add(box(0.72, 1.38, 0.18, material('#0f172a', 0.35), 0, 0.84, 0));
      root.add(box(0.58, 0.84, 0.21, material('#38bdf8', 0.25, { emissive: '#0284c7', emissiveIntensity: 0.35 }), 0, 0.96, 0));
      break;
    }
  }

  root.scale.setScalar(scale);
  return root;
}

export function getAppearanceKey(appearance?: GameAvatarAppearance): string {
  const a = appearance ?? DEFAULT_GAME_APPEARANCE;
  return `${a.primaryColor}|${a.secondaryColor}|${a.hairColor}|${a.skinColor}|${a.hatSlug ?? ''}|${a.accessorySlug ?? ''}|${a.trailSlug ?? ''}`;
}

export function createAvatar(appearance?: GameAvatarAppearance): VisualEntity {
  const cfg = appearance ?? DEFAULT_GAME_APPEARANCE;
  const root = new THREE.Group();
  const skin = material(cfg.skinColor);
  const shirt = material(cfg.primaryColor);
  const shorts = material(cfg.secondaryColor);
  const hair = material(cfg.hairColor);
  const white = material('#fff6dd');
  const eyes = material('#283746', 0.5);

  const torso = mesh(new THREE.CapsuleGeometry(0.32, 0.62, 4, 8), shirt, 0, 0.94, 0);
  torso.scale.set(1, 0.78, 0.8);
  root.add(torso);
  root.add(mesh(new THREE.SphereGeometry(0.31, 14, 12), skin, 0, 1.57, 0));
  const hairCap = mesh(
    new THREE.SphereGeometry(0.325, 14, 9, 0, Math.PI * 2, 0, Math.PI * 0.62),
    hair,
    0,
    1.66,
    -0.03
  );
  root.add(hairCap);
  root.add(mesh(new THREE.SphereGeometry(0.075, 8, 8), hair, 0.17, 1.78, 0.04));
  root.add(mesh(new THREE.SphereGeometry(0.055, 8, 8), white, -0.12, 1.6, 0.274));
  root.add(mesh(new THREE.SphereGeometry(0.055, 8, 8), white, 0.12, 1.6, 0.274));
  root.add(mesh(new THREE.SphereGeometry(0.027, 8, 8), eyes, -0.12, 1.59, 0.316));
  root.add(mesh(new THREE.SphereGeometry(0.027, 8, 8), eyes, 0.12, 1.59, 0.316));
  root.add(mesh(new THREE.SphereGeometry(0.055, 8, 6), material('#e27c69'), 0, 1.47, 0.3));
  root.add(box(0.19, 0.16, 0.13, material('#f6ca57'), 0, 1.19, 0.3));

  // Optional Hats
  if (cfg.hatSlug === 'game-hat-cap') {
    const capMat = material('#2563eb', 0.55);
    root.add(mesh(new THREE.SphereGeometry(0.34, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), capMat, 0, 1.7, 0));
    root.add(box(0.46, 0.05, 0.3, material('#1d4ed8'), 0, 1.74, 0.26));
  } else if (cfg.hatSlug === 'game-hat-grad') {
    const gradMat = material('#1e293b', 0.6);
    root.add(cylinder(0.24, 0.28, 0.18, gradMat, 0, 1.84, 0, 12));
    const board = box(0.66, 0.05, 0.66, gradMat, 0, 1.94, 0);
    board.rotation.y = Math.PI / 4;
    root.add(board);
    root.add(cylinder(0.03, 0.04, 0.28, material('#f59e0b', 0.4), 0.25, 1.8, 0.2, 6));
  } else if (cfg.hatSlug === 'game-hat-crown') {
    const gold = material('#fbbf24', 0.25, { metalness: 0.65, emissive: '#b45309', emissiveIntensity: 0.2 });
    root.add(cylinder(0.28, 0.24, 0.18, gold, 0, 1.9, 0, 8));
    for (let i = 0; i < 4; i += 1) {
      const a = (i / 4) * Math.PI * 2;
      root.add(mesh(new THREE.ConeGeometry(0.07, 0.18, 6), gold, Math.cos(a) * 0.2, 2.04, Math.sin(a) * 0.2));
    }
  }

  // Optional Accessories
  if (cfg.accessorySlug === 'game-acc-glasses') {
    const frame = material('#0f172a', 0.3, { metalness: 0.5 });
    root.add(box(0.14, 0.09, 0.04, frame, -0.12, 1.6, 0.315));
    root.add(box(0.14, 0.09, 0.04, frame, 0.12, 1.6, 0.315));
    root.add(box(0.1, 0.03, 0.03, frame, 0, 1.61, 0.32));
  } else if (cfg.accessorySlug === 'game-acc-backpack') {
    const pack = material('#10b981', 0.72);
    root.add(box(0.46, 0.56, 0.28, pack, 0, 0.98, -0.34));
    root.add(box(0.36, 0.22, 0.12, material('#059669'), 0, 0.86, -0.46));
  } else if (cfg.accessorySlug === 'game-acc-headphones') {
    const band = material('#8b5cf6', 0.35, { metalness: 0.4 });
    root.add(cylinder(0.11, 0.11, 0.09, band, -0.34, 1.58, 0, 10));
    root.add(cylinder(0.11, 0.11, 0.09, band, 0.34, 1.58, 0, 10));
    const arch = mesh(new THREE.TorusGeometry(0.34, 0.04, 8, 16, Math.PI), band, 0, 1.58, 0);
    arch.rotation.z = 0;
    root.add(arch);
  }

  const trailMeshes: THREE.Mesh[] = [];
  if (cfg.trailSlug) {
    const trailColor = cfg.trailSlug === 'game-trail-leaf' ? '#34d399' : '#38bdf8';
    const trailMat = material(trailColor, 0.2, { emissive: trailColor, emissiveIntensity: 0.5, transparent: true, opacity: 0.8 });
    for (let i = 0; i < 3; i += 1) {
      const orb = mesh(new THREE.SphereGeometry(0.08, 8, 6), trailMat, (i - 1) * 0.22, 0.35 + i * 0.15, -0.45 - i * 0.14);
      orb.castShadow = false;
      root.add(orb);
      trailMeshes.push(orb);
    }
  }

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

  return {
    root,
    type: 'AVATAR',
    legs,
    arms,
    trailMeshes,
    baseMaterials: mats,
    phase: Math.random() * 6,
    appearanceKey: getAppearanceKey(cfg),
  };
}
