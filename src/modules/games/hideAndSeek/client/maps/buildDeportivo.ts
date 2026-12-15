import * as THREE from 'three';
import type { HideSeekQuality } from '../../../../../games/hideAndSeek/config.ts';
import type { HideSeekMapDefinition } from '../../../../../games/hideAndSeek/maps.ts';
import { box, createPropModel, material } from '../props.ts';
import { addColliderBuilding, addGroundAndWalls } from './mapHelpers.ts';

export function buildDeportivoMap(map: HideSeekMapDefinition, _quality: HideSeekQuality): THREE.Group {
  const group = new THREE.Group();
  addGroundAndWalls(group, map, '#0284c7', '#334155');

  // Painted multi-sport court lines
  const lineMat = material('#f8fafc', 0.6);
  const courtBoundaryN = box(28, 0.04, 0.25, lineMat, 0, -0.02, -13.5);
  const courtBoundaryS = box(28, 0.04, 0.25, lineMat, 0, -0.02, 13.5);
  const courtMid = box(28, 0.04, 0.22, lineMat, 0, -0.02, 0);
  const courtW = box(0.25, 0.04, 27, lineMat, -14, -0.02, 0);
  const courtE = box(0.25, 0.04, 27, lineMat, 14, -0.02, 0);
  [courtBoundaryN, courtBoundaryS, courtMid, courtW, courtE].forEach((m) => {
    m.castShadow = false;
    group.add(m);
  });

  // Bleachers west & east matching colliders
  for (const sideX of [-24.5, 24.5]) {
    const dir = sideX < 0 ? 1 : -1;
    for (let step = 0; step < 3; step += 1) {
      group.add(
        box(2.2, 0.8 + step * 0.75, 31.6, material(step % 2 ? '#0ea5e9' : '#0369a1', 0.6), sideX - dir * (2.2 - step * 2.1), (0.8 + step * 0.75) / 2, 0)
      );
    }
  }

  // Locker room & gym buildings
  addColliderBuilding(group, -25, -12, -27, -21, 4.8, '#e2e8f0', '#0284c7', '#bae6fd');
  addColliderBuilding(group, 12, 25, -27, -21, 5.2, '#f1f5f9', '#0f172a', '#38bdf8');

  // Scoreboard tower
  group.add(box(7.8, 3.8, 2.2, material('#0f172a', 0.4), 0, 1.9, -23.75));
  group.add(box(6.4, 1.8, 2.35, material('#38bdf8', 0.25, { emissive: '#0284c7', emissiveIntensity: 0.3 }), 0, 2.3, -23.75));

  // Goals north & south
  const postMat = material('#f8fafc', 0.4);
  for (const gz of [-14.1, 14.1]) {
    group.add(box(8.8, 2.2, 1.5, material('#334155', 0.85, { transparent: true, opacity: 0.5 }), 0, 1.1, gz));
    group.add(box(8.8, 0.24, 0.24, postMat, 0, 2.2, gz));
  }

  // Team benches & sports props
  group.add(box(2.2, 0.75, 7.6, material('#eab308', 0.65), -13.75, 0.38, 0));
  group.add(box(2.2, 0.75, 7.6, material('#ef4444', 0.65), 13.75, 0.38, 0));

  const rack = createPropModel('BALL_RACK', 1.25);
  rack.position.set(-22.75, 0, 21.25);
  const crate = createPropModel('CRATE', 1.2);
  crate.position.set(22.75, 0, 21.25);
  group.add(rack, crate);

  for (const [cx, cz] of [[-8, -7], [8, -7], [-8, 7], [8, 7]] as const) {
    const cone = createPropModel('CONE', 1);
    cone.position.set(cx, 0, cz);
    group.add(cone);
  }

  return group;
}
