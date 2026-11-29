import { DEFAULT_CONFIG, STRATEGY_IDS, type SimConfig, type StrategyId } from '../sim';

export interface AppState {
  config: SimConfig;
  lanes: [StrategyId, StrategyId, StrategyId];
  seed: number;
  /** Simulated seconds per real second. */
  speed: number;
}

export const SPEEDS = [1, 2, 4, 8, 16, 32, 64, 128] as const;

export const DEFAULT_STATE: AppState = {
  config: DEFAULT_CONFIG,
  lanes: ['back-to-front', 'random', 'steffen'],
  seed: 2008,
  speed: 16,
};

const SHORT: Record<StrategyId, string> = {
  'back-to-front': 'btf',
  random: 'rnd',
  steffen: 'stf',
  'front-to-back': 'ftb',
  wilma: 'wma',
  'reverse-pyramid': 'rpy',
  'rotating-zones': 'rot',
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function readNumber(
  params: URLSearchParams,
  key: string,
  fallback: number,
  min: number,
  max: number,
) {
  const raw = params.get(key);
  if (raw === null || raw.trim() === '') return fallback;
  const value = Number(raw);
  return Number.isFinite(value) ? clamp(value, min, max) : fallback;
}

export function encodeState(state: AppState): string {
  const c = state.config;
  const params = new URLSearchParams({
    lanes: state.lanes.map((id) => SHORT[id]).join('-'),
    rows: String(c.rows),
    seats: String(c.seatsPerSide),
    stow: String(c.stowMean),
    spread: String(c.stowSpread),
    bags: String(Math.round(c.carryOnShare * 100)),
    walk: String(c.walkSpeed),
    shuffle: String(c.shufflePenalty),
    ignore: String(Math.round(c.ignoreShare * 100)),
    parties: String(Math.round(c.groupShare * 100)),
    zones: String(c.zones),
    seed: String(state.seed),
    speed: String(state.speed),
  });
  return params.toString();
}

export function decodeState(query: string): AppState {
  const params = new URLSearchParams(query);
  const d = DEFAULT_STATE;

  const lanes = [...d.lanes] as AppState['lanes'];
  (params.get('lanes') ?? '').split('-').forEach((code, i) => {
    const id = STRATEGY_IDS.find((s) => SHORT[s] === code);
    if (id && i < 3) lanes[i] = id;
  });

  const speed = readNumber(params, 'speed', d.speed, 1, 128);

  return {
    lanes,
    seed: Math.round(readNumber(params, 'seed', d.seed, 0, 999999)),
    speed: SPEEDS.reduce((best, s) => (Math.abs(s - speed) < Math.abs(best - speed) ? s : best)),
    config: {
      rows: Math.round(readNumber(params, 'rows', d.config.rows, 10, 40)),
      seatsPerSide: readNumber(params, 'seats', d.config.seatsPerSide, 2, 3) < 2.5 ? 2 : 3,
      stowMean: readNumber(params, 'stow', d.config.stowMean, 0, 30),
      stowSpread: readNumber(params, 'spread', d.config.stowSpread, 0, 15),
      carryOnShare: readNumber(params, 'bags', d.config.carryOnShare * 100, 0, 100) / 100,
      walkSpeed: readNumber(params, 'walk', d.config.walkSpeed, 0.4, 2),
      walkSpread: d.config.walkSpread,
      shufflePenalty: readNumber(params, 'shuffle', d.config.shufflePenalty, 0, 20),
      ignoreShare: readNumber(params, 'ignore', d.config.ignoreShare * 100, 0, 100) / 100,
      groupShare: readNumber(params, 'parties', d.config.groupShare * 100, 0, 80) / 100,
      zones: Math.round(readNumber(params, 'zones', d.config.zones, 2, 10)),
    },
  };
}
