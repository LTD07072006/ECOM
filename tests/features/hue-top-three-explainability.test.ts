import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CASE_STUDY_CANDIDATES } from "../../src/features/hue/case-study-data";
import { buildCompareAnalysis } from "../../src/features/hue/compare-analysis";
import type { Data } from "../../src/features/hue/model";
import type { TopRun, TopSite } from "../../src/features/hue/site-ranking";
import { demoCenters } from "../../src/features/hue/studies/study";
import { TopThreeVerdictCard } from "../../src/features/hue/studies/TopThreeVerdictCard";
import { buildTopThreeExplainability } from "../../src/features/hue/top-three-explainability";

const publishDir = join(import.meta.dir, "../../public/hue");

function loadLayer(name: string): GeoJSON.FeatureCollection {
	return JSON.parse(
		readFileSync(join(publishDir, `${name}.geojson`), "utf8"),
	) as GeoJSON.FeatureCollection;
}

const publishedData: Data = {
	version: "hue-2026-test",
	city: loadLayer("city"),
	wards: loadLayer("wards"),
	roads: loadLayer("roads"),
	pois: loadLayer("pois"),
	companies: loadLayer("companies"),
};

const caseStudySites = CASE_STUDY_CANDIDATES.map((candidate) => ({
	letter: candidate.code,
	name: candidate.name,
	lon: candidate.coords.lon,
	lat: candidate.coords.lat,
}));

const weights403525 = { demand: 40, competition: 35, access: 25 };

describe("F02 · buildTopThreeExplainability", () => {
	test("Case Study 3 at 500 m ranks Lam Cafè (C) first at 61.84 with 2 reasons and 1 risk each", () => {
		const analysis = buildCompareAnalysis({
			data: publishedData,
			sites: caseStudySites,
			industry: "cafe",
			radiusKm: 0.5,
			weights: weights403525,
		});
		const model = buildTopThreeExplainability({
			analysis,
			locale: "vi",
		});

		expect(model).not.toBeNull();
		expect(model?.scope).toBe("compared-sites");
		expect(model?.items).toHaveLength(3);
		expect(model?.narrowMargin).toBe(false);
		expect(model?.narrowMarginNote).toBeNull();

		expect(model?.items[0].letter).toBe("C");
		expect(model?.items[0].name).toBe("Lam Cafè");
		expect(model?.items[0].score).toBe(61.84);

		expect(model?.items[1].letter).toBe("A");
		expect(model?.items[1].name).toBe("Mọt");
		expect(model?.items[1].score).toBe(59.87);

		expect(model?.items[2].letter).toBe("B");
		expect(model?.items[2].name).toBe("Highlands Coffee");
		expect(model?.items[2].score).toBe(53.29);

		for (const item of model?.items ?? []) {
			expect(item.reasons).toHaveLength(2);
			expect(item.reasons[0].length).toBeGreaterThan(10);
			expect(item.reasons[1].length).toBeGreaterThan(10);
			expect(item.reasons[0]).not.toBe(item.reasons[1]);
			expect(item.mainRisk.length).toBeGreaterThan(10);
			expect(item.evidenceRef).not.toBeNull();
		}
	});

	test("Case Study 3 at 1 km flips leader to Mọt (A) at 63.16 with narrowMargin < 1.0 and updated reasons", () => {
		const analysis500 = buildCompareAnalysis({
			data: publishedData,
			sites: caseStudySites,
			industry: "cafe",
			radiusKm: 0.5,
			weights: weights403525,
		});
		const analysis1000 = buildCompareAnalysis({
			data: publishedData,
			sites: caseStudySites,
			industry: "cafe",
			radiusKm: 1,
			weights: weights403525,
		});

		const model500 = buildTopThreeExplainability({
			analysis: analysis500,
			locale: "vi",
		});
		const model1000 = buildTopThreeExplainability({
			analysis: analysis1000,
			locale: "vi",
		});

		expect(model1000).not.toBeNull();
		expect(model1000?.items).toHaveLength(3);
		expect(model1000?.narrowMargin).toBe(true);
		expect(model1000?.spreadRaw).not.toBeNull();
		expect(model1000?.spreadRaw ?? 99).toBeLessThan(1.0);
		expect(model1000?.narrowMarginNote).toContain("dưới 1 điểm");

		expect(model1000?.items[0].letter).toBe("A");
		expect(model1000?.items[0].name).toBe("Mọt");
		expect(model1000?.items[0].score).toBe(63.16);

		expect(model1000?.items[1].letter).toBe("B");
		expect(model1000?.items[1].name).toBe("Highlands Coffee");
		expect(model1000?.items[1].score).toBe(62.7);

		expect(model1000?.items[2].letter).toBe("C");
		expect(model1000?.items[2].name).toBe("Lam Cafè");
		expect(model1000?.items[2].score).toBe(62.5);

		// Reasons must change when radius switches from 500 m to 1 km.
		const mot500 = model500?.items.find((i) => i.letter === "A");
		const mot1000 = model1000?.items.find((i) => i.letter === "A");
		expect(mot500?.reasons).not.toEqual(mot1000?.reasons);
		expect(mot1000?.mainRisk).toContain("Biên cách biệt hẹp");
	});

	test("only 2 valid candidates ranks strictly 2 items (never pads to 3)", () => {
		const analysis = buildCompareAnalysis({
			data: publishedData,
			sites: [
				{
					letter: "A",
					name: "Cà phê Chân Cầu",
					lon: demoCenters[0].lon,
					lat: demoCenters[0].lat,
				},
				{
					letter: "B",
					name: "Mọt",
					lon: demoCenters[1].lon,
					lat: demoCenters[1].lat,
				},
			],
			industry: "cafe",
			radiusKm: 0.5,
			weights: weights403525,
		});
		const model = buildTopThreeExplainability({
			analysis,
			locale: "vi",
		});

		expect(model).not.toBeNull();
		expect(model?.scope).toBe("compared-sites");
		expect(model?.items).toHaveLength(2);
		expect(model?.scopeLabel).toContain("2");

		// Site A (Cà phê Chân Cầu) has thin sample -> NEVER praise low competition!
		const thinItem = model?.items.find((item) => item.thinSample);
		expect(thinItem).toBeDefined();
		expect(thinItem?.mainRisk.toLowerCase()).toContain("ít dữ liệu");
		expect(thinItem?.reasons.join(" ").toLowerCase()).not.toContain(
			"cạnh tranh ghi nhận thấp",
		);
		expect(model?.thinSampleItems).toHaveLength(1);
	});

	test("0 or 1 active site with no topRun returns null", () => {
		const emptyAnalysis = buildCompareAnalysis({
			data: publishedData,
			sites: [],
			industry: "cafe",
			radiusKm: 0.5,
		});
		const singleAnalysis = buildCompareAnalysis({
			data: publishedData,
			sites: [caseStudySites[0]],
			industry: "cafe",
			radiusKm: 0.5,
		});

		expect(
			buildTopThreeExplainability({ analysis: emptyAnalysis, locale: "vi" }),
		).toBeNull();
		expect(
			buildTopThreeExplainability({ analysis: singleAnalysis, locale: "vi" }),
		).toBeNull();
	});

	test("top-run mode separates lowEvidenceSites from main Top 3", () => {
		const emptyAnalysis = buildCompareAnalysis({
			data: publishedData,
			sites: [],
			industry: "cafe",
			radiusKm: 0.5,
		});
		const realAnalysis = buildCompareAnalysis({
			data: publishedData,
			sites: caseStudySites,
			industry: "cafe",
			radiusKm: 0.5,
			weights: weights403525,
		});

		const toTopSite = (idx: number, rank: number, id: string): TopSite => {
			const site = realAnalysis.sites[idx];
			return {
				id,
				source: "osm",
				name: site.name,
				lon: site.coords.lon,
				lat: site.coords.lat,
				wardCode: site.scoreResult.ward,
				wardName: site.scoreResult.wardName,
				rank,
				result: site.scoreResult,
				rawScore: site.scoreResult.scoreRaw ?? 0,
			};
		};

		const lowAnalysis = buildCompareAnalysis({
			data: publishedData,
			sites: [
				{
					letter: "A",
					name: "Cà phê Chân Cầu",
					lon: demoCenters[0].lon,
					lat: demoCenters[0].lat,
				},
			],
			industry: "cafe",
			radiusKm: 0.5,
			weights: weights403525,
		});

		const topRun: TopRun = {
			key: "test-key",
			dataVersion: "hue-2026-test",
			formulaVersion: realAnalysis.formulaVersion,
			candidateMode: "poi",
			industry: "cafe",
			radiusKm: 0.5,
			weights: weights403525,
			wardCode: "19789",
			wardName: "Thuận Hóa",
			examined: 10,
			valid: 4,
			scored: 4,
			eligible: 4,
			skipped: 0,
			minDistanceM: 200,
			rejected: {},
			sites: [
				toTopSite(2, 1, "node/lam"),
				toTopSite(0, 2, "node/mot"),
				toTopSite(1, 3, "node/highlands"),
			],
			lowEvidenceSites: [
				{
					id: "node/low-evidence",
					source: "osm",
					name: "Cà phê Chân Cầu",
					lon: demoCenters[0].lon,
					lat: demoCenters[0].lat,
					wardCode: lowAnalysis.sites[0].scoreResult.ward,
					wardName: lowAnalysis.sites[0].scoreResult.wardName,
					rank: 1,
					result: lowAnalysis.sites[0].scoreResult,
					rawScore: lowAnalysis.sites[0].scoreResult.scoreRaw ?? 0,
				},
			],
			lowEvidenceCount: 1,
		};

		const model = buildTopThreeExplainability({
			analysis: emptyAnalysis,
			topRun,
			locale: "vi",
		});

		expect(model).not.toBeNull();
		expect(model?.scope).toBe("ward-top");
		expect(model?.items).toHaveLength(3);
		expect(model?.lowEvidenceItems).toHaveLength(1);
		expect(model?.items.some((i) => i.id === "node/low-evidence")).toBe(false);
		expect(model?.lowEvidenceItems[0].id).toBe("node/low-evidence");

		if (!model) throw new Error("Expected top-run model");
		const html = renderToStaticMarkup(
			createElement(TopThreeVerdictCard, { model }),
		);
		expect(html).toContain('data-top3-low-evidence-count="1"');
		expect(html).toContain("tách riêng khỏi Top 3 chính");
	});
});

describe("F02 · TopThreeVerdictCard bilingual SSR rendering", () => {
	test("renders vi and en cards with scores, reasons, risks, and actions", () => {
		const analysis = buildCompareAnalysis({
			data: publishedData,
			sites: caseStudySites,
			industry: "cafe",
			radiusKm: 1,
			weights: weights403525,
		});

		const modelVi = buildTopThreeExplainability({ analysis, locale: "vi" });
		expect(modelVi).not.toBeNull();
		if (!modelVi) return;
		const htmlVi = renderToStaticMarkup(
			createElement(TopThreeVerdictCard, {
				model: modelVi,
				onInspectEvidence: () => {},
				onCompareSite: () => {},
				getFieldworkHref: (item) =>
					`/hue/fieldwork?from=compare&industry=cafe&radius=1&prefer=${item.letter}`,
			}),
		);
		expect(htmlVi).toContain('id="compare-top-three"');
		expect(htmlVi).toContain("63,16");
		expect(htmlVi).toContain("62,70");
		expect(htmlVi).toContain("62,50");
		expect(htmlVi).toContain("Mở căn cứ");
		expect(htmlVi).toContain("So sánh");
		expect(htmlVi).toContain("Lập kế hoạch khảo sát");
		expect(htmlVi).toContain('data-top3-narrow-margin="true"');

		const modelEn = buildTopThreeExplainability({ analysis, locale: "en" });
		expect(modelEn).not.toBeNull();
		if (!modelEn) return;
		const htmlEn = renderToStaticMarkup(
			createElement(TopThreeVerdictCard, {
				model: modelEn,
				onInspectEvidence: () => {},
				onCompareSite: () => {},
				getFieldworkHref: (item) =>
					`/hue/fieldwork?from=compare&industry=cafe&radius=1&prefer=${item.letter}`,
			}),
		);
		expect(htmlEn).toContain("63.16");
		expect(htmlEn).toContain("62.70");
		expect(htmlEn).toContain("62.50");
		expect(htmlEn).toContain("Open evidence");
		expect(htmlEn).toContain("Compare");
		expect(htmlEn).toContain("Plan fieldwork");
		expect(htmlEn).toContain("Narrow margin");
	});
});
