/**
 * Prints the Monte Carlo figures quoted in the README.
 * Usage: npm run measure -- [runs]
 */
import {
  DEFAULT_CONFIG,
  STRATEGIES,
  STRATEGY_IDS,
  mean,
  median,
  runToCompletion,
  type SimConfig,
  type StrategyId,
} from '../src/sim';

const runs = Number(process.argv[2] ?? 500);

function clock(seconds: number): string {
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function sample(config: SimConfig, strategy: StrategyId): number[] {
  return Array.from({ length: runs }, (_, i) => runToCompletion(config, strategy, i + 1).seconds);
}

function table(title: string, config: SimConfig, ids: readonly StrategyId[] = STRATEGY_IDS): void {
  console.log(`\n${title}`);
  const reference = median(sample(config, 'random'));
  for (const id of ids) {
    const times = sample(config, id);
    const sorted = [...times].sort((a, b) => a - b);
    const p05 = sorted[Math.floor(runs * 0.05)];
    const p95 = sorted[Math.floor(runs * 0.95)];
    console.log(
      `  ${STRATEGIES[id].short.padEnd(16)} median ${clock(median(times))}  mean ${clock(mean(times))}` +
        `  5-95% ${clock(p05)}-${clock(p95)}  vs random ${(median(times) / reference).toFixed(2)}x`,
    );
  }
}

function pairedWins(config: SimConfig, a: StrategyId, b: StrategyId): number {
  const ta = sample(config, a);
  const tb = sample(config, b);
  return ta.filter((t, i) => t < tb[i]).length / runs;
}

console.log(`${runs} seeds (1..${runs}) per strategy. Defaults: ${JSON.stringify(DEFAULT_CONFIG)}`);

table('Defaults', DEFAULT_CONFIG);

console.log('\nPaired by seed, defaults');
console.log(
  `  Random beats back-to-front in ${(pairedWins(DEFAULT_CONFIG, 'random', 'back-to-front') * 100).toFixed(1)}% of runs`,
);
console.log(
  `  Steffen beats random in ${(pairedWins(DEFAULT_CONFIG, 'steffen', 'random') * 100).toFixed(1)}% of runs`,
);
console.log(
  `  Steffen beats WilMA in ${(pairedWins(DEFAULT_CONFIG, 'steffen', 'wilma') * 100).toFixed(1)}% of runs`,
);

console.log('\nBack-to-front by number of zones (median)');
for (const zones of [1, 2, 3, 5, 8, 10, 15, 30]) {
  console.log(
    `  ${String(zones).padStart(2)} zones  ${clock(median(sample({ ...DEFAULT_CONFIG, zones }, 'back-to-front')))}`,
  );
}

console.log('\nSteffen and random as passengers ignore their group (median)');
for (const ignoreShare of [0, 0.05, 0.1, 0.2, 0.3, 0.5, 1]) {
  const config = { ...DEFAULT_CONFIG, ignoreShare };
  console.log(
    `  ${String(Math.round(ignoreShare * 100)).padStart(3)}% ignore  steffen ${clock(median(sample(config, 'steffen')))}` +
      `  wilma ${clock(median(sample(config, 'wilma')))}  back-to-front ${clock(median(sample(config, 'back-to-front')))}  random ${clock(median(sample(config, 'random')))}`,
  );
}

console.log('\nParties boarding together (median)');
for (const groupShare of [0, 0.2, 0.4, 0.6]) {
  const config = { ...DEFAULT_CONFIG, groupShare };
  console.log(
    `  ${String(Math.round(groupShare * 100)).padStart(3)}% in parties  steffen ${clock(median(sample(config, 'steffen')))}` +
      `  random ${clock(median(sample(config, 'random')))}  back-to-front ${clock(median(sample(config, 'back-to-front')))}`,
  );
}

table(
  'No carry-ons, no seat shuffling',
  { ...DEFAULT_CONFIG, carryOnShare: 0, shufflePenalty: 0 },
  ['back-to-front', 'random', 'steffen', 'front-to-back'],
);

table('2+2 cabin', { ...DEFAULT_CONFIG, seatsPerSide: 2 }, [
  'back-to-front',
  'random',
  'steffen',
  'wilma',
]);
