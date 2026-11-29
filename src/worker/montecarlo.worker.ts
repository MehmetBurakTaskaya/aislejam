import { runToCompletion, type SimConfig, type StrategyId } from '../sim';

export interface BatchRequest {
  config: SimConfig;
  strategies: StrategyId[];
  runs: number;
  firstSeed: number;
}

export interface BatchProgress {
  /** Boarding times in seconds for the seeds finished since the last message, per strategy. */
  times: number[][];
  completed: number;
  total: number;
}

const CHUNK = 10;

self.onmessage = (event: MessageEvent<BatchRequest>) => {
  const { config, strategies, runs, firstSeed } = event.data;
  for (let start = 0; start < runs; start += CHUNK) {
    const count = Math.min(CHUNK, runs - start);
    const times = strategies.map((strategy) =>
      Array.from(
        { length: count },
        (_, i) => runToCompletion(config, strategy, firstSeed + start + i).seconds,
      ),
    );
    const message: BatchProgress = { times, completed: start + count, total: runs };
    self.postMessage(message);
  }
};
