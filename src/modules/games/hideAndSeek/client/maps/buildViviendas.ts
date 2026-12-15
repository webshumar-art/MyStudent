import * as THREE from 'three';
import type { HideSeekQuality } from '../../../../../games/hideAndSeek/config.ts';
import type { HideSeekMapDefinition } from '../../../../../games/hideAndSeek/maps.ts';
import { box, createPropModel, material } from '../props.ts';
import { addBenchAt, addColliderBuilding, addColliderPlanter, addDecoLamp, addGroundAndWalls } from './mapHelpers.ts';

export function buildViviendasMap(map: HideSeekMapDefinition, _quality: HideSeekQuality): THREE.Group {
  const group = new THREE.Group();
  addGroundAndWalls(group, map, '#d6b48a', '#b69870');

  // Residential paved street lanes
  const streetMat = material('#cbd5e1', 0.85);
  const laneA = box(68, 0.04, 5.2, streetMat, 0, -0.02, 0);
  laneA.castShadow = false;
  const laneB = box(5.2, 0.04, 68, streetMat, 0, -0.02, 0);
  laneB.castShadow = false;
  group.add(laneA, laneB);

  // 4 Townhouses matching colliders
  addColliderBuilding(group, -26, -13, -24, -13, 5.4, '#fef3c7', '#c2410c', '#bae6fd');
  addColliderBuilding(group, 13, 26, -24, -13, 5.4, '#fde68a', '#9a3412', '#bae6fd');
  addColliderBuilding(group, -26, -13, 12, 23, 5.4, '#ffedd5', '#b45309', '#bae6fd');
  addColliderBuilding(group, 13, 26, 12, 23, 5.4, '#e0f2fe', '#0369a1', '#f8fafc');

  // Central neighborhood pergola
  const pergola = new THREE.Group();
  const timber = material('#9a5b32', 0.82);
  for (const [px, pz] of [[-3.5, -3], [3.5, -3], [-3.5, 3], [3.5, 3]] as const) {
    pergola.add(box(0.45, 3.4, 0.45, timber, px, 1.7, pz));
  }
  pergola.add(box(7.8, 0.32, 6.8, material('#b45309'), 0, 3.55, 0));
  group.add(pergola);

  // Garden sheds
  addColliderBuilding(group, -30, -25.5, -3.5, 2.5, 2.8, '#d97706', '#78350f', '#fef3c7');
  addColliderBuilding(group, 25.5, 30, -2.5, 3.5, 2.8, '#d97706', '#78350f', '#fef3c7');

  // Dividing hedges & benches
  addColliderPlanter(group, -6, 6, -17, -15.4, '#78350f', '#22c55e');
  addColliderPlanter(group, -6, 6, 15.4, 17, '#78350f', '#22c55e');
  addBenchAt(group, -11, -8.5, -8, -6);
  addBenchAt(group, 8.5, 11, 6, 8);

  const b1 = createPropModel('BARREL', 1);
  b1.position.set(-24, 0, -10.5);
  const s1 = createPropModel('SOFA', 1);
  s1.position.set(11, 0, -10.5);
  group.add(b1, s1);

  for (const [lx, lz] of [[-10, -10], [10, -10], [-10, 10], [10, 10]] as const) {
    addDecoLamp(group, lx, lz);
  }

  return group;
}
