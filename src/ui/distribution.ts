import { median } from '../sim';
import { clock } from './format';
import { fitCanvas, type Palette } from './theme';

export interface DistributionRow {
  name: string;
  times: number[];
  /** Boarding time of the run currently shown in the cabins, when it has finished. */
  current: number | null;
}

const ROW_HEIGHT = 78;
const BAR_HEIGHT = 44;
const AXIS_HEIGHT = 26;

function niceStep(span: number): number {
  for (const step of [15, 30, 60, 120, 300, 600, 1200]) {
    if (span / step <= 9) return step;
  }
  return 1800;
}

/**
 * Small multiples on one shared time axis: a histogram, the individual runs as a rug beneath
 * it, and the median. Stacked rather than overlaid so three shapes never hide each other.
 */
export function drawDistribution(
  canvas: HTMLCanvasElement,
  rows: DistributionRow[],
  palette: Palette,
): void {
  const width = canvas.clientWidth;
  if (width === 0) return;
  const stackedLabels = width < 560;
  const labelHeight = stackedLabels ? 18 : 0;
  const rowHeight = ROW_HEIGHT + labelHeight;
  const height = rows.length * rowHeight + AXIS_HEIGHT;
  const ctx = fitCanvas(canvas, width, height);
  ctx.clearRect(0, 0, width, height);

  const left = stackedLabels ? 0 : 148;
  const plotWidth = width - left - 8;
  const all = rows.flatMap((row) => row.times);
  ctx.font = `500 12px ${palette.fontSans}`;
  ctx.textBaseline = 'alphabetic';

  if (all.length === 0) {
    ctx.fillStyle = palette.muted;
    ctx.textAlign = 'left';
    ctx.fillText('No runs yet.', left, 24);
    return;
  }

  let lo = Math.min(...all);
  let hi = Math.max(...all);
  const pad = Math.max(10, (hi - lo) * 0.06);
  lo = Math.max(0, lo - pad);
  hi += pad;
  const xAt = (seconds: number) => left + ((seconds - lo) / (hi - lo)) * plotWidth;

  const binCount = Math.max(12, Math.floor(plotWidth / 11));
  const binWidth = (hi - lo) / binCount;
  const histograms = rows.map((row) => {
    const bins = new Array<number>(binCount).fill(0);
    for (const t of row.times) bins[Math.min(binCount - 1, Math.floor((t - lo) / binWidth))]++;
    return bins;
  });
  const tallest = Math.max(1, ...histograms.flat());

  // Gridlines first so the bars sit on top of them.
  const step = niceStep(hi - lo);
  const axisY = rows.length * rowHeight;
  ctx.textAlign = 'center';
  for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) {
    const x = Math.round(xAt(t)) + 0.5;
    ctx.strokeStyle = palette.line;
    ctx.globalAlpha = 0.6;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, axisY + 4);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = palette.muted;
    ctx.fillText(clock(t), x, axisY + 19);
  }

  rows.forEach((row, index) => {
    const top = index * rowHeight + labelHeight;
    const base = top + 8 + BAR_HEIGHT;
    const mid = row.times.length ? median(row.times) : null;

    ctx.textAlign = 'left';
    ctx.fillStyle = palette.ink;
    ctx.font = `600 13px ${palette.fontSans}`;
    if (stackedLabels) {
      ctx.fillText(row.name, 0, top - 4);
    } else {
      ctx.fillText(row.name, 0, base - 22);
      if (mid !== null) {
        ctx.fillStyle = palette.muted;
        ctx.font = `500 12px ${palette.fontSans}`;
        ctx.fillText(`median ${clock(mid)}`, 0, base - 5);
      }
    }

    ctx.fillStyle = palette.muted;
    ctx.globalAlpha = 0.55;
    histograms[index].forEach((count, bin) => {
      if (count === 0) return;
      const h = Math.max(1, (count / tallest) * BAR_HEIGHT);
      const x = xAt(lo + bin * binWidth);
      ctx.fillRect(x + 0.5, base - h, Math.max(1, plotWidth / binCount - 1), h);
    });
    ctx.globalAlpha = 1;

    ctx.fillStyle = palette.line;
    ctx.fillRect(left, base, plotWidth, 1);

    ctx.fillStyle = palette.ink;
    ctx.globalAlpha = row.times.length > 400 ? 0.12 : 0.22;
    for (const t of row.times) ctx.fillRect(Math.round(xAt(t)), base + 4, 1, 8);
    ctx.globalAlpha = 1;

    if (mid !== null) {
      const x = Math.round(xAt(mid));
      ctx.fillStyle = palette.accent;
      ctx.fillRect(x - 1, top + 2, 3, BAR_HEIGHT + 18);
      if (stackedLabels) {
        ctx.fillStyle = palette.muted;
        ctx.font = `500 12px ${palette.fontSans}`;
        const label = `median ${clock(mid)}`;
        const labelWidth = ctx.measureText(label).width;
        ctx.textAlign = 'left';
        ctx.fillText(label, x + 8 + labelWidth > width ? x - 8 - labelWidth : x + 8, top + 12);
      }
    }

    if (row.current !== null && row.current >= lo && row.current <= hi) {
      const x = xAt(row.current);
      ctx.fillStyle = palette.ink;
      ctx.beginPath();
      ctx.moveTo(x - 5, base + 22);
      ctx.lineTo(x + 5, base + 22);
      ctx.lineTo(x, base + 14);
      ctx.closePath();
      ctx.fill();
    }
  });
}
