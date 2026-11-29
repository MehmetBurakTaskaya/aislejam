import { createRng, deriveSeed, shuffle, standardNormal } from './rng';
import { TICK_SECONDS, type Passenger, type SimConfig } from './types';

const STREAM_TRAITS = 1;
const STREAM_PARTIES = 2;

export function seatCount(config: SimConfig): number {
  return config.rows * config.seatsPerSide * 2;
}

/**
 * Builds the full passenger list for a cabin. Passengers depend only on the seed and the
 * config, never on the boarding strategy, so every lane boards the same people.
 */
export function createPassengers(config: SimConfig, seed: number): Passenger[] {
  const rng = createRng(deriveSeed(seed, STREAM_TRAITS));
  const passengers: Passenger[] = [];

  for (let row = 0; row < config.rows; row++) {
    for (let side = 0; side < 2; side++) {
      for (let depth = 0; depth < config.seatsPerSide; depth++) {
        // Always draw the same four numbers per seat, whatever the config says. Moving one
        // slider then changes one trait and leaves the rest of the cabin untouched.
        const bagDraw = rng();
        const stowDraw = standardNormal(rng);
        const speedDraw = standardNormal(rng);
        const ignoreDraw = rng();

        const hasBag = bagDraw < config.carryOnShare;
        const stowSeconds = Math.max(1, config.stowMean + config.stowSpread * stowDraw);
        const speedFactor = Math.min(1.6, Math.max(0.6, 1 + config.walkSpread * speedDraw));
        const stepSeconds = 1 / (config.walkSpeed * speedFactor);

        passengers.push({
          id: passengers.length,
          row,
          side: side as 0 | 1,
          depth,
          hasBag,
          stowTicks: hasBag && config.stowMean > 0 ? Math.round(stowSeconds / TICK_SECONDS) : 0,
          stepTicks: Math.max(1, Math.round(stepSeconds / TICK_SECONDS)),
          ignoresGroup: ignoreDraw < config.ignoreShare,
          party: -1,
        });
      }
    }
  }

  assignParties(passengers, config, seed);
  return passengers;
}

/** Parties sit together on one side of one row, which is how families are usually seated. */
function assignParties(passengers: Passenger[], config: SimConfig, seed: number): void {
  const target = Math.round(passengers.length * config.groupShare);
  if (target < 2) return;

  const rng = createRng(deriveSeed(seed, STREAM_PARTIES));
  const perSide = config.seatsPerSide;
  const blocks = shuffle(
    Array.from({ length: config.rows * 2 }, (_, i) => i),
    rng,
  );

  let grouped = 0;
  let party = 0;
  for (const block of blocks) {
    const sizeDraw = rng();
    const offsetDraw = rng();
    if (grouped >= target) continue;

    const size = Math.min(perSide, target - grouped, 2 + Math.floor(sizeDraw * (perSide - 1)));
    if (size < 2) continue;
    const offset = Math.floor(offsetDraw * (perSide - size + 1));
    for (let k = 0; k < size; k++) {
      passengers[block * perSide + offset + k].party = party;
    }
    grouped += size;
    party++;
  }
}
