# Aislejam

**Which way of boarding a plane is fastest?** Three identical cabins, the same passengers, three boarding orders, simulated side by side in the browser.

**English** | [Türkçe](README.tr.md)

![Three cabins boarding at once: back to front, random and the Steffen method](docs/media/hero.gif)

**Live demo: [mehmetburaktaskaya.github.io/aislejam](https://mehmetburaktaskaya.github.io/aislejam/)**

## Why I built this

Airlines board back to front because it sounds right: fill the far end first and nobody has to squeeze past anybody. I had read that this is actually slower than letting people board in no order at all, and that a physicist, Jason Steffen, worked out an order that beats both. I did not quite believe it until I could watch it, so I wrote the smallest model I could that still has an aisle, bags and neighbours in it, and put three cabins next to each other.

It is a spare-time project. The model is deliberately simple and the numbers are not predictions for a real aircraft. What I wanted was to see _why_ the ranking comes out the way it does, and the strip under each cabin ended up answering that better than the cabins themselves.

## What you are looking at

- **Three lanes, one seed.** Every lane boards the same people: same seats, same bags, same walking speeds. Only the order at the door differs. Each lane has a dropdown with seven methods: back to front, random, Steffen, front to back, window-middle-aisle (WilMA), reverse pyramid and rotating zones.
- **Passenger states.** Filled dark dot: walking. Hollow dot: stuck behind someone. Amber dot: stowing a bag. Amber ring: waiting for seated neighbours to let them in. Grey seat: seated.
- **Aisle strip.** Under each cabin, time runs left to right and rows run front (top) to back (bottom). Amber marks a row that was blocked, grey marks the queue behind it.
- **Monte Carlo panel.** Runs 100, 300 or 1000 seeds in a Web Worker and shows the distribution of total boarding time for each lane, with medians.

![Distribution of boarding times over many seeds](docs/media/montecarlo.gif)

## The model

The aisle is a line of cells, one per row. A cell holds one passenger.

1. Passengers queue at the front door in the order the boarding method gives. The next one steps in as soon as the first cell is free.
2. A passenger moves one cell at a time and only if the next cell is empty. While stepping they hold both cells, so a moving queue needs more room than a standing one. Nobody overtakes.
3. At their row, a passenger with a carry-on stops and stows it. The duration is drawn from a normal distribution (mean and spread are sliders, with a floor of one second). The aisle cell stays occupied.
4. Then they pay a seat-shuffle penalty for every passenger already seated between the aisle and their own seat. Aisle seat taken and you are going to the window: one penalty. Aisle and middle both taken: two. The aisle cell is still occupied.
5. They sit down and the cell is freed.

Time advances in ticks of 0.1 s and all durations are rounded to whole ticks, so a run is exactly reproducible from its seed.

Two things can disturb the textbook order. A share of passengers **ignore their group** and are dropped at a random position in the queue. A share travel in **parties** of two or three seated together on one side of a row; a party boards as a unit when its first member is called, window seat first.

Everything random about a passenger is drawn from the seed before the order is decided, and the same numbers are drawn per seat whatever the settings, so moving one slider changes one thing.

### What it leaves out

- Overhead bins never fill up, and stowing does not get slower as the cabin fills.
- One door, one aisle, nobody walking against the flow or sitting in the wrong seat.
- No gate bottleneck: the next passenger is always ready at the door.
- Passengers standing still take one row of aisle. In reality someone lifting a bag takes more.
- Steffen's order assumes people can be lined up exactly. The "ignore their group" slider is the only nod to reality there.

## Things I found

All figures below come from `npm run measure -- 500`: 500 seeds (1 to 500) per method, default settings (30 rows, 3+3, 180 passengers, 85% with a carry-on, stow time 9 ± 4 s, 1 row/s walking speed, 5 s per seated neighbour, 5 zones, nobody ignoring their group, no parties). Times are medians, minutes:seconds.

**1. Random beats back to front, and Steffen beats both. It was never close.**

| Method          | Median |  5%–95% range | vs random |
| --------------- | -----: | ------------: | --------: |
| Front to back   |  21:32 | 20:09 – 22:59 |     1.46× |
| Back to front   |  18:32 | 17:19 – 19:56 |     1.26× |
| Rotating zones  |  18:04 | 16:52 – 19:28 |     1.23× |
| Random          |  14:43 | 13:38 – 15:52 |     1.00× |
| Reverse pyramid |  13:08 | 12:12 – 14:02 |     0.89× |
| WilMA           |  12:25 | 11:36 – 13:17 |     0.84× |
| Steffen         |   8:48 |   8:28 – 9:10 |     0.60× |

Paired seed for seed, random was faster than back to front in all 500 runs and Steffen was faster than random in all 500. Steffen's slowest run of the 500 (9:36) was still more than two and a half minutes quicker than random's fastest (12:16).

**2. More zones make back to front worse.** With the same settings, the back-to-front median goes from 15:47 with 2 zones to 16:57 with 3, 18:32 with 5, 21:36 with 10, and 28:11 with one zone per row. The tidier the call, the more it concentrates everyone into the same few rows, where only one or two people can stow at a time while the rest of the aisle stands still. One zone is just random boarding (14:43).

**3. Disobedient passengers make back to front faster.** When 20% of passengers ignore their group, the back-to-front median drops from 18:32 to 16:59; at 50% it is 15:07. For Steffen it goes the other way: 8:48 with perfect compliance, 9:48 at 10%, 10:44 at 20%, 12:51 at 50%. Steffen stays ahead until nobody follows the call at all, but it is a fragile lead: at 30% it is only about 1:40 ahead of plain window-middle-aisle (11:30 vs 13:13), which needs no choreography.

**4. Without bags and seat shuffling the order hardly matters.** With no carry-ons and no shuffle penalty, back to front, random and Steffen finish in 6:55, 7:00 and 6:46. The whole effect comes from what happens when someone stops in the aisle.

Smaller observations: families cost Steffen about a minute and a half at 60% of passengers travelling in parties (8:48 to 10:23) and barely touch random (14:43 to 15:00). In a 2+2 cabin the ranking is the same but the gaps are smaller (back to front 10:50, random 9:14, Steffen 5:55).

## Controls

| Control                         | Range                  |
| ------------------------------- | ---------------------- |
| Rows                            | 10 to 40               |
| Seat layout                     | 3+3 or 2+2             |
| Boarding zones                  | 2 to 10                |
| Passengers with a carry-on      | 0 to 100%              |
| Time to stow a bag, and spread  | 0 to 30 s, ± 0 to 15 s |
| Walking speed                   | 0.4 to 2 rows/s        |
| Getting past a seated neighbour | 0 to 20 s each         |
| Ignore their boarding group     | 0 to 100%              |
| Travel in a party               | 0 to 80%               |
| Time scale                      | 1× to 128×             |
| Seed                            | 0 to 999999            |

The full state lives in the query string, so any setup can be shared as a link.

| Key     | Action                     |
| ------- | -------------------------- |
| `Space` | Play or pause              |
| `R`     | Restart with the same seed |
| `N`     | New seed                   |
| `S`     | Skip to the end            |
| `[` `]` | Slower, faster             |
| `M`     | Run the Monte Carlo batch  |
| `T`     | Light or dark theme        |
| `?`     | Shortcut list              |

With `prefers-reduced-motion` the simulation does not start by itself and passengers move cell to cell without gliding.

## Running it locally

Requires Node 20.19 or newer.

```bash
npm install
npm run dev        # development server
npm test           # unit tests for the simulation
npm run lint       # ESLint and Prettier
npm run build      # type-check and production build into dist/
npm run measure    # print the Monte Carlo figures used in this README
npm run capture    # re-record the GIFs (needs Chrome and ffmpeg, run after a build)
```

### Layout

```
src/sim/        the simulation: no DOM, runs in Node and in a worker
src/ui/         canvas renderers, settings panel, URL state
src/worker/     Monte Carlo worker
tests/          Vitest suite for src/sim
scripts/        measure.ts (README figures), capture.mjs (README media)
```

### Deploying

`.github/workflows/deploy.yml` builds and publishes to GitHub Pages on every push to `main`. The base path is taken from the repository name at build time, so nothing needs editing when the repo is renamed. In the repository settings, set Pages → Source to "GitHub Actions". To build for another path by hand: `BASE_PATH=/some/path/ npm run build`.

## Roadmap

- Overhead bins with finite capacity, so late boarders have to hunt for space
- Stow time that grows as the bins fill
- Two doors, and twin-aisle cabins
- A gate-rate limit, to see when the door and not the aisle becomes the bottleneck
- Deplaning, which nobody seems to optimise at all

## Licence

[MIT](LICENSE) © Mehmet Burak Taşkaya
