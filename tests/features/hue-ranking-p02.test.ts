/**
 * P0-02 regression tests: confidence indicator, Empirical-Bayes competition
 * smoothing (`hue-top-ranking.v3-smoothed`), low-evidence separation on the
 * real Huế snapshot (`public/hue/`), cliff reduction, and Case Study stability.
 */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { buildCompareAnalysis } from "../../src/features/hue/compare-analysis";
import type { Data } from "../../src/features/hue/model";
import { buildCompareReportSnapshot } from "../../src/features/hue/report/compare-snapshot";
import {
	buildReportPdf,
	type ReportPdfFonts,
} from "../../src/features/hue/report/export-pdf";
import {
	CONFIDENCE_HIGH_MIN_MATCHED,
	CONFIDENCE_HIGH_MIN_SAMPLE,
	CONFIDENCE_MEDIUM_MIN_MATCHED,
	CONFIDENCE_MEDIUM_MIN_SAMPLE,
	computeSiteConfidence,
	computeSmoothedScore,
	confidenceTierLabel,
	DEFAULT_COMPETITION_PRIOR,
	DEFAULT_SMOOTHING_K,
	TOP_RANKING_FORMULA_VERSION,
} from "../../src/features/hue/site-confidence";
import { SITE_REFERENCE_VERSION } from "../../src/features/hue/site-index";
import { rankTopSites } from "../../src/features/hue/site-ranking";
import {
	type EnrichedSiteResult,
	industryWeights,
	liveReferenceSamples,
	midrankPercentile,
	scoreSitesDetailed,
} from "../../src/features/hue/site-score";
import { TopSitesMap } from "../../src/features/hue/studies/TopSitesMap";
import { TopSitesPanel } from "../../src/features/hue/studies/TopSitesPanel";

const hueDir = join(import.meta.dir, "../../public/hue");
const fontsDir = join(import.meta.dir, "../../public/fonts");

function load(name: string): GeoJSON.FeatureCollection {
	return JSON.parse(
		readFileSync(join(hueDir, `${name}.geojson`), "utf8"),
	) as GeoJSON.FeatureCollection;
}

function realData(): Data {
	return {
		city: load("city"),
		wards: load("wards"),
		roads: load("roads"),
		pois: load("pois"),
		companies: load("companies"),
		version: SITE_REFERENCE_VERSION,
	};
}

function fakeResult(
	overrides: Partial<EnrichedSiteResult>,
): EnrichedSiteResult {
	return {
		matchedPoiCount: 10,
		sampleSize: 20,
		main: 2,
		local: 4,
		companies: 5,
		score: 60,
		scoreRaw: 60,
		percentilesRaw: { demand: 60, competition: 60, access: 60 },
		axisStates: { demand: "ok", competition: "ok", access: "ok" },
		...overrides,
	} as unknown as EnrichedSiteResult;
}

describe("site-confidence unit rules", () => {
	test("classifies low / medium / high tiers transparently", () => {
		const zero = computeSiteConfidence(
			fakeResult({ matchedPoiCount: 0, sampleSize: 40 }),
		);
		expect(zero.tier).toBe("low");
		expect(zero.reasons).toContain("no-recorded-same-industry");
		expect(zero.score).toBeGreaterThanOrEqual(0);
		expect(zero.score).toBeLessThanOrEqual(100);

		const veryFew = computeSiteConfidence(
			fakeResult({ matchedPoiCount: 4, sampleSize: 25 }),
		);
		expect(veryFew.tier).toBe("low");
		expect(veryFew.reasons).toContain("very-few-same-industry");

		const tinyRef = computeSiteConfidence(
			fakeResult({ matchedPoiCount: 12, sampleSize: 9 }),
		);
		expect(tinyRef.tier).toBe("low");
		expect(tinyRef.reasons).toContain("very-small-poi-reference");

		const medium = computeSiteConfidence(
			fakeResult({ matchedPoiCount: 5, sampleSize: 12 }),
		);
		expect(medium.tier).toBe("medium");
		expect(medium.reasons).toContain("thin-same-industry-sample");
		expect(medium.reasons).toContain("small-poi-reference");

		const mediumRef = computeSiteConfidence(
			fakeResult({ matchedPoiCount: 12, sampleSize: 12 }),
		);
		expect(mediumRef.tier).toBe("medium");
		expect(mediumRef.reasons).toContain("small-poi-reference");

		expect(CONFIDENCE_MEDIUM_MIN_MATCHED).toBe(5);
		expect(CONFIDENCE_HIGH_MIN_MATCHED).toBe(10);
		expect(CONFIDENCE_MEDIUM_MIN_SAMPLE).toBe(10);
		expect(CONFIDENCE_HIGH_MIN_SAMPLE).toBe(15);

		const high = computeSiteConfidence(
			fakeResult({ matchedPoiCount: 15, sampleSize: 30 }),
		);
		expect(high.tier).toBe("high");
		expect(high.score).toBe(100);
		expect(high.reasons).toEqual(["adequate-sample"]);

		// Monotonicity holding sampleSize fixed (12):
		const m0 = computeSiteConfidence(
			fakeResult({ matchedPoiCount: 0, sampleSize: 12 }),
		);
		const m2 = computeSiteConfidence(
			fakeResult({ matchedPoiCount: 2, sampleSize: 12 }),
		);
		const m5 = computeSiteConfidence(
			fakeResult({ matchedPoiCount: 5, sampleSize: 12 }),
		);
		const m15 = computeSiteConfidence(
			fakeResult({ matchedPoiCount: 15, sampleSize: 12 }),
		);
		expect(m15.score).toBeGreaterThan(m5.score);
		expect(m5.score).toBeGreaterThan(m2.score);
		expect(m2.score).toBeGreaterThan(m0.score);

		// Monotonicity holding matchedPoiCount fixed (10):
		const s4 = computeSiteConfidence(
			fakeResult({ matchedPoiCount: 10, sampleSize: 4 }),
		);
		const s12 = computeSiteConfidence(
			fakeResult({ matchedPoiCount: 10, sampleSize: 12 }),
		);
		const s30 = computeSiteConfidence(
			fakeResult({ matchedPoiCount: 10, sampleSize: 30 }),
		);
		expect(s30.score).toBeGreaterThan(s12.score);
		expect(s12.score).toBeGreaterThan(s4.score);
	});

	test("applies conservative lower-tail Empirical-Bayes shrinkage without inflating thin samples", () => {
		const weights = industryWeights.cafe;
		expect(DEFAULT_COMPETITION_PRIOR).toBe(20);

		// n = 0 with inflated raw competition (65.79%) is pulled down to prior (20%).
		const n0 = computeSmoothedScore(
			fakeResult({
				matchedPoiCount: 0,
				percentilesRaw: { demand: 80, competition: 65.79, access: 90 },
				scoreRaw: (80 * 40 + 65.79 * 35 + 90 * 25) / 100,
			}),
			weights,
		);
		expect(n0).not.toBeNull();
		expect(n0?.rankingFormulaVersion).toBe(TOP_RANKING_FORMULA_VERSION);
		expect(n0?.shrinkageWeight).toBe(0);
		expect(n0?.smoothingK).toBe(DEFAULT_SMOOTHING_K);
		expect(n0?.priorCompetitionPct).toBe(DEFAULT_COMPETITION_PRIOR);
		expect(n0?.smoothedCompetitionPct).toBe(20);
		expect(n0?.smoothedScore).toBeCloseTo(
			(80 * 40 + 20 * 35 + 90 * 25) / 100,
			6,
		);

		// n = 3 with low raw competition (10.5%) must NEVER be inflated upward.
		const n3 = computeSmoothedScore(
			fakeResult({
				matchedPoiCount: 3,
				percentilesRaw: { demand: 70, competition: 10.5, access: 75 },
				scoreRaw: (70 * 40 + 10.5 * 35 + 75 * 25) / 100,
			}),
			weights,
		);
		expect(n3?.shrinkageWeight).toBeCloseTo(3 / 8, 6);
		expect(n3?.smoothedCompetitionPct).toBeCloseTo(10.5, 6);
		expect(n3?.smoothedScore).toBeCloseTo(n3?.rawScore ?? Number.NaN, 6);

		// n = 5 at prior (20%) stays at 20%.
		const n5 = computeSmoothedScore(
			fakeResult({
				matchedPoiCount: 5,
				percentilesRaw: { demand: 60, competition: 20, access: 60 },
				scoreRaw: (60 * 40 + 20 * 35 + 60 * 25) / 100,
			}),
			weights,
		);
		expect(n5?.shrinkageWeight).toBeCloseTo(0.5, 6);
		expect(n5?.smoothedCompetitionPct).toBeCloseTo(20, 6);

		// n = 10 above prior (40%) shrinks downward only: (2/3)*40 + (1/3)*20 = 33.3333.
		const n10 = computeSmoothedScore(
			fakeResult({
				matchedPoiCount: 10,
				percentilesRaw: { demand: 60, competition: 40, access: 60 },
				scoreRaw: (60 * 40 + 40 * 35 + 60 * 25) / 100,
			}),
			weights,
		);
		expect(n10?.shrinkageWeight).toBeGreaterThanOrEqual(2 / 3 - 1e-9);
		expect(n10?.smoothedCompetitionPct).toBeCloseTo(100 / 3, 6);
		expect(n10?.smoothedCompetitionPct).toBeLessThan(40);

		// Custom prior also enforces lower-tail clamp when raw < prior.
		const custom = computeSmoothedScore(
			fakeResult({
				matchedPoiCount: 2,
				percentilesRaw: { demand: 50, competition: 10, access: 50 },
				scoreRaw: 36,
			}),
			weights,
			{ k: 2, priorCompetitionPct: 40 },
		);
		expect(custom?.shrinkageWeight).toBeCloseTo(0.5, 6);
		expect(custom?.smoothedCompetitionPct).toBeCloseTo(10, 6);

		expect(
			computeSmoothedScore(
				fakeResult({ percentilesRaw: null, scoreRaw: null }),
				weights,
			),
		).toBeNull();
		expect(
			computeSmoothedScore(fakeResult({}), {
				demand: 0,
				competition: 0,
				access: 0,
			}),
		).toBeNull();
	});
});

describe("P0-02 real snapshot calibration (cafe 0.5km & 1.0km)", () => {
	test("Top 5 contains 0/5 zero-competitor OSM blind spots and separates low-evidence sites", async () => {
		const data = realData();
		const weights = industryWeights.cafe;

		for (const radiusKm of [0.5, 1.0]) {
			const run = await rankTopSites(
				{
					data,
					industry: "cafe",
					radiusKm,
					weights,
					wardCode: "",
					diverse: true,
					excludedIds: [],
				},
				new AbortController().signal,
				() => {},
			);

			expect(run.rankingFormulaVersion).toBe(TOP_RANKING_FORMULA_VERSION);
			expect(run.sites.length).toBeGreaterThan(0);
			expect(run.sites.length).toBeLessThanOrEqual(5);

			const zeroCount = run.sites.filter(
				(s) => (s.result.matchedPoiCount ?? 0) === 0,
			).length;
			expect(zeroCount).toBe(0);

			expect(run.sites.length).toBe(5);
			for (const site of run.sites) {
				expect(site.confidence).toBeDefined();
				expect(site.confidence?.tier).toBe("high");
				expect(site.result.matchedPoiCount ?? 0).toBeGreaterThanOrEqual(10);
				expect(site.result.sampleSize).toBeGreaterThanOrEqual(10);
				expect(site.rankingFormulaVersion).toBe(TOP_RANKING_FORMULA_VERSION);
				expect(typeof site.rawScore).toBe("number");
				expect(typeof site.smoothedScore).toBe("number");
				// Conservative lower-tail smoothing never boosts above rawScore.
				expect(site.smoothedScore ?? 0).toBeLessThanOrEqual(
					(site.rawScore ?? 0) + 1e-9,
				);
			}

			expect(run.lowEvidenceCount ?? 0).toBeGreaterThan(0);
			expect(run.lowEvidenceSites?.length ?? 0).toBeGreaterThan(0);
			expect(run.lowEvidenceSites?.length ?? 0).toBeLessThanOrEqual(5);

			const mainIds = new Set(run.sites.map((s) => s.id));
			for (const low of run.lowEvidenceSites ?? []) {
				expect(low.confidence?.tier).toBe("low");
				expect(mainIds.has(low.id)).toBe(false);
			}

			// Verify monotonic ordering by smoothedScore in main Top 5.
			for (let i = 1; i < run.sites.length; i += 1) {
				expect(run.sites[i].smoothedScore ?? 0).toBeLessThanOrEqual(
					(run.sites[i - 1].smoothedScore ?? 0) + 1e-6,
				);
			}

			console.log(
				`[P0-02] cafe ${radiusKm}km: top5=${run.sites.map((s) => `${s.name}(m=${s.result.matchedPoiCount},${s.smoothedScore?.toFixed(2)}/v2:${s.rawScore?.toFixed(2)})`).join(" | ")} | lowEvidenceCount=${run.lowEvidenceCount}`,
			);
		}
	}, 30_000);

	test("smooths the 0 -> 1 competitor percentile cliff drastically at 0.5km and 1.0km", () => {
		const data = realData();
		const weights = industryWeights.cafe;

		for (const radiusKm of [0.5, 1.0]) {
			const samples = liveReferenceSamples(data, "cafe", radiusKm);
			const negComp = samples.map((s) => -s.competition);
			const rawPct0 = midrankPercentile(negComp, 0);
			const rawPct1 = midrankPercentile(negComp, -1);
			const rawCliffScore = ((rawPct0 - rawPct1) * weights.competition) / 100;

			const smPct0 = 0 * rawPct0 + 1 * DEFAULT_COMPETITION_PRIOR;
			const w1 = 1 / (1 + DEFAULT_SMOOTHING_K);
			const smPct1 = w1 * rawPct1 + (1 - w1) * DEFAULT_COMPETITION_PRIOR;
			const smCliffScore = ((smPct0 - smPct1) * weights.competition) / 100;

			console.log(
				`[P0-02 cliff] r=${radiusKm}km raw: ${rawPct0.toFixed(2)}%->${rawPct1.toFixed(2)}% (-${rawCliffScore.toFixed(2)}pts) | smoothed: ${smPct0.toFixed(2)}%->${smPct1.toFixed(2)}% (-${smCliffScore.toFixed(2)}pts)`,
			);

			expect(rawCliffScore).toBeGreaterThan(10);
			expect(smCliffScore).toBeLessThan(2.5);
			expect(smCliffScore).toBeLessThan(rawCliffScore * 0.25);
		}
	});

	test("compares old v2 vs new v3-smoothed on the 3 Case Study anchors", () => {
		const data = realData();
		const weights = industryWeights.cafe;
		const pins = [
			{ name: "Mọt", lon: 107.5983449, lat: 16.4695754 },
			{ name: "Highlands 38 Lê Lợi", lon: 107.5933372, lat: 16.4694958 },
			{ name: "Lam Cafè", lon: 107.5909898, lat: 16.4581855 },
		];

		for (const radiusKm of [0.5, 1.0]) {
			const results = scoreSitesDetailed(data, pins, "cafe", radiusKm, weights);
			const rows = results.map((result, idx) => {
				const confidence = computeSiteConfidence(result);
				const smoothed = computeSmoothedScore(result, weights);
				expect(confidence.tier).toBe("high");
				expect(smoothed).not.toBeNull();
				return {
					name: pins[idx].name,
					raw: result.scoreRaw ?? 0,
					smoothed: smoothed?.smoothedScore ?? 0,
					matched: result.matchedPoiCount ?? 0,
					tier: confidence.tier,
				};
			});

			console.log(
				`[P0-02 case-study] r=${radiusKm}km ${rows.map((r) => `${r.name}: v2=${r.raw.toFixed(2)} v3=${r.smoothed.toFixed(2)} (m=${r.matched})`).join(" | ")}`,
			);

			const oldWinner = [...rows].sort((a, b) => b.raw - a.raw)[0].name;
			const newWinner = [...rows].sort((a, b) => b.smoothed - a.smoothed)[0]
				.name;
			expect(newWinner).toBe(oldWinner);
		}
	});

	test("PDF export renders v3-smoothed scores and separated low-evidence table cleanly", async () => {
		const data = realData();
		const weights = industryWeights.cafe;
		const top = await rankTopSites(
			{
				data,
				industry: "cafe",
				radiusKm: 0.5,
				weights,
				wardCode: "",
				diverse: true,
				excludedIds: [],
			},
			new AbortController().signal,
			() => {},
		);
		const analysis = buildCompareAnalysis({
			data,
			sites: top.sites.slice(0, 2).map((s) => ({
				lon: s.lon,
				lat: s.lat,
				name: s.name,
			})),
			industry: "cafe",
			radiusKm: 0.5,
			weights,
		});
		const snapshot = buildCompareReportSnapshot({
			data,
			analysis,
			top,
			locale: "vi",
			createdAt: "2026-12-24T08:00:00.000Z",
			includeComparison: true,
			includeMethod: true,
			includeFinance: false,
		});
		const fonts: ReportPdfFonts = {
			regular: new Uint8Array(
				readFileSync(join(fontsDir, "BeVietnamPro-Regular.ttf")),
			),
			bold: new Uint8Array(
				readFileSync(join(fontsDir, "BeVietnamPro-Bold.ttf")),
			),
		};
		const bytes = await buildReportPdf(snapshot, fonts);
		expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
		expect(bytes.byteLength).toBeGreaterThan(20_000);
	}, 30_000);

	test("3-way consistency across TopSitesMap, TopSitesPanel, and PDF export on cafe 0.5km", async () => {
		const data = realData();
		const weights = industryWeights.cafe;
		const top = await rankTopSites(
			{
				data,
				industry: "cafe",
				radiusKm: 0.5,
				weights,
				wardCode: "",
				diverse: true,
				excludedIds: [],
			},
			new AbortController().signal,
			() => {},
		);

		expect(top.sites).toHaveLength(5);
		const lowCount = top.lowEvidenceCount ?? top.lowEvidenceSites?.length ?? 0;
		expect(lowCount).toBeGreaterThan(0);

		const mapHtml = renderToStaticMarkup(
			createElement(TopSitesMap, {
				data,
				sites: top.sites,
				radiusKm: 0.5,
				activeId: null,
				onSelect: () => {},
				locale: "vi",
			}),
		);
		const panelHtml = renderToStaticMarkup(
			createElement(TopSitesPanel, {
				data,
				locale: "vi",
				industry: "cafe",
				radiusKm: 0.5,
				weights,
				scopeWards: [],
				walking: false,
				onSwitchToRadius: () => {},
				loadRoads: () => {},
				onApply: () => {},
				currentCenters: [],
				hasFinance: false,
				open: true,
				onOpenChange: () => {},
				initialRun: top,
			}),
		);

		const analysis = buildCompareAnalysis({
			data,
			sites: top.sites.slice(0, 2).map((s) => ({
				lon: s.lon,
				lat: s.lat,
				name: s.name,
			})),
			industry: "cafe",
			radiusKm: 0.5,
			weights,
		});
		const snapshot = buildCompareReportSnapshot({
			data,
			analysis,
			top,
			locale: "vi",
			createdAt: "2026-12-24T08:00:00.000Z",
			includeComparison: true,
			includeMethod: true,
			includeFinance: false,
		});
		const fonts: ReportPdfFonts = {
			regular: new Uint8Array(
				readFileSync(join(fontsDir, "BeVietnamPro-Regular.ttf")),
			),
			bold: new Uint8Array(
				readFileSync(join(fontsDir, "BeVietnamPro-Bold.ttf")),
			),
		};
		const bytes = await buildReportPdf(snapshot, fonts);

		const mapPositions: number[] = [];
		const panelPositions: number[] = [];
		const fmtVi = new Intl.NumberFormat("vi-VN", {
			maximumFractionDigits: 1,
		});

		for (const site of top.sites) {
			const tier = site.confidence?.tier ?? "low";
			const tierLabel = confidenceTierLabel(tier, "vi");
			const scoreStr = (site.smoothedScore ?? site.result.score ?? 0).toFixed(
				1,
			);

			// Map assertions: same id, order, name, smoothedScore, confidence tier, aria-label/testid preserved.
			const rowMarker = `data-testid="top-map-row-${site.id}"`;
			const mapPos = mapHtml.indexOf(rowMarker);
			expect(mapPos).toBeGreaterThan(-1);
			mapPositions.push(mapPos);
			expect(mapHtml).toContain(`data-testid="top-map-zoom-${site.id}"`);
			expect(mapHtml).toContain(site.name);
			expect(mapHtml).toContain(`${scoreStr} / 100 điểm`);
			expect(mapHtml).toContain(tierLabel);

			// Panel assertions: same order, name, smoothedScore, confidence tier.
			const panelIdx = top.sites.indexOf(site) + 1;
			const panelMarker = `data-testid="top-row-${panelIdx}"`;
			const panelPos = panelHtml.indexOf(panelMarker);
			expect(panelPos).toBeGreaterThan(-1);
			panelPositions.push(panelPos);
			expect(panelHtml).toContain(site.name);
			expect(panelHtml).toContain(`${scoreStr}/100`);
			expect(panelHtml).toContain(tierLabel);
		}

		// Strict ascending order in both Map and Panel.
		for (let i = 1; i < 5; i += 1) {
			expect(mapPositions[i]).toBeGreaterThan(mapPositions[i - 1]);
			expect(panelPositions[i]).toBeGreaterThan(panelPositions[i - 1]);
		}

		// Panel displays the exact lowEvidenceCount.
		expect(panelHtml).toContain(`data-testid="top-low-evidence"`);
		expect(panelHtml).toContain(`(${lowCount})`);

		// PDF assertions via pdftotext when available.
		const pdftotext = Bun.which("pdftotext");
		if (pdftotext) {
			const dir = mkdtempSync(join(tmpdir(), "hue-3way-"));
			try {
				const file = join(dir, "report.pdf");
				writeFileSync(file, bytes);
				const out = Bun.spawnSync([pdftotext, "-enc", "UTF-8", file, "-"], {
					stdout: "pipe",
					stderr: "pipe",
				});
				expect(out.exitCode).toBe(0);
				const pdfText = out.stdout.toString().replace(/\s+/g, " ").trim();

				const pdfPositions: number[] = [];
				for (let i = 0; i < top.sites.length; i += 1) {
					const site = top.sites[i];
					const tierLabel = confidenceTierLabel(
						site.confidence?.tier ?? "low",
						"vi",
					);
					const viScore = fmtVi.format(
						site.smoothedScore ?? site.result.score ?? 0,
					);
					// Anchor search inside the Top 5 table (`#${i + 1} ...` after previous row).
					const searchFrom = i === 0 ? 0 : pdfPositions[i - 1];
					const pos = pdfText.indexOf(site.name, searchFrom);
					expect(pos).toBeGreaterThan(-1);
					pdfPositions.push(pos);
					expect(pdfText).toContain(`${viScore}/100`);
					expect(pdfText).toContain(tierLabel);
				}
				expect(pdfText).toContain(`${lowCount} ứng viên đủ điểm`);
				expect(pdfText).toContain("prior≤20%");
				expect(pdfText).toContain(
					"< 5 POI cùng ngành hoặc < 10 điểm tham chiếu",
				);
			} finally {
				rmSync(dir, { recursive: true, force: true });
			}
		}
	}, 30_000);
});
