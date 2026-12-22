import { describe, expect, it } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { EvidenceDrawer } from "../../src/features/hue/research-flow/EvidenceDrawer";
import {
	buildExecutiveSummary,
	buildSixQuestions,
	ExecutiveSummaryCard,
} from "../../src/features/hue/research-flow/ExecutiveSummaryCard";
import {
	buildEvidenceScopeKey,
	buildEvidenceSummary,
	type EvidenceScope,
	getSiteEvidence,
} from "../../src/features/hue/research-flow/evidence";

const BASE_SCOPE: EvidenceScope = {
	industry: "cafe",
	radiusKm: 0.5,
	wardCodes: ["19789"],
	datasetVersion: "60f0fde",
	formulaVersion: "hue-site-score.v2",
};

function rowByCode(
	summary: ReturnType<typeof buildEvidenceSummary>,
	siteId: string,
	code: string,
) {
	const site = getSiteEvidence(summary, siteId);
	if (!site) throw new Error(`Missing site evidence for ${siteId}`);
	const row = site.rows.find((item) => item.code === code);
	if (!row) throw new Error(`Missing evidence row ${code} for ${siteId}`);
	return row;
}

describe("Phase A2 — Four-pillar evidence model", () => {
	it("D11: show the latest measured window and rate, not orders or an average", () => {
		const report = buildEvidenceSummary({
			locale: "vi",
			scope: BASE_SCOPE,
			sites: [
				{
					siteId: "A",
					slotLabel: "A",
					name: "A",
					siteOperations: {
						trafficCount: 90,
						trafficDurationMinutes: 15,
						trafficObservedDate: "2026-12-22",
						trafficWindow: "18:00–18:15",
						trafficSessions: 2,
						trafficPerHour: 360,
					},
				},
			],
		});
		const row = rowByCode(report, "A", "op_traffic");
		expect(row.value).toBe(90);
		expect(row.label).toContain("18:00–18:15");
		expect(row.unit).toContain("360 lượt/giờ");
		expect(row.sampleSize).toBe(2);
		expect(row.sourceDate).toBe("2026-12-22");
	});
	it("separates PR #46 sample pair counts (4/152, 8/377, 1/41) and keeps sample businesses unverified", () => {
		const summary = buildEvidenceSummary({
			locale: "vi",
			scope: BASE_SCOPE,
			sites: [
				{
					siteId: "osm-chan-cau",
					slotLabel: "A",
					name: "Cà phê Chân Cầu",
					territory: {
						wardCode: "19789",
						wardName: "Phường Thuận Hóa",
						profilePopulation: 98923,
						estimatedRadiusPopulation: 10200,
						layersLoaded: {
							wards: true,
							roads: true,
							pois: true,
							companies: true,
						},
						datasetDate: "2026-12-03",
					},
					competitorPrice: {
						customersFourGroupPoiCount: 4,
						compareAllGroupPoiCount: 8,
						sameIndustryCount: 1,
						thinSample: true,
						sampleBusinessesCount: 968,
						reviewBusinessesCount: 2,
						verifiedLegalCount: 0,
						osmSnapshotDate: "2026-12-03",
						overtureSnapshotDate: "2026-12-03",
					},
					siteOperations: {
						scoreRaw: 70.1,
						matrixWins: 14,
						matrixValidConfigs: 20,
						matrixTies: 2,
					},
				},
				{
					siteId: "osm-mot",
					slotLabel: "B",
					name: "Mọt",
					territory: {
						wardCode: "19789",
						wardName: "Phường Thuận Hóa",
						profilePopulation: 98923,
						estimatedRadiusPopulation: 11400,
						layersLoaded: {
							wards: true,
							roads: true,
							pois: true,
							companies: true,
						},
						datasetDate: "2026-12-03",
					},
					competitorPrice: {
						customersFourGroupPoiCount: 152,
						compareAllGroupPoiCount: 377,
						sameIndustryCount: 41,
						thinSample: false,
						sampleBusinessesCount: 968,
						reviewBusinessesCount: 2,
						verifiedLegalCount: 0,
						osmSnapshotDate: "2026-12-03",
						overtureSnapshotDate: "2026-12-03",
					},
					siteOperations: {
						scoreRaw: 59.9,
						matrixWins: 4,
						matrixValidConfigs: 20,
						matrixTies: 2,
					},
				},
			],
		});

		expect(
			rowByCode(summary, "osm-chan-cau", "poi_customers_4group").value,
		).toBe(4);
		expect(rowByCode(summary, "osm-mot", "poi_customers_4group").value).toBe(
			152,
		);
		expect(rowByCode(summary, "osm-chan-cau", "poi_compare_all").value).toBe(8);
		expect(rowByCode(summary, "osm-mot", "poi_compare_all").value).toBe(377);
		expect(rowByCode(summary, "osm-chan-cau", "poi_same_industry").value).toBe(
			1,
		);
		expect(rowByCode(summary, "osm-chan-cau", "poi_same_industry").status).toBe(
			"thin_sample",
		);
		expect(rowByCode(summary, "osm-mot", "poi_same_industry").value).toBe(41);

		const biz = rowByCode(summary, "osm-chan-cau", "businesses_sample");
		expect(biz.value).toBe(968);
		expect(biz.caveat).toContain("chưa xác minh pháp nhân");

		expect(
			rowByCode(summary, "osm-chan-cau", "businesses_verified_legal").value,
		).toBe(0);
		expect(
			rowByCode(summary, "osm-chan-cau", "businesses_verified_legal").status,
		).toBe("zero_recorded");

		const stability = rowByCode(summary, "osm-chan-cau", "op_matrix_stability");
		expect(stability.value).toBe(
			"A dẫn đầu ở 14/20 cấu hình hợp lệ, 2 cấu hình hòa",
		);
		expect(stability.caveat).toContain("không phải xác suất thành công");
	});

	it("separates arrangement dossier (1,432,986) from yearbook (1,190,336) with 242,650 diff note", () => {
		const summary = buildEvidenceSummary({
			locale: "vi",
			scope: BASE_SCOPE,
			sites: [{ siteId: "s1", name: "Test pin" }],
		});
		const arr = rowByCode(summary, "s1", "pop_arrangement_2025");
		const yb = rowByCode(summary, "s1", "pop_yearbook_2025");
		expect(arr.value).toBe(1432986);
		expect(arr.sourceDate).toBe("2025");
		expect(arr.evidenceKind).toBe("published");
		expect(yb.value).toBe(1190336);
		expect(yb.caveat).toContain("242.650");
	});

	it("distinguishes zero_recorded, missing_layer, not_collected, and scenario", () => {
		const summary = buildEvidenceSummary({
			locale: "vi",
			scope: BASE_SCOPE,
			sites: [
				{
					siteId: "zero-site",
					name: "Zero recorded",
					territory: { layersLoaded: { pois: true, roads: true } },
					competitorPrice: {
						sameIndustryCount: 0,
						assumedPriceVnd: 35000,
					},
					siteOperations: {
						scoreRaw: 62,
						rentVndMonth: 18000000,
						rentObserved: false,
					},
				},
				{
					siteId: "missing-site",
					name: "Layer missing",
					territory: { layersLoaded: { pois: false, roads: false } },
					competitorPrice: { sameIndustryCount: 0 },
					siteOperations: { scoreRaw: null },
				},
			],
		});

		const zeroRow = rowByCode(summary, "zero-site", "poi_same_industry");
		expect(zeroRow.value).toBe(0);
		expect(zeroRow.status).toBe("zero_recorded");

		const assumedPrice = rowByCode(summary, "zero-site", "price_assumed");
		expect(assumedPrice.evidenceKind).toBe("assumed");
		expect(assumedPrice.status).toBe("scenario");

		const obsPrice = rowByCode(summary, "zero-site", "price_observed");
		expect(obsPrice.value).toBeNull();
		expect(obsPrice.status).toBe("not_collected");

		const scenarioRent = rowByCode(summary, "zero-site", "op_rent");
		expect(scenarioRent.status).toBe("scenario");
		expect(scenarioRent.evidenceKind).toBe("assumed");

		const custRow = rowByCode(summary, "zero-site", "cust_purpose");
		expect(custRow.value).toBeNull();
		expect(custRow.status).toBe("not_collected");

		const missingSite = getSiteEvidence(summary, "missing-site");
		expect(missingSite?.canDeclareLeader).toBe(false);
		const missingPoi = rowByCode(summary, "missing-site", "poi_same_industry");
		expect(missingPoi.value).toBeNull();
		expect(missingPoi.status).toBe("missing_layer");
	});

	it("never overwrites row.sourceDate with exportedAt", () => {
		const exportedAt = "2026-12-22T13:15:00+07:00";
		const summary = buildEvidenceSummary({
			locale: "vi",
			scope: BASE_SCOPE,
			exportedAt,
			sites: [
				{
					siteId: "date-check",
					name: "Date Check",
					customer: {
						observed: true,
						validResponses: 25,
						topPurpose: "Làm việc",
						observedDate: null,
					},
					competitorPrice: {
						sameIndustryCount: 3,
						osmSnapshotDate: "2026-12-03",
						observedPriceVnd: 32000,
						observedPriceDate: null,
					},
				},
			],
		});

		expect(summary.exportedAt).toBe(exportedAt);
		expect(
			rowByCode(summary, "date-check", "poi_same_industry").sourceDate,
		).toBe("2026-12-03");
		expect(
			rowByCode(summary, "date-check", "cust_purpose").sourceDate,
		).toBeNull();
		expect(
			rowByCode(summary, "date-check", "price_observed").sourceDate,
		).toBeNull();
		for (const row of getSiteEvidence(summary, "date-check")?.rows ?? []) {
			expect(row.sourceDate).not.toBe(exportedAt);
		}
	});

	it("keeps evidence bound to stable siteId when A/B swap and drops stale scope observations", () => {
		const activeKey = buildEvidenceScopeKey(BASE_SCOPE);
		const oldKey = buildEvidenceScopeKey({ ...BASE_SCOPE, radiusKm: 1 });

		const swapped = buildEvidenceSummary({
			locale: "vi",
			scope: BASE_SCOPE,
			sites: [
				{
					siteId: "osm-mot",
					slotLabel: "A",
					name: "Mọt",
					scopeKey: activeKey,
					competitorPrice: { sameIndustryCount: 41 },
					customer: {
						observed: true,
						validResponses: 30,
						topPurpose: "Gặp bạn bè",
						observedDate: "2026-12-20",
					},
				},
				{
					siteId: "osm-chan-cau",
					slotLabel: "B",
					name: "Cà phê Chân Cầu",
					scopeKey: oldKey,
					competitorPrice: { sameIndustryCount: 1 },
					customer: {
						observed: true,
						validResponses: 12,
						topPurpose: "Mua mang đi",
						observedDate: "2026-12-19",
					},
					siteOperations: {
						scoreRaw: 70.1,
						rentVndMonth: 15000000,
						rentObserved: true,
					},
				},
			],
		});

		expect(rowByCode(swapped, "osm-mot", "poi_same_industry").value).toBe(41);
		expect(rowByCode(swapped, "osm-mot", "cust_purpose").value).toBe(
			"Gặp bạn bè",
		);
		expect(rowByCode(swapped, "osm-chan-cau", "poi_same_industry").value).toBe(
			1,
		);
		expect(rowByCode(swapped, "osm-chan-cau", "cust_purpose").value).toBeNull();
		expect(rowByCode(swapped, "osm-chan-cau", "cust_purpose").status).toBe(
			"not_collected",
		);
		expect(rowByCode(swapped, "osm-chan-cau", "op_rent").value).toBeNull();
	});

	it("never emits fabricated confidence percentages", () => {
		const summary = buildEvidenceSummary({
			locale: "en",
			scope: BASE_SCOPE,
			sites: [
				{
					siteId: "s1",
					slotLabel: "A",
					name: "Sample Cafe",
					competitorPrice: {
						sameIndustryCount: 2,
						checkedCompetitorsCount: 2,
						competitorListTotal: 5,
					},
					siteOperations: {
						scoreRaw: 65,
						matrixWins: 12,
						matrixValidConfigs: 20,
						matrixTies: 1,
					},
				},
			],
		});

		const serialized = JSON.stringify(summary).toLowerCase();
		expect(serialized).not.toContain("confidencepercent");
		expect(serialized).not.toContain("reliabilityscore");
		expect(rowByCode(summary, "s1", "competitors_checked").value).toBe("2 / 5");
		expect(rowByCode(summary, "s1", "competitors_checked").caveat).toContain(
			"market-wide coverage %",
		);
	});

	it("renders EvidenceDrawer closed trigger and open four-pillar dialog in VI/EN", () => {
		const summary = buildEvidenceSummary({
			locale: "vi",
			scope: BASE_SCOPE,
			sites: [
				{
					siteId: "osm-chan-cau",
					slotLabel: "A",
					name: "Cà phê Chân Cầu",
					competitorPrice: { sameIndustryCount: 1, thinSample: true },
					siteOperations: { scoreRaw: 70.1 },
				},
			],
		});
		const site = getSiteEvidence(summary, "osm-chan-cau");

		const closedHtml = renderToStaticMarkup(
			createElement(EvidenceDrawer, { siteEvidence: site, locale: "vi" }),
		);
		expect(closedHtml).toContain("Xem căn cứ");
		expect(closedHtml).not.toContain('role="dialog"');

		const openHtml = renderToStaticMarkup(
			createElement(EvidenceDrawer, {
				siteEvidence: site,
				locale: "vi",
				defaultOpen: true,
			}),
		);
		expect(openHtml).toContain('role="dialog"');
		const ariaControls = openHtml.match(/aria-controls="([^"]+)"/)?.[1];
		const dialogId = openHtml.match(/id="([^"]+)"[^>]*role="dialog"/)?.[1];
		const ariaLabelledBy = openHtml.match(/aria-labelledby="([^"]+)"/)?.[1];
		expect(ariaControls).toBeTruthy();
		expect(dialogId).toBe(ariaControls);
		expect(dialogId).not.toBe(ariaLabelledBy);
		expect(openHtml).toContain("Địa bàn và dân số");
		expect(openHtml).toContain("Khách hàng");
		expect(openHtml).toContain("Đối thủ và giá");
		expect(openHtml).toContain("Mặt bằng và vận hành");
		expect(openHtml).toContain("Mẫu mỏng");
		expect(openHtml).toContain("Chưa khảo sát");
		expect(openHtml).toContain("Chưa có ngày cập nhật");
	});

	it("emits discovered-outside-map row, handles coverage denominator 0/null without %, and keeps retrievedAt separate", () => {
		const summary = buildEvidenceSummary({
			locale: "vi",
			scope: BASE_SCOPE,
			sites: [
				{
					siteId: "s-cov",
					slotLabel: "A",
					name: "Coverage Cafe",
					territory: {
						wardCode: "19789",
						wardName: "Phường Thuận Hóa",
						profilePopulation: 98923,
						profileAreaKm2: 12.5,
						estimatedRadiusPopulation: 10200,
					},
					competitorPrice: {
						sameIndustryCount: 3,
						checkedCompetitorsCount: 2,
						competitorListTotal: 0,
						discoveredOutsideMapCount: 2,
						osmSnapshotDate: null,
						osmRetrievedAt: "2026-12-20",
					},
					siteOperations: {
						scoreRaw: 68,
						matrixWins: 14,
						matrixValidConfigs: 20,
						matrixTies: 1,
					},
				},
			],
		});

		const sameInd = rowByCode(summary, "s-cov", "poi_same_industry");
		expect(sameInd.sourceDate).toBeNull();
		expect(sameInd.retrievedAt).toBe("2026-12-20");
		expect(sameInd.spatialScope).toContain("500");

		const checked = rowByCode(summary, "s-cov", "competitors_checked");
		expect(checked.coverage).toEqual({
			numerator: 2,
			denominator: 0,
			unit: "quán",
		});

		const outside = rowByCode(
			summary,
			"s-cov",
			"competitors_discovered_outside_map",
		);
		expect(outside.value).toBe(2);
		expect(outside.coverage).toEqual({
			numerator: 2,
			denominator: null,
			unit: "quán",
		});

		const radiusPop = rowByCode(summary, "s-cov", "pop_radius_estimated");
		expect(radiusPop.formula).toBeTruthy();
		expect(radiusPop.inputs?.length).toBeGreaterThanOrEqual(2);

		const html = renderToStaticMarkup(
			createElement(EvidenceDrawer, {
				siteEvidence: getSiteEvidence(summary, "s-cov"),
				locale: "vi",
				open: true,
				focusCode: "competitors_discovered_outside_map",
			}),
		);
		expect(html).toContain('role="dialog"');
		expect(html).toContain('data-evidence-focused="true"');
		expect(html).toContain("Chưa có ngày cập nhật");
		expect(html).toContain("Truy xuất: 2026-12-20");
		expect(html).toContain("2/0 quán");
		expect(html).not.toContain("NaN%");
		expect(html).not.toContain("Infinity%");
	});

	it("renders controlled EvidenceDrawer in EN with No update date copy", () => {
		const summary = buildEvidenceSummary({
			locale: "en",
			scope: BASE_SCOPE,
			sites: [
				{
					siteId: "s-en",
					name: "EN Pin",
					competitorPrice: { sameIndustryCount: 1, osmSnapshotDate: null },
				},
			],
		});
		const html = renderToStaticMarkup(
			createElement(EvidenceDrawer, {
				siteEvidence: getSiteEvidence(summary, "s-en"),
				locale: "en",
				open: true,
				focusGroup: "competitor_price",
			}),
		);
		expect(html).toContain("No update date");
		expect(html).toContain('data-group-focused="true"');
	});

	it("builds deterministic 6 shared questions and 30-second summary in VI/EN without declaring rent-ready from GIS", () => {
		const evSummary = buildEvidenceSummary({
			locale: "vi",
			scope: BASE_SCOPE,
			exportedAt: "2026-12-22T17:00:00Z",
			sites: [
				{
					siteId: "osm-chan-cau",
					slotLabel: "A",
					name: "Cà phê Chân Cầu",
					competitorPrice: {
						sameIndustryCount: 1,
						thinSample: true,
						checkedCompetitorsCount: 1,
						competitorListTotal: 1,
						discoveredOutsideMapCount: 2,
						osmSnapshotDate: "2026-12-03",
					},
					siteOperations: {
						scoreRaw: 70.1,
						matrixWins: 14,
						matrixValidConfigs: 20,
						matrixTies: 2,
					},
				},
			],
		});
		const site = getSiteEvidence(evSummary, "osm-chan-cau");
		const viInput = {
			locale: "vi" as const,
			siteEvidence: site,
			observedPriceRangeVnd: { min: 25000, max: 35000, sampleSize: 4 },
			exportedAt: "2026-12-22T17:00:00Z",
		};
		const qs1 = buildSixQuestions(viInput);
		const qs2 = buildSixQuestions(viInput);
		expect(qs1).toEqual(qs2);
		expect(qs1.map((q) => q.number)).toEqual([1, 2, 3, 4, 5, 6]);
		expect(qs1[0].question).toBe("Khảo sát đâu trước và vì sao?");
		expect(qs1[3].answer).toContain("2 quán ngoài danh sách bản đồ");
		expect(qs1[5].triggers?.length).toBeGreaterThan(0);

		const exec = buildExecutiveSummary(viInput);
		expect(exec.canDeclareRentReady).toBe(false);
		expect(exec.dataDate).toBe("2026-12-03");
		expect(exec.exportedAt).toBe("2026-12-22T17:00:00Z");
		expect(exec.topReasons.length).toBe(2);

		const cardHtml = renderToStaticMarkup(
			createElement(ExecutiveSummaryCard, {
				...viInput,
				onInspectEvidence: () => {},
				onNavigateTab: () => {},
			}),
		);
		expect(cardHtml).toContain("Tóm tắt 30 giây");
		expect(cardHtml).toContain("Ngày dữ liệu");
		expect(cardHtml).toContain("Ngày xuất");
		expect(cardHtml).toContain("6 câu hỏi quyết định");
		expect(cardHtml).toContain('class="rf-exec-reason-btn"');

		const enQs = buildSixQuestions({ ...viInput, locale: "en" });
		expect(enQs).toHaveLength(6);
		expect(enQs[0].question).toBe("Where should we survey first and why?");
	});
});
