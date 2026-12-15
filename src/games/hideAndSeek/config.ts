import type { HideSeekAbility, HideSeekProp } from './protocol.ts';

export const HIDE_SEEK_RULES = {
  minPlayers: 2,
  hideDurationMs: 35_000,
  searchDurationMs: 180_000,
  simulationTickMs: 50,
  snapshotTickMs: 50,
  inputStaleAfterMs: 250,
  playerRadius: 0.42,
  walkSpeed: 4.7,
  seekerSpeed: 5.1,
  propSpeed: 3.25,
  sprintSpeed: 7.4,
  jumpVelocity: 6.1,
  gravity: 18,
  tagRadius: 2.15,
  tagCooldownMs: 900,
  seekerViewDistance: 24,
  camouflageViewDistance: 12,
  seekerViewHalfAngle: 0.78,
  transformCooldownMs: 8_000,
  transformTypes: ['CRATE', 'BARREL', 'TOPIARY', 'STATUE'] as HideSeekProp[],
  abilities: {
    SPRINT: { durationMs: 3_800, cooldownMs: 14_000 },
    DECOY: { durationMs: 4_000, cooldownMs: 22_000 },
    CAMOUFLAGE: { durationMs: 7_000, cooldownMs: 30_000 },
    TRACKER: { durationMs: 5_000, cooldownMs: 28_000 },
  } satisfies Record<HideSeekAbility, { durationMs: number; cooldownMs: number }>,
} as const;

export type HideSeekQuality = 'LOW' | 'MEDIUM' | 'HIGH';

export const HIDE_SEEK_QUALITY: Record<HideSeekQuality, { pixelRatio: number; shadows: boolean; foliage: number }> = {
  LOW: { pixelRatio: 0.85, shadows: false, foliage: 0.55 },
  MEDIUM: { pixelRatio: 1.2, shadows: true, foliage: 0.8 },
  HIGH: { pixelRatio: 1.6, shadows: true, foliage: 1 },
};
