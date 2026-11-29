import { Phase, type Simulation } from '../sim';
import { clock } from './format';
import { fitCanvas, type Palette } from './theme';

const NOTHING = 0;
const WAITING = 1;
const BLOCKED = 2;

/** Once-a-second record of what each aisle cell was doing, for the strip under each cabin. */
export class AisleLog {
  readonly rows: number;
  samples = 0;
  private data: Uint8Array;

  constructor(rows: number) {
    this.rows = rows;
    this.data = new Uint8Array(rows * 512);
  }

  record(sim: Simulation): void {
    if ((this.samples + 1) * this.rows > this.data.length) {
      const grown = new Uint8Array(this.data.length * 2);
      grown.set(this.data);
      this.data = grown;
    }
    const base = this.samples * this.rows;
    for (let c = 0; c < this.rows; c++) {
      const id = sim.aisle[c];
      let code = NOTHING;
      if (id >= 0 && sim.cell[id] === c) {
        const phase = sim.phase[id];
        if (phase === Phase.Stowing || phase === Phase.Shuffling) code = BLOCKED;
        else if (phase === Phase.Waiting) code = WAITING;
      }
      this.data[base + c] = code;
    }
    this.samples++;
  }

  at(sample: number, row: number): number {
    return this.data[sample * this.rows + row];
  }
}

function rgb(hex: string): [number, number, number] {
  const value = parseInt(hex.replace('#', ''), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

const STRIP_HEIGHT = 34;
const AXIS_HEIGHT = 15;
const scratch = document.createElement('canvas');

/** Picks a tick spacing that leaves between roughly three and eight labels on the axis. */
export function tickStep(seconds: number): number {
  for (const step of [30, 60, 120, 300, 600, 900, 1800]) {
    if (seconds / step <= 8) return step;
  }
  return 3600;
}

export function drawTimeline(
  canvas: HTMLCanvasElement,
  log: AisleLog,
  horizonSeconds: number,
  finishedAt: number | null,
  palette: Palette,
): void {
  const width = canvas.clientWidth;
  if (width === 0) return;
  const ctx = fitCanvas(canvas, width, STRIP_HEIGHT + AXIS_HEIGHT);
  ctx.clearRect(0, 0, width, STRIP_HEIGHT + AXIS_HEIGHT);

  ctx.fillStyle = palette.surface;
  ctx.fillRect(0, 0, width, STRIP_HEIGHT);

  // One image column per device pixel, one image row per cabin row; the canvas scales it up.
  const columns = canvas.width;
  if (scratch.width !== columns || scratch.height !== log.rows) {
    scratch.width = columns;
    scratch.height = log.rows;
  }
  const sctx = scratch.getContext('2d')!;
  const image = sctx.createImageData(columns, log.rows);
  const accent = rgb(palette.accent);
  const ink = rgb(palette.ink);
  const samplesPerColumn = horizonSeconds / columns;

  for (let x = 0; x < columns; x++) {
    const start = Math.floor(x * samplesPerColumn);
    if (start >= log.samples) break;
    const end = Math.min(log.samples, Math.max(start + 1, Math.floor((x + 1) * samplesPerColumn)));
    for (let row = 0; row < log.rows; row++) {
      let blocked = 0;
      let waiting = 0;
      for (let s = start; s < end; s++) {
        const code = log.at(s, row);
        if (code === BLOCKED) blocked++;
        else if (code === WAITING) waiting++;
      }
      const i = (row * columns + x) * 4;
      const span = end - start;
      if (blocked > 0) {
        image.data[i] = accent[0];
        image.data[i + 1] = accent[1];
        image.data[i + 2] = accent[2];
        image.data[i + 3] = 255 * (0.45 + 0.55 * (blocked / span));
      } else if (waiting > 0) {
        image.data[i] = ink[0];
        image.data[i + 1] = ink[1];
        image.data[i + 2] = ink[2];
        image.data[i + 3] = 255 * 0.2 * (waiting / span);
      }
    }
  }
  sctx.putImageData(image, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(scratch, 0, 0, width, STRIP_HEIGHT);

  const xAt = (seconds: number) => (seconds / horizonSeconds) * width;

  ctx.fillStyle = palette.muted;
  ctx.font = `500 10px ${palette.fontSans}`;
  ctx.textBaseline = 'top';
  const step = tickStep(horizonSeconds);
  for (let t = 0; t <= horizonSeconds; t += step) {
    const x = Math.min(width - 0.5, Math.round(xAt(t)) + 0.5);
    ctx.globalAlpha = 0.5;
    ctx.fillRect(x - 0.5, STRIP_HEIGHT, 1, 3);
    ctx.globalAlpha = 1;
    const label = t === 0 ? '0' : step < 60 ? clock(t) : `${t / 60} min`;
    const labelWidth = ctx.measureText(label).width;
    ctx.textAlign = 'left';
    if (x + 3 + labelWidth < width) ctx.fillText(label, x + 3, STRIP_HEIGHT + 4);
  }

  ctx.strokeStyle = palette.line;
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, width - 1, STRIP_HEIGHT - 1);

  if (finishedAt !== null) {
    const x = Math.min(width - 1, Math.round(xAt(finishedAt)));
    ctx.fillStyle = palette.ink;
    ctx.fillRect(x - 1, 0, 2, STRIP_HEIGHT);
  }
}
