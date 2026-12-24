import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
	CASE_STUDY_CANDIDATES,
	CASE_STUDY_CENTERS,
	CASE_STUDY_META,
	FLOOD_RISK_NOTES,
	LANDLORD_CHECKLIST,
	OSM_COVERAGE_STATS,
	PRICE_SEGMENT_SUMMARY,
	REMOTE_GROUND_TRUTH_SAMPLES,
	RENT_SEGMENT_BENCHMARKS,
	SECONDARY_RESEARCH_DISCLOSURE,
	VERIFIED_CAFE_COMPETITORS,
	VERIFIED_OSM_MISLABELED_CAFE_IDS,
	VERIFIED_OSM_MISSING_CAFES,
	VERIFIED_RENTAL_PREMISES,
} from "../../src/features/hue/case-study-data";
import { CaseStudyEvidenceSection } from "../../src/features/hue/studies/CaseStudyEvidenceSection";

describe("Hue case study structured evidence data (P1-01 & P1-02)", () => {
	test("pins the 3 Thuận Hóa case study candidates with exact coordinates", () => {
		expect(CASE_STUDY_META.wardCode).toBe("19789");
		expect(CASE_STUDY_META.industry).toBe("cafe");
		expect(CASE_STUDY_META.defaultRadiusKm).toBe(0.5);

		expect(CASE_STUDY_CANDIDATES).toHaveLength(3);
		expect(CASE_STUDY_CANDIDATES.map((c) => c.code)).toEqual(["A", "B", "C"]);
		expect(CASE_STUDY_CENTERS).toEqual([
			{ lon: 107.5983449, lat: 16.4695754 },
			{ lon: 107.5933372, lat: 16.4694958 },
			{ lon: 107.5909898, lat: 16.4581855 },
		]);
		expect(CASE_STUDY_CANDIDATES[0].osmId).toBe("node/9852477504");
		expect(CASE_STUDY_CANDIDATES[1].osmId).toBe("node/7127627927");
		expect(CASE_STUDY_CANDIDATES[2].osmId).toBe("node/6448927585");
	});

	test("contains 15 verified café competitors (13 OSM matched, 2 missing, 14 priced)", () => {
		expect(VERIFIED_CAFE_COMPETITORS).toHaveLength(15);
		const missing = VERIFIED_CAFE_COMPETITORS.filter(
			(item) => item.osmStatus === "missing",
		);
		const matched = VERIFIED_CAFE_COMPETITORS.filter(
			(item) => item.osmStatus !== "missing",
		);
		const priced = VERIFIED_CAFE_COMPETITORS.filter(
			(item) => item.priceMinVnd !== null && item.priceMaxVnd !== null,
		);
		expect(missing).toHaveLength(2);
		expect(matched).toHaveLength(13);
		expect(priced).toHaveLength(14);
		expect(OSM_COVERAGE_STATS.matchedOsmCount).toBe(13);
		expect(OSM_COVERAGE_STATS.pricedCount).toBe(14);

		const machineCafe = VERIFIED_CAFE_COMPETITORS.find((item) =>
			item.name.includes("Machine Café"),
		);
		expect(machineCafe?.priceMinVnd).toBeNull();
		expect(machineCafe?.pricePublicNote.vi).toContain("Chưa có giá công khai");

		for (const item of VERIFIED_CAFE_COMPETITORS) {
			expect(item.sources.length).toBeGreaterThan(0);
			for (const source of item.sources) {
				expect(source.url).toMatch(/^https?:\/\//);
			}
		}
	});

	test("preserves exact price segment medians from secondary verification", () => {
		const study = PRICE_SEGMENT_SUMMARY.find((r) => r.key === "study_local");
		const specialty = PRICE_SEGMENT_SUMMARY.find(
			(r) => r.key === "specialty_bakery",
		);
		const total = PRICE_SEGMENT_SUMMARY.find((r) => r.key === "all_public");
		expect(study?.medianMidVnd).toBe(31250);
		expect(specialty?.medianMidVnd).toBe(40000);
		expect(total?.count).toBe(14);
		expect(total?.medianMidVnd).toBe(42250);
	});

	test("contains 6 single-listing rental premises with IDs, URLs, flood warnings and 5 checklist items", () => {
		expect(VERIFIED_RENTAL_PREMISES).toHaveLength(6);
		expect(VERIFIED_RENTAL_PREMISES.map((p) => p.code)).toEqual([
			"MB-01",
			"MB-02",
			"MB-03",
			"MB-04",
			"MB-05",
			"MB-06",
		]);
		for (const premise of VERIFIED_RENTAL_PREMISES) {
			expect(premise.listingId.length).toBeGreaterThan(0);
			expect(premise.url).toMatch(/^https:\/\//);
			expect(premise.rentMillionVndPerMonth).toBeGreaterThan(0);
		}
		expect(RENT_SEGMENT_BENCHMARKS).toHaveLength(3);
		expect(FLOOD_RISK_NOTES.events[0].period).toBe("10/2025");
		expect(FLOOD_RISK_NOTES.events[0].peakMeters).toBe(5.05);
		expect(LANDLORD_CHECKLIST).toHaveLength(5);
	});

	test("contains 10 P2 remote ground-truth samples and OSM defect lists for S0–S3", () => {
		expect(REMOTE_GROUND_TRUTH_SAMPLES).toHaveLength(10);
		const groupA = REMOTE_GROUND_TRUTH_SAMPLES.filter((r) => r.group === "A");
		const groupB = REMOTE_GROUND_TRUTH_SAMPLES.filter((r) => r.group === "B");
		expect(groupA).toHaveLength(5);
		expect(groupB).toHaveLength(5);
		expect(groupA.filter((r) => r.verdict === "Mâu thuẫn")).toHaveLength(4);
		expect(groupB.filter((r) => r.verdict === "Khớp")).toHaveLength(4);

		expect(VERIFIED_OSM_MISLABELED_CAFE_IDS).toHaveLength(6);
		expect(VERIFIED_OSM_MISSING_CAFES).toHaveLength(3);
		expect(SECONDARY_RESEARCH_DISCLOSURE.layers).toHaveLength(4);
	});
});

describe("CaseStudyEvidenceSection rendering (VI & EN, collapsed <details>)", () => {
	test("renders compare variant with 3 candidates, 15 competitors, 10 P2 checks and P1-02 disclosure", () => {
		const htmlVi = renderToStaticMarkup(
			createElement(CaseStudyEvidenceSection, {
				variant: "compare",
				locale: "vi",
			}),
		);
		expect(htmlVi).toContain("<details>");
		expect(htmlVi).toContain('data-testid="case-study-evidence-compare"');
		expect(htmlVi).toContain('data-testid="p1-02-disclosure"');
		expect(htmlVi).toContain("Mọt");
		expect(htmlVi).toContain("Highlands Coffee");
		expect(htmlVi).toContain("Lam Cafè");
		expect(htmlVi).toContain("TTTM Quảng Điền");
		expect(htmlVi).toContain("P1-02");

		const htmlEn = renderToStaticMarkup(
			createElement(CaseStudyEvidenceSection, {
				variant: "compare",
				locale: "en",
			}),
		);
		expect(htmlEn).toContain("Secondary research paired with a fieldwork plan");
		expect(htmlEn).toContain("15 Verified Café Competitors");
	});

	test("renders customers variant with price medians and P1-02 disclosure", () => {
		const htmlVi = renderToStaticMarkup(
			createElement(CaseStudyEvidenceSection, {
				variant: "customers",
				locale: "vi",
			}),
		);
		expect(htmlVi).toContain('data-testid="case-study-evidence-customers"');
		expect(htmlVi).toContain("31.250");
		expect(htmlVi).toContain("40.000");
		expect(htmlVi).toContain("chưa có khảo sát sơ cấp thực tế");

		const htmlEn = renderToStaticMarkup(
			createElement(CaseStudyEvidenceSection, {
				variant: "customers",
				locale: "en",
			}),
		);
		expect(htmlEn).toContain("31,250");
		expect(htmlEn).toContain("40,000");
	});

	test("renders fieldwork variant with 6 rental listings, Oct 2025 flood peak and 5 checklist items", () => {
		const htmlVi = renderToStaticMarkup(
			createElement(CaseStudyEvidenceSection, {
				variant: "fieldwork",
				locale: "vi",
			}),
		);
		expect(htmlVi).toContain('data-testid="case-study-evidence-fieldwork"');
		expect(htmlVi).toContain("MB-01");
		expect(htmlVi).toContain("MB-06");
		expect(htmlVi).toContain("1241360");
		expect(htmlVi).toContain("5,05");
		expect(htmlVi).toContain("10/2025");
		expect(htmlVi).toContain("Checklist 5 câu hỏi");

		const htmlEn = renderToStaticMarkup(
			createElement(CaseStudyEvidenceSection, {
				variant: "fieldwork",
				locale: "en",
			}),
		);
		expect(htmlEn).toContain("5-Question Landlord Confirmation Checklist");
		expect(htmlEn).toContain("5.05");
	});
});
