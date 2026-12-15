import * as THREE from 'three';
import type { HideSeekQuality } from '../../../../../games/hideAndSeek/config.ts';
import type { HideSeekMapDefinition } from '../../../../../games/hideAndSeek/maps.ts';
import { HIDE_SEEK_WORLD } from '../../../../../games/hideAndSeek/world.ts';
import { box, createPropModel, cylinder, material, mesh } from '../props.ts';
import { addGroundAndWalls, addInstancedTrees } from './mapHelpers.ts';

export function buildParqueMap(map: HideSeekMapDefinition, quality: HideSeekQuality): THREE.Group {
  const group = new THREE.Group();
  const high = quality === 'HIGH';
  addGroundAndWalls(group, map, '#d9c89b', '#c2b086');

  const pathMat = material('#e9c992');
  const wood = material('#d39a59');
  const darkWood = material('#885b3b');
  const stone = material('#bea982');

  const path = (x: number, z: number, w: number, d: number, yaw = 0) => {
    const p = box(w, 0.08, d, pathMat, x, -0.02, z);
    p.rotation.y = yaw;
    p.castShadow = false;
    group.add(p);
  };
  path(0, 0, 3.2, 51);
  path(0, 0, 50, 3.2);
  path(-14, -4, 2.6, 17, -0.52);
  path(14, -3, 2.6, 18, 0.5);
  path(-13, 13, 2.5, 19, 0.48);
  path(14, 14, 2.5, 19, -0.5);

  // Pavilion
  const pavilion = new THREE.Group();
  pavilion.position.set(-14, 0, -14.5);
  pavilion.add(box(11.5, 0.32, 8.5, material('#c77e4c'), 0, 0.18, 0));
  pavilion.add(box(12.3, 0.22, 9.3, material('#edc47b'), 0, 0.42, 0));
  for (const x of [-5.15, 5.15]) {
    for (const z of [-3.7, 3.7]) {
      pavilion.add(box(0.34, 3.6, 0.34, material('#f5dca5'), x, 2.2, z));
    }
  }
  pavilion.add(box(12.8, 0.38, 9.8, material('#d85e4e'), 0, 4.2, 0));
  group.add(pavilion);

  // Reading Hut
  const hut = new THREE.Group();
  hut.position.set(14, 0, -13);
  hut.add(cylinder(4.5, 4.5, 0.22, material('#f0d59d'), 0, 0.13, 0, 20));
  hut.add(cylinder(3.9, 4.15, 3.1, material('#f6e5c7'), 0, 1.75, 0, 18));
  hut.add(mesh(new THREE.ConeGeometry(4.8, 2.7, 18), material('#59a9a1'), 0, 4.62, 0));
  group.add(hut);

  // Clubhouse
  const club = new THREE.Group();
  club.position.set(24, 0, 12.5);
  club.add(box(9.2, 4.8, 8.5, material('#e7aa68'), 0, 2.4, 0));
  club.add(box(9.8, 0.45, 9.1, material('#c76c4c'), 0, 4.9, 0));
  group.add(club);

  // Fountain
  const fountain = new THREE.Group();
  fountain.position.set(0, 0, 4);
  fountain.add(cylinder(3.2, 3.4, 0.58, stone, 0, 0.29, 0, 24));
  fountain.add(cylinder(2.6, 2.7, 0.08, material('#79cfe0', 0.22), 0, 0.6, 0, 24));
  fountain.add(cylinder(0.65, 0.9, 1.25, material('#eee0bd'), 0, 1.05, 0, 14));
  fountain.add(mesh(
    new THREE.SphereGeometry(0.26, 10, 8),
    material('#8be3ed', 0.18, { emissive: '#36b4c7', emissiveIntensity: 0.32 }),
    0,
    2.1,
    0
  ));
  group.add(fountain);

  // Pond
  const pond = new THREE.Group();
  pond.position.set(13, 0, 14.5);
  const water = mesh(new THREE.CircleGeometry(4.9, 28), material('#67c7d2', 0.2), 0, -0.02, 0);
  water.rotation.x = -Math.PI / 2;
  pond.add(water);
  const ring = mesh(new THREE.RingGeometry(4.7, 5.2, 28), material('#c2a979'), 0, -0.01, 0);
  ring.rotation.x = -Math.PI / 2;
  pond.add(ring);
  group.add(pond);

  // Instanced Trees aligned to park colliders
  addInstancedTrees(group, HIDE_SEEK_WORLD.trees.slice(0, 10), quality);

  // Benches & planters
  HIDE_SEEK_WORLD.benches.forEach((point, i) => {
    const bench = createPropModel('BENCH', 1.15);
    bench.position.set(point.x, 0, point.z);
    bench.rotation.y = i % 2 ? Math.PI / 2 : 0;
    group.add(bench);
  });
  HIDE_SEEK_WORLD.planters.forEach((point) => {
    const top = createPropModel('TOPIARY', 1.1);
    top.position.set(point.x, 0, point.z);
    group.add(top);
  });

  if (high) {
    const sign = new THREE.Group();
    sign.position.set(0, 0, 29.3);
    sign.add(box(2.6, 1.5, 0.2, material('#f4d98f'), 0, 2.1, 0));
    sign.add(box(0.16, 2.2, 0.16, darkWood, -0.8, 1.1, 0));
    sign.add(box(0.16, 2.2, 0.16, darkWood, 0.8, 1.1, 0));
    group.add(sign);
  }

  for (const [x, z] of [[-2, -20], [2, -20], [-20, 2], [20, 2]] as const) {
    const lamp = new THREE.Group();
    lamp.position.set(x, 0, z);
    lamp.add(cylinder(0.09, 0.14, 2.25, wood, 0, 1.12, 0, 8));
    lamp.add(mesh(new THREE.SphereGeometry(0.22, 8, 7), material('#fff0ae', 0.4, { emissive: '#f6c75c', emissiveIntensity: 0.35 }), 0, 2.4, 0));
    group.add(lamp);
  }

  return group;
}
