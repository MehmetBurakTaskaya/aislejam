import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONFIG,
  Phase,
  STRATEGY_IDS,
  Simulation,
  boardingOrder,
  createPassengers,
  createSimulation,
  mean,
  runToCompletion,
  seatCount,
  type SimConfig,
} from '../src/sim';

const small: SimConfig = { ...DEFAULT_CONFIG, rows: 12 };

describe('determinism', () => {
  it('gives the same boarding time for the same seed', () => {
    for (const strategy of STRATEGY_IDS) {
      const a = runToCompletion(DEFAULT_CONFIG, strategy, 42);
      const b = runToCompletion(DEFAULT_CONFIG, strategy, 42);
      expect(a).toEqual(b);
    }
  });

  it('gives a different run for a different seed', () => {
    const a = runToCompletion(DEFAULT_CONFIG, 'random', 1).seconds;
    const b = runToCompletion(DEFAULT_CONFIG, 'random', 2).seconds;
    expect(a).not.toBe(b);
  });

  it('replays tick for tick', () => {
    const a = createSimulation(small, 'random', 7);
    const b = createSimulation(small, 'random', 7);
    while (!a.done) {
      a.step();
      b.step();
      expect(Array.from(a.aisle)).toEqual(Array.from(b.aisle));
    }
    expect(b.done).toBe(true);
  });
});

describe('passengers', () => {
  it('are identical across strategies for one seed', () => {
    const config = { ...DEFAULT_CONFIG, ignoreShare: 0.2, groupShare: 0.3 };
    const reference = createSimulation(config, 'random', 99).passengers;
    for (const strategy of STRATEGY_IDS) {
      expect(createSimulation(config, strategy, 99).passengers).toEqual(reference);
    }
  });

  it('keep their other traits when one setting changes', () => {
    const base = createPassengers(DEFAULT_CONFIG, 5);
    const changed = createPassengers({ ...DEFAULT_CONFIG, ignoreShare: 0.5 }, 5);
    expect(changed.map((p) => [p.hasBag, p.stowTicks, p.stepTicks])).toEqual(
      base.map((p) => [p.hasBag, p.stowTicks, p.stepTicks]),
    );
  });

  it('respect the carry-on share at the extremes', () => {
    expect(createPassengers({ ...DEFAULT_CONFIG, carryOnShare: 0 }, 3).some((p) => p.hasBag)).toBe(
      false,
    );
    expect(createPassengers({ ...DEFAULT_CONFIG, carryOnShare: 1 }, 3).every((p) => p.hasBag)).toBe(
      true,
    );
  });

  it('form parties that share one side of one row', () => {
    const config = { ...DEFAULT_CONFIG, groupShare: 0.4 };
    const passengers = createPassengers(config, 11);
    const parties = new Map<number, typeof passengers>();
    for (const p of passengers.filter((q) => q.party >= 0)) {
      parties.set(p.party, [...(parties.get(p.party) ?? []), p]);
    }
    const grouped = [...parties.values()].reduce((n, members) => n + members.length, 0);
    // A single leftover seat cannot form a party, so the target can be missed by one.
    expect(Math.abs(grouped - Math.round(passengers.length * 0.4))).toBeLessThanOrEqual(1);
    for (const members of parties.values()) {
      expect(members.length).toBeGreaterThanOrEqual(2);
      expect(new Set(members.map((p) => `${p.row}/${p.side}`)).size).toBe(1);
    }
  });
});

describe('boarding order', () => {
  const variants: SimConfig[] = [
    DEFAULT_CONFIG,
    { ...DEFAULT_CONFIG, seatsPerSide: 2, rows: 17, zones: 4 },
    { ...DEFAULT_CONFIG, ignoreShare: 0.3, groupShare: 0.5, zones: 8 },
    { ...DEFAULT_CONFIG, rows: 10, zones: 10 },
  ];

  it('is a permutation of all passengers for every strategy', () => {
    for (const config of variants) {
      const passengers = createPassengers(config, 21);
      for (const strategy of STRATEGY_IDS) {
        const order = boardingOrder(strategy, passengers, config, 21);
        expect(order.length).toBe(seatCount(config));
        expect(new Set(order).size).toBe(order.length);
      }
    }
  });

  it('back-to-front never calls a forward zone before a rear one', () => {
    const passengers = createPassengers(DEFAULT_CONFIG, 4);
    const order = boardingOrder('back-to-front', passengers, DEFAULT_CONFIG, 4);
    const zoneSize = DEFAULT_CONFIG.rows / DEFAULT_CONFIG.zones;
    const zones = order.map((id) => Math.floor(passengers[id].row / zoneSize));
    for (let i = 1; i < zones.length; i++) expect(zones[i]).toBeLessThanOrEqual(zones[i - 1]);
  });

  it('Steffen seats windows first and never two adjacent rows in a wave', () => {
    const passengers = createPassengers(DEFAULT_CONFIG, 4);
    const order = boardingOrder('steffen', passengers, DEFAULT_CONFIG, 4);
    const depths = order.map((id) => passengers[id].depth);
    expect(depths).toEqual([...depths].sort((a, b) => a - b));
    const firstWave = order.slice(0, DEFAULT_CONFIG.rows / 2).map((id) => passengers[id]);
    expect(new Set(firstWave.map((p) => p.side)).size).toBe(1);
    for (let i = 1; i < firstWave.length; i++) {
      expect(firstWave[i - 1].row - firstWave[i].row).toBe(2);
    }
  });

  it('boards a party consecutively, window seat first', () => {
    const config = { ...DEFAULT_CONFIG, groupShare: 0.5 };
    const passengers = createPassengers(config, 8);
    for (const strategy of STRATEGY_IDS) {
      const order = boardingOrder(strategy, passengers, config, 8);
      const position = new Map(order.map((id, i) => [id, i]));
      const parties = new Map<number, number[]>();
      for (const p of passengers.filter((q) => q.party >= 0)) {
        parties.set(p.party, [...(parties.get(p.party) ?? []), p.id]);
      }
      for (const members of parties.values()) {
        const byDepth = [...members].sort((a, b) => passengers[a].depth - passengers[b].depth);
        const spots = byDepth.map((id) => position.get(id)!);
        for (let i = 1; i < spots.length; i++) expect(spots[i]).toBe(spots[i - 1] + 1);
      }
    }
  });
});

describe('simulation invariants', () => {
  it('seats everyone in their assigned seat', () => {
    const config = { ...small, ignoreShare: 0.2, groupShare: 0.3 };
    for (const strategy of STRATEGY_IDS) {
      const sim = createSimulation(config, strategy, 13);
      while (!sim.done) sim.step();
      for (const p of sim.passengers) {
        expect(sim.phase[p.id]).toBe(Phase.Seated);
        expect(sim.isSeatTaken(p.row, p.side, p.depth)).toBe(true);
      }
      expect(sim.seatedCount).toBe(seatCount(config));
      expect(Array.from(sim.aisle).every((id) => id === -1)).toBe(true);
    }
  });

  it('never puts two passengers in one aisle cell or lets anyone overtake', () => {
    const sim = createSimulation(small, 'random', 3);
    while (!sim.done) {
      sim.step();
      const inAisle = sim.order.filter((id) => sim.cell[id] >= 0);
      for (const id of inAisle) expect(sim.aisle[sim.cell[id]]).toBe(id);
      const cells = inAisle.map((id) => sim.cell[id]);
      expect(new Set(cells).size).toBe(cells.length);
      for (let i = 1; i < cells.length; i++) expect(cells[i]).toBeLessThan(cells[i - 1]);
    }
  });

  it('charges one shuffle penalty per seated neighbour in the way', () => {
    const config: SimConfig = { ...DEFAULT_CONFIG, rows: 1, carryOnShare: 0, walkSpread: 0 };
    const passengers = createPassengers(config, 1);
    const port = passengers.filter((p) => p.side === 0);
    const starboard = passengers.filter((p) => p.side === 1);
    const aisleFirst = [...port].sort((a, b) => b.depth - a.depth).map((p) => p.id);
    const windowFirst = [...starboard].sort((a, b) => a.depth - b.depth).map((p) => p.id);

    const sim = new Simulation(config, passengers, [...windowFirst, ...aisleFirst]);
    while (!sim.done) sim.step();
    // Window-first costs nothing; aisle-first makes the middle wait for 1 and the window for 2.
    expect(sim.phaseTicks[Phase.Shuffling]).toBe(3 * config.shufflePenalty * 10);
  });

  it('rejects an order that does not cover the cabin', () => {
    const passengers = createPassengers(small, 1);
    expect(() => new Simulation(small, passengers, [0, 1, 2])).toThrow();
  });
});

describe('model behaviour', () => {
  it('makes all strategies converge without luggage or seat interference', () => {
    const config: SimConfig = {
      ...DEFAULT_CONFIG,
      carryOnShare: 0,
      shufflePenalty: 0,
      walkSpread: 0,
    };
    for (const seed of [1, 2, 3]) {
      const times = STRATEGY_IDS.map((s) => runToCompletion(config, s, seed).seconds);
      // What is left is only how far the last passenger has to walk: at most one cabin length.
      expect(Math.max(...times) - Math.min(...times)).toBeLessThanOrEqual(
        config.rows / config.walkSpeed,
      );
    }
  });

  it('ranks Steffen <= random <= back-to-front on average with default settings', () => {
    const seeds = Array.from({ length: 150 }, (_, i) => i + 1);
    const average = (strategy: Parameters<typeof runToCompletion>[1]) =>
      mean(seeds.map((seed) => runToCompletion(DEFAULT_CONFIG, strategy, seed).seconds));

    const steffen = average('steffen');
    const random = average('random');
    const backToFront = average('back-to-front');
    expect(steffen).toBeLessThanOrEqual(random);
    expect(random).toBeLessThanOrEqual(backToFront);
  });

  it('slows down when bags take longer to stow', () => {
    const quick = runToCompletion({ ...DEFAULT_CONFIG, stowMean: 4 }, 'random', 5).seconds;
    const slow = runToCompletion({ ...DEFAULT_CONFIG, stowMean: 16 }, 'random', 5).seconds;
    expect(slow).toBeGreaterThan(quick);
  });
});
