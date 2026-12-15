import * as THREE from 'three';
import type { HideSeekQuality } from '../../../../../games/hideAndSeek/config.ts';
import type { HideSeekMapDefinition } from '../../../../../games/hideAndSeek/maps.ts';
import { box, createPropModel, cylinder, material } from '../props.ts';
import {
  addColliderBuilding,
  addColliderPlanter,
  addDecoLamp,
  addGroundAndWalls,
} from './mapHelpers.ts';

export function buildInstitutoMap(map: HideSeekMapDefinition, _quality: HideSeekQuality): THREE.Group {
  const group = new THREE.Group();
  addGroundAndWalls(group, map, '#d97757', '#94a3b8');

  // Campus courtyard walkway tiles
  const quad = box(24, 0.04, 24, material('#e2e8f0', 0.85), 0, -0.02, 0);
  quad.castShadow = false;
  group.add(quad);

  // Campus buildings
  addColliderBuilding(group, -23, -10, -22, -11, 6.2, '#e07a5f', '#7f1d1d', '#fef3c7'); // Library
  addColliderBuilding(group, 10, 23, -22, -11, 6.2, '#f1f5f9', '#3b82f6', '#bae6fd'); // Science Lab
  addColliderBuilding(group, -24, -11, 10, 21, 5.8, '#ede9fe', '#4f46e5', '#ddd6fe'); // Auditorium
  addColliderBuilding(group, 11, 24, 10, 21, 5.4, '#fef3c7', '#d97706', '#fde68a'); // Cafeteria

  // Central Founder Statue Plinth
  group.add(cylinder(2.9, 3.2, 0.65, material('#94a3b8'), 0, 0.32, 1, 16));
  const monument = createPropModel('STATUE', 1.85);
  monument.position.set(0, 0.65, 1);
  group.add(monument);

  // Locker banks matching colliders
  const lockerMat = material('#2563eb', 0.45, { metalness: 0.25 });
  group.add(box(11, 1.8, 1.5, lockerMat, 0, 0.9, -13.2));
  group.add(box(1.5, 1.8, 9, lockerMat, -16.2, 0.9, 0));
  group.add(box(1.5, 1.8, 9, lockerMat, 16.2, 0.9, 0));

  // Planters & outdoor desk islands
  addColliderPlanter(group, -8, -4.5, 13, 15.5, '#b45309', '#16a34a');
  addColliderPlanter(group, 4.5, 8, 13, 15.5, '#b45309', '#16a34a');

  for (const [dx, dz] of [[-27.5, -4], [-27.5, -1.5], [27.5, 1.5], [27.5, 4]] as const) {
    const desk = createPropModel('DESK', 1.25);
    desk.position.set(dx, 0, dz);
    group.add(desk);
  }

  for (const [lx, lz] of [[-8, -8], [8, -8], [-8, 8], [8, 8]] as const) {
    addDecoLamp(group, lx, lz);
  }

  return group;
}
