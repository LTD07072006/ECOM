# Huế `/hue` site-comparison baseline (partition 8)

Paired before/after benchmark for the site-comparison panel: the preset button
**So sánh 3 quán mẫu** and the survey radius **1 → 0.5 → 1 → 2 km**.

This document records the **BEFORE** side on the unmodified production build of
base SHA `fcc57b38f1c82bd8419d740ff075bb47df53b82a`. The paired table below also records the optimized production build.

- Harness: `scripts/hue-site-compare-benchmark.ts` (`bun run bench:hue-sites`)
- Helper tests: `scripts/hue-site-compare-benchmark.test.ts` (10 tests, all pass)
- Raw record: `docs/qa/hue-site-compare-before.json` (every sample, every run)

## Base

| Field | Value |
| --- | --- |
| Base SHA | `fcc57b38f1c82bd8419d740ff075bb47df53b82a` |
| Recorded at | 2026-12-15T18:54:43.899Z (`recordedAt` in the JSON) |
| Build | Next.js 15.5.29 production, `output: "standalone"` |
| Server | standalone `server.js` on `http://127.0.0.1:3418`, no `.env`, no `DATABASE_URL`, no WeMap token |
| Route | `/hue` only (Vietnamese, `ecom_locale=vi`) |
| Machine | Intel Xeon E5-2620 v4 @ 2.10GHz, 24 vCPU, 94 GB RAM, Linux 7.3.6-zen1-1-zen x86_64, Bun 1.4.5 |
| Browser | Playwright Chromium `~/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome` with `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader` |

## Build and run commands

```bash
# from the repository root of the build under test
bun install --frozen-lockfile
bun run build
bun run scripts/start-standalone.ts --hostname 127.0.0.1 --port 3418 &

E2E_CHROMIUM_PATH=$HOME/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome \
  bun run scripts/hue-site-compare-benchmark.ts \
    --origin=http://127.0.0.1:3418 --label=before --runs=5 \
    --out=docs/qa/hue-site-compare-before.json
```

For the historical build, obtain the baseline-only harness with
`git show 8fe0d97:scripts/hue-site-compare-benchmark.ts > scripts/hue-site-compare-benchmark.ts`
in a disposable checkout of the base SHA before running the commands above.
The new harness also checks the score chips, which did not exist on that build.
For AFTER, build the measured commit, substitute port 3431 in both commands and use
`--label=after --out=/tmp/hue-after.json`. Never point the harness at a server
built from different layers: the SHA and expected values come from the local tree.

## Method

One **run** = one fresh browser context (empty HTTP cache and storage) and one
`/hue` load. Inside that load, four steps are measured in order:

| # | Step | Clicked control | Radius after | Expected `.hue-site-total td` |
| --- | --- | --- | --- | --- |
| 1 | `preset` | `So sánh 3 quán mẫu` | 1 km | 65,26 / 63,55 / 63,95 |
| 2 | `radius-0.5` | `500 m` | 0.5 km | 61,05 / 63,42 / 61,12 |
| 3 | `radius-1` | `1 km` | 1 km | 65,26 / 63,55 / 63,95 |
| 4 | `radius-2` | `2 km` | 2 km | 65,26 / 62,11 / 63,69 |

The preset itself calls `onSector("food")` and `onRadius(1)`, so the panel is
already on 1 km when it appears. The requested sequence `1 → 0.5 → 1 → 2 km` is
therefore reproduced as: step 1 asserts the 1 km result, then 0.5, 1 and 2 are
clicked. An extra click on the already-active `1 km` immediately after the
preset is a React no-op with no visible change, so it is not measured as a
repaint.

Measurement, all in page time:

1. `t0` — `performance.now()` captured on the **capture-phase `pointerdown`** of
   a real trusted click. Playwright dispatches the input through CDP
   (`Input.dispatchMouseEvent`); nothing is called through the React handler.
2. The DOM assertion is re-evaluated **once per animation frame** — no
   `setTimeout`, no `page.waitForTimeout`, no polling interval. It requires all
   three of:
   - the three `.hue-site-total td` texts equal the values the tree's own
     `scoreSites()` + `formatWardNumber(…, 2, "vi")` produce for that radius
     (so a stale or wrong table fails the step, not just the button state);
   - those three texts **differ from the previous radius's** texts (the result
     really changed, not merely re-rendered);
   - the clicked radius button is `aria-pressed="true"` and the other two are
     `false`.
3. Then **two further animation frames**; `t1` is the second frame's rAF
   timestamp, i.e. the frame that paints the changed result.
4. Reported wall time = `t1 - t0`.

Preconditions run **before** any measurement is armed, so they never enter a
timing: `/hue` loaded, `.hue-scope-stats` rendered digits (not a guarantee all layers are ready), one
map canvas mounted, `document.fonts.ready`, the `Chấm vị trí` mode tab clicked,
and the three radius buttons present.

Environment: 1366×768, `deviceScaleFactor` 1, isolated localhost port,
unthrottled network, no CPU throttling. Deterministic blocked external network:
every request whose host is not the served origin is aborted with
`blockedbyclient` and listed in the report (0 attempts in every run). The only
requests are `/hue`, the five `/hue/*.geojson` layers, Next static chunks, CSS,
fonts and `/icon.svg` — **no `/api/` request at all**, which is the evidence that
this route needs no database.

Percentiles are nearest rank: `sorted[ceil(p/100 · n) - 1]`.

## BEFORE results — raw wall time (ms)

| Step | n | min | p50 | slowest (max) |
| --- | --- | --- | --- | --- |
| `preset` | 5 | 188.8 | **334.8** | 366.5 |
| `radius-0.5` | 5 | 58.0 | **76.5** | 80.7 |
| `radius-1` | 5 | 32.3 | **68.2** | 147.9 |
| `radius-2` | 5 | 155.6 | **176.5** | 233.3 |

Raw per run:

| Run | preset | radius-0.5 | radius-1 | radius-2 |
| --- | --- | --- | --- | --- |
| 1 | 357.5 | 76.9 | 61.4 | 155.6 |
| 2 | 220.7 | 76.5 | 147.9 | 233.3 |
| 3 | 334.8 | 80.7 | 68.2 | 170.6 |
| 4 | 188.8 | 58.0 | 32.3 | 220.4 |
| 5 | 366.5 | 74.3 | 68.4 | 176.5 |

Every run passed all harness checks: 4 steps in order, 1366×768@1, no external
request attempted, no request/console/page error, all five layers 200, every
step asserted the expected scores after a changed result, three distinct radius
result sets, clicked radius button pressed.

## Paired AFTER results (ms)

[Raw runs](hue-site-compare-after.json) at `d239c5e9ff7f5aeebae260d9d0e848528e78ba95` (2026-12-15T20:35:17.386Z).
Five fresh contexts in the same order and on the same host as BEFORE, not interleaved.
The AFTER check also requires all three score chips to match the table, fit in the
viewport and be unobscured at their centre. BEFORE checked the DOM and two rAFs but
did not prove the table was in the viewport. The two builds use different business
samples; the [source note](../research/hue-defense.md) explains the changed scores.
The target was met in these 20 interactions, not a guarantee on other hardware.
Only the preset and 2 km median differences exceed the corresponding BEFORE ranges.

| Step | BEFORE p50 | AFTER p50 | Δ p50 | BEFORE slowest | AFTER slowest |
| --- | --- | --- | --- | --- | --- |
| `preset` | 334.8 | 106.5 | −228.3 | 366.5 | 152.3 |
| `radius-0.5` | 76.5 | 64.6 | −11.9 | 80.7 | 95.5 |
| `radius-1` | 68.2 | 43.0 | −25.2 | 147.9 | 71.4 |
| `radius-2` | 176.5 | 43.7 | −132.8 | 233.3 | 60.7 |

An intermediate run at `c6c326ef40c7ff8aab242f6dccd4985bce50e128` missed the
budget once: the five preset times were 93.9, 121.6, 87.0, **230.6**, 86.2 ms.
The integrated build reuses unchanged POI sources instead of retiling them on
mode switches and anchors the tool overlay to the canvas, not to a fixed credit
height. Host contention and pending WebGL work can still affect long frames.
The earlier `b83460e` measurements are retained in `git show 2f6a0d9:docs/qa/hue-site-compare-after.json`.
Only ring drawing and camera fitting wait until at least 25% of the canvas is in
view; the numeric scores are computed immediately. The benchmark does not time
the separate return to the map.

## What the numbers say about the baseline (proven)

1. **The preset is the expensive step, not the radius changes.** 5/5 runs spent
   188.8–366.5 ms (p50 334.8 ms) between the click and the painted three-column
   table; the radius changes paint in 32–233 ms. The preset is the only step that
   resolves three pins, computes `marketGaps` for the food sector and renders the
   table for the first time.
2. **2 km is slower than 0.5 km**: p50 176.5 ms vs 76.5 ms.
   Every run ordered `radius-0.5 < radius-2`. The 2 km step also grows the
   in-circle point/road set the score reads, so a per-radius work reduction is
   what a real AFTER improvement must show here.
3. **The metric floor includes two animation frames** (≈33 ms at 60 Hz) by
   definition. `radius-1` reached 32.3 ms in one run, i.e. the work itself was
   already below one frame there, so an AFTER delta under roughly one frame on
   `radius-1` cannot be interpreted.
4. **No external request is attempted and no `/api/` call is made**, so this
   benchmark measures the client-side score + render path only, not I/O.

## Known gaps of this baseline

- **n=5 with a wide spread.** `radius-1` ranges 32.3–147.9 ms (4.6×) and the
  preset 188.8–366.5 ms (1.9×) on this shared 24-vCPU host with software GL.
  Treat an AFTER p50 delta as real only when it is larger than the BEFORE spread,
  or rerun **both** builds with `--runs=10` and compare paired p50s.
- **Session-to-session drift on the identical build.** A second 5-run session of
  this same unmodified build, minutes later on the same host, gave p50
  `preset 217.9 · radius-0.5 70.4 · radius-1 79.1 · radius-2 171.0` and still
  passed every check. The preset p50 therefore swings ~1.5× between sessions on
  identical code; a `preset` AFTER delta below that swing is noise. The radius
  steps are the stabler signal (0.5 and 2 km moved by < 10 %).
- Only one viewport (1366×768), one locale (vi), one sector (food, set by the
  preset), and the three default weights — the custom weight sliders, the gap
  layer, sector switching and the passport are **not** measured here.
- Software GL (swiftshader) is deliberately identical on both sides but is not a
  GPU frame budget; the two-frame floor is a rAF floor, not a compositor
  measurement.
- The expected scores are recomputed from the tree under test, so the harness
  proves "the DOM shows what these modules compute" and "the numbers changed";
  it does not independently prove the screening index is *correct*, only that
  the interaction renders it. The recorded values match the e2e expectation at `fcc57b3` in `tests/e2e/hue-fieldwork.spec.ts` (`65,26 / 63,55 / 63,95`), so
  the BEFORE side is anchored to an independent assertion.
- No DB, no WeMap token, no auth: the server-rendered path that would need a
  database is out of scope by construction of this task.
