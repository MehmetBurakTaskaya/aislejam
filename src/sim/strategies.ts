import { createRng, deriveSeed, shuffle, type Rng } from './rng';
import type { Passenger, SimConfig, StrategyId } from './types';

const STREAM_ORDER = 3;
const STREAM_STRAGGLERS = 4;

export interface StrategyInfo {
  id: StrategyId;
  name: string;
  short: string;
  usesZones: boolean;
  blurb: string;
}

export const STRATEGIES: Record<StrategyId, StrategyInfo> = {
  'back-to-front': {
    id: 'back-to-front',
    name: 'Back to front',
    short: 'Back to front',
    usesZones: true,
    blurb: 'Rear zone first, then the next one forward. What most airlines announce.',
  },
  random: {
    id: 'random',
    name: 'Random',
    short: 'Random',
    usesZones: false,
    blurb: 'Assigned seats, no boarding groups. Everyone queues in whatever order they turn up.',
  },
  steffen: {
    id: 'steffen',
    name: 'Steffen method',
    short: 'Steffen',
    usesZones: false,
    blurb:
      'Windows first, every other row, back to front, one side at a time. Then middles, then aisles.',
  },
  'front-to-back': {
    id: 'front-to-back',
    name: 'Front to back',
    short: 'Front to back',
    usesZones: true,
    blurb: 'Front zone first. Included as the obvious worst case.',
  },
  wilma: {
    id: 'wilma',
    name: 'Window, middle, aisle',
    short: 'WilMA',
    usesZones: false,
    blurb: 'All window seats in random order, then all middles, then all aisles.',
  },
  'reverse-pyramid': {
    id: 'reverse-pyramid',
    name: 'Reverse pyramid',
    short: 'Reverse pyramid',
    usesZones: true,
    blurb: 'Rear windows first, sweeping diagonally to end with the front aisle seats.',
  },
  'rotating-zones': {
    id: 'rotating-zones',
    name: 'Rotating zones',
    short: 'Rotating zones',
    usesZones: true,
    blurb: 'Rear zone, then front zone, then the next ones in, alternating ends.',
  },
};

function zoneFromBack(row: number, config: SimConfig): number {
  const zones = Math.max(1, Math.min(config.zones, config.rows));
  return Math.floor(((config.rows - 1 - row) * zones) / config.rows);
}

/** Shuffles everyone, then stable-sorts by call group, giving random order inside each group. */
function byCallGroup(passengers: Passenger[], rng: Rng, group: (p: Passenger) => number): number[] {
  const shuffled = shuffle(passengers.slice(), rng);
  const keyed = shuffled.map((p, i) => ({ id: p.id, key: group(p), i }));
  keyed.sort((a, b) => a.key - b.key || a.i - b.i);
  return keyed.map((k) => k.id);
}

function steffenOrder(passengers: Passenger[], config: SimConfig): number[] {
  const seatAt = new Map<number, number>();
  for (const p of passengers) {
    seatAt.set((p.row * 2 + p.side) * config.seatsPerSide + p.depth, p.id);
  }
  const order: number[] = [];
  for (let depth = 0; depth < config.seatsPerSide; depth++) {
    for (let parity = 0; parity < 2; parity++) {
      for (let side = 0; side < 2; side++) {
        for (let row = config.rows - 1 - parity; row >= 0; row -= 2) {
          order.push(seatAt.get((row * 2 + side) * config.seatsPerSide + depth)!);
        }
      }
    }
  }
  return order;
}

function idealOrder(
  strategy: StrategyId,
  passengers: Passenger[],
  config: SimConfig,
  rng: Rng,
): number[] {
  const zones = Math.max(1, Math.min(config.zones, config.rows));
  switch (strategy) {
    case 'random':
      return shuffle(
        passengers.map((p) => p.id),
        rng,
      );
    case 'back-to-front':
      return byCallGroup(passengers, rng, (p) => zoneFromBack(p.row, config));
    case 'front-to-back':
      return byCallGroup(passengers, rng, (p) => zones - 1 - zoneFromBack(p.row, config));
    case 'rotating-zones':
      // Rear, front, second from rear, second from front, ...
      return byCallGroup(passengers, rng, (p) => {
        const z = zoneFromBack(p.row, config);
        const mirrored = zones - 1 - z;
        return z <= mirrored ? z * 2 : mirrored * 2 + 1;
      });
    case 'wilma':
      return byCallGroup(passengers, rng, (p) => p.depth);
    case 'reverse-pyramid':
      // Diagonal sweep: each step inward towards the aisle is worth as much as one zone forward.
      return byCallGroup(passengers, rng, (p) => p.depth + zoneFromBack(p.row, config));
    case 'steffen':
      return steffenOrder(passengers, config);
  }
}

/**
 * The order in which passengers reach the aircraft door. Starts from the textbook order for
 * the strategy, then lets real life in: parties board together and some people ignore the call.
 */
export function boardingOrder(
  strategy: StrategyId,
  passengers: Passenger[],
  config: SimConfig,
  seed: number,
): number[] {
  const ideal = idealOrder(strategy, passengers, config, createRng(deriveSeed(seed, STREAM_ORDER)));

  // A party boards when its first member is called, window seat leading.
  const partyMembers = new Map<number, number[]>();
  for (const p of passengers) {
    if (p.party < 0) continue;
    const members = partyMembers.get(p.party) ?? [];
    members.push(p.id);
    partyMembers.set(p.party, members);
  }
  for (const members of partyMembers.values()) {
    members.sort((a, b) => passengers[a].depth - passengers[b].depth);
  }

  const units: number[][] = [];
  const placed = new Set<number>();
  for (const id of ideal) {
    const party = passengers[id].party;
    if (party < 0) {
      units.push([id]);
    } else if (!placed.has(party)) {
      placed.add(party);
      units.push(partyMembers.get(party)!);
    }
  }

  // Stragglers are the same people in every lane, so this stream ignores the strategy.
  const stragglerRng = createRng(deriveSeed(seed, STREAM_STRAGGLERS));
  const punctual: number[][] = [];
  const stragglers: number[][] = [];
  for (const unit of units) {
    (passengers[unit[0]].ignoresGroup ? stragglers : punctual).push(unit);
  }
  stragglers.sort((a, b) => a[0] - b[0]);
  for (const unit of stragglers) {
    punctual.splice(Math.floor(stragglerRng() * (punctual.length + 1)), 0, unit);
  }

  return punctual.flat();
}
