import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
	type Browser,
	type BrowserContext,
	chromium,
	type Page,
} from "@playwright/test";
import type { Data } from "../src/features/hue/model";
import { pointProperties } from "../src/features/hue/points";
import {
	type Sector,
	type SitePin,
	scoreSites,
	siteWeights,
} from "../src/features/hue/site-score";
import { formatWardNumber } from "../src/features/hue/wards";
import { featureProperties } from "../src/features/hue/workspace-data";
import { percentile, stats } from "./hue-benchmark";

/**
 * Huế `/hue` site-comparison benchmark (partition 8 defence baseline).
 *
 * What is measured, in page time, with no sleeps and no polling timers:
 *   pointerdown of a real trusted click on a control
 *     -> React commit of the expected result AND (for radius steps) a result
 *        that differs from the previous radius
 *     -> two further animation frames (the frame that paints the result).
 *
 * Steps per run, in order, on one fresh page load:
 *   1. `preset`     click "So sánh 3 quán mẫu"
 *   2. `radius-0.5` click "500 m"
 *   3. `radius-1`   click "1 km"
 *   4. `radius-2`   click "2 km"
 *
 * The preset itself sets the radius to 1 km (`onRadius(1)` in
 * SiteComparison.tsx), so the manual sequence `1 → 0.5 → 1 → 2 km` reproduces
 * as: step 1 asserts the 1 km result, then 0.5, 1 and 2 are clicked. An explicit
 * click on the already-active "1 km" right after the preset is a React no-op
 * with no visible change, so it is not measured as a repaint.
 *
 * Expectations are recomputed from this working tree's own pure modules
 * (`scoreSites`, `formatWardNumber`), so the same harness is valid for the
 * before build and for any later build: it verifies that the DOM shows the
 * result the modules produce for that radius, and that the numbers actually
 * changed.
 *
 * Exact commands (repository root, production build, isolated port):
 *   bun install --frozen-lockfile
 *   bun run build
 *   bun run scripts/start-standalone.ts --hostname 127.0.0.1 --port 3418 &
 *   E2E_CHROMIUM_PATH=$HOME/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome \
 *     bun run scripts/hue-site-compare-benchmark.ts --origin=http://127.0.0.1:3418 \
 *       --label=before --out=docs/qa/hue-site-compare-before.json
 *
 * The page needs no database, no WeMap token and no external service: the map
 * and the comparison draw only the five local GeoJSON files under `public/hue`.
 * Every non-local request is aborted before it leaves the process and listed in
 * the report.
 */

const presetButton = "So sánh 3 quán mẫu";
const radiusLabels = ["500 m", "1 km", "2 km"] as const;
const radii = [0.5, 1, 2] as const;
/** The three café survey marks the preset adds, in the order it adds them. */
const presets = [
	{ id: "node/9852477504", name: "Mọt" },
	{ id: "node/13408519702", name: "Highlands Coffee" },
	{ id: "node/6328612948", name: "Mr. Rado" },
] as const;

const root = join(import.meta.dir, "..");

export type StepName = "preset" | "radius-0.5" | "radius-1" | "radius-2";

export type StepSpec = {
	name: StepName;
	/** Accessible name of the clicked button. */
	button: string;
	/** Radius button that must be pressed once the step settles. */
	pressed: (typeof radiusLabels)[number];
	/** Radius whose scores this step must show. */
	radius: (typeof radii)[number];
	/** Expected `.hue-site-total td` texts, one per compared point. */
	expect: string[];
	/** Scores before the click; the step must change them. */
	previous: string[];
};

function readLayer(name: string): GeoJSON.FeatureCollection {
	return JSON.parse(
		readFileSync(join(root, "public/hue", `${name}.geojson`), "utf8"),
	) as GeoJSON.FeatureCollection;
}

function readData(): Data {
	return {
		city: readLayer("city"),
		wards: readLayer("wards"),
		roads: readLayer("roads"),
		pois: readLayer("pois"),
		companies: readLayer("companies"),
	};
}

/** The three café pins the preset resolves, in preset order. */
export function presetPins(data: Data): SitePin[] {
	const pins: SitePin[] = [];
	for (const preset of presets) {
		const feature = data.pois?.features.find(
			(entry) => featureProperties(entry).id === preset.id,
		);
		if (!feature || feature.geometry.type !== "Point") {
			throw new Error(`Preset ${preset.id} (${preset.name}) is missing`);
		}
		const [lon, lat] = feature.geometry.coordinates;
		pins.push({ lon, lat, name: pointProperties(feature).name || preset.name });
	}
	return pins;
}

/** Rendered `.hue-site-total td` texts the page must show at `radiusKm`. */
export function expectedScores(
	data: Data,
	pins: readonly SitePin[],
	sector: Sector,
	radiusKm: number,
): string[] {
	return scoreSites(data, [...pins], sector, radiusKm, siteWeights[sector]).map(
		(result) => formatWardNumber(result.score, 2, "vi"),
	);
}

export function stepSpecs(data: Data, pins: readonly SitePin[]): StepSpec[] {
	const scores = (radiusKm: number) =>
		expectedScores(data, pins, "food", radiusKm);
	const at = {
		0.5: scores(0.5),
		1: scores(1),
		2: scores(2),
	};
	return [
		{
			name: "preset",
			button: presetButton,
			pressed: "1 km",
			radius: 1,
			expect: at[1],
			previous: [],
		},
		{
			name: "radius-0.5",
			button: "500 m",
			pressed: "500 m",
			radius: 0.5,
			expect: at[0.5],
			previous: at[1],
		},
		{
			name: "radius-1",
			button: "1 km",
			pressed: "1 km",
			radius: 1,
			expect: at[1],
			previous: at[0.5],
		},
		{
			name: "radius-2",
			button: "2 km",
			pressed: "2 km",
			radius: 2,
			expect: at[2],
			previous: at[1],
		},
	];
}

/** Only the served origin is reachable; everything else is aborted. */
export function isLocalRequest(url: string, origin: string): boolean {
	try {
		return new URL(url).host === new URL(origin).host;
	} catch {
		return false;
	}
}

export function parseArgs(
	argv: readonly string[],
	env: Record<string, string | undefined> = process.env,
) {
	let origin = "http://127.0.0.1:3418";
	let label = "before";
	let out = "";
	let runs = 5;

	for (const arg of argv) {
		if (arg.startsWith("--origin=")) origin = arg.slice("--origin=".length);
		else if (arg.startsWith("--label=")) label = arg.slice("--label=".length);
		else if (arg.startsWith("--out=")) out = arg.slice("--out=".length);
		else if (arg.startsWith("--runs="))
			runs = Number(arg.slice("--runs=".length));
		else throw new Error(`Unknown argument: ${arg}`);
	}

	if (label !== "before" && label !== "after") {
		throw new Error("--label must be before or after");
	}
	if (!Number.isInteger(runs) || runs < 5 || runs > 20) {
		throw new Error("--runs must be an integer between 5 and 20");
	}
	const executablePath = env.E2E_CHROMIUM_PATH?.trim();
	if (!executablePath) {
		throw new Error(
			"Set E2E_CHROMIUM_PATH to the local Chromium binary, e.g. $HOME/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome",
		);
	}

	return {
		origin: new URL(origin).origin,
		label,
		out,
		runs,
		executablePath,
	};
}

export type StepMeasurement = {
	/** `performance.now()` when the trusted pointerdown reached the document. */
	pointerDownMs: number | null;
	/** `performance.now()` of the frame timestamp two frames after the DOM assertion. */
	paintedMs: number | null;
	/** `paintedMs - pointerDownMs`, the reported wall time. */
	ms: number | null;
	/** Table cells as read from the DOM after the frames. */
	scores: string[];
	/** Radius buttons read as `label=aria-pressed` after the frames. */
	pressed: string[];
	/** The DOM assertion (expected scores, changed scores, pressed radius). */
	asserted: boolean;
	/** True when the assertion never became true inside the step budget. */
	timedOut: boolean;
};

type PageResult = {
	pointerDownMs: number | null;
	paintedMs: number | null;
	scores: string[];
	pressed: string[];
	asserted: boolean;
	timedOut: boolean;
};

/**
 * Arms an in-page observer that timestamps the coming trusted click, waits for
 * the expected DOM state frame by frame, then waits two more frames so the
 * result is painted. No `setTimeout`, no `waitForTimeout`: the only clock that
 * advances is `requestAnimationFrame`.
 */
async function measureStep(
	page: Page,
	locator: { click: (options: { timeout: number }) => Promise<void> },
	spec: StepSpec,
): Promise<StepMeasurement> {
	const armed = page.evaluate(
		(args: { spec: StepSpec; labels: string[] }): Promise<PageResult> => {
			const { spec, labels } = args;
			const norm = (value: string | null) =>
				(value ?? "").replace(/\s+/g, " ").trim();
			const readScores = () =>
				Array.from(document.querySelectorAll(".hue-site-total td")).map(
					(cell) => norm(cell.textContent),
				);
			const readPressed = () =>
				Array.from(
					document.querySelectorAll(".hue-site-controls button[aria-pressed]"),
				)
					.filter((button) => labels.includes(norm(button.textContent)))
					.map(
						(button) =>
							`${norm(button.textContent)}=${button.getAttribute("aria-pressed")}`,
					);

			return new Promise<PageResult>((done) => {
				let pointerDownMs: number | null = null;
				const settle = (paintedMs: number | null, timedOut: boolean) => {
					document.removeEventListener("pointerdown", onDown, true);
					document.removeEventListener("mousedown", onDown, true);
					done({
						pointerDownMs,
						paintedMs,
						scores: readScores(),
						pressed: readPressed(),
						asserted: paintedMs !== null,
						timedOut,
					});
				};

				const matched = () => {
					const scores = readScores();
					if (scores.length !== spec.expect.length) return false;
					if (scores.join("|") !== spec.expect.join("|")) return false;
					// The result must have changed, not merely been re-rendered.
					if (
						spec.previous.length === spec.expect.length &&
						scores.join("|") === spec.previous.join("|")
					)
						return false;
					const visibleScores = Array.from(
						document.querySelectorAll(".hue-site-pin output"),
					);
					if (
						visibleScores.length !== scores.length ||
						!visibleScores.every((cell, index) => {
							const rect = cell.getBoundingClientRect();
							return (
								norm(cell.textContent) === scores[index] &&
								rect.width > 0 &&
								rect.height > 0 &&
								rect.top >= 0 &&
								rect.bottom <= innerHeight &&
								rect.left >= 0 &&
								rect.right <= innerWidth &&
								cell.contains(
									document.elementFromPoint(
										rect.left + rect.width / 2,
										rect.top + rect.height / 2,
									),
								)
							);
						})
					)
						return false;
					const pressed = readPressed();
					const wanted = labels.map(
						(label) => `${label}=${label === spec.pressed}`,
					);
					return (
						pressed.length === labels.length &&
						wanted.every((entry) => pressed.includes(entry))
					);
				};

				const step = () => {
					if (!matched()) {
						if (performance.now() - (pointerDownMs ?? 0) > 30_000) {
							settle(null, true);
							return;
						}
						requestAnimationFrame(step);
						return;
					}
					requestAnimationFrame(() => {
						requestAnimationFrame((frameTime) => settle(frameTime, false));
					});
				};

				function onDown() {
					if (pointerDownMs !== null) return;
					pointerDownMs = performance.now();
					document.removeEventListener("pointerdown", onDown, true);
					document.removeEventListener("mousedown", onDown, true);
					step();
				}

				document.addEventListener("pointerdown", onDown, true);
				document.addEventListener("mousedown", onDown, true);

				// Guard: a click that lands outside the control must not hang forever.
				const armedAt = performance.now();
				const watchdog = () => {
					if (pointerDownMs !== null) return;
					if (performance.now() - armedAt > 30_000) {
						settle(null, true);
						return;
					}
					requestAnimationFrame(watchdog);
				};
				requestAnimationFrame(watchdog);
			});
		},
		{ spec, labels: [...radiusLabels] },
	);

	await locator.click({ timeout: 20_000 });
	const result = await armed;
	return {
		pointerDownMs: result.pointerDownMs,
		paintedMs: result.paintedMs,
		ms:
			result.pointerDownMs !== null && result.paintedMs !== null
				? result.paintedMs - result.pointerDownMs
				: null,
		scores: result.scores,
		pressed: result.pressed,
		asserted: result.asserted,
		timedOut: result.timedOut,
	};
}

export type Run = {
	run: number;
	steps: { name: StepName; expect: string[]; measurement: StepMeasurement }[];
	blockedRequests: string[];
	requestFailures: string[];
	requestStatuses: { url: string; status: number }[];
	consoleErrors: string[];
	pageErrors: string[];
	viewport: { width: number; height: number; dpr: number };
};

async function runOnce(
	browser: Browser,
	origin: string,
	specs: readonly StepSpec[],
	run: number,
): Promise<Run> {
	// A fresh context per run: empty HTTP cache, empty localStorage, no state
	// carried over from the previous run.
	const context: BrowserContext = await browser.newContext({
		viewport: { width: 1366, height: 768 },
		deviceScaleFactor: 1,
		isMobile: false,
		bypassCSP: false,
	});
	const blockedRequests: string[] = [];
	// Deterministic blocked external network: anything that is not the served
	// origin is aborted before it reaches the network stack.
	await context.route("**/*", (route) => {
		const url = route.request().url();
		if (isLocalRequest(url, origin)) return route.continue();
		blockedRequests.push(url);
		return route.abort("blockedbyclient");
	});
	await context.addCookies([{ name: "ecom_locale", value: "vi", url: origin }]);

	const page = await context.newPage();
	const requestFailures: string[] = [];
	const requestStatuses: { url: string; status: number }[] = [];
	const consoleErrors: string[] = [];
	const pageErrors: string[] = [];
	page.on("response", (response) => {
		requestStatuses.push({
			url: response.url(),
			status: response.status(),
		});
	});
	page.on("requestfailed", (request) => {
		requestFailures.push(
			`${request.url()} ${request.failure()?.errorText ?? ""}`.trim(),
		);
	});
	page.on("console", (message) => {
		if (message.type() === "error") consoleErrors.push(message.text());
	});
	page.on("pageerror", (error) => pageErrors.push(error.message));

	const steps: Run["steps"] = [];
	try {
		await page.goto(`${origin}/hue`, { timeout: 60_000 });
		// Preconditions only: data layers parsed and the map mounted. These waits
		// run before any measurement is armed, so they never enter a timing.
		await page.waitForSelector(".hue-scope-stats", { timeout: 60_000 });
		await page.waitForFunction(
			() => {
				const text =
					document.querySelector(".hue-scope-stats")?.textContent ?? "";
				return (
					/\d/.test(text) &&
					document.querySelectorAll(".hue-map canvas").length === 1
				);
			},
			undefined,
			{ timeout: 60_000, polling: "raf" },
		);
		await page.evaluate(() => document.fonts.ready.then(() => true));
		// Field mode hosts the comparison panel; switching is setup, not a step.
		await page
			.getByRole("button", { name: "Chấm vị trí", exact: true })
			.click({ timeout: 20_000 });
		await page.waitForSelector(".hue-site", { timeout: 20_000 });
		await page.waitForFunction(
			(labels: readonly string[]) =>
				labels.every((label) =>
					Array.from(
						document.querySelectorAll(".hue-site-controls button"),
					).some((button) => (button.textContent ?? "").trim() === label),
				),
			radiusLabels,
			{ timeout: 20_000, polling: "raf" },
		);

		for (const spec of specs) {
			const locator = page.getByRole("button", {
				name: spec.button,
				exact: true,
			});
			const measurement = await measureStep(page, locator, spec);
			steps.push({ name: spec.name, expect: spec.expect, measurement });
		}

		const viewport = await page.evaluate(() => ({
			width: innerWidth,
			height: innerHeight,
			dpr: devicePixelRatio,
		}));
		return {
			run,
			steps,
			blockedRequests,
			requestFailures,
			requestStatuses,
			consoleErrors,
			pageErrors,
			viewport,
		};
	} finally {
		await context.close();
	}
}

export function summaryOf(runs: readonly Run[]) {
	const stepNames: StepName[] = [
		"preset",
		"radius-0.5",
		"radius-1",
		"radius-2",
	];
	const byStep = Object.fromEntries(
		stepNames.map((name) => {
			const values = runs
				.map(
					(run) =>
						run.steps.find((step) => step.name === name)?.measurement.ms ??
						null,
				)
				.filter(
					(value): value is number =>
						typeof value === "number" && Number.isFinite(value),
				)
				.sort((a, b) => a - b);
			return [
				name,
				{
					raw: values,
					stats: stats(values),
					p50: percentile(values, 50),
					slowest: percentile(values, 100),
				},
			];
		}),
	) as Record<
		StepName,
		{
			raw: number[];
			stats: ReturnType<typeof stats>;
			p50: number | null;
			slowest: number | null;
		}
	>;
	return { runs: runs.length, steps: byStep };
}

function formatMs(value: number | null): string {
	return value === null ? "n/a" : `${value.toFixed(1)} ms`;
}

async function gitSha(): Promise<string> {
	const result = Bun.spawnSync(["git", "rev-parse", "HEAD"], {
		stdout: "pipe",
		stderr: "pipe",
	});
	if (result.exitCode !== 0) return "unknown";
	return result.stdout.toString().trim();
}

function machine(): Record<string, string> {
	const read = (command: string[]) => {
		const result = Bun.spawnSync(command, { stdout: "pipe", stderr: "pipe" });
		return result.exitCode === 0 ? result.stdout.toString().trim() : "";
	};
	const cpu = read([
		"bash",
		"-lc",
		"lscpu | grep -m1 'Model name' | cut -d: -f2-",
	])
		.replace(/\s+/g, " ")
		.trim();
	const memory = read(["bash", "-lc", "free -g | awk '/^Mem:/{print $2}'"]);
	return {
		platform: `${process.platform} ${process.arch}`,
		os: read(["bash", "-lc", "uname -srmo"]),
		cpu: cpu || "unknown",
		cpuCount: String(Number(read(["bash", "-lc", "nproc"])) || 0),
		memoryGb: memory || "unknown",
		bun: read(["bash", "-lc", "bun --version"]),
		chromium: process.env.E2E_CHROMIUM_PATH ?? "",
	};
}

async function main() {
	const args = parseArgs(process.argv.slice(2));
	const sha = await gitSha();
	const data = readData();
	const pins = presetPins(data);
	const specs = stepSpecs(data, pins);
	// The three radius steps must each show a different set of numbers, otherwise
	// "the result changed" would be satisfied by a stale table.
	const radiusSets = new Set(
		specs
			.filter((spec) => spec.name !== "preset")
			.map((spec) => spec.expect.join("|")),
	);
	if (radiusSets.size !== 3) {
		throw new Error(
			"Two radius steps expect identical scores; the result-changed assertion would be a no-op",
		);
	}

	const browser = await chromium.launch({
		executablePath: args.executablePath,
		args: [
			"--use-gl=angle",
			"--use-angle=swiftshader",
			"--enable-unsafe-swiftshader",
		],
	});

	const runs: Run[] = [];
	const issues: string[] = [];
	try {
		for (let run = 1; run <= args.runs; run += 1) {
			const recorded = await runOnce(browser, args.origin, specs, run);
			runs.push(recorded);
		}
	} finally {
		await browser.close();
	}

	for (const run of runs) {
		for (const step of run.steps) {
			const m = step.measurement;
			if (m.timedOut)
				issues.push(`run ${run.run} ${step.name}: assertion never settled`);
			if (m.ms === null)
				issues.push(`run ${run.run} ${step.name}: no wall time recorded`);
			if (!m.asserted)
				issues.push(`run ${run.run} ${step.name}: DOM assertion failed`);
			if (m.scores.join("|") !== step.expect.join("|"))
				issues.push(
					`run ${run.run} ${step.name}: shows ${m.scores.join(", ")}, expected ${step.expect.join(", ")}`,
				);
		}
		if (run.blockedRequests.length)
			issues.push(
				`run ${run.run}: non-local requests attempted ${run.blockedRequests.join(", ")}`,
			);
		const failures = run.requestFailures.filter(
			(entry) => !run.blockedRequests.some((url) => entry.startsWith(url)),
		);
		if (failures.length)
			issues.push(`run ${run.run}: request failures ${failures.join("; ")}`);
		const badStatus = run.requestStatuses.filter(
			(entry) => entry.status >= 400,
		);
		if (badStatus.length)
			issues.push(
				`run ${run.run}: HTTP ${badStatus.map((e) => `${e.status} ${e.url}`).join("; ")}`,
			);
		if (run.pageErrors.length)
			issues.push(`run ${run.run}: page errors ${run.pageErrors.join("; ")}`);
		if (run.consoleErrors.length)
			issues.push(
				`run ${run.run}: console errors ${run.consoleErrors.join("; ")}`,
			);
		if (
			run.viewport.width !== 1366 ||
			run.viewport.height !== 768 ||
			run.viewport.dpr !== 1
		)
			issues.push(
				`run ${run.run}: viewport ${run.viewport.width}x${run.viewport.height}@${run.viewport.dpr}`,
			);
	}

	const layers = [
		"/hue/city.geojson",
		"/hue/wards.geojson",
		"/hue/roads.geojson",
		"/hue/pois.geojson",
		"/hue/companies.geojson",
	];
	const missingLayers = runs.filter((run) =>
		layers.some(
			(layer) =>
				!run.requestStatuses.some(
					(entry) =>
						new URL(entry.url).pathname === layer && entry.status === 200,
				),
		),
	);
	if (missingLayers.length)
		issues.push(
			`runs without a complete 200 layer set: ${missingLayers.map((run) => run.run).join(", ")}`,
		);

	const summary = summaryOf(runs);
	const checks: { name: string; pass: boolean; detail: string }[] = [
		{
			name: `runs: ${args.runs} fresh loads, 4 steps each in order`,
			pass:
				runs.length === args.runs &&
				runs.every(
					(run) =>
						run.steps.length === 4 &&
						run.steps.map((step) => step.name).join(",") ===
							"preset,radius-0.5,radius-1,radius-2",
				),
			detail: runs.map((run) => `r${run.run}:${run.steps.length}`).join(" "),
		},
		{
			name: "viewport 1366x768 dpr 1 on every run",
			pass: runs.every(
				(run) =>
					run.viewport.width === 1366 &&
					run.viewport.height === 768 &&
					run.viewport.dpr === 1,
			),
			detail: runs[0]
				? `${runs[0].viewport.width}x${runs[0].viewport.height}@${runs[0].viewport.dpr}`
				: "no run",
		},
		{
			name: "no external request attempted (blocked or otherwise)",
			pass: runs.every((run) => run.blockedRequests.length === 0),
			detail: runs.flatMap((run) => run.blockedRequests).join(", ") || "none",
		},
		{
			name: "no request, console or page errors",
			pass: runs.every(
				(run) =>
					run.requestFailures.length === 0 &&
					run.consoleErrors.length === 0 &&
					run.pageErrors.length === 0 &&
					!run.requestStatuses.some((entry) => entry.status >= 400),
			),
			detail: "see per-run arrays",
		},
		{
			name: "all five GeoJSON layers answered 200 in every run",
			pass: missingLayers.length === 0,
			detail: layers.join(", "),
		},
		{
			name: "every step asserted the expected scores after a changed result",
			pass: runs.every((run) =>
				run.steps.every(
					(step) =>
						step.measurement.asserted &&
						!step.measurement.timedOut &&
						step.measurement.scores.join("|") === step.expect.join("|"),
				),
			),
			detail: specs
				.map((spec) => `${spec.name}=${spec.expect.join("/")}`)
				.join(" "),
		},
		{
			name: "radius steps show three distinct result sets (0.5 / 1 / 2 km)",
			pass: radiusSets.size === 3,
			detail: [...radiusSets].join("  ||  "),
		},
		{
			name: "clicked radius button is the one pressed",
			pass: runs.every((run) =>
				run.steps.every((step) =>
					step.measurement.pressed.includes(
						`${specs.find((spec) => spec.name === step.name)?.pressed}=true`,
					),
				),
			),
			detail: "aria-pressed read after the frames",
		},
	];

	const output = {
		label: args.label,
		baseSha: sha,
		recordedAt: new Date().toISOString(),
		origin: args.origin,
		machine: machine(),
		build: {
			commands: [
				"bun install --frozen-lockfile",
				"bun run build",
				`bun run scripts/start-standalone.ts --hostname 127.0.0.1 --port ${new URL(args.origin).port}`,
			],
			notes:
				"Next.js production standalone build; no .env file, no DATABASE_URL, no WeMap token",
		},
		method: {
			what: "HUE partition 8 — /hue site comparison (`So sánh 3 quán mẫu`, radius 1 → 0.5 → 1 → 2 km)",
			language: "Vietnamese (ecom_locale=vi cookie)",
			sampleDefinition:
				"One run = one fresh browser context (empty cache and storage) and one /hue load; within it the four steps are measured in order on the same page.",
			runs: `${args.runs} runs`,
			viewport: "1366x768, deviceScaleFactor 1, desktop",
			network:
				"isolated localhost origin, unthrottled, no CPU throttling; every non-local request aborted with `blockedbyclient` and reported",
			gl: "Chromium --use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader (same flags as playwright.config.ts)",
			click:
				"real trusted click: Playwright dispatches pointer/mouse input through CDP, the page timestamps pointerdown",
			measurement:
				"t0 = performance.now() at the capture-phase pointerdown of the click; assertion polled once per animation frame (no timer, no sleep) until the expected `.hue-site-total td` texts match AND differ from the previous radius AND all matching pin scores are on screen and unobscured at their centres AND the clicked radius button is aria-pressed; then two more animation frames, t1 = the second frame's rAF timestamp. Wall time = t1 - t0, i.e. click to the frame that paints the result.",
			expectedValues:
				"recomputed from this tree's src/features/hue/site-score.ts + wards.ts (formatWardNumber, vi, 2 decimals) — the DOM must match the modules, and the radius numbers must change",
			percentile: "nearest rank: sorted[ceil(p/100 * n) - 1]",
		},
		steps: specs.map((spec) => ({
			name: spec.name,
			button: spec.button,
			pressed: spec.pressed,
			radiusKm: spec.radius,
			expectedScores: spec.expect,
		})),
		summary,
		runs,
		checks,
		issues,
	};

	const json = `${JSON.stringify(output, null, 2)}\n`;
	if (args.out) await Bun.write(resolve(args.out), json);
	console.log(json);

	const failed = issues.length > 0 || checks.some((check) => !check.pass);
	if (failed) process.exitCode = 2;

	for (const [name, entry] of Object.entries(summary.steps)) {
		console.error(
			`${name.padEnd(11)} p50 ${formatMs(entry.p50)}  slowest ${formatMs(entry.slowest)}  (n=${entry.stats.count})`,
		);
	}
}

if (import.meta.main) {
	main().catch((error: unknown) => {
		console.error(
			error instanceof Error ? error.message : "Huế site benchmark failed.",
		);
		process.exitCode = 1;
	});
}
