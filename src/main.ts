import './styles.css';
import {
  STRATEGIES,
  STRATEGY_IDS,
  TICK_SECONDS,
  createSimulation,
  median,
  seatCount,
  type SimConfig,
  type Simulation,
  type StrategyId,
} from './sim';
import { drawCabin } from './ui/cabin';
import { buildSettings } from './ui/controls';
import { drawDistribution } from './ui/distribution';
import { clock, duration, ordinal } from './ui/format';
import { DEFAULT_STATE, SPEEDS, decodeState, encodeState, type AppState } from './ui/state';
import { initTheme, readPalette, type Palette } from './ui/theme';
import { AisleLog, drawTimeline } from './ui/timeline';
import type { BatchProgress, BatchRequest } from './worker/montecarlo.worker';

const TICKS_PER_SAMPLE = Math.round(1 / TICK_SECONDS);
// Longest catch-up allowed in one frame. A backgrounded tab resumes where it left off
// instead of fast-forwarding through everything it missed.
const MAX_TICKS_PER_FRAME = 600;

interface Lane {
  select: HTMLSelectElement;
  blurb: HTMLElement;
  time: HTMLElement;
  rank: HTMLElement;
  seated: HTMLElement;
  cabin: HTMLCanvasElement;
  strip: HTMLCanvasElement;
  sim: Simulation;
  log: AisleLog;
  finishedAt: number | null;
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const state: AppState = decodeState(window.location.search);
let palette: Palette = readPalette();
let playing = !reducedMotion.matches;
let simClock = 0;
let lastFrame = 0;
let needsDraw = true;
let verdictShown = false;

// ---------------------------------------------------------------------------------------
// Lanes

const lanesRoot = $('lanes');

const lanes: Lane[] = state.lanes.map((strategy, index) => {
  const article = document.createElement('article');
  article.className = 'lane';
  article.innerHTML = `
    <header class="lane-head">
      <label class="lane-pick">
        <span class="visually-hidden">Boarding method for cabin ${index + 1}</span>
        <select></select>
      </label>
      <p class="lane-blurb"></p>
      <div class="lane-read">
        <div class="lane-time"><span class="lane-rank"></span><output>0:00</output></div>
        <span class="lane-seated"></span>
      </div>
    </header>
    <canvas class="cabin" role="img"></canvas>
    <canvas class="strip" role="img"></canvas>`;
  lanesRoot.append(article);

  const select = article.querySelector('select')!;
  for (const id of STRATEGY_IDS) {
    select.add(new Option(STRATEGIES[id].name, id, false, id === strategy));
  }
  select.addEventListener('change', () => {
    state.lanes[index] = select.value as StrategyId;
    restart();
  });

  return {
    select,
    blurb: article.querySelector<HTMLElement>('.lane-blurb')!,
    time: article.querySelector<HTMLElement>('.lane-time output')!,
    rank: article.querySelector<HTMLElement>('.lane-rank')!,
    seated: article.querySelector<HTMLElement>('.lane-seated')!,
    cabin: article.querySelector<HTMLCanvasElement>('.cabin')!,
    strip: article.querySelector<HTMLCanvasElement>('.strip')!,
    sim: createSimulation(state.config, strategy, state.seed),
    log: new AisleLog(state.config.rows),
    finishedAt: null,
  };
});

function allDone(): boolean {
  return lanes.every((lane) => lane.sim.done);
}

function restart(): void {
  lanes.forEach((lane, index) => {
    const strategy = state.lanes[index];
    lane.sim = createSimulation(state.config, strategy, state.seed);
    lane.log = new AisleLog(state.config.rows);
    lane.finishedAt = null;
    lane.select.value = strategy;
    lane.blurb.textContent = STRATEGIES[strategy].blurb;
    lane.rank.textContent = '';
    delete lane.rank.dataset.rank;
    lane.cabin.setAttribute('aria-label', `Cabin boarding with ${STRATEGIES[strategy].name}`);
    lane.strip.setAttribute(
      'aria-label',
      `Where the aisle was blocked over time, ${STRATEGIES[strategy].name}`,
    );
  });
  simClock = 0;
  verdictShown = false;
  needsDraw = true;
  renderVerdict();
  updateReadouts();
  syncTransport();
  syncUrl();
  markDistributionStale();
}

function stepLane(lane: Lane, targetTick: number): void {
  const { sim } = lane;
  while (!sim.done && sim.tick < targetTick) {
    sim.step();
    if (sim.tick % TICKS_PER_SAMPLE === 0) lane.log.record(sim);
  }
  if (sim.done && lane.finishedAt === null) lane.finishedAt = sim.seconds;
}

function skipToEnd(): void {
  for (const lane of lanes) stepLane(lane, Infinity);
  simClock = Math.max(...lanes.map((lane) => lane.sim.tick));
  playing = false;
  needsDraw = true;
  syncTransport();
}

function updateReadouts(): void {
  const finished = lanes
    .filter((lane) => lane.finishedAt !== null)
    .map((lane) => lane.finishedAt!)
    .sort((a, b) => a - b);
  const total = seatCount(state.config);

  for (const lane of lanes) {
    lane.time.textContent = clock(lane.sim.seconds);
    lane.seated.textContent = lane.sim.done
      ? `all ${total} seated`
      : `${lane.sim.seatedCount} of ${total} seated`;
    if (lane.finishedAt !== null) {
      const rank = finished.indexOf(lane.finishedAt);
      lane.rank.textContent = ordinal(rank);
      lane.rank.dataset.rank = String(rank);
    }
  }
}

function renderVerdict(): void {
  const line = $('verdict-line');
  const detail = $('verdict-detail');

  if (!allDone()) {
    line.dataset.pending = '';
    line.textContent = 'The verdict lands when the last passenger sits down.';
    detail.textContent = '';
    return;
  }

  const ranked = [...lanes].sort((a, b) => a.finishedAt! - b.finishedAt!);
  const [first, ...rest] = ranked;
  const name = (lane: Lane) => STRATEGIES[state.lanes[lanes.indexOf(lane)]].name;
  const best = first.finishedAt!;
  const total = seatCount(state.config);
  delete line.dataset.pending;

  if (rest.every((lane) => lane.finishedAt === best)) {
    line.textContent = `A dead heat: every cabin was seated in ${clock(best)}.`;
    detail.textContent =
      'Either the methods are the same, or nothing in this setup makes the order matter.';
    return;
  }

  line.textContent = `${name(first)} seated all ${total} passengers in ${clock(best)}.`;
  const others = rest.map((lane) => {
    const t = lane.finishedAt!;
    if (t === best) return `${name(lane)} tied with it`;
    return `${name(lane)} needed ${duration(t - best)} more (${(t / best).toFixed(2)}×)`;
  });
  detail.textContent = `${others.join(', and ')}. That is one planeload; the chart below shows whether it holds up.`;
}

// ---------------------------------------------------------------------------------------
// Drawing

function horizonSeconds(): number {
  const longest = Math.max(...lanes.map((lane) => lane.sim.seconds));
  return Math.max(120, Math.ceil(longest / 60) * 60);
}

function draw(tickFraction: number): void {
  const horizon = horizonSeconds();
  const smooth = playing && !reducedMotion.matches;
  for (const lane of lanes) {
    drawCabin(lane.cabin, lane.sim, palette, lane.sim.done ? 0 : tickFraction, smooth);
    drawTimeline(lane.strip, lane.log, horizon, lane.finishedAt, palette);
  }
}

function frame(now: number): void {
  const elapsed = Math.min(100, now - lastFrame);
  lastFrame = now;

  if (playing) {
    const before = Math.floor(simClock);
    simClock += ((elapsed / 1000) * state.speed) / TICK_SECONDS;
    if (simClock - before > MAX_TICKS_PER_FRAME) simClock = before + MAX_TICKS_PER_FRAME;
    const target = Math.floor(simClock);
    for (const lane of lanes) stepLane(lane, target);
    needsDraw = true;
  }

  if (needsDraw) {
    needsDraw = false;
    draw(simClock - Math.floor(simClock));
    updateReadouts();
    if (allDone() && !verdictShown) {
      verdictShown = true;
      playing = false;
      renderVerdict();
      syncTransport();
      drawDistributionChart();
    }
  }
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------------------------------
// Transport

const playButton = $<HTMLButtonElement>('play');
const seedInput = $<HTMLInputElement>('seed');
const speedOutput = $('speed');

function syncTransport(): void {
  playButton.textContent = playing ? 'Pause' : allDone() ? 'Replay' : 'Play';
  speedOutput.textContent = `${state.speed}×`;
  seedInput.value = String(state.seed);
  $<HTMLButtonElement>('slower').disabled = state.speed === SPEEDS[0];
  $<HTMLButtonElement>('faster').disabled = state.speed === SPEEDS[SPEEDS.length - 1];
  $<HTMLButtonElement>('skip').disabled = allDone();
}

function togglePlay(): void {
  if (allDone()) {
    restart();
    playing = true;
  } else {
    playing = !playing;
  }
  needsDraw = true;
  syncTransport();
}

function restartAndPlay(): void {
  restart();
  playing = !reducedMotion.matches;
  syncTransport();
}

function changeSpeed(direction: 1 | -1): void {
  const index = SPEEDS.indexOf(state.speed as (typeof SPEEDS)[number]);
  state.speed = SPEEDS[Math.min(SPEEDS.length - 1, Math.max(0, index + direction))];
  syncTransport();
  syncUrl();
}

function newSeed(): void {
  state.seed = Math.floor(Math.random() * 1_000_000);
  restartAndPlay();
}

playButton.addEventListener('click', togglePlay);
$('restart').addEventListener('click', restartAndPlay);
$('skip').addEventListener('click', skipToEnd);
$('slower').addEventListener('click', () => changeSpeed(-1));
$('faster').addEventListener('click', () => changeSpeed(1));
$('reseed').addEventListener('click', newSeed);
seedInput.addEventListener('change', () => {
  const value = Math.round(Number(seedInput.value));
  state.seed = Number.isFinite(value) ? Math.min(999999, Math.max(0, value)) : state.seed;
  restartAndPlay();
});

// ---------------------------------------------------------------------------------------
// Settings

const settings = buildSettings($('settings'), state.config, (patch: Partial<SimConfig>) => {
  state.config = { ...state.config, ...patch };
  // Dragging a slider on a finished run should show the new run, not a frozen first frame.
  restartAndPlay();
});

$('reset').addEventListener('click', () => {
  state.config = { ...DEFAULT_STATE.config };
  settings.sync(state.config);
  restartAndPlay();
});

$('copy-link').addEventListener('click', async () => {
  const button = $('copy-link');
  const original = 'Copy link to this setup';
  try {
    await navigator.clipboard.writeText(window.location.href);
    button.textContent = 'Link copied';
  } catch {
    button.textContent = 'Copy it from the address bar';
  }
  window.setTimeout(() => (button.textContent = original), 2000);
});

const settingsDetails = $<HTMLDetailsElement>('settings-details');
const wide = window.matchMedia('(min-width: 62rem)');
const syncDetails = () => {
  if (wide.matches) settingsDetails.open = true;
};
settingsDetails.open = wide.matches;
wide.addEventListener('change', syncDetails);

let urlTimer = 0;
function syncUrl(): void {
  window.clearTimeout(urlTimer);
  // Debounced: a slider drag would otherwise hit the browser's history rate limit.
  urlTimer = window.setTimeout(() => {
    window.history.replaceState(null, '', `?${encodeState(state)}`);
  }, 200);
}

// ---------------------------------------------------------------------------------------
// Monte Carlo

const mcChart = $<HTMLCanvasElement>('mc-chart');
const mcStatus = $('mc-status');
const mcSummary = $('mc-summary');
const mcRun = $<HTMLButtonElement>('mc-run');
const mcCount = $<HTMLSelectElement>('mc-count');

let worker: Worker | null = null;
let mcTimes: number[][] = [[], [], []];
let mcLanes: StrategyId[] = [...state.lanes];
let mcKey = '';
let mcRunning = false;

const distributionKey = () => JSON.stringify([state.config, state.lanes]);

function drawDistributionChart(): void {
  const current = mcKey === distributionKey();
  drawDistribution(
    mcChart,
    mcLanes.map((id, index) => ({
      name: STRATEGIES[id].name,
      times: mcTimes[index],
      current: current ? lanes[index].finishedAt : null,
    })),
    palette,
  );
}

function markDistributionStale(): void {
  const stale = mcKey !== '' && mcKey !== distributionKey();
  mcChart.toggleAttribute('data-stale', stale);
  if (stale && !mcRunning) {
    mcStatus.textContent = 'Settings changed since this batch. Run it again to update.';
  }
  drawDistributionChart();
}

function summarise(): void {
  const runs = mcTimes[0].length;
  if (runs === 0) {
    mcSummary.textContent = '';
    return;
  }
  const ranked = mcLanes
    .map((id, index) => ({ name: STRATEGIES[id].name, index, median: median(mcTimes[index]) }))
    .sort((a, b) => a.median - b.median);

  const wins = [0, 0, 0];
  for (let run = 0; run < runs; run++) {
    const times = mcTimes.map((series) => series[run]);
    const best = Math.min(...times);
    if (times.filter((t) => t === best).length === 1) wins[times.indexOf(best)]++;
  }

  const fastest = ranked[0];
  const slowest = ranked[ranked.length - 1];
  const parts = [
    `Over ${runs} planeloads, the median boarding time was ${ranked
      .map((r) => `${clock(r.median)} for ${r.name}`)
      .join(', ')}.`,
  ];
  if (slowest.median > fastest.median) {
    parts.push(
      `${fastest.name} was the outright fastest of the three in ${wins[fastest.index]} of ${runs} runs, and ${slowest.name} took ${(slowest.median / fastest.median).toFixed(2)}× as long at the median.`,
    );
  }
  mcSummary.textContent = parts.join(' ');
}

function runBatch(): void {
  worker?.terminate();
  worker = new Worker(new URL('./worker/montecarlo.worker.ts', import.meta.url), {
    type: 'module',
  });

  const runs = Number(mcCount.value);
  mcTimes = [[], [], []];
  mcLanes = [...state.lanes];
  mcKey = distributionKey();
  mcRunning = true;
  mcChart.removeAttribute('data-stale');
  mcSummary.textContent = '';
  mcStatus.textContent = `0 of ${runs}`;

  worker.onmessage = (event: MessageEvent<BatchProgress>) => {
    event.data.times.forEach((batch, index) => mcTimes[index].push(...batch));
    const { completed, total } = event.data;
    if (completed === total) {
      mcRunning = false;
      mcStatus.textContent = `${total} seeds, 1 to ${total}, with the settings above.`;
      summarise();
      markDistributionStale();
    } else {
      mcStatus.textContent = `${completed} of ${total}`;
      drawDistributionChart();
    }
  };
  worker.onerror = () => {
    mcRunning = false;
    mcStatus.textContent = 'The batch stopped with an error. Reload the page and run it again.';
  };

  const request: BatchRequest = {
    config: state.config,
    strategies: mcLanes,
    runs,
    firstSeed: 1,
  };
  worker.postMessage(request);
}

mcRun.addEventListener('click', runBatch);
mcCount.addEventListener('change', () => {
  mcRun.textContent = `Run ${mcCount.value} seeds`;
});

// First batch starts by itself, but only once the chart is about to be seen.
const firstLook = new IntersectionObserver(
  (entries) => {
    if (entries.some((entry) => entry.isIntersecting)) {
      firstLook.disconnect();
      if (mcKey === '') runBatch();
    }
  },
  { rootMargin: '200px' },
);
firstLook.observe(mcChart);

// ---------------------------------------------------------------------------------------
// Theme, resize, keyboard

const toggleTheme = initTheme(() => {
  palette = readPalette();
  needsDraw = true;
  $('theme-label').textContent =
    document.documentElement.dataset.theme === 'dark' ? 'Light' : 'Dark';
  if (mcChart.isConnected) drawDistributionChart();
});
$('theme-toggle').addEventListener('click', toggleTheme);

new ResizeObserver(() => {
  needsDraw = true;
  drawDistributionChart();
}).observe(lanesRoot);

const shortcuts = $<HTMLDialogElement>('shortcuts');
$('shortcuts-open').addEventListener('click', () => shortcuts.showModal());

window.addEventListener('keydown', (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey || shortcuts.open) return;
  const target = event.target as HTMLElement;
  const typing =
    target instanceof HTMLSelectElement ||
    target instanceof HTMLTextAreaElement ||
    (target instanceof HTMLInputElement && target.type !== 'range' && target.type !== 'radio');
  if (typing) return;
  // Space on a focused button should press that button, not toggle playback as well.
  if (event.key === ' ' && target instanceof HTMLButtonElement) return;

  switch (event.key.toLowerCase()) {
    case ' ':
      event.preventDefault();
      togglePlay();
      break;
    case 'r':
      restartAndPlay();
      break;
    case 'n':
      newSeed();
      break;
    case 's':
      skipToEnd();
      break;
    case '[':
      changeSpeed(-1);
      break;
    case ']':
      changeSpeed(1);
      break;
    case 'm':
      runBatch();
      break;
    case 't':
      toggleTheme();
      break;
    case '?':
      shortcuts.showModal();
      break;
  }
});

// ---------------------------------------------------------------------------------------

restart();
// The URL only gains a query string once the visitor changes something.
window.clearTimeout(urlTimer);
document.fonts.ready.then(() => {
  palette = readPalette();
  needsDraw = true;
  drawDistributionChart();
});
requestAnimationFrame((now) => {
  lastFrame = now;
  requestAnimationFrame(frame);
});
