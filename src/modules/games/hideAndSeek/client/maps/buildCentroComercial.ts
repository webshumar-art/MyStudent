import * as THREE from 'three';
import type { HideSeekQuality } from '../../../../../games/hideAndSeek/config.ts';
import type { HideSeekMapDefinition } from '../../../../../games/hideAndSeek/maps.ts';
import { box, createPropModel, cylinder, material } from '../props.ts';
import { addColliderBuilding, addColliderPlanter, addGroundAndWalls } from './mapHelpers.ts';

export function buildCentroComercialMap(map: HideSeekMapDefinition, _quality: HideSeekQuality): THREE.Group {
  const group = new THREE.Group();
  addGroundAndWalls(group, map, '#cbd5e1', '#94a3b8');

  // Polished atrium floor crossways
  const runwayA = box(64, 0.03, 9, material('#f8fafc', 0.4), 0, -0.02, 0);
  runwayA.castShadow = false;
  const runwayB = box(9, 0.03, 64, material('#f8fafc', 0.4), 0, -0.02, 0);
  runwayB.castShadow = false;
  group.add(runwayA, runwayB);

  // Storefronts matching colliders
  addColliderBuilding(group, -26, -13, -25, -14, 6.2, '#fce7f3', '#db2777', '#fbcfe8');
  addColliderBuilding(group, 13, 26, -25, -14, 6.2, '#dbeafe', '#2563eb', '#93c5fd');
  addColliderBuilding(group, -26, -13, 13, 24, 5.8, '#fef3c7', '#d97706', '#fde68a');
  addColliderBuilding(group, 13, 26, 13, 24, 6.8, '#312e81', '#1e1b4b', '#a5b4fc');

  // Central atrium kiosk
  group.add(cylinder(3.9, 4.1, 1.35, material('#0f172a', 0.35), 0, 0.68, 0, 16));
  group.add(cylinder(2.2, 2.5, 2.2, material('#38bdf8', 0.25, { emissive: '#0284c7', emissiveIntensity: 0.22 }), 0, 2.4, 0, 16));

  // Promotional display islands
  group.add(box(4.4, 2.1, 5.8, material('#f472b6', 0.55), -17.75, 1.05, 0));
  group.add(box(4.4, 2.1, 5.8, material('#818cf8', 0.55), 17.75, 1.05, 0));

  // Indoor planters & lounge sofas
  addColliderPlanter(group, -5, 5, -17.5, -15, '#e2e8f0', '#22c55e');
  addColliderPlanter(group, -5, 5, 15, 17.5, '#e2e8f0', '#22c55e');

  const sofaW = createPropModel('SOFA', 1.4);
  sofaW.position.set(-6.75, 0, 8.5);
  const sofaE = createPropModel('SOFA', 1.4);
  sofaE.position.set(6.75, 0, -8.5);
  group.add(sofaW, sofaE);

  for (const [kx, kz] of [[-9, -6], [9, 6]] as const) {
    const totem = createPropModel('KIOSK_STAND', 1);
    totem.position.set(kx, 0, kz);
    group.add(totem);
  }

  return group;
}
