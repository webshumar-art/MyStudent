import * as THREE from 'three';
import type { HideSeekQuality } from '../../../../../games/hideAndSeek/config.ts';
import type { HideSeekMapDefinition } from '../../../../../games/hideAndSeek/maps.ts';
import { box, createPropModel, material } from '../props.ts';
import {
  addBenchAt,
  addColliderBuilding,
  addColliderPlanter,
  addDecoLamp,
  addGroundAndWalls,
} from './mapHelpers.ts';

export function buildCiudadMap(map: HideSeekMapDefinition, _quality: HideSeekQuality): THREE.Group {
  const group = new THREE.Group();
  addGroundAndWalls(group, map, '#64748b', '#475569');

  // Roads & zebra crossings
  const roadMat = material('#475569', 0.9);
  const stripeMat = material('#f8fafc', 0.7);
  const roadH = box(70, 0.04, 7.2, roadMat, 0, -0.03, 0);
  roadH.castShadow = false;
  const roadV = box(7.2, 0.04, 70, roadMat, 0, -0.03, 0);
  roadV.castShadow = false;
  group.add(roadH, roadV);

  for (let i = -2; i <= 2; i += 1) {
    group.add(box(0.7, 0.05, 3.2, stripeMat, i * 1.2, -0.01, -9));
    group.add(box(0.7, 0.05, 3.2, stripeMat, i * 1.2, -0.01, 9));
  }

  // City buildings matching colliders
  addColliderBuilding(group, -24, -12, -22, -12, 7.5, '#e2e8f0', '#334155', '#38bdf8');
  addColliderBuilding(group, 11, 23, -21, -11, 5.2, '#fde68a', '#b45309', '#fef3c7');
  addColliderBuilding(group, -25, -13, 10, 21, 6.4, '#cbd5e1', '#1e293b', '#93c5fd');
  addColliderBuilding(group, 12, 25, 11, 22, 5.8, '#fecaca', '#991b1b', '#e0f2fe');

  // Center kiosk
  addColliderBuilding(group, -3.2, 3.2, -3.2, 3.2, 3.4, '#1e293b', '#0ea5e9', '#bae6fd');

  // Bus stops
  addColliderBuilding(group, -30, -26.5, -4, 4, 2.8, '#38bdf8', '#0369a1', '#e0f2fe');
  addColliderBuilding(group, 26.5, 30, -4, 4, 2.8, '#38bdf8', '#0369a1', '#e0f2fe');

  // Planters & benches
  addColliderPlanter(group, -9, -5.5, -9, -6, '#94a3b8', '#22c55e');
  addColliderPlanter(group, 5.5, 9, -9, -6, '#94a3b8', '#22c55e');
  addColliderPlanter(group, -9, -5.5, 6, 9, '#94a3b8', '#22c55e');
  addColliderPlanter(group, 5.5, 9, 6, 9, '#94a3b8', '#22c55e');
  addBenchAt(group, -2.2, 2.2, -17, -15.4);
  addBenchAt(group, -2.2, 2.2, 15.4, 17);

  // Crate clusters
  const c1 = createPropModel('CRATE', 1.15);
  c1.position.set(-17.75, 0, -2.25);
  const c2 = createPropModel('CRATE', 1.15);
  c2.position.set(17.75, 0, 2.25);
  group.add(c1, c2);

  // Street props & lamps for atmosphere
  for (const [lx, lz] of [[-10, -14], [10, -14], [-10, 14], [10, 14]] as const) {
    addDecoLamp(group, lx, lz);
  }
  const hyd = createPropModel('HYDRANT', 1);
  hyd.position.set(-11, 0, -10.5);
  const cone = createPropModel('CONE', 1);
  cone.position.set(10.5, 0, 10.5);
  const bin = createPropModel('TRASH_CAN', 1);
  bin.position.set(-11.5, 0, 10.5);
  group.add(hyd, cone, bin);

  return group;
}
