export const STRATEGY_IDS = [
  'back-to-front',
  'random',
  'steffen',
  'front-to-back',
  'wilma',
  'reverse-pyramid',
  'rotating-zones',
] as const;

export type StrategyId = (typeof STRATEGY_IDS)[number];

export interface SimConfig {
  rows: number;
  /** Seats on each side of the single aisle: 3 for a 3+3 cabin, 2 for 2+2. */
  seatsPerSide: number;
  /** Seconds to lift a bag into the bin, for passengers who carry one. */
  stowMean: number;
  stowSpread: number;
  /** Share of passengers with a carry-on, 0..1. */
  carryOnShare: number;
  /** Aisle speed in rows per second. One row is roughly 0.8 m. */
  walkSpeed: number;
  /** Relative spread of individual walking speeds. */
  walkSpread: number;
  /** Seconds lost per already-seated passenger sitting between the aisle and the target seat. */
  shufflePenalty: number;
  /** Share of passengers who ignore their boarding group, 0..1. */
  ignoreShare: number;
  /** Share of passengers travelling in a party that boards as a unit, 0..1. */
  groupShare: number;
  /** Number of zones used by the zoned strategies. */
  zones: number;
}

export const DEFAULT_CONFIG: SimConfig = {
  rows: 30,
  seatsPerSide: 3,
  stowMean: 9,
  stowSpread: 4,
  carryOnShare: 0.85,
  walkSpeed: 1,
  walkSpread: 0.15,
  shufflePenalty: 5,
  ignoreShare: 0,
  groupShare: 0,
  zones: 5,
};

/** Simulation resolution. Every duration is rounded to whole ticks so runs are exactly repeatable. */
export const TICK_SECONDS = 0.1;

export interface Passenger {
  id: number;
  row: number;
  /** 0 = port side, 1 = starboard. */
  side: 0 | 1;
  /** 0 = window, seatsPerSide - 1 = aisle. */
  depth: number;
  hasBag: boolean;
  stowTicks: number;
  /** Ticks needed to advance one aisle cell. */
  stepTicks: number;
  ignoresGroup: boolean;
  /** Travelling party, or -1 when alone. */
  party: number;
}

export const Phase = {
  Queued: 0,
  Walking: 1,
  Waiting: 2,
  Stowing: 3,
  Shuffling: 4,
  Seated: 5,
} as const;

export type Phase = (typeof Phase)[keyof typeof Phase];
