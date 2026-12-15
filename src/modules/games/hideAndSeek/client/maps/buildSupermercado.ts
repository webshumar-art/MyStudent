import * as THREE from 'three';
import type { HideSeekQuality } from '../../../../../games/hideAndSeek/config.ts';
import type { HideSeekMapDefinition } from '../../../../../games/hideAndSeek/maps.ts';
import { box, createPropModel, material } from '../props.ts';
import { addGroundAndWalls } from './mapHelpers.ts';

export function buildSupermercadoMap(map: HideSeekMapDefinition, _quality: HideSeekQuality): THREE.Group {
  const group = new THREE.Group();
  addGroundAndWalls(group, map, '#f1f5f9', '#cbd5e1');

  // Floor aisle markings
  const tileAccent = box(48, 0.03, 30, material('#f8fafc', 0.65), 0, -0.02, -4);
  tileAccent.castShadow = false;
  group.add(tileAccent);

  // 4 Tall supermarket aisles matching colliders
  const aislePositions = [-19, -8, 8, 19];
  const shelfBody = material('#f8fafc', 0.5);
  const shelfTop = material('#10b981', 0.55);
  const itemColors = ['#f97316', '#ef4444', '#3b82f6', '#eab308'];

  aislePositions.forEach((ax, idx) => {
    const aisle = new THREE.Group();
    aisle.position.set(ax, 0, -6);
    aisle.add(box(3.8, 2.7, 21.6, shelfBody, 0, 1.35, 0));
    aisle.add(box(4.0, 0.3, 21.8, shelfTop, 0, 2.85, 0));
    // Stock stripes on sides
    for (let row = 0; row < 3; row += 1) {
      aisle.add(box(3.96, 0.25, 20, material(itemColors[(idx + row) % itemColors.length], 0.65), 0, 0.7 + row * 0.75, 0));
    }
    group.add(aisle);
  });

  // Central promo island
  group.add(box(4.2, 1.35, 4.8, material('#fef08a', 0.65), 0, 0.68, -6));
  group.add(box(4.4, 0.25, 5.0, material('#ef4444', 0.5), 0, 1.45, -6));

  // Produce bins left & right
  group.add(box(3.4, 1.1, 7.8, material('#22c55e', 0.75), -26.75, 0.55, -8));
  group.add(box(3.4, 1.1, 7.8, material('#f97316', 0.75), 26.75, 0.55, -8));

  // Refrigerated back wall
  group.add(box(27.8, 3.2, 2.9, material('#bae6fd', 0.35, { emissive: '#0284c7', emissiveIntensity: 0.12 }), 0, 1.6, -25));

  // 4 Checkout lanes
  for (const cx of [-15.5, -5.5, 5.5, 15.5]) {
    group.add(box(4.8, 1.05, 3.8, material('#334155', 0.55), cx, 0.52, 16));
    group.add(box(1.4, 0.9, 1.2, material('#0f172a', 0.4), cx, 1.45, 16));
  }

  // Decorative shopping carts
  for (const [sx, sz] of [[-22, 22], [22, 22], [-13.5, 9], [13.5, 9]] as const) {
    const cart = createPropModel('SHOPPING_CART', 1);
    cart.position.set(sx, 0, sz);
    group.add(cart);
  }

  return group;
}
