import { Phase, TICK_SECONDS, type Passenger, type SimConfig } from './types';

const FREE = -1;

/**
 * One cabin being boarded. The aisle is a row of cells, one per seat row, and a cell holds at
 * most one passenger. Somebody mid-step holds both the cell they are leaving and the one they
 * are entering, so a moving queue needs more room than a standing one.
 */
export class Simulation {
  readonly config: SimConfig;
  readonly passengers: readonly Passenger[];
  readonly order: readonly number[];

  tick = 0;
  seatedCount = 0;
  /** Index into `order` of the next passenger still outside the aircraft. */
  nextInQueue = 0;

  readonly phase: Uint8Array;
  /** Aisle cell a passenger is in or stepping into; -1 before boarding and once seated. */
  readonly cell: Int16Array;
  /** Cell being vacated during a step, otherwise -1. */
  readonly from: Int16Array;
  /** Ticks left in the current step, stow or shuffle. */
  readonly remaining: Int32Array;
  /** Length of the activity `remaining` counts down, for interpolation when drawing. */
  readonly span: Int32Array;
  readonly aisle: Int16Array;
  /** Passenger-ticks spent in each phase, indexed by Phase. */
  readonly phaseTicks = new Float64Array(6);

  private readonly seatTaken: Uint8Array;

  constructor(config: SimConfig, passengers: readonly Passenger[], order: readonly number[]) {
    if (order.length !== passengers.length) {
      throw new Error('Boarding order must list every passenger exactly once');
    }
    this.config = config;
    this.passengers = passengers;
    this.order = order;

    const n = passengers.length;
    this.phase = new Uint8Array(n);
    this.cell = new Int16Array(n).fill(FREE);
    this.from = new Int16Array(n).fill(FREE);
    this.remaining = new Int32Array(n);
    this.span = new Int32Array(n);
    this.aisle = new Int16Array(config.rows).fill(FREE);
    this.seatTaken = new Uint8Array(n);
  }

  get done(): boolean {
    return this.seatedCount === this.passengers.length;
  }

  get seconds(): number {
    return this.tick * TICK_SECONDS;
  }

  get queued(): number {
    return this.order.length - this.nextInQueue;
  }

  isSeatTaken(row: number, side: number, depth: number): boolean {
    return this.seatTaken[this.seatIndex(row, side, depth)] === 1;
  }

  step(): void {
    if (this.done) return;
    this.tick++;

    // Front of the cabin last: whoever is furthest along moves first and may free a cell
    // for the person behind within the same tick.
    for (let c = this.config.rows - 1; c >= 0; c--) {
      const id = this.aisle[c];
      if (id === FREE || this.cell[id] !== c) continue;
      this.advance(id);
    }

    if (this.nextInQueue < this.order.length && this.aisle[0] === FREE) {
      const id = this.order[this.nextInQueue++];
      this.aisle[0] = id;
      this.cell[id] = 0;
      this.beginStep(id);
    }

    for (let c = 0; c < this.config.rows; c++) {
      const id = this.aisle[c];
      if (id !== FREE && this.cell[id] === c) this.phaseTicks[this.phase[id]]++;
    }
    this.phaseTicks[Phase.Queued] += this.queued;
  }

  private advance(id: number): void {
    const p = this.passengers[id];

    if (this.remaining[id] > 0) {
      this.remaining[id]--;
      if (this.remaining[id] > 0) return;

      switch (this.phase[id]) {
        case Phase.Walking:
          if (this.from[id] !== FREE) {
            this.aisle[this.from[id]] = FREE;
            this.from[id] = FREE;
          }
          if (this.cell[id] === p.row) {
            this.arriveAtRow(id);
            return;
          }
          break;
        case Phase.Stowing:
          this.startShuffleOrSit(id);
          return;
        case Phase.Shuffling:
          this.sit(id);
          return;
      }
    }

    const next = this.cell[id] + 1;
    if (this.aisle[next] === FREE) {
      this.aisle[next] = id;
      this.from[id] = this.cell[id];
      this.cell[id] = next;
      this.beginStep(id);
    } else {
      this.phase[id] = Phase.Waiting;
    }
  }

  private beginStep(id: number): void {
    this.phase[id] = Phase.Walking;
    this.remaining[id] = this.span[id] = this.passengers[id].stepTicks;
  }

  private arriveAtRow(id: number): void {
    const stow = this.passengers[id].stowTicks;
    if (stow > 0) {
      this.phase[id] = Phase.Stowing;
      this.remaining[id] = this.span[id] = stow;
    } else {
      this.startShuffleOrSit(id);
    }
  }

  private startShuffleOrSit(id: number): void {
    const ticks = Math.round((this.blockersFor(id) * this.config.shufflePenalty) / TICK_SECONDS);
    if (ticks > 0) {
      this.phase[id] = Phase.Shuffling;
      this.remaining[id] = this.span[id] = ticks;
    } else {
      this.sit(id);
    }
  }

  /** Seated neighbours between the aisle and this passenger's seat; each has to get up. */
  blockersFor(id: number): number {
    const p = this.passengers[id];
    let blockers = 0;
    for (let depth = p.depth + 1; depth < this.config.seatsPerSide; depth++) {
      blockers += this.seatTaken[this.seatIndex(p.row, p.side, depth)];
    }
    return blockers;
  }

  private sit(id: number): void {
    const p = this.passengers[id];
    this.aisle[this.cell[id]] = FREE;
    this.cell[id] = FREE;
    this.phase[id] = Phase.Seated;
    this.remaining[id] = this.span[id] = 0;
    this.seatTaken[this.seatIndex(p.row, p.side, p.depth)] = 1;
    this.seatedCount++;
  }

  private seatIndex(row: number, side: number, depth: number): number {
    return (row * 2 + side) * this.config.seatsPerSide + depth;
  }
}
