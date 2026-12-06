export const HIDE_SEEK_MAP_ID = 'my-student-summer-courtyard-v1';

export interface WorldPoint {
  x: number;
  z: number;
}

export interface WorldCollider {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export const HIDE_SEEK_WORLD = {
  halfSize: 36,
  walkableLimit: 34.8,
  colliders: [
    { id: 'pavilion', minX: -20, maxX: -8, minZ: -19, maxZ: -10 },
    { id: 'reading-hut', minX: 9, maxX: 19, minZ: -18, maxZ: -8 },
    { id: 'clubhouse', minX: 19, maxX: 29, minZ: 7, maxZ: 18 },
    { id: 'fountain', minX: -3, maxX: 3, minZ: 1, maxZ: 7 },
    { id: 'pond', minX: 8, maxX: 18, minZ: 10, maxZ: 19 },
    { id: 'tree-a', minX: -30.7, maxX: -29.3, minZ: -27.7, maxZ: -26.3 },
    { id: 'tree-b', minX: -24.7, maxX: -23.3, minZ: -2.7, maxZ: -1.3 },
    { id: 'tree-c', minX: -27.7, maxX: -26.3, minZ: 17.3, maxZ: 18.7 },
    { id: 'tree-d', minX: -12.7, maxX: -11.3, minZ: 25.3, maxZ: 26.7 },
    { id: 'tree-e', minX: -1.7, maxX: -0.3, minZ: -27.7, maxZ: -26.3 },
    { id: 'tree-f', minX: 5.3, maxX: 6.7, minZ: -24.7, maxZ: -23.3 },
    { id: 'tree-g', minX: 26.3, maxX: 27.7, minZ: -22.7, maxZ: -21.3 },
    { id: 'tree-h', minX: 29.3, maxX: 30.7, minZ: 25.3, maxZ: 26.7 },
    { id: 'tree-i', minX: 2.3, maxX: 3.7, minZ: 23.3, maxZ: 24.7 },
    { id: 'tree-j', minX: -31.7, maxX: -30.3, minZ: 4.3, maxZ: 5.7 },
    { id: 'planter-1', minX: -8.4, maxX: -5.2, minZ: 9.8, maxZ: 11.2 },
    { id: 'planter-2', minX: 5.3, maxX: 7.7, minZ: -7.8, maxZ: -6.2 },
    { id: 'bench-1', minX: -5.9, maxX: -2.7, minZ: -16.6, maxZ: -15.3 },
    { id: 'bench-2', minX: 22.2, maxX: 25.4, minZ: -3.8, maxZ: -2.5 },
    { id: 'bench-3', minX: -22.2, maxX: -19.2, minZ: 8.2, maxZ: 9.5 },
    { id: 'bench-4', minX: 3.45, maxX: 4.35, minZ: 12, maxZ: 14.8 },
    { id: 'notice-board', minX: -1.3, maxX: 1.3, minZ: 28.8, maxZ: 30.2 },
    { id: 'planter-3', minX: -18.4, maxX: -15.6, minZ: 0.42, maxZ: 1.58 },
    { id: 'planter-4', minX: 15.9, maxX: 18.1, minZ: 0.42, maxZ: 1.58 },
    { id: 'planter-5', minX: -7.4, maxX: -4.6, minZ: -4.58, maxZ: -3.42 },
    { id: 'planter-6', minX: 5.9, maxX: 8.1, minZ: 14.42, maxZ: 15.58 },
    { id: 'tree-k', minX: 20.37, maxX: 21.63, minZ: 2.37, maxZ: 3.63 },
    { id: 'tree-l', minX: -4.7, maxX: -3.3, minZ: 16.3, maxZ: 17.7 },
    { id: 'tree-m', minX: 29.23, maxX: 30.77, minZ: -2.77, maxZ: -1.23 },
    { id: 'tree-n', minX: 13.4, maxX: 14.6, minZ: 28.4, maxZ: 29.6 },
    { id: 'tree-o', minX: -18.67, maxX: -17.33, minZ: -27.67, maxZ: -26.33 },
    { id: 'crate-1', minX: -23.75, maxX: -22.25, minZ: -14.6, maxZ: -13.4 },
    { id: 'crate-2', minX: -21.6, maxX: -20.4, minZ: -14.68, maxZ: -13.72 },
    { id: 'crate-3', minX: 3.525, maxX: 4.875, minZ: -12.54, maxZ: -11.46 },
    { id: 'crate-4', minX: 22.25, maxX: 23.75, minZ: 20.4, maxZ: 21.6 },
    { id: 'crate-5', minX: 23.76, maxX: 24.84, minZ: 20.768, maxZ: 21.632 },
    { id: 'crate-6', minX: -14.6375, maxX: -13.3625, minZ: 4.49, maxZ: 5.51 },
    { id: 'barrel-1', minX: -23.5, maxX: -22.5, minZ: -11.9, maxZ: -10.9 },
    { id: 'barrel-2', minX: 19.56, maxX: 21.24, minZ: -6.04, maxZ: -4.36 },
    { id: 'barrel-3', minX: 16.45, maxX: 17.55, minZ: 22.45, maxZ: 23.55 },
    { id: 'barrel-4', minX: -8.4125, maxX: -7.5875, minZ: 19.5875, maxZ: 20.4125 },
    { id: 'barrel-5', minX: -4.44, maxX: -3.56, minZ: -23.44, maxZ: -22.56 },
    { id: 'fence-west-1', minX: -31.1, maxX: -22.9, minZ: -9.1, maxZ: -8.9 },
    { id: 'fence-west-2', minX: -30.6, maxX: -23.4, minZ: -4.3, maxZ: -4.1 },
    { id: 'fence-east-1', minX: 28.9, maxX: 29.1, minZ: 12, maxZ: 19 },
    { id: 'fence-east-2', minX: 28.9, maxX: 29.1, minZ: 22, maxZ: 28 },
  ] satisfies WorldCollider[],
  hiderSpawns: [
    { x: -27, z: -16 }, { x: -7, z: -28 }, { x: 12, z: -27 }, { x: 29, z: -12 },
    { x: 30, z: 4 }, { x: 28, z: 23 }, { x: 11, z: 27 }, { x: -10, z: 29 },
    { x: -27, z: 23 }, { x: -31, z: -8 }, { x: -7, z: 3 }, { x: 21, z: 24 },
  ] satisfies WorldPoint[],
  seekerSpawn: { x: 0, z: 31 } satisfies WorldPoint,
  trees: [
    { x: -30, z: -27, scale: 1.3 }, { x: -24, z: -2, scale: 1 }, { x: -27, z: 18, scale: 1.15 },
    { x: -12, z: 26, scale: 1.1 }, { x: -1, z: -27, scale: 1.2 }, { x: 6, z: -24, scale: 1.05 },
    { x: 27, z: -22, scale: 1.3 }, { x: 30, z: 26, scale: 1.2 }, { x: 3, z: 24, scale: 1.1 },
    { x: -31, z: 5, scale: 1.25 }, { x: 21, z: 3, scale: 0.9 }, { x: -4, z: 17, scale: 0.9 },
    { x: 30, z: -2, scale: 1.1 }, { x: 14, z: 29, scale: 0.85 }, { x: -18, z: -27, scale: 0.95 },
  ],
  benches: [
    { x: -4.3, z: -16 }, { x: 23.8, z: -3.2 }, { x: -20.7, z: 8.9 }, { x: 3.9, z: 13.4 },
  ],
  crates: [
    { x: -23, z: -14, scale: 1 }, { x: -21, z: -14.2, scale: 0.8 }, { x: 4.2, z: -12, scale: 0.9 },
    { x: 23, z: 21, scale: 1 }, { x: 24.3, z: 21.2, scale: 0.72 }, { x: -14, z: 5, scale: 0.85 },
  ],
  barrels: [
    { x: -22.8, z: -11.4, scale: 0.9 }, { x: 20.4, z: -5.2, scale: 0.8 }, { x: 17, z: 23, scale: 1 },
    { x: -8, z: 20, scale: 0.75 }, { x: -4, z: -23, scale: 0.8 },
  ],
  planters: [
    { x: -6.8, z: 10.5 }, { x: 6.5, z: -7 }, { x: -17, z: 1 }, { x: 17, z: 1 },
    { x: -6, z: -4 }, { x: 7, z: 15 },
  ],
} as const;
