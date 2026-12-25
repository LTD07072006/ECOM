import { describe, expect, it } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
	buildPositioningScatterData,
	CompetitorPositioningChart,
	type CompetitorProfileRecord,
	type CustomerSurveyRecord,
	classifySampleTier,
	computeCustomerCrossTabs,
	computeNpsSummary,
	computeResponseRate,
	computeVanWestendorpPsm,
	computeWtpDemandCurve,
	DISPLAY_MIN_SAMPLE,
	FIELD_TARGET_SAMPLE,
	formatTradeoffChoiceLabel,
	getInterviewGuide,
	getTradeoffPreset,
	INTERVIEW_GUIDE_EN,
	INTERVIEW_GUIDE_VI,
	latestCompetitorProfiles,
	previewSurveysImport,
	SURVEY_STORAGE_VERSION,
	selectObservationMetrics,
	snapshotEvidence,
	summarizeCompetitorMatrix,
	summarizeThemeTags,
	validateAndClassifyBatch,
	validateObservation,
	VanWestendorpChart,
	WtpDemandCurveChart,
} from "../../src/features/hue/research-flow";

function makeCustomer(
	overrides: Partial<CustomerSurveyRecord> = {},
): CustomerSurveyRecord {
	return {
		kind: "customer",
		id: "c-1",
		researchId: "r-hue",
		siteId: "s-1",
		observedAt: "2026-10-15",
		sourceType: "field",
		consentSaved: true,
		purpose: "Work",
		weeklyFrequency: 3,
		recentSpendVnd: 32_000,
		channel: "in_store",
		tradeoffChoice: "near_35k",
		validCount: 1,
		askedCount: 1,
		samplingMethod: "intercept",
		...overrides,
	};
}

function makeCompetitor(
	overrides: Partial<CompetitorProfileRecord> = {},
): CompetitorProfileRecord {
	return {
		kind: "competitor_profile",
		id: "comp-1",
		researchId: "r-hue",
		siteId: "s-1",
		observedAt: "2026-10-15",
		sourceType: "field",
		consentSaved: true,
		shopName: "Cafe Song Huong",
		matchedPoiId: "poi-101",
		operatingStatus: "open",
		priceTier: "mid",
		typicalPriceVnd: 35_000,
		seatingCapacity: 40,
		peakOccupancyPct: 80,
		ratingScore: 4.5,
		reviewCount: 120,
		ratingPlatform: "google_maps",
		distanceM: 250,
		...overrides,
	};
}

describe("P1 surveys extensions & backward compatibility", () => {
	it("keeps storage version 1 and 4-question guides", () => {
		expect(SURVEY_STORAGE_VERSION).toBe(1);
		expect(INTERVIEW_GUIDE_VI.questions).toHaveLength(4);
		expect(INTERVIEW_GUIDE_EN.questions).toHaveLength(4);
	});

	it("substitutes Q4 text by industry while keeping 4 questions", () => {
		const cafe = getInterviewGuide("vi", "cafe");
		expect(cafe.questions[3]?.question).toContain("35.000đ");
		expect(cafe.questions[3]?.question).toContain("25.000đ");

		const restaurant = getInterviewGuide("vi", "restaurant");
		expect(restaurant.questions).toHaveLength(4);
		expect(restaurant.questions[3]?.question).toContain("90.000đ");
		expect(restaurant.questions[3]?.question).toContain("65.000đ");

		const hotel = getInterviewGuide("en", "hotel");
		expect(hotel.questions[3]?.question).toContain("900,000 VND");

		const school = getInterviewGuide("vi", "school");
		expect(school.questions[3]?.question).toContain("300.000đ");

		const tourism = getInterviewGuide("en", "tourism");
		expect(tourism.questions[3]?.question).toContain("150,000 VND");
	});

	it("validates P1 optional fields on CustomerSurveyRecord", () => {
		const valid = makeCustomer({
			customerSegment: "office_worker",
			themeTags: ["fast wifi", "quiet"],
			incumbentNps: 8,
			psmTooCheapVnd: 15_000,
			psmBargainVnd: 25_000,
			psmExpensiveVnd: 40_000,
			psmTooExpensiveVnd: 55_000,
		});
		expect(validateObservation(valid).valid).toBe(true);

		expect(
			validateObservation(makeCustomer({ customerSegment: "alien" as never }))
				.valid,
		).toBe(false);
		expect(validateObservation(makeCustomer({ themeTags: [""] })).valid).toBe(
			false,
		);
		expect(
			validateObservation(makeCustomer({ themeTags: ["a".repeat(61)] })).valid,
		).toBe(false);
		expect(validateObservation(makeCustomer({ incumbentNps: 11 })).valid).toBe(
			false,
		);
		expect(validateObservation(makeCustomer({ incumbentNps: 7.5 })).valid).toBe(
			false,
		);
		expect(
			validateObservation(
				makeCustomer({
					psmTooCheapVnd: 30_000,
					psmBargainVnd: 20_000,
					psmExpensiveVnd: 40_000,
					psmTooExpensiveVnd: 50_000,
				}),
			).valid,
		).toBe(false);
		expect(
			validateObservation(
				makeCustomer({
					psmTooCheapVnd: 0,
					psmBargainVnd: 0,
					psmExpensiveVnd: 0,
					psmTooExpensiveVnd: 0,
				}),
			).valid,
		).toBe(false);
	});

	it("preserves legacy customer records as duplicates on import", () => {
		const legacy = makeCustomer();
		const payload = JSON.stringify({
			version: SURVEY_STORAGE_VERSION,
			records: [legacy],
		});
		const preview = previewSurveysImport(payload, [legacy]);
		expect(preview.ok).toBe(true);
		expect(preview.duplicates).toHaveLength(1);
		expect(preview.conflicts).toHaveLength(0);
	});

	it("validates and normalizes CompetitorProfileRecord", () => {
		expect(validateObservation(makeCompetitor()).valid).toBe(true);
		expect(
			validateObservation(
				makeCompetitor({
					operatingStatus: "permanently_closed",
					typicalPriceVnd: 0,
				}),
			).valid,
		).toBe(true);
		expect(
			validateObservation(
				makeCompetitor({
					operatingStatus: "open",
					typicalPriceVnd: 0,
				}),
			).valid,
		).toBe(false);
		expect(
			validateObservation(
				makeCompetitor({
					ratingPlatform: "google_maps",
					ratingScore: 5.5,
				}),
			).valid,
		).toBe(false);
		expect(
			validateObservation(
				makeCompetitor({
					ratingPlatform: "booking",
					ratingScore: 8.6,
				}),
			).valid,
		).toBe(true);
		expect(
			validateObservation(makeCompetitor({ peakOccupancyPct: 120 })).valid,
		).toBe(false);

		const batch = validateAndClassifyBatch([makeCompetitor()]);
		expect(batch.valid).toHaveLength(1);
		expect(batch.rejected).toHaveLength(0);
	});
});

describe("P1 customer-analytics", () => {
	it("classifies sample tiers and formats industry tradeoff presets", () => {
		expect(DISPLAY_MIN_SAMPLE).toBe(5);
		expect(FIELD_TARGET_SAMPLE).toBe(30);
		expect(classifySampleTier(0)).toBe("empty");
		expect(classifySampleTier(3)).toBe("insufficient");
		expect(classifySampleTier(5)).toBe("exploratory");
		expect(classifySampleTier(30)).toBe("field_target");

		expect(getTradeoffPreset("restaurant").nearPriceVnd).toBe(90_000);
		expect(getTradeoffPreset("hotel").walkPriceVnd).toBe(650_000);
		expect(formatTradeoffChoiceLabel("near_35k", "vi", "cafe")).toContain(
			"35k",
		);
		expect(formatTradeoffChoiceLabel("walk_25k", "en", "tourism")).toContain(
			"100k",
		);
	});

	it("computes response rate separating group_summary", () => {
		const res = computeResponseRate([
			makeCustomer({ id: "c1", validCount: 4, askedCount: 6 }),
			makeCustomer({
				id: "c2",
				sourceType: "remote_interview",
				validCount: 2,
				askedCount: 4,
			}),
			makeCustomer({
				id: "g1",
				sourceType: "group_summary",
				validCount: 20,
				askedCount: 20,
			}),
		]);
		expect(res.totalAsked).toBe(10);
		expect(res.totalValid).toBe(6);
		expect(res.refusalCount).toBe(4);
		expect(res.responseRatePct).toBeCloseTo(60, 5);
		expect(res.bySourceType).toHaveLength(3);
	});

	it("gates cross tabs, WTP demand curve, PSM, and NPS behind minSample", () => {
		const thin = [
			makeCustomer({
				id: "c1",
				willingnessToPayVnd: 35_000,
				incumbentNps: 8,
				psmTooCheapVnd: 15_000,
				psmBargainVnd: 25_000,
				psmExpensiveVnd: 40_000,
				psmTooExpensiveVnd: 55_000,
			}),
		];
		expect(computeCustomerCrossTabs(thin, 5).status).toBe(
			"insufficient_sample",
		);
		expect(computeWtpDemandCurve(thin, 5).status).toBe("insufficient_sample");
		expect(computeVanWestendorpPsm(thin, 5).status).toBe("insufficient_sample");
		expect(computeNpsSummary(thin, 5).status).toBe("insufficient_sample");
	});

	it("computes cross tabs, WTP curve, Van Westendorp intersections, NPS, and tags", () => {
		const rows: CustomerSurveyRecord[] = [
			makeCustomer({
				id: "c1",
				purpose: "Work",
				dayType: "weekday",
				timeSlot: "morning",
				channel: "in_store",
				customerSegment: "office_worker",
				recentSpendVnd: 35_000,
				willingnessToPayVnd: 40_000,
				incumbentNps: 9,
				themeTags: ["Fast Wifi", "quiet"],
				psmTooCheapVnd: 15_000,
				psmBargainVnd: 25_000,
				psmExpensiveVnd: 40_000,
				psmTooExpensiveVnd: 55_000,
			}),
			makeCustomer({
				id: "c2",
				purpose: "Study",
				dayType: "weekday",
				timeSlot: "evening",
				channel: "in_store",
				customerSegment: "student",
				recentSpendVnd: 25_000,
				willingnessToPayVnd: 30_000,
				incumbentNps: 10,
				themeTags: ["fast wifi", "outlets"],
				psmTooCheapVnd: 12_000,
				psmBargainVnd: 20_000,
				psmExpensiveVnd: 35_000,
				psmTooExpensiveVnd: 48_000,
			}),
			makeCustomer({
				id: "c3",
				purpose: "Work",
				dayType: "weekend",
				timeSlot: "morning",
				channel: "app",
				customerSegment: "office_worker",
				recentSpendVnd: 40_000,
				willingnessToPayVnd: 45_000,
				incumbentNps: 7,
				themeTags: ["Quiet"],
				psmTooCheapVnd: 18_000,
				psmBargainVnd: 28_000,
				psmExpensiveVnd: 45_000,
				psmTooExpensiveVnd: 60_000,
			}),
			makeCustomer({
				id: "c4",
				purpose: "Tourism",
				dayType: "weekend",
				timeSlot: "midday",
				channel: "in_store",
				customerSegment: "domestic_tourist",
				recentSpendVnd: 50_000,
				willingnessToPayVnd: 55_000,
				incumbentNps: 5,
				themeTags: ["view"],
				psmTooCheapVnd: 20_000,
				psmBargainVnd: 30_000,
				psmExpensiveVnd: 50_000,
				psmTooExpensiveVnd: 65_000,
			}),
			makeCustomer({
				id: "c5",
				purpose: "Study",
				dayType: "weekday",
				timeSlot: "midday",
				channel: "app",
				customerSegment: "student",
				recentSpendVnd: 28_000,
				willingnessToPayVnd: 30_000,
				incumbentNps: 6,
				themeTags: ["outlets"],
				psmTooCheapVnd: 14_000,
				psmBargainVnd: 22_000,
				psmExpensiveVnd: 36_000,
				psmTooExpensiveVnd: 50_000,
			}),
		];

		const tabs = computeCustomerCrossTabs(rows, 5);
		expect(tabs.status).toBe("ready");
		expect(tabs.byPurpose?.[0]?.count).toBe(2);
		expect(tabs.bySegment?.find((s) => s.key === "student")?.count).toBe(2);

		const wtp = computeWtpDemandCurve(rows, 5);
		expect(wtp.status).toBe("ready");
		expect(wtp.medianWtpVnd).toBe(40_000);
		expect(wtp.peakRevenuePoint?.priceVnd).toBe(30_000);
		expect(wtp.peakRevenuePoint?.revenueIndex).toBe(30_000);

		const psm = computeVanWestendorpPsm(rows, 5);
		expect(psm.status).toBe("ready");
		expect(psm.exploratoryWarning).toBe(true);
		expect(psm.pmcVnd).not.toBeNull();
		expect(psm.pmeVnd).not.toBeNull();
		expect(psm.idpVnd).not.toBeNull();
		expect(psm.oppVnd).not.toBeNull();
		if (psm.pmcVnd == null || psm.oppVnd == null || psm.pmeVnd == null) {
			throw new Error("expected non-null PSM bounds");
		}
		expect(psm.pmcVnd).toBeLessThanOrEqual(psm.oppVnd);
		expect(psm.oppVnd).toBeLessThanOrEqual(psm.pmeVnd);
		expect(psm.acceptableRangeVnd).toEqual([psm.pmcVnd, psm.pmeVnd]);

		const nps = computeNpsSummary(rows, 5);
		expect(nps.status).toBe("ready");
		expect(nps.promoters).toBe(2);
		expect(nps.passives).toBe(1);
		expect(nps.detractors).toBe(2);
		expect(nps.npsScore).toBe(0);
		expect(nps.meanScore).toBeCloseTo(7.4, 5);

		const tags = summarizeThemeTags(rows);
		expect(tags[0]?.normalizedKey).toBe("fast wifi");
		expect(tags[0]?.count).toBe(2);
	});
});

describe("P1 competitor-matrix", () => {
	it("deduplicates by POI ID / shop name and computes matrix summary", () => {
		const profiles = [
			makeCompetitor({
				id: "comp-old",
				observedAt: "2026-10-01",
				typicalPriceVnd: 30_000,
			}),
			makeCompetitor({
				id: "comp-new",
				observedAt: "2026-10-15",
				typicalPriceVnd: 38_000,
				distanceM: null,
			}),
			makeCompetitor({
				id: "comp-2",
				shopName: "Tra Sua Hue",
				matchedPoiId: null,
				priceTier: "budget",
				typicalPriceVnd: 22_000,
				seatingCapacity: 20,
				peakOccupancyPct: 60,
				ratingScore: 4.1,
				distanceM: 120,
			}),
			makeCompetitor({
				id: "comp-3",
				shopName: "Closed Shop",
				matchedPoiId: "poi-999",
				operatingStatus: "permanently_closed",
				priceTier: "mid",
				typicalPriceVnd: 0,
				ratingScore: null,
			}),
		];

		const latest = latestCompetitorProfiles(profiles);
		expect(latest).toHaveLength(3);

		const summary = summarizeCompetitorMatrix(
			profiles,
			[],
			{ "poi-101": { lat: 16.4637, lng: 107.5909 } },
			{ lat: 16.4637, lng: 107.5909 },
		);
		expect(summary.totalUniqueCompetitors).toBe(3);
		expect(summary.openCount).toBe(2);
		expect(summary.permanentlyClosedCount).toBe(1);
		expect(summary.medianPriceVnd).toBe(30_000);
		expect(summary.totalSeatingCapacity).toBe(60);
		expect(summary.avgPeakOccupancyPct).toBeCloseTo(70, 5);
		expect(summary.tierGaps).toEqual(["specialty", "premium"]);

		const scatter = buildPositioningScatterData(profiles, {
			xAxis: "ratingScore",
			targetPriceVnd: 35_000,
		});
		expect(scatter.points).toHaveLength(2);
		expect(scatter.excludedCount).toBe(1);
		expect(scatter.targetPriceVnd).toBe(35_000);
	});
});

describe("P1 evidence-selector & decision-log integration", () => {
	it("emits conflict for permanently closed map-matched competitor and excludes notes from snapshotEvidence", () => {
		const comp = makeCompetitor({
			id: "comp-closed",
			operatingStatus: "permanently_closed",
			typicalPriceVnd: 0,
			uspNote: "secret-usp-text",
			weaknessNote: "secret-weakness-text",
		});
		const metrics1 = selectObservationMetrics([comp], { minSample: 5 });
		expect(metrics1.competitorProfileRows).toHaveLength(1);
		expect(metrics1.sourceQuality).toBe("field");
		expect(metrics1.latestObservedAt).toBe("2026-10-15");
		expect(
			metrics1.reconciliationObservations.some(
				(r) => r.status === "conflict" && r.closedShop === true,
			),
		).toBe(true);

		const snap1 = snapshotEvidence(metrics1);
		const serialized = JSON.stringify(snap1);
		expect(serialized).not.toContain("secret-usp-text");
		expect(serialized).not.toContain("secret-weakness-text");

		const compDifferentNote = makeCompetitor({
			...comp,
			uspNote: "changed-usp-text",
			weaknessNote: "changed-weakness-text",
		});
		const snap2 = snapshotEvidence(
			selectObservationMetrics([compDifferentNote], { minSample: 5 }),
		);
		expect(snap2.fingerprint).toBe(snap1.fingerprint);

		const compDifferentPrice = makeCompetitor({
			...comp,
			operatingStatus: "open",
			typicalPriceVnd: 45_000,
		});
		const snap3 = snapshotEvidence(
			selectObservationMetrics([compDifferentPrice], { minSample: 5 }),
		);
		expect(snap3.fingerprint).not.toBe(snap1.fingerprint);
	});
});

describe("P1 ResearchCharts SSR rendering", () => {
	it("renders empty states and accessible SVGs cleanly", () => {
		const emptyWtp = computeWtpDemandCurve([], 5);
		expect(
			renderToStaticMarkup(
				createElement(WtpDemandCurveChart, { data: emptyWtp }),
			),
		).toContain("Chưa có dữ liệu");

		const emptyPsm = computeVanWestendorpPsm([], 5);
		expect(
			renderToStaticMarkup(
				createElement(VanWestendorpChart, { data: emptyPsm, locale: "en" }),
			),
		).toContain("No complete 4-price PSM");

		const rows = [30_000, 35_000, 40_000, 45_000, 50_000].map((v, i) =>
			makeCustomer({
				id: `c-${i}`,
				willingnessToPayVnd: v,
				psmTooCheapVnd: v - 15_000,
				psmBargainVnd: v - 8_000,
				psmExpensiveVnd: v + 5_000,
				psmTooExpensiveVnd: v + 15_000,
			}),
		);
		const wtpHtml = renderToStaticMarkup(
			createElement(WtpDemandCurveChart, {
				data: computeWtpDemandCurve(rows, 5),
			}),
		);
		expect(wtpHtml).toContain('role="img"');
		expect(wtpHtml).toContain("aria-label=");

		const psmHtml = renderToStaticMarkup(
			createElement(VanWestendorpChart, {
				data: computeVanWestendorpPsm(rows, 5),
			}),
		);
		expect(psmHtml).toContain('role="img"');
		expect(psmHtml).toContain("OPP");

		const scatterHtml = renderToStaticMarkup(
			createElement(CompetitorPositioningChart, {
				data: buildPositioningScatterData([makeCompetitor()], {
					xAxis: "distanceM",
					targetPriceVnd: 35_000,
				}),
			}),
		);
		expect(scatterHtml).toContain('role="img"');
		expect(scatterHtml).toContain("Mục tiêu:");
	});
});
