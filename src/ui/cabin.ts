import { Phase, type Simulation } from '../sim';
import { fitCanvas, type Palette } from './theme';

interface Geometry {
  cell: number;
  rowX: number;
  hullTop: number;
  hullHeight: number;
  seatTop: number;
  nose: number;
  tail: number;
  height: number;
}

function measure(width: number, rows: number, perSide: number): Geometry {
  // 2.2 cells of nose, one door cell, 1.4 cells of tail, plus a little air on both ends.
  const cell = Math.max(5, Math.min(22, Math.floor((width - 8) / (rows + 4.6))));
  const nose = cell * 2.2;
  const tail = cell * 1.4;
  const inset = Math.max(2, cell * 0.28);
  const hullTop = Math.round(cell * 1.5) + 2;
  const hullHeight = (perSide * 2 + 1) * cell + inset * 2;
  return {
    cell,
    rowX: 4 + nose + cell,
    hullTop,
    hullHeight,
    seatTop: hullTop + inset,
    nose,
    tail,
    height: Math.ceil(hullTop + hullHeight + 18),
  };
}

function seatLine(side: number, depth: number, perSide: number): number {
  return side === 0 ? depth : perSide * 2 - depth;
}

/**
 * Draws one cabin from above, nose to the left. `tickFraction` is how far the clock is into
 * the next tick, so walkers glide between cells instead of jumping ten times a second.
 */
export function drawCabin(
  canvas: HTMLCanvasElement,
  sim: Simulation,
  palette: Palette,
  tickFraction: number,
  smooth: boolean,
): void {
  const width = canvas.clientWidth;
  if (width === 0) return;
  const { rows, seatsPerSide: perSide } = sim.config;
  const g = measure(width, rows, perSide);
  const ctx = fitCanvas(canvas, width, g.height);
  const { cell } = g;
  ctx.clearRect(0, 0, width, g.height);

  const hullLeft = g.rowX - cell;
  const hullRight = g.rowX + rows * cell;
  const mid = g.hullTop + g.hullHeight / 2;
  const aisleY = g.seatTop + perSide * cell;
  const doorX = hullLeft + cell / 2;

  // Jet bridge, drawn first so the hull outline closes over it.
  ctx.strokeStyle = palette.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(Math.round(doorX - cell * 0.55) + 0.5, 0);
  ctx.lineTo(Math.round(doorX - cell * 0.55) + 0.5, g.hullTop);
  ctx.moveTo(Math.round(doorX + cell * 0.55) + 0.5, 0);
  ctx.lineTo(Math.round(doorX + cell * 0.55) + 0.5, g.hullTop);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(hullLeft, g.hullTop);
  ctx.lineTo(hullRight, g.hullTop);
  ctx.bezierCurveTo(
    hullRight + g.tail * 0.7,
    g.hullTop,
    hullRight + g.tail,
    mid - g.hullHeight * 0.2,
    hullRight + g.tail,
    mid,
  );
  ctx.bezierCurveTo(
    hullRight + g.tail,
    mid + g.hullHeight * 0.2,
    hullRight + g.tail * 0.7,
    g.hullTop + g.hullHeight,
    hullRight,
    g.hullTop + g.hullHeight,
  );
  ctx.lineTo(hullLeft, g.hullTop + g.hullHeight);
  ctx.bezierCurveTo(
    hullLeft - g.nose * 0.55,
    g.hullTop + g.hullHeight,
    hullLeft - g.nose,
    mid + g.hullHeight * 0.3,
    hullLeft - g.nose,
    mid,
  );
  ctx.bezierCurveTo(
    hullLeft - g.nose,
    mid - g.hullHeight * 0.3,
    hullLeft - g.nose * 0.55,
    g.hullTop,
    hullLeft,
    g.hullTop,
  );
  ctx.closePath();
  ctx.fillStyle = palette.surface;
  ctx.fill();
  ctx.stroke();

  // Open the hull where the bridge meets it.
  ctx.fillRect(doorX - cell * 0.55 + 1, g.hullTop - 2, cell * 1.1 - 1, 4);

  // Seats
  const seatSize = cell * 0.78;
  const seatOffset = (cell - seatSize) / 2;
  const radius = Math.max(1, cell * 0.16);
  const detailed = cell >= 9;
  for (let row = 0; row < rows; row++) {
    const x = g.rowX + row * cell + seatOffset;
    for (let side = 0; side < 2; side++) {
      for (let depth = 0; depth < perSide; depth++) {
        const line = seatLine(side, depth, perSide);
        const y = g.seatTop + line * cell + seatOffset;
        const taken = sim.isSeatTaken(row, side, depth);
        ctx.beginPath();
        if (detailed) ctx.roundRect(x, y, seatSize, seatSize, radius);
        else ctx.rect(x, y, seatSize, seatSize);
        if (taken) {
          ctx.globalAlpha = 0.5;
          ctx.fillStyle = palette.muted;
          ctx.fill();
          ctx.globalAlpha = 1;
        } else {
          ctx.strokeStyle = palette.line;
          ctx.stroke();
        }
      }
    }
  }

  // Row numbers, sparse enough to stay legible on a phone.
  ctx.fillStyle = palette.muted;
  ctx.font = `500 10px ${palette.fontSans}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const labelEvery = cell >= 12 ? 5 : 10;
  for (let row = labelEvery - 1; row < rows; row += labelEvery) {
    ctx.fillText(String(row + 1), g.rowX + row * cell + cell / 2, g.hullTop + g.hullHeight + 5);
  }

  // Passengers still on the jet bridge.
  const r = Math.max(2, cell * 0.34);
  const visibleQueue = Math.min(sim.queued, 3);
  ctx.fillStyle = palette.muted;
  for (let i = 0; i < visibleQueue; i++) {
    ctx.globalAlpha = 0.8 - i * 0.22;
    ctx.beginPath();
    ctx.arc(doorX, aisleY + cell / 2 - (i + 1) * cell * 0.95, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Passengers in the aisle.
  const stroke = Math.max(1.25, cell * 0.11);
  for (let c = 0; c < rows; c++) {
    const id = sim.aisle[c];
    if (id < 0 || sim.cell[id] !== c) continue;
    const phase = sim.phase[id];

    let position = c;
    if (phase === Phase.Walking && smooth && sim.span[id] > 0) {
      const left = Math.max(0, sim.remaining[id] - tickFraction) / sim.span[id];
      position = c - Math.min(1, left);
    }
    const cx = g.rowX + position * cell + cell / 2;
    const cy = aisleY + cell / 2;
    const blocking = phase === Phase.Stowing || phase === Phase.Shuffling;

    if (blocking) {
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = palette.accent;
      ctx.fillRect(g.rowX + c * cell, g.seatTop, cell, (perSide * 2 + 1) * cell);
      ctx.globalAlpha = 1;
    }

    ctx.beginPath();
    if (phase === Phase.Walking || phase === Phase.Stowing) {
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = blocking ? palette.accent : palette.ink;
      ctx.fill();
    } else {
      ctx.arc(cx, cy, r - stroke / 2, 0, Math.PI * 2);
      ctx.fillStyle = palette.surface;
      ctx.fill();
      ctx.lineWidth = stroke;
      ctx.strokeStyle = blocking ? palette.accent : palette.ink;
      ctx.stroke();
      ctx.lineWidth = 1;
    }
  }
}
