import { resolve } from "node:path";
import {
	type Browser,
	type BrowserContext,
	chromium,
	type Page,
} from "@playwright/test";

/**
 * Huế (`/hue`) before/after benchmark for HUE-23.
 *
 * Method (identical for before and after, so numbers are comparable):
 * - 3 independent browser contexts, strictly in order.
 * - One sample = one `/hue` navigation. Per context: one cold navigation
 *   (fresh profile, empty cache) then one warm reload = 6 samples.
 * - Desktop 1366x768, deviceScaleFactor 1, localhost, unthrottled network, no
 *   CPU throttling, software GL (swiftshader) exactly like playwright.config.ts.
 * - Recorded per sample: transfer and decoded bytes, time to first painted map
 *   frame, time to interactive (first trusted canvas click that commits the
 *   selection detail), named-alley filter latency including paint, map instance
 *   count, request errors, external requests, console/page errors.
 *
 * Exact commands (from the repo root, production build):
 *   bun install --frozen-lockfile
 *   bun run build
 *   bun run scripts/start-standalone.ts --hostname 127.0.0.1 --port 3417 &
 *   E2E_CHROMIUM_PATH=$HOME/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome \
 *     bun run scripts/hue-benchmark.ts --origin=http://127.0.0.1:3417 \
 *       --label=after --out=docs/qa/hue-after.json
 *
 * The `/hue` page needs no database, no WeMap token and no external service: the
 * map draws only the five local GeoJSON files under `public/hue`.
 */

export type NetworkEvent =
	| { type: "request"; requestId: string; url: string; resourceType: string }
	| { type: "response"; requestId: string; status: number; url: string }
	| { type: "data"; requestId: string; length: number }
	| { type: "finish"; requestId: string; encodedDataLength: number }
	| { type: "failed"; requestId: string; errorText: string };

export type NetworkSummary = {
	requests: number;
	transferBytes: number;
	decodedBytes: number;
	externalRequests: string[];
	requestErrors: string[];
};

export function hasLayerSet(urls: readonly string[]): boolean {
	const paths = urls.map((url) => new URL(url).pathname);
	return (
		paths.length === 5 &&
		["city", "wards", "roads", "pois", "companies"].every((key) =>
			paths.includes(`/hue/${key}.geojson`),
		)
	);
}

export type Phase = "cold" | "warm";

export type SampleMetrics = {
	/** First frame in which the WebGL map drew something (frame timestamp). */
	mapVisibleMs: number | null;
	/** `[data-map-status]` gone: the SDK reported ready. */
	mapStatusReadyMs: number | null;
	/** All five GeoJSON files resolved. */
	datasetsReadyMs: number | null;
	/** First trusted canvas click that committed the selection detail. */
	mapInteractiveMs: number | null;
	/** Named-alley filter: click -> React commit (ms from click). */
	alleyFilterCommitMs: number | null;
	/** Named-alley filter: click -> first painted frame (ms from click). */
	alleyFilterPaintMs: number | null;
	webglContexts: number;
	mapCanvases: number;
	viewport: { width: number; height: number; dpr: number };
	network: NetworkSummary;
	consoleErrors: string[];
	pageErrors: string[];
	frames: number;
};

/** Instrumentation global installed by INIT_SCRIPT in the page. */
type BenchWindow = {
	draws: number;
	frames: number;
	contexts: number;
	canvases: number;
	painted: number | null;
	lastFrameAt: number | null;
	statusReadyAt: number | null;
	probeAt: number | null;
	datasets: Record<string, { ms: number | null; at: number }>;
};

declare global {
	interface Window {
		__hueBench?: BenchWindow;
	}
}

export type Sample = {
	index: number;
	context: number;
	phase: Phase;
	navigation: "cold" | "warm reload";
	metrics: SampleMetrics;
	datasets: Record<
		string,
		{ ms: number | null; transferBytes: number; decodedBytes: number }
	>;
};

/** Nearest-rank percentile; `sorted` must be ascending. Empty input is null. */
export function percentile(
	sorted: readonly number[],
	p: number,
): number | null {
	if (sorted.length === 0) return null;
	const rank = Math.ceil((p / 100) * sorted.length);
	const index = Math.min(sorted.length - 1, Math.max(0, rank - 1));
	return sorted[index];
}

export type Stats = {
	count: number;
	min: number | null;
	p50: number | null;
	max: number | null;
};

export function stats(values: readonly (number | null)[]): Stats {
	const clean = values
		.filter(
			(value): value is number =>
				typeof value === "number" && Number.isFinite(value),
		)
		.sort((a, b) => a - b);
	return {
		count: clean.length,
		min: percentile(clean, 0),
		p50: percentile(clean, 50),
		max: percentile(clean, 100),
	};
}

/** Bytes and errors actually seen on the wire, independent of Playwright. */
export function summarizeNetwork(
	events: readonly NetworkEvent[],
	origin: string,
): NetworkSummary {
	const originHost = new URL(origin).host;
	let transferBytes = 0;
	let decodedBytes = 0;
	let requests = 0;
	const externalRequests = new Set<string>();
	const requestErrors: string[] = [];

	for (const event of events) {
		if (event.type === "request") {
			requests += 1;
			let host = "";
			try {
				host = new URL(event.url).host;
			} catch {
				host = "";
			}
			if (host && host !== originHost) externalRequests.add(event.url);
		} else if (event.type === "data") {
			decodedBytes += event.length;
		} else if (event.type === "finish") {
			transferBytes += event.encodedDataLength;
		} else if (event.type === "failed") {
			requestErrors.push(`${event.requestId}: ${event.errorText}`);
		} else if (event.type === "response" && event.status >= 400) {
			requestErrors.push(`HTTP ${event.status} ${event.url}`);
		}
	}

	return {
		requests,
		transferBytes,
		decodedBytes,
		externalRequests: [...externalRequests],
		requestErrors,
	};
}

export function parseArgs(
	argv: readonly string[],
	env: Record<string, string | undefined> = process.env,
) {
	let origin = "http://127.0.0.1:3417";
	let label = "before";
	let out = "";
	let contexts = 3;

	for (const arg of argv) {
		if (arg.startsWith("--origin=")) origin = arg.slice("--origin=".length);
		else if (arg.startsWith("--label=")) label = arg.slice("--label=".length);
		else if (arg.startsWith("--out=")) out = arg.slice("--out=".length);
		else if (arg.startsWith("--contexts="))
			contexts = Number(arg.slice("--contexts=".length));
		else throw new Error(`Unknown argument: ${arg}`);
	}

	if (label !== "before" && label !== "after") {
		throw new Error("--label must be before or after");
	}
	if (!Number.isInteger(contexts) || contexts < 1 || contexts > 5) {
		throw new Error("--contexts must be an integer between 1 and 5");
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
		contexts,
		executablePath,
	};
}

/**
 * Runs before any page script. Records map paint frames, dataset fetch
 * completions and the selection-commit timestamp, all in page time
 * (`performance.now()`, which is relative to navigation start).
 */
export const INIT_SCRIPT = `(() => {
  const bench = {
    draws: 0,
    frames: 0,
    contexts: 0,
    canvases: 0,
    painted: null,
    lastFrameAt: null,
    statusReadyAt: null,
    probeAt: null,
    datasets: {},
    harnessErrors: [],
  };
  window.__hueBench = bench;

  const drawNames = ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced"];
  for (const proto of [window.WebGLRenderingContext && window.WebGL2RenderingContext.prototype, window.WebGLRenderingContext && window.WebGLRenderingContext.prototype]) {
    if (!proto) continue;
    for (const name of drawNames) {
      const original = proto[name];
      if (!original) continue;
      proto[name] = function (...args) {
        bench.draws += 1;
        return original.apply(this, args);
      };
    }
  }

  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
    if (type === "webgl" || type === "webgl2" || type === "experimental-webgl") bench.contexts += 1;
    return getContext.call(this, type, ...rest);
  };

  const createElement = document.createElement.bind(document);
  document.createElement = function (tag, ...rest) {
    const element = createElement(tag, ...rest);
    if (String(tag).toLowerCase() === "canvas") bench.canvases += 1;
    return element;
  };

  // A frame is "painted" when the renderer issued draws since the previous rAF
  // tick. The callback runs after the map's own rAF work and before paint, so its
  // timestamp is the moment the frame containing the map is painted.
  let seenDraws = 0;
  const tick = () => {
    if (bench.draws > seenDraws) {
      seenDraws = bench.draws;
      bench.frames += 1;
      bench.lastFrameAt = performance.now();
      if (bench.painted === null) bench.painted = bench.lastFrameAt;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);

  const originalFetch = window.fetch;
  window.fetch = function (...args) {
    const input = args[0];
    const url = typeof input === "string" ? input : input && input.url ? input.url : String(input);
    let key = "";
    try {
      key = new URL(url, location.href).pathname.split("/").pop() || "";
    } catch {
      key = "";
    }
    if (!key.endsWith('.geojson')) return originalFetch.apply(this, args);
    const started = performance.now();
    const promise = originalFetch.apply(this, args);
    return promise.then(
      (response) => {
        bench.datasets[key] = { ms: performance.now() - started, at: performance.now() };
        return response;
      },
      (error) => {
        bench.datasets[key] = { ms: null, at: performance.now(), error: String(error) };
        throw error;
      },
    );
  };

  // The SDK mounts its canvas and then drops the [data-map-status] fallback.
  // document (not documentElement) exists when this init script starts.
  new MutationObserver(() => {
    if (bench.statusReadyAt === null && document.querySelector(".hue-map canvas") && !document.querySelector("[data-map-status]")) {
      bench.statusReadyAt = performance.now();
    }
    if (bench.probeAt === null && document.querySelector(".hue-focus")) {
      bench.probeAt = performance.now();
    }
  }).observe(document, { childList: true, subtree: true, characterData: true });
})();`;

async function attachNetwork(page: Page, origin: string) {
	const events: NetworkEvent[] = [];
	const cdp = await page.context().newCDPSession(page);
	await cdp.send("Network.enable");
	cdp.on(
		"Network.requestWillBeSent",
		(event: { requestId: string; request: { url: string }; type?: string }) => {
			events.push({
				type: "request",
				requestId: event.requestId,
				url: event.request.url,
				resourceType: event.type ?? "Other",
			});
		},
	);
	cdp.on(
		"Network.responseReceived",
		(event: {
			requestId: string;
			response: { url: string; status: number };
		}) => {
			events.push({
				type: "response",
				requestId: event.requestId,
				url: event.response.url,
				status: event.response.status,
			});
		},
	);
	cdp.on(
		"Network.dataReceived",
		(event: { requestId: string; dataLength: number }) => {
			events.push({
				type: "data",
				requestId: event.requestId,
				length: event.dataLength,
			});
		},
	);
	cdp.on(
		"Network.loadingFinished",
		(event: { requestId: string; encodedDataLength: number }) => {
			events.push({
				type: "finish",
				requestId: event.requestId,
				encodedDataLength: event.encodedDataLength,
			});
		},
	);
	cdp.on(
		"Network.loadingFailed",
		(event: { requestId: string; errorText: string }) => {
			events.push({
				type: "failed",
				requestId: event.requestId,
				errorText: event.errorText,
			});
		},
	);
	return {
		reset() {
			events.length = 0;
		},
		summary: () => summarizeNetwork(events, origin),
	};
}

async function readBench(page: Page): Promise<BenchWindow> {
	return page.evaluate(() => {
		const bench = window.__hueBench;
		if (!bench)
			throw new Error("Instrumentation missing: addInitScript did not run");
		return {
			draws: bench.draws,
			frames: bench.frames,
			contexts: bench.contexts,
			canvases: bench.canvases,
			painted: bench.painted,
			lastFrameAt: bench.lastFrameAt,
			statusReadyAt: bench.statusReadyAt,
			probeAt: bench.probeAt,
			datasets: bench.datasets,
		};
	});
}

/** Waits for the SDK ready state and all five files, then probes interactivity. */
async function measureInteractive(page: Page): Promise<number> {
	await page.waitForFunction(
		() => {
			const bench = window.__hueBench;
			const hasCanvas = !!document.querySelector(".hue-map canvas");
			const statusGone = !document.querySelector("[data-map-status]");
			const loaded = [
				"city.geojson",
				"wards.geojson",
				"roads.geojson",
				"pois.geojson",
				"companies.geojson",
			].every((key) => Boolean(bench?.datasets[key]));
			const boxes = document.querySelectorAll('input[type="checkbox"]').length;
			return hasCanvas && statusGone && loaded && boxes >= 7;
		},
		undefined,
		{ timeout: 60_000, polling: "raf" },
	);
	// The canvas must have a laid-out size before a click can land on a feature.
	await page.waitForFunction(
		() => {
			const canvas = document.querySelector(".hue-map canvas");
			if (!canvas) return false;
			const rect = canvas.getBoundingClientRect();
			return rect.width > 100 && rect.height > 100;
		},
		undefined,
		{ timeout: 30_000, polling: "raf" },
	);

	const box = await page.locator(".hue-map canvas").boundingBox();
	if (!box) throw new Error("Map canvas has no bounding box");

	// The map answers a click only once it has painted the sources. Probe with real
	// clicks until one commits; the MutationObserver timestamps the commit in page
	// time, so the recorded value is the interactivity onset, not a poll artefact.
	const points = [
		[box.x + box.width / 2, box.y + box.height / 2],
		[box.x + box.width * 0.42, box.y + box.height * 0.55],
		[box.x + box.width * 0.58, box.y + box.height * 0.45],
	];
	const deadline = Date.now() + 30_000;
	let interactive: number | null = null;
	let attempt = 0;
	while (Date.now() < deadline) {
		const [x, y] = points[attempt % points.length];
		attempt += 1;
		await page.mouse.click(x, y);
		interactive = await page.evaluate(() => window.__hueBench?.probeAt ?? null);
		if (interactive !== null) break;
		await page.waitForTimeout(60);
	}
	if (interactive === null) {
		throw new Error("Canvas clicks never committed a selection within 30s");
	}
	return interactive;
}

/** Click -> React commit -> first painted frame, measured entirely in page time. */
async function measureAlleyFilter(
	page: Page,
): Promise<{ commitMs: number; paintMs: number }> {
	return page.evaluate(async () => {
		const bench = window.__hueBench;
		if (!bench) throw new Error("Instrumentation missing");
		const inputs = Array.from(
			document.querySelectorAll('input[type="checkbox"]'),
		);
		const toggle = inputs.find((input) =>
			(input.closest("label")?.textContent ?? "").includes("Chỉ giữ kiệt"),
		);
		if (!(toggle instanceof HTMLInputElement))
			throw new Error("Named-alley filter checkbox not found");
		if (toggle.checked || toggle.disabled)
			throw new Error(
				"Expected an enabled, unfiltered layer at the start of each sample",
			);

		// Let in-flight frames finish so a pending draw is not counted as the filter
		// paint. Bounded settle: 2 quiet rAF ticks, at most 1s.
		await new Promise<void>((done) => {
			let last = bench.draws;
			let quiet = 0;
			const deadline = performance.now() + 1000;
			const step = () => {
				if (bench.draws !== last) {
					last = bench.draws;
					quiet = 0;
				} else {
					quiet += 1;
				}
				if (quiet >= 2 || performance.now() > deadline) done();
				else requestAnimationFrame(step);
			};
			requestAnimationFrame(step);
		});
		const before = bench.draws;
		const t0 = performance.now();
		toggle.click();

		await new Promise<void>((done) => {
			const check = () =>
				toggle.checked ? done() : requestAnimationFrame(check);
			check();
		});
		const commitMs = performance.now() - t0;

		await new Promise<void>((done) => {
			const check = () =>
				bench.draws > before ? done() : requestAnimationFrame(check);
			check();
		});
		return { commitMs, paintMs: performance.now() - t0 };
	});
}

async function runSample(
	page: Page,
	origin: string,
	index: number,
	contextIndex: number,
	phase: Phase,
	network: { reset: () => void; summary: () => NetworkSummary },
	consoleErrors: string[],
	pageErrors: string[],
): Promise<Sample> {
	network.reset();
	consoleErrors.length = 0;
	pageErrors.length = 0;

	if (phase === "cold") {
		await page.goto(`${origin}/hue`, { waitUntil: "commit" });
	} else {
		// The new workspace persists the filter in the URL; reload the same
		// unfiltered route as the baseline without discarding the HTTP cache.
		await page.evaluate(() => history.replaceState(history.state, "", "/hue"));
		await page.reload({ waitUntil: "commit" });
	}

	const interactiveMs = await measureInteractive(page);

	// Clear the probe selection so the alley filter starts from the default state.
	const clear = page.getByRole("button", { name: "Bỏ lựa chọn" });
	if (await clear.count()) await clear.click();

	const viewport = await page.evaluate(() => ({
		width: innerWidth,
		height: innerHeight,
		dpr: devicePixelRatio,
	}));

	const alley = await measureAlleyFilter(page);
	const bench = await readBench(page);
	const networkSummary = network.summary();

	// Per-file sizes come from Resource Timing: transferSize is 0 on a cache hit,
	// decodedBodySize is the uncompressed size the page parsed either way.
	const resources = await page.evaluate(() =>
		performance
			.getEntriesByType("resource")
			.filter((entry) => new URL(entry.name).pathname.endsWith(".geojson"))
			.map((entry) => {
				const timing = entry as PerformanceResourceTiming;
				return {
					url: timing.name,
					key: new URL(timing.name).pathname.split("/").pop() ?? "",
					transferBytes: timing.transferSize,
					decodedBytes: timing.decodedBodySize,
				};
			}),
	);
	if (
		!hasLayerSet(resources.map((r) => r.url)) ||
		resources.some((r) => r.decodedBytes <= 0)
	)
		throw new Error(
			"Expected one complete Resource Timing entry per GeoJSON layer",
		);
	const datasets: Sample["datasets"] = {};
	for (const [key, value] of Object.entries(bench.datasets)) {
		const resource = resources.find((entry) => entry.key === key);
		datasets[key] = {
			ms: value.ms,
			transferBytes: resource?.transferBytes ?? 0,
			decodedBytes: resource?.decodedBytes ?? 0,
		};
	}

	return {
		index,
		context: contextIndex,
		phase,
		navigation: phase === "cold" ? "cold" : "warm reload",
		metrics: {
			mapVisibleMs: bench.painted,
			mapStatusReadyMs: bench.statusReadyAt,
			datasetsReadyMs: Math.max(
				0,
				...Object.values(bench.datasets).map((value) => value.at ?? 0),
			),
			mapInteractiveMs: interactiveMs,
			alleyFilterCommitMs: alley.commitMs,
			alleyFilterPaintMs: alley.paintMs,
			webglContexts: bench.contexts,
			mapCanvases: await page.locator(".hue-map canvas").count(),
			viewport,
			network: networkSummary,
			consoleErrors: [...consoleErrors],
			pageErrors: [...pageErrors],
			frames: bench.frames,
		},
		datasets,
	};
}

function formatMs(value: number | null): string {
	return value === null ? "n/a" : `${value.toFixed(1)} ms`;
}

export function summaryOf(samples: readonly Sample[]) {
	const metric = (pick: (sample: Sample) => number | null) =>
		stats(samples.map(pick));
	const byPhase = (phase: Phase) =>
		samples.filter((sample) => sample.phase === phase);
	return {
		samples: samples.length,
		all: {
			mapVisibleMs: metric((s) => s.metrics.mapVisibleMs),
			mapInteractiveMs: metric((s) => s.metrics.mapInteractiveMs),
			alleyFilterPaintMs: metric((s) => s.metrics.alleyFilterPaintMs),
			alleyFilterCommitMs: metric((s) => s.metrics.alleyFilterCommitMs),
			transferBytes: metric((s) => s.metrics.network.transferBytes),
			decodedBytes: metric((s) => s.metrics.network.decodedBytes),
			requests: metric((s) => s.metrics.network.requests),
		},
		cold: {
			mapVisibleMs: stats(byPhase("cold").map((s) => s.metrics.mapVisibleMs)),
			mapInteractiveMs: stats(
				byPhase("cold").map((s) => s.metrics.mapInteractiveMs),
			),
			transferBytes: stats(
				byPhase("cold").map((s) => s.metrics.network.transferBytes),
			),
			decodedBytes: stats(
				byPhase("cold").map((s) => s.metrics.network.decodedBytes),
			),
		},
		warm: {
			mapVisibleMs: stats(byPhase("warm").map((s) => s.metrics.mapVisibleMs)),
			mapInteractiveMs: stats(
				byPhase("warm").map((s) => s.metrics.mapInteractiveMs),
			),
			transferBytes: stats(
				byPhase("warm").map((s) => s.metrics.network.transferBytes),
			),
			decodedBytes: stats(
				byPhase("warm").map((s) => s.metrics.network.decodedBytes),
			),
		},
		alleyFilterPaintMsByPhase: {
			cold: stats(byPhase("cold").map((s) => s.metrics.alleyFilterPaintMs)),
			warm: stats(byPhase("warm").map((s) => s.metrics.alleyFilterPaintMs)),
		},
	};
}

async function gitSha(): Promise<string> {
	const result = Bun.spawnSync(["git", "rev-parse", "HEAD"], {
		stdout: "pipe",
		stderr: "pipe",
	});
	if (result.exitCode !== 0) return "unknown";
	return result.stdout.toString().trim();
}

async function main() {
	const args = parseArgs(process.argv.slice(2));
	const sha = await gitSha();
	const browser: Browser = await chromium.launch({
		executablePath: args.executablePath,
		args: [
			"--use-gl=angle",
			"--use-angle=swiftshader",
			"--enable-unsafe-swiftshader",
		],
	});

	const samples: Sample[] = [];
	const issues: string[] = [];

	try {
		for (
			let contextIndex = 1;
			contextIndex <= args.contexts;
			contextIndex += 1
		) {
			const context: BrowserContext = await browser.newContext({
				viewport: { width: 1366, height: 768 },
				deviceScaleFactor: 1,
				isMobile: false,
			});
			// The baseline workspace was Vietnamese even on a fresh public session.
			await context.addCookies([
				{ name: "ecom_locale", value: "vi", url: args.origin },
			]);
			await context.addInitScript(INIT_SCRIPT);
			const page = await context.newPage();
			const consoleErrors: string[] = [];
			const pageErrors: string[] = [];
			page.on("console", (message) => {
				if (message.type() === "error") consoleErrors.push(message.text());
			});
			page.on("pageerror", (error) => pageErrors.push(error.message));
			const network = await attachNetwork(page, args.origin);

			for (const phase of ["cold", "warm"] as Phase[]) {
				const sample = await runSample(
					page,
					args.origin,
					samples.length + 1,
					contextIndex,
					phase,
					network,
					consoleErrors,
					pageErrors,
				);
				samples.push(sample);

				if (sample.metrics.mapVisibleMs === null)
					issues.push(`sample ${sample.index}: map never painted a frame`);
				if (sample.metrics.mapInteractiveMs === null)
					issues.push(
						`sample ${sample.index}: canvas click never committed a selection`,
					);
				if (sample.metrics.webglContexts !== 1) {
					issues.push(
						`sample ${sample.index}: expected 1 WebGL context, saw ${sample.metrics.webglContexts}`,
					);
				}
				if (sample.metrics.mapCanvases !== 1) {
					issues.push(
						`sample ${sample.index}: expected 1 map canvas, saw ${sample.metrics.mapCanvases}`,
					);
				}
				if (sample.metrics.network.requestErrors.length) {
					issues.push(
						`sample ${sample.index}: ${sample.metrics.network.requestErrors.join("; ")}`,
					);
				}
				if (sample.metrics.network.externalRequests.length) {
					issues.push(
						`sample ${sample.index}: external requests ${sample.metrics.network.externalRequests.join(", ")}`,
					);
				}
				if (sample.metrics.pageErrors.length) {
					issues.push(
						`sample ${sample.index}: page errors ${sample.metrics.pageErrors.join("; ")}`,
					);
				}
			}
			await context.close();
		}
	} finally {
		await browser.close();
	}

	const summary = summaryOf(samples);
	const cold = samples.filter((sample) => sample.phase === "cold");
	const warm = samples.filter((sample) => sample.phase === "warm");
	const checks: { name: string; pass: boolean; detail: string }[] = [
		{
			name: "samples: 3 cold + 3 warm, one per context, in order",
			pass:
				samples.length === 6 &&
				cold.length === 3 &&
				warm.length === 3 &&
				samples.every(
					(sample, index) => sample.context === Math.floor(index / 2) + 1,
				),
			detail: samples
				.map((sample) => `c${sample.context}/${sample.phase}`)
				.join(", "),
		},
		{
			name: "viewport 1366x768 dpr 1 on every sample",
			pass: samples.every(
				(sample) =>
					sample.metrics.viewport.width === 1366 &&
					sample.metrics.viewport.height === 768 &&
					sample.metrics.viewport.dpr === 1,
			),
			detail: [
				...new Set(
					samples.map(
						(s) =>
							`${s.metrics.viewport.width}x${s.metrics.viewport.height}@${s.metrics.viewport.dpr}`,
					),
				),
			].join(", "),
		},
		{
			name: "exactly one map instance per sample (1 WebGL context, 1 canvas)",
			pass: samples.every(
				(sample) =>
					sample.metrics.webglContexts === 1 &&
					sample.metrics.mapCanvases === 1,
			),
			detail: samples
				.map((s) => `${s.metrics.webglContexts}ctx/${s.metrics.mapCanvases}cv`)
				.join(", "),
		},
		{
			name: "no external requests",
			pass: samples.every(
				(sample) => sample.metrics.network.externalRequests.length === 0,
			),
			detail: "map draws local GeoJSON only",
		},
		{
			name: "no request, console or page errors",
			pass: samples.every(
				(sample) =>
					sample.metrics.network.requestErrors.length === 0 &&
					sample.metrics.consoleErrors.length === 0 &&
					sample.metrics.pageErrors.length === 0,
			),
			detail: "see per-sample metrics",
		},
		{
			name: "map painted and committed a click in every sample",
			pass: samples.every(
				(sample) =>
					sample.metrics.mapVisibleMs !== null &&
					sample.metrics.mapInteractiveMs !== null,
			),
			detail: "mapVisibleMs / mapInteractiveMs are non-null",
		},
		{
			name: "all five GeoJSON files loaded in every sample",
			pass: samples.every(
				(sample) => Object.keys(sample.datasets).length === 5,
			),
			detail: samples[0] ? Object.keys(samples[0].datasets).join(", ") : "none",
		},
	];

	const output = {
		label: args.label,
		baseSha: sha,
		recordedAt: new Date().toISOString(),
		origin: args.origin,
		method: {
			what: "HUE-23 /hue load and alley-filter benchmark",
			language:
				"Vietnamese workspace (ecom_locale=vi to match the previously fixed labels)",
			sampleDefinition:
				"One sample = one /hue navigation. 3 independent browser contexts in order; per context one cold navigation (fresh profile, empty cache) then one warm reload. 6 samples total.",
			order:
				"context 1 cold, context 1 warm, context 2 cold, context 2 warm, context 3 cold, context 3 warm",
			viewport: "1366x768, deviceScaleFactor 1, desktop",
			network:
				"localhost, unthrottled (no CDP Network.emulateNetworkConditions, no CPU throttling)",
			gl: "Chromium with --use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader (same as playwright.config.ts)",
			units:
				"milliseconds (page performance.now from navigation start), bytes, counts",
			metrics: {
				mapVisibleMs:
					"first rAF frame in which the WebGL map issued draw calls (map surface no longer blank)",
				mapStatusReadyMs:
					"the SDK reported ready: canvas mounted and the [data-map-status] fallback removed",
				datasetsReadyMs: "every /hue/*.geojson fetch resolved",
				mapInteractiveMs:
					"first trusted canvas click that committed the selection detail (.hue-focus)",
				alleyFilterCommitMs:
					"named-alley checkbox click -> React commit (checked became true)",
				alleyFilterPaintMs:
					"named-alley checkbox click -> first painted frame afterwards (includes paint)",
				transferBytes:
					"sum of CDP Network.loadingFinished encodedDataLength (bytes on the wire)",
				decodedBytes:
					"sum of CDP Network.dataReceived dataLength (bytes after decompression)",
				mapCount: "WebGL contexts created, map canvas elements present",
			},
			percentile: "nearest rank: sorted[ceil(p/100 * n) - 1]",
			commands: [
				"bun install --frozen-lockfile",
				"bun run build",
				"bun run scripts/start-standalone.ts --hostname 127.0.0.1 --port 3417 &",
				"E2E_CHROMIUM_PATH=$HOME/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome bun run scripts/hue-benchmark.ts --origin=http://127.0.0.1:3417 --label=after --out=docs/qa/hue-after.json",
			],
		},
		browser: {
			name: "chromium",
			executablePath: args.executablePath,
			server: "next production standalone (bun run build)",
			chromiumVersion: browser.version(),
		},
		checks,
		samples,
		summary,
		issues,
	};

	const json = `${JSON.stringify(output, null, 2)}\n`;
	if (args.out) {
		await Bun.write(resolve(args.out), json);
	}
	console.log(json);

	const failed = issues.length > 0 || checks.some((check) => !check.pass);
	if (failed) process.exitCode = 2;

	console.error(
		`\nmap visible p50 ${formatMs(summary.all.mapVisibleMs.p50)} · interactive p50 ${formatMs(summary.all.mapInteractiveMs.p50)} · alley filter paint p50 ${formatMs(summary.all.alleyFilterPaintMs.p50)}`,
	);
}

if (import.meta.main) {
	main().catch((error: unknown) => {
		console.error(
			error instanceof Error ? error.message : "Huế benchmark failed.",
		);
		process.exitCode = 1;
	});
}
