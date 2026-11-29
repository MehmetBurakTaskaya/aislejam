import { createPassengers } from './passengers';
import { Simulation } from './simulation';
import { boardingOrder } from './strategies';
import { Phase, TICK_SECONDS, type SimConfig, type StrategyId } from './types';

export function createSimulation(
  config: SimConfig,
  strategy: StrategyId,
  seed: number,
): Simulation {
  const passengers = createPassengers(config, seed);
  return new Simulation(config, passengers, boardingOrder(strategy, passengers, config, seed));
}

export interface RunResult {
  seconds: number;
  /** Mean seconds a passenger stood in the aisle unable to move. */
  meanWaitSeconds: number;
}

export function runToCompletion(config: SimConfig, strategy: StrategyId, seed: number): RunResult {
  const sim = createSimulation(config, strategy, seed);
  // Generous ceiling so a modelling mistake fails loudly instead of hanging a worker.
  const limit = sim.passengers.length * 6000 + 100000;
  while (!sim.done) {
    if (sim.tick > limit) throw new Error(`Boarding did not finish (${strategy}, seed ${seed})`);
    sim.step();
  }
  return {
    seconds: sim.seconds,
    meanWaitSeconds: (sim.phaseTicks[Phase.Waiting] * TICK_SECONDS) / sim.passengers.length,
  };
}

export function median(values: readonly number[]): number {
  if (values.length === 0) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function mean(values: readonly number[]): number {
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}
