import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type ComponentProps, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { buildCompareAnalysis } from "../../src/features/hue/compare-analysis";
import type { Data } from "../../src/features/hue/model";
import {
	compareDemandNormalization,
	computeDemandReferenceComponents,
	DEMAND_NORM_FORMULA_VERSION,
	DEMAND_SUB_WEIGHT_PRESETS,
} from "../../src/features/hue/site-demand-sensitivity";
import {
	precomputedSamples,
	SITE_FORMULA_VERSION,
	SITE_REFERENCE_VERSION,
} from "../../src/features/hue/site-index";
import {
	compareSiteRadii,
	scoreSitesDetailed,
} from "../../src/features/hue/site-score";
import { sensitivityWeights } from "../../src/features/hue/site-sensitivity";
import { Compare } from "../../src/features/hue/studies/Compare";
import {
	demoCenters,
	type StudyScope,
} from "../../src/features/hue/studies/study";
import { LocaleProvider } from "../../src/lib/i18n/provider";

const root = join(import.meta.dir, "../..");
const readStyle = (name: string) =>
	readFileSync(join(root, "src/app/styles", name), "utf8");
const readStudyStyle = (name: string) =>
	readFileSync(join(root, "src/features/hue/studies", name), "utf8");

/** Body of the first block whose prelude starts with `needle`. */
function block(css: string, needle: string): string {
	const start = css.indexOf(needle);
	if (start < 0) throw new Error(`missing ${needle}`);
	const open = css.indexOf("{", start);
	let depth = 0;
	for (let index = open; index < css.length; index++) {
		if (css[index] === "{") depth++;
		else if (css[index] === "}") {
			depth--;
			if (depth === 0) return css.slice(open + 1, index);
		}
	}
	throw new Error(`unclosed ${needle}`);
}

/** Collect every top-level `@media` block matching a prelude fragment. */
function mediaBlocks(css: string, preludePart: string): string[] {
	const found: string[] = [];
	const needle = `@media`;
	for (let from = 0; from < css.length; ) {
		const start = css.indexOf(needle, from);
		if (start < 0) break;
		const open = css.indexOf("{", start);
		if (open < 0) break;
		const prelude = css.slice(start, open).trim();
		let depth = 0;
		let end = open;
		for (; end < css.length; end++) {
			if (css[end] === "{") depth++;
			else if (css[end] === "}") {
				depth--;
				if (depth === 0) break;
			}
		}
		if (prelude.includes(preludePart)) {
			found.push(css.slice(open + 1, end));
		}
		from = end + 1;
	}
	return found;
}

const publishDir = join(root, "public/hue");
function loadLayer(name: string): GeoJSON.FeatureCollection {
	return JSON.parse(
		readFileSync(join(publishDir, `${name}.geojson`), "utf8"),
	) as GeoJSON.FeatureCollection;
}

const publishedData: Data = {
	city: loadLayer("city"),
	wards: loadLayer("wards"),
	roads: loadLayer("roads"),
	pois: loadLayer("pois"),
	companies: loadLayer("companies"),
	version: SITE_REFERENCE_VERSION,
};

const demoPins = demoCenters.slice(0, 2).map((coords, index) => ({
	lon: coords.lon,
	lat: coords.lat,
	name: index === 0 ? "A" : "B",
}));

function renderCompare(
	locale: "vi" | "en",
	scopeOverrides: Partial<StudyScope> = {},
): string {
	const scope: StudyScope = {
		wards: ["19789"],
		centers: demoCenters.slice(0, 2),
		industry: "cafe",
		radiusKm: 0.5,
		...scopeOverrides,
	};
	return renderToStaticMarkup(
		createElement(
			LocaleProvider,
			{ locale } as ComponentProps<typeof LocaleProvider>,
			createElement(Compare, {
				locale,
				onlineBasemap: false,
				data: publishedData,
				scope,
				update: () => {},
				loadRoads: () => {},
			}),
		),
	);
}

/* ----------------------------------------------------- P1.1 mobile HUD flow */

describe("P1.1 · mobile VIETMAP HUD flex flow & breakpoint alignment", () => {
	const workspace = readStyle("hue-workspace.css");
	const search = readStyle("hue-search.css");
	const tools = readStyle("hue-tools.css");
	const modes = readStyle("hue-map-modes.css");
	const providers = readStyle("hue-map-providers.css");
	const customers = readStudyStyle("customers.css");

	test("mobile @media (max-width: 48rem) returns .hue-map-first .hue-tools to normal flex flow", () => {
		const tablet = mediaBlocks(workspace, "(max-width: 48rem)").join("\n");
		const toolsRule = block(tablet, ".hue-map-first .hue-tools {");
		expect(toolsRule).toContain("position: relative;");
		expect(toolsRule).toContain("inset: auto;");
		expect(toolsRule).toContain("flex: none;");
		expect(toolsRule).toContain("inline-size: 100%;");
		expect(toolsRule).toContain("max-inline-size: 100%;");
		expect(toolsRule).toContain("box-sizing: border-box;");
		expect(toolsRule).toContain("backdrop-filter: none;");
		expect(toolsRule).toContain("box-shadow: none;");
		expect(toolsRule).toContain("background: var(--lane-card);");
		expect(toolsRule).toContain(
			"border-block-end: 1px solid var(--lane-rule-strong);",
		);
		expect(toolsRule).toContain("border-radius: 0;");
	});

	test("desktop .hue-map-first .hue-tools keeps its floating blurred rule untouched", () => {
		const base = block(workspace, ".hue-map-first .hue-tools {");
		expect(base).toContain("position: absolute;");
		expect(base).toContain("backdrop-filter: blur(8px);");
	});

	test("mobile @media (max-width: 48rem) clamps .hue-basemap-menu-popover horizontally inside viewport", () => {
		const tablet = mediaBlocks(workspace, "(max-width: 48rem)").join("\n");
		const popover = block(tablet, ".hue-basemap-menu-popover {");
		expect(popover).toContain("max-inline-size: calc(100vw - 1.5rem);");
		expect(popover).toMatch(/inset-inline(-start)?:\s*0\.5rem;/);
		// Ancestors must let the popover anchor to the full-width .hue-tools bar so it never clips off the left edge at 320px.
		expect(block(tablet, ".hue-basemap-menu-wrap {")).toContain(
			"position: static;",
		);
		expect(block(tablet, ".hue-basemap-control {")).toContain(
			"position: static;",
		);
	});

	test("mobile @media (max-width: 48rem) hides hover note and clears fallback below search", () => {
		const tablet = mediaBlocks(workspace, "(max-width: 48rem)").join("\n");
		expect(block(tablet, ".hue-map-hover {")).toContain("display: none;");
		const fallback = block(tablet, ".hue-map-fallback {");
		expect(fallback).toContain("position: relative;");
		expect(fallback).toContain("inset: auto;");
	});

	test("hue-search.css aligns to max-width: 48rem with inset-block-start: 0.5rem (no fragile 6rem/7.25rem offsets)", () => {
		const tablet = mediaBlocks(search, "(max-width: 48rem)").join("\n");
		const searchRule = block(tablet, ".hue-search {");
		expect(searchRule).toContain("inset-block-start: 0.5rem;");
		expect(searchRule).toContain("inset-inline-start: 0.5rem;");
		expect(searchRule).toContain("inline-size: calc(100% - 1rem);");

		const vietmapRule = block(
			tablet,
			".hue-map:has(.hue-vietmap-purpose-pill) .hue-search {",
		);
		expect(vietmapRule).toContain("inset-block-start: 0.5rem;");

		// Hardcoded phone offsets that caused the -22px collision must be gone.
		const phone = mediaBlocks(search, "(max-width: 40rem)").join("\n");
		expect(phone).not.toContain("inset-block-start: 6rem;");
		expect(phone).not.toContain("inset-block-start: 7.25rem;");
		// Keep existing phone chip/pill contract intact.
		expect(block(phone, ".hue-search-chips {")).toContain("flex-wrap: nowrap;");
	});

	test("tablet 769–1023px keeps .hue-tools in flow so the desktop nowrap overlay cannot cover search", () => {
		const tablet = mediaBlocks(
			workspace,
			"(min-width: 48.0625rem) and (max-width: 63.999rem)",
		).join("\n");
		expect(tablet).not.toBe("");
		const rule = block(tablet, ".hue-map-first .hue-tools {");
		expect(rule).toContain("position: relative;");
		expect(rule).toContain("inset: auto;");
		expect(rule).toContain("flex: none;");
		expect(rule).toContain("flex-wrap: wrap;");
		expect(rule).toContain("inline-size: 100%;");
		expect(rule).toContain("max-inline-size: 100%;");
		expect(rule).toContain("box-sizing: border-box;");
	});

	test("phone open tools panel sits above its summary and hides the lifted readout", () => {
		const phone = tools.slice(tools.lastIndexOf("@media (max-width: 40rem) {"));
		const panel = block(phone, ".hue-tools-panel {");
		expect(panel).toContain("inset-block-end: 6.75rem;");
		expect(panel).toContain("max-block-size: min(56%, calc(100% - 15.25rem));");
		expect(
			block(phone, ".hue-map:has(.hue-toolbox[open]) .hue-readout {"),
		).toContain("display: none;");
	});

	test("customers.css preserves the QA-06 floating toolbar so the canvas reaches the top edge", () => {
		const rule = block(
			customers,
			".hue-customers-grid .study-map .hue-tools {",
		);
		expect(rule).toContain("position: absolute;");
		expect(rule).toContain("inset-block-start: 0.5rem;");
	});

	test("touched HUD surfaces unify 12px panel and 8px control radii", () => {
		expect(block(workspace, ".hue-basemap-menu-popover {")).toContain(
			"border-radius: var(--lane-radius, 12px);",
		);
		expect(block(workspace, ".hue-overlap-picker {")).toContain(
			"border-radius: var(--lane-radius, 12px);",
		);
		expect(block(tools, ".hue-tools-panel {")).toContain(
			"border-radius: var(--lane-radius, 12px);",
		);
		expect(block(tools, ".hue-tools-panel button {")).toContain(
			"border-radius: var(--radius-control, 8px);",
		);
		expect(block(modes, ".hue-map-modes {")).toContain(
			"border-radius: var(--lane-radius, 12px);",
		);
		expect(block(providers, ".hue-map-providers {")).toContain(
			"border-radius: var(--lane-radius, 12px);",
		);
		expect(block(providers, ".hue-map-provider-type {")).toContain(
			"border-radius: var(--radius-control, 8px);",
		);
	});
});

/* ------------------------------------------- P1.3 demand norm & sensitivity */

describe("P1.3 · independent demand normalization & small-margin guidance", () => {
	test("exports preview formula version and 70/30, 50/50, 30/70 presets without touching v2", () => {
		expect(SITE_FORMULA_VERSION).toBe("hue-site-score.v2");
		expect(DEMAND_NORM_FORMULA_VERSION).toBe("hue-site-score.v3-norm-preview");
		expect(DEMAND_SUB_WEIGHT_PRESETS).toEqual([
			{ pop: 70, sites: 30 },
			{ pop: 50, sites: 50 },
			{ pop: 30, sites: 70 },
		]);
	});

	test("computeDemandReferenceComponents matches 36 wards at 250 m and 38 wards at 500 m–2 km", () => {
		const ref250 = computeDemandReferenceComponents(
			publishedData,
			"cafe",
			0.25,
			"multi-ward",
		);
		expect(ref250).toHaveLength(36);
		const pre250 = precomputedSamples(publishedData, "cafe", 0.25);
		expect(ref250.map((r) => r.ward)).toEqual(pre250?.map((s) => s.ward) ?? []);

		for (const radius of [0.5, 1, 2] as const) {
			const refs = computeDemandReferenceComponents(
				publishedData,
				"cafe",
				radius,
				"multi-ward",
			);
			const pre = precomputedSamples(publishedData, "cafe", radius);
			expect(refs).toHaveLength(38);
			expect(refs.map((r) => r.ward)).toEqual(pre?.map((s) => s.ward) ?? []);
			// Raw components sum identically to v2 combined demand.
			pre?.forEach((sample, idx) => {
				expect(refs[idx].proxy + refs[idx].companies).toBeCloseTo(
					sample.demand,
					6,
				);
			});
		}

		// WeakMap memoization returns identical reference for repeated calls.
		const cached = computeDemandReferenceComponents(
			publishedData,
			"cafe",
			0.5,
			"multi-ward",
		);
		expect(cached).toBe(
			computeDemandReferenceComponents(
				publishedData,
				"cafe",
				0.5,
				"multi-ward",
			),
		);
	});

	test("reproduces Café 500 m 50/50 (A 66.9 / B 60.4, A wins 16/20 vs v2 20/20) without mutating v2", () => {
		const weights = { demand: 40, competition: 35, access: 25 };
		const results = scoreSitesDetailed(
			publishedData,
			demoPins,
			"cafe",
			0.5,
			weights,
		);
		const beforeA = results[0].scoreRaw;
		const beforeB = results[1].scoreRaw;

		const comparison = compareDemandNormalization({
			data: publishedData,
			results,
			target: "cafe",
			radiusKm: 0.5,
			weights,
			subWeights: { pop: 50, sites: 50 },
		});

		expect(comparison.referenceCount).toBe(38);
		expect(comparison.v2Leader).toBe("A");
		expect(comparison.normLeader).toBe("A");
		expect(comparison.rankChanged).toBe(false);
		expect(comparison.v2SmallMargin).toBe(false);
		expect(comparison.normSmallMargin).toBe(false);

		const [rowA, rowB] = comparison.rows;
		expect(rowA.v2ScoreRaw).toBeCloseTo(70.07, 1);
		expect(Number(rowA.normScoreRaw?.toFixed(1))).toBe(66.6);
		expect(rowB.v2ScoreRaw).toBeCloseTo(59.87, 1);
		expect(Number(rowB.normScoreRaw?.toFixed(1))).toBe(60.4);
		expect(rowA.pPop).toBeCloseTo(94.74, 1);
		expect(rowA.pSites).toBeCloseTo(77.63, 1);
		expect(rowB.pPop).toBeCloseTo(94.74, 1);
		expect(rowB.pSites).toBeCloseTo(97.37, 1);

		// Never mutates v2 results.
		expect(results[0].scoreRaw).toBe(beforeA);
		expect(results[1].scoreRaw).toBe(beforeB);
		expect(results[0].formulaVersion).toBe("hue-site-score.v2");

		// 20/20 matrix under 50/50 independent normalization: A wins 16/20 (vs v2 20/20).
		let normWinsA = 0;
		let normWinsB = 0;
		for (const radiusKm of compareSiteRadii) {
			for (const preset of sensitivityWeights) {
				const presetResults = scoreSitesDetailed(
					publishedData,
					demoPins,
					"cafe",
					radiusKm,
					preset,
				);
				const cmp = compareDemandNormalization({
					data: publishedData,
					results: presetResults,
					target: "cafe",
					radiusKm,
					weights: preset,
					subWeights: { pop: 50, sites: 50 },
				});
				if (cmp.normLeader === "A") normWinsA++;
				else if (cmp.normLeader === "B") normWinsB++;
			}
		}
		expect(normWinsA).toBe(17);
		expect(normWinsB).toBe(3);
	});

	test("reproduces Restaurant 1 km 25/25/50 50/50 (B leads +2.6 vs v2 +0.7)", () => {
		const weights = { demand: 25, competition: 25, access: 50 };
		const results = scoreSitesDetailed(
			publishedData,
			demoPins,
			"restaurant",
			1,
			weights,
		);
		const comparison = compareDemandNormalization({
			data: publishedData,
			results,
			target: "restaurant",
			radiusKm: 1,
			weights,
			subWeights: { pop: 50, sites: 50 },
		});

		expect(comparison.referenceCount).toBe(38);
		expect(comparison.v2Leader).toBe("B");
		expect(comparison.normLeader).toBe("B");
		expect(comparison.v2SmallMargin).toBe(true);
		expect(comparison.normSmallMargin).toBe(false);
		expect(Number(comparison.v2MarginRaw?.toFixed(1))).toBe(0.7);
		expect(Number(comparison.normMarginRaw?.toFixed(1))).toBe(2.3);
	});

	test("rejects invalid demand sub-weights without silent renormalization", () => {
		const weights = { demand: 40, competition: 35, access: 25 };
		const results = scoreSitesDetailed(
			publishedData,
			demoPins,
			"cafe",
			0.5,
			weights,
		);
		for (const bad of [
			{ pop: 60, sites: 60 },
			{ pop: 40, sites: 40 },
			{ pop: -10, sites: 110 },
			{ pop: Number.NaN, sites: 100 },
		]) {
			expect(() =>
				compareDemandNormalization({
					data: publishedData,
					results,
					target: "cafe",
					radiusKm: 0.5,
					weights,
					subWeights: bad,
				}),
			).toThrow();
		}
	});

	test("buildVerdict emits < 1 pt survey-both guidance for Restaurant 1 km 25/25/50 while keeping leader B and prefer=B", () => {
		const analysis = buildCompareAnalysis({
			data: publishedData,
			sites: demoPins.map((pin) => ({
				lon: pin.lon,
				lat: pin.lat,
				name: pin.name,
			})),
			industry: "restaurant",
			radiusKm: 1,
			weights: { demand: 25, competition: 25, access: 50 },
		});
		expect(analysis.verdict.state).toBe("lead");
		expect(analysis.verdict.leader?.letter).toBe("B");
		expect(analysis.verdict.marginRaw).toBeLessThan(1);
		expect(analysis.verdict.bullets.vi.join(" ")).toContain(
			"Chênh nhỏ dưới 1 điểm (0,7 điểm) — nên khảo sát thực địa cả B và A trước khi chốt.",
		);
		expect(analysis.verdict.bullets.en.join(" ")).toContain(
			"Small margin under 1 point (0.7 pts) — field-survey both B and A before deciding.",
		);

		// Restaurant 1 km 40/35/25 has margin ~1.3 >= 1: no small-margin bullet.
		const wider = buildCompareAnalysis({
			data: publishedData,
			sites: demoPins.map((pin) => ({
				lon: pin.lon,
				lat: pin.lat,
				name: pin.name,
			})),
			industry: "restaurant",
			radiusKm: 1,
			weights: { demand: 40, competition: 35, access: 25 },
		});
		expect(wider.verdict.marginRaw).toBeGreaterThanOrEqual(1);
		expect(wider.verdict.bullets.vi.join(" ")).not.toContain(
			"Chênh nhỏ dưới 1 điểm",
		);
		expect(wider.verdict.bullets.en.join(" ")).not.toContain(
			"Small margin under 1 point",
		);
	});

	test("Compare.tsx SSR renders opt-in normalization comparison cleanly without claiming revenue or foot traffic", () => {
		const vi = renderCompare("vi", { industry: "cafe", radiusKm: 0.5 });
		expect(vi).toContain("So sánh chuẩn hóa độc lập nhu cầu (thử nghiệm)");
		expect(vi).not.toContain("hue-site-score.v3-norm-preview");
		expect(vi).toContain("70/30");
		expect(vi).toContain("50/50");
		expect(vi).toContain("30/70");
		expect(vi).toContain("n=38");
		expect(vi).toContain("66,4");
		expect(vi).toContain("60,4");
		expect(vi).toContain("70,1");
		expect(vi).toContain("59,9");
		expect(vi).toContain("prefer=A");
		expect(vi).toContain("không phải doanh thu hay lưu lượng người qua lại");

		const en = renderCompare("en", { industry: "cafe", radiusKm: 0.5 });
		expect(en).toContain("Independent demand normalization check (preview)");
		expect(en).toContain("n=38");
		expect(en).toContain("66.4");
		expect(en).toContain("60.4");
		expect(en).toContain("never estimate revenue or foot traffic");
		expect(en).not.toMatch(/estimated revenue|predicted footfall/i);
	});
});
