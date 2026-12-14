import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { demoCatalog } from "../../src/db/seed-data";
import { CustomerResearchStudio } from "../../src/features/customer-research/CustomerResearchStudio";
import {
	buildProvinceComparisonChartData,
	buildRadarChartData,
	buildTwoAxisScatterData,
} from "../../src/features/decision/decision-charts";
import {
	type CriterionDefinition,
	criteria,
	sectorScenarios,
} from "../../src/features/decision/model";
import { RetailScenario } from "../../src/features/decision/RetailScenario";
import { getProfile } from "../../src/features/geography/domain";
import { getRoadmapForTrack } from "../../src/features/guide/licensing-roadmap";
import { inquiryPrivacyContact } from "../../src/features/inquiries/privacy";
import {
	createPinnedCandidate,
	defaultPinnedLabel,
	displayCandidateLabel,
	isDefaultPinnedLabel,
} from "../../src/features/site-visit/site-visit-state";
import { createTranslator, formatNumber } from "../../src/lib/i18n";
import { unitLabel } from "../../src/lib/i18n/data-labels";

describe("FE-13 decision comparison chart localization", () => {
	const profiles = demoCatalog.geographies
		.filter((geo) => geo.level === "province")
		.slice(0, 3)
		.map((geo) => getProfile(demoCatalog, geo.id))
		.filter((item): item is NonNullable<typeof item> => item !== null);

	test("uses Vietnamese criterion labels and units across bar and scatter charts", () => {
		const tVi = createTranslator("vi");
		const formatters = {
			label: (criterion: CriterionDefinition) => tVi(criterion.labelKey),
			unit: (unit: string) => unitLabel("vi", unit),
		};

		const bars = buildProvinceComparisonChartData(
			profiles,
			criteria,
			[60, 40],
			formatters,
		);
		expect(bars.groups.map((g) => g.label)).toEqual([
			tVi("retail.criterionRetail"),
			tVi("retail.criterionLabour"),
		]);
		expect(bars.groups.map((g) => g.unit)).toEqual(["tỷ đồng", "nghìn người"]);

		const scatter = buildTwoAxisScatterData(profiles, criteria, formatters);
		expect(scatter?.xAxis.label).toBe(tVi("retail.criterionRetail"));
		expect(scatter?.xAxis.unit).toBe("tỷ đồng");
		expect(scatter?.yAxis.label).toBe(tVi("retail.criterionLabour"));
		expect(scatter?.yAxis.unit).toBe("nghìn người");
	});

	test("uses localized axis metadata on multi-criteria radar charts", () => {
		const tVi = createTranslator("vi");
		const radar = buildRadarChartData(
			profiles,
			sectorScenarios.manufacturing.criteria,
			{
				label: (criterion) => tVi(criterion.labelKey),
				unit: (unit) => unitLabel("vi", unit),
			},
		);
		expect(radar?.axes[0]?.label).toBe(tVi("retail.criterionGrdpPc"));
		expect(radar?.axes[1]?.unit).toBe("triệu USD");
	});
});

describe("FE-15 investor guide track-specific step content", () => {
	test("separates retail licensing/ENT step from industrial construction permit", () => {
		const retailSteps = getRoadmapForTrack("retail");
		const retailStep3 = retailSteps[2];
		expect(retailStep3?.id).toBe("construction-or-retail-license");
		expect(retailStep3?.title.vi).toBe(
			"Giấy phép kinh doanh & lập cơ sở bán lẻ (ENT)",
		);
		expect(retailStep3?.authority.vi).toBe("Sở Công Thương");
		expect(retailStep3?.legalBasis).toBe("Decree 09/2018/ND-CP (Retail)");
		expect(retailStep3?.notes.vi).not.toContain("nhà xưởng xây sẵn");
		expect(retailStep3?.documents.vi.join(" ")).not.toContain("nhà máy");

		for (const track of [
			"manufacturing_in_ip",
			"manufacturing_outside_ip",
			"logistics",
		] as const) {
			const steps = getRoadmapForTrack(track);
			const buildStep = steps.find(
				(step) => step.id === "construction-or-retail-license",
			);
			expect(buildStep?.title.vi).toBe("Giấy phép xây dựng");
			expect(buildStep?.title.en).toBe("Construction Permit");
			expect(buildStep?.legalBasis).toBe(
				"Law on Construction 2014 (amended 2020)",
			);
			expect(buildStep?.documents.vi.join(" ")).not.toContain("ENT");
		}
	});
});

describe("FE-14 site visit pinned candidate localization", () => {
	test("translates default pinned labels across locales while preserving real address names", () => {
		const viPin = createPinnedCandidate(105.85, 21.02, "vi");
		expect(viPin.label).toBe("Vị trí đã ghim");
		expect(isDefaultPinnedLabel(viPin.label)).toBe(true);
		expect(displayCandidateLabel(viPin.label, "en")).toBe("Pinned location");
		expect(displayCandidateLabel("Pinned location", "vi")).toBe(
			defaultPinnedLabel("vi"),
		);

		const realPlace = "Khu công nghiệp Hòa Lạc";
		expect(isDefaultPinnedLabel(realPlace)).toBe(false);
		expect(displayCandidateLabel(realPlace, "vi")).toBe(realPlace);
		expect(displayCandidateLabel(realPlace, "en")).toBe(realPlace);
	});
});

describe("FE-11 research number and 0-100 percentage formatting", () => {
	test("formats grouped counts and 1-decimal percentages without multiplying by 100", () => {
		expect(formatNumber("vi", 3115, { maximumFractionDigits: 0 })).toBe(
			"3.115",
		);
		expect(formatNumber("en", 3115, { maximumFractionDigits: 0 })).toBe(
			"3,115",
		);
		expect(
			`${formatNumber("vi", 35.2, {
				minimumFractionDigits: 1,
				maximumFractionDigits: 1,
			})}%`,
		).toBe("35,2%");
		expect(
			`${formatNumber("en", 35.2, {
				minimumFractionDigits: 1,
				maximumFractionDigits: 1,
			})}%`,
		).toBe("35.2%");
		expect(
			`${formatNumber("vi", 75, {
				minimumFractionDigits: 1,
				maximumFractionDigits: 1,
			})}%`,
		).toBe("75,0%");
		const studioSource = readFileSync(
			join(
				import.meta.dir,
				"../../src/features/customer-research/CustomerResearchStudio.tsx",
			),
			"utf8",
		);
		expect(studioSource).not.toContain(".toFixed(");
	});
});

describe("FE-16 privacy contact validation", () => {
	test("rejects missing, sample .test, and malformed emails while accepting verified addresses", () => {
		const prevController = process.env.INQUIRY_PRIVACY_CONTROLLER;
		const prevEmail = process.env.INQUIRY_PRIVACY_EMAIL;
		const pageSource = readFileSync(
			join(import.meta.dir, "../../src/app/privacy/inquiries/page.tsx"),
			"utf8",
		);
		expect(pageSource).toContain("hasPublishedContact");
		expect(pageSource).toContain("MISSING_CONTACT_OPTIONS_NOTE");
		try {
			delete process.env.INQUIRY_PRIVACY_CONTROLLER;
			delete process.env.INQUIRY_PRIVACY_EMAIL;
			expect(inquiryPrivacyContact()).toBeNull();

			process.env.INQUIRY_PRIVACY_CONTROLLER = "Vietnam Market Intelligence";
			process.env.INQUIRY_PRIVACY_EMAIL = "privacy@example.test";
			const sampleContact = inquiryPrivacyContact();
			expect(
				Boolean(
					sampleContact &&
						!/\.(test|example|invalid|localhost)$/i.test(sampleContact.email),
				),
			).toBe(false);

			process.env.INQUIRY_PRIVACY_EMAIL = "privacy@invest.gov.vn";
			const realContact = inquiryPrivacyContact();
			expect(
				Boolean(
					realContact &&
						!/\.(test|example|invalid|localhost)$/i.test(realContact.email),
				),
			).toBe(true);
		} finally {
			if (prevController === undefined)
				delete process.env.INQUIRY_PRIVACY_CONTROLLER;
			else process.env.INQUIRY_PRIVACY_CONTROLLER = prevController;
			if (prevEmail === undefined) delete process.env.INQUIRY_PRIVACY_EMAIL;
			else process.env.INQUIRY_PRIVACY_EMAIL = prevEmail;
		}
	});
});

describe("P2-02 & P2-03 hydration and Suspense guards", () => {
	const root = join(import.meta.dir, "../..");

	test("P2-03: CustomerResearchStudio locks filter controls in SSR HTML before hydration", () => {
		const html = renderToStaticMarkup(
			createElement(CustomerResearchStudio, {
				initialMode: "unavailable",
				initialRecords: [],
			}),
		);
		const filterMatch = html.match(
			/<section[^>]*aria-label="Filters"[^>]*>([\s\S]*?)<\/section>/,
		);
		expect(filterMatch).not.toBeNull();
		const filterSection = filterMatch?.[0] ?? "";
		expect(filterSection).toContain('aria-busy="true"');
		// All 6 filter controls (province, ward, customer type, sector, keyword, reset) start disabled
		expect(filterSection.match(/disabled=""/g)?.length).toBe(6);
	});

	test("P2-02: RetailScenario renders SSR cleanly and binds local loading fallback on every next/dynamic call", () => {
		const provinces = demoCatalog.geographies
			.filter((geo) => geo.level === "province")
			.map((geo) => getProfile(demoCatalog, geo.id))
			.filter((item): item is NonNullable<typeof item> => item !== null);
		const html = renderToStaticMarkup(
			createElement(RetailScenario, { provinces }),
		);
		expect(html).toContain("decision-flow");
		expect(html).toContain('aria-busy="true"');

		const source = readFileSync(
			join(root, "src/features/decision/RetailScenario.tsx"),
			"utf8",
		);
		const dynamicCalls = [...source.matchAll(/=\s*dynamic\(/g)];
		const loadingFallbacks = [
			...source.matchAll(/\{\s*loading:\s*DynamicSectionFallback\s*\}/g),
		];
		expect(dynamicCalls.length).toBe(11);
		expect(loadingFallbacks.length).toBe(dynamicCalls.length);
	});
});
