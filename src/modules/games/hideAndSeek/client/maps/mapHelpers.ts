import * as THREE from 'three';
import type { HideSeekQuality } from '../../../../../games/hideAndSeek/config.ts';
import type { HideSeekMapDefinition } from '../../../../../games/hideAndSeek/maps.ts';
import { box, cylinder, material, mesh } from '../props.ts';

export function addGroundAndWalls(
  group: THREE.Group,
  map: HideSeekMapDefinition,
  wallColor = '#cbd5e1',
  trimColor = '#64748b'
) {
  const half = map.halfSize;
  const floor = mesh(
    new THREE.PlaneGeometry(half * 2, half * 2),
    material(map.groundColor, 0.88),
    0,
    -0.06,
    0
  );
  floor.rotation.x = -Math.PI / 2;
  floor.castShadow = false;
  group.add(floor);

  const apron = mesh(
    new THREE.PlaneGeometry(half * 2 + 28, half * 2 + 28),
    material(trimColor, 0.92),
    0,
    -0.12,
    0
  );
  apron.rotation.x = -Math.PI / 2;
  apron.castShadow = false;
  group.add(apron);

  const wallMat = material(wallColor, 0.85);
  const thick = 0.8;
  const h = 1.6;
  group.add(box(half * 2 + thick * 2, h, thick, wallMat, 0, h / 2, -half - thick / 2));
  group.add(box(half * 2 + thick * 2, h, thick, wallMat, 0, h / 2, half + thick / 2));
  group.add(box(thick, h, half * 2, wallMat, -half - thick / 2, h / 2, 0));
  group.add(box(thick, h, half * 2, wallMat, half + thick / 2, h / 2, 0));
}

export function addColliderBuilding(
  group: THREE.Group,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  height: number,
  wallColor: string,
  roofColor: string,
  windowColor = '#93c5fd'
) {
  const w = maxX - minX;
  const d = maxZ - minZ;
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;
  const bGroup = new THREE.Group();
  bGroup.position.set(cx, 0, cz);
  bGroup.add(box(w, height, d, material(wallColor, 0.82), 0, height / 2, 0));
  bGroup.add(box(w + 0.5, 0.45, d + 0.5, material(roofColor, 0.72), 0, height + 0.22, 0));
  const winMat = material(windowColor, 0.35, { metalness: 0.15 });
  const cols = Math.max(1, Math.floor(w / 3.4));
  for (let i = 0; i < cols; i += 1) {
    const wx = -w / 2 + ((i + 0.5) * w) / cols;
    bGroup.add(box(1.15, 0.95, d + 0.12, winMat, wx, height * 0.58, 0));
  }
  group.add(bGroup);
}

export function addInstancedTrees(
  group: THREE.Group,
  positions: ReadonlyArray<{ x: number; z: number; scale?: number }>,
  quality: HideSeekQuality
) {
  if (positions.length === 0) return;
  const segments = quality === 'HIGH' ? 12 : 8;
  const trunkGeo = new THREE.CylinderGeometry(0.32, 0.46, 2.4, 8);
  const trunkMat = material('#8f6040', 0.88);
  const canopyGeo = new THREE.SphereGeometry(1.55, segments, Math.max(6, segments - 2));
  const canopyMat = material('#56a360', 0.82);

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, positions.length);
  const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, positions.length);
  trunks.castShadow = true;
  trunks.receiveShadow = true;
  canopies.castShadow = true;
  canopies.receiveShadow = true;

  const dummy = new THREE.Object3D();
  positions.forEach((p, idx) => {
    const sc = p.scale ?? 1;
    dummy.position.set(p.x, 1.2 * sc, p.z);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    trunks.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(p.x, 3.05 * sc, p.z);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    canopies.setMatrixAt(idx, dummy.matrix);
  });
  trunks.instanceMatrix.needsUpdate = true;
  canopies.instanceMatrix.needsUpdate = true;
  trunks.computeBoundingSphere();
  canopies.computeBoundingSphere();
  group.add(trunks, canopies);
}

export function addColliderPlanter(
  group: THREE.Group,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  potColor = '#c88357',
  bushColor = '#4f9f60'
) {
  const w = maxX - minX;
  const d = maxZ - minZ;
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;
  const p = new THREE.Group();
  p.position.set(cx, 0, cz);
  p.add(box(w, 0.65, d, material(potColor, 0.82), 0, 0.32, 0));
  p.add(box(Math.max(0.3, w - 0.35), 0.72, Math.max(0.3, d - 0.35), material(bushColor, 0.86), 0, 0.88, 0));
  group.add(p);
}

export function addBenchAt(group: THREE.Group, minX: number, maxX: number, minZ: number, maxZ: number) {
  const w = maxX - minX;
  const d = maxZ - minZ;
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;
  const wood = material('#d39a59', 0.8);
  const iron = material('#334155', 0.45);
  const b = new THREE.Group();
  b.position.set(cx, 0, cz);
  b.add(box(w, 0.16, d, wood, 0, 0.56, 0));
  b.add(box(w * 0.85, 0.42, d * 0.65, iron, 0, 0.25, 0));
  if (w >= d) {
    b.add(box(w, 0.48, 0.14, wood, 0, 0.86, -d * 0.38));
  } else {
    b.add(box(0.14, 0.48, d, wood, -w * 0.38, 0.86, 0));
  }
  group.add(b);
}

export function addDecoLamp(group: THREE.Group, x: number, z: number) {
  const pole = material('#1e293b', 0.4, { metalness: 0.4 });
  const bulb = material('#fef08a', 0.25, { emissive: '#f59e0b', emissiveIntensity: 0.45 });
  const lamp = new THREE.Group();
  lamp.position.set(x, 0, z);
  lamp.add(cylinder(0.1, 0.16, 2.8, pole, 0, 1.4, 0, 8));
  lamp.add(mesh(new THREE.SphereGeometry(0.24, 10, 8), bulb, 0, 2.95, 0));
  group.add(lamp);
}
