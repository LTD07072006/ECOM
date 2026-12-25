import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
	buildVerificationReconciliation,
	EVIDENCE_QUALITY_CONVENTION_NOTE,
	evaluateCandidate,
} from "../../src/features/hue/research-flow/evaluation";
import { VerificationPanel } from "../../src/features/hue/research-flow/VerificationPanel";

const base = {
	siteId: "site-hue-01",
	label: "A",
	gisScoreRaw: 82,
	priceVnd: 35_000,
	variableCostPerOrderVnd: 15_000,
	openDaysPerMonth: 30,
	rentConfirmedByUser: true,
	confirmedRentVndMonth: 30_000_000,
	surveyed: true,
};

describe("A5 candidate evaluation", () => {
	test("keeps raw GIS score and defers a 40 orders/day capacity", () => {
		const result = evaluateCandidate({ ...base, maxOrdersPerDay: 40 });
		expect(result).toMatchObject({
			feasibilityStatus: "deferred_capacity",
			gisScoreRaw: 82,
			contributionPerOrderVnd: 20_000,
			breakEvenOrdersPerDay: 50,
			shortfallOrdersPerDay: 10,
			statusLabel: "Tạm loại theo kịch bản công suất",
		});
		expect(result.missingItems).toContain("Thiếu 10 đơn/ngày so với hòa vốn");
	});
	test("passes capacity at 50 and 60 without inventing a ranking", () => {
		expect(
			evaluateCandidate({ ...base, maxOrdersPerDay: 50 }).feasibilityStatus,
		).toBe("shortlisted");
		expect(
			evaluateCandidate({ ...base, maxOrdersPerDay: 60 }).feasibilityStatus,
		).toBe("shortlisted");
	});
	test("is undetermined without capacity or user-confirmed rent", () => {
		expect(
			evaluateCandidate({ ...base, maxOrdersPerDay: null }).statusLabel,
		).toBe("Chưa đánh giá được");
		expect(
			evaluateCandidate({
				...base,
				maxOrdersPerDay: 60,
				rentConfirmedByUser: false,
				confirmedRentVndMonth: null,
			}).feasibilityStatus,
		).toBe("undetermined");
	});
	test("handles zero margin, missing data and warnings", () => {
		expect(
			evaluateCandidate({ ...base, priceVnd: 15_000, maxOrdersPerDay: 60 })
				.feasibilityStatus,
		).toBe("deferred_constraint");
		const thin = evaluateCandidate({
			...base,
			maxOrdersPerDay: 60,
			evidence: {
				thinSample: true,
				crossesHuongRiver: true,
				dataLocalOnly: true,
			},
		});
		expect(thin.warnings).toEqual([
			"Mẫu mỏng",
			"Cắt qua sông Hương",
			"Dữ liệu chỉ lưu trên máy người dùng",
		]);
	});
	test("joins by stable siteId, not A/B labels", () => {
		const result = evaluateCandidate({
			...base,
			siteId: "stable-b",
			label: "A",
			maxOrdersPerDay: 40,
		});
		expect(result.siteId).toBe("stable-b");
		expect(result.label).toBe("A");
	});
	test("does not convert a 15 minute footfall count into orders", () => {
		const result = evaluateCandidate({
			...base,
			maxOrdersPerDay: null,
			trafficPeoplePerWindow: 120,
			trafficDurationMinutes: 15,
		});
		expect(result.feasibilityStatus).toBe("undetermined");
		expect(result.breakEvenOrdersPerDay).toBe(50);
	});
	test("keeps two tied points independent and can defer both", () => {
		const first = evaluateCandidate({
			...base,
			siteId: "site-1",
			gisScoreRaw: 80,
			maxOrdersPerDay: 40,
		});
		const second = evaluateCandidate({
			...base,
			siteId: "site-2",
			gisScoreRaw: 80,
			maxOrdersPerDay: 40,
		});
		expect(first.feasibilityStatus).toBe("deferred_capacity");
		expect(second.feasibilityStatus).toBe("deferred_capacity");
		expect(first.siteId).not.toBe(second.siteId);
	});
	test("invalidates observations recorded for a different industry scope", () => {
		const result = evaluateCandidate({
			...base,
			maxOrdersPerDay: 60,
			activeScopeKey: "coffee:1",
			evidenceSite: { siteId: base.siteId, name: "A", scopeKey: "tea:1" },
		});
		expect(result.feasibilityStatus).toBe("unranked_missing_data");
		expect(result.missingItems).toContain(
			"Phiếu cũ không khớp ngành/phạm vi hiện tại",
		);
	});
});

describe("TC5 reconciliation, 4 verification types, evidence quality & 3-axis separation", () => {
	test("handles closed-shop conflict without mutating map source and lets newer observation supersede older", () => {
		const mapSource = "Đang hoạt động (OSM 2024)";
		const rows = buildVerificationReconciliation([
			{
				id: "obs-old",
				claim: "Hiện diện quán X",
				mapBasis: mapSource,
				fieldObservation: "Mở cửa bình thường",
				observedAt: "2026-01-10T09:00:00Z",
				status: "match",
			},
			{
				id: "obs-new",
				claim: "Hiện diện quán X",
				mapBasis: mapSource,
				fieldObservation: "Đã đóng cửa, trả mặt bằng",
				observedAt: "2026-03-15T10:00:00Z",
				status: "conflict",
				closedShop: true,
			},
		]);
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({
			id: "obs-new",
			mapBasis: "Đang hoạt động (OSM 2024)",
			status: "conflict",
		});
		expect(rows[0].nextAction).toContain("giữ nguyên nguồn bản đồ");
	});

	test("does not silently default missing openDaysPerMonth to 30", () => {
		const result = evaluateCandidate({
			...base,
			openDaysPerMonth: null,
			maxOrdersPerDay: 60,
		});
		expect(result.feasibilityStatus).toBe("undetermined");
		expect(result.breakEvenOrdersPerDay).toBeNull();
		expect(result.usedOpenDaysPerMonth).toBeNull();
	});

	test("separates fixed cost without double-counting rent", () => {
		const split = evaluateCandidate({
			...base,
			rentConfirmedByUser: true,
			confirmedRentVndMonth: 12_000_000,
			otherFixedCostVndMonth: 18_000_000,
			maxOrdersPerDay: 60,
		});
		expect(split.usedTotalFixedCostVndMonth).toBe(30_000_000);
		expect(split.breakEvenOrdersPerDay).toBe(50);

		const combined = evaluateCandidate({
			...base,
			fixedCostVnd: 30_000_000,
			fixedCostIncludesRent: true,
			confirmedRentVndMonth: 12_000_000,
			maxOrdersPerDay: 60,
		});
		expect(combined.usedTotalFixedCostVndMonth).toBe(30_000_000);
	});

	test("separates 3 axes for site A (surveys, unconfirmed rent) vs site B (rent quote, unchecked access)", () => {
		const siteA = evaluateCandidate({
			siteId: "site-a",
			label: "A",
			gisScoreRaw: 88,
			priceVnd: 35_000,
			variableCostPerOrderVnd: 15_000,
			openDaysPerMonth: 30,
			maxOrdersPerDay: 60,
			rentConfirmedByUser: false,
			confirmedRentVndMonth: null,
			surveyed: true,
			sourceQuality: "field",
			recencyDays: 5,
			sampleCount: 35,
			slotCoverageCount: 3,
			verificationChecks: {
				presence: "verified",
				price: "verified",
				rent: "not_checked",
				legal: "not_applicable",
			},
		});
		const siteB = evaluateCandidate({
			siteId: "site-b",
			label: "B",
			gisScoreRaw: 76,
			priceVnd: 35_000,
			variableCostPerOrderVnd: 15_000,
			openDaysPerMonth: 30,
			maxOrdersPerDay: 60,
			rentConfirmedByUser: true,
			confirmedRentVndMonth: 30_000_000,
			surveyed: false,
			sourceQuality: "remote",
			recencyDays: 10,
			sampleCount: 5,
			slotCoverageCount: 1,
			verificationChecks: {
				presence: "verified",
				price: "not_checked",
				rent: "verified",
				legal: "not_checked",
			},
		});

		expect(siteA.axes.gisScreening.scoreRaw).toBe(88);
		expect(siteA.feasibilityStatus).toBe("undetermined");
		expect(siteA.axes.feasibility.limitingReasons).toContain(
			"rent_unconfirmed",
		);
		expect(siteA.verificationChecks.rent).toBe("not_checked");
		expect(siteA.evidenceQuality.conventionNote).toBe(
			EVIDENCE_QUALITY_CONVENTION_NOTE,
		);
		expect(siteA.evidenceQuality.labelVi).not.toMatch(/\d+%/);
		expect(siteA.evidenceQuality.labelVi).not.toContain("p=");

		expect(siteB.axes.gisScreening.scoreRaw).toBe(76);
		expect(siteB.feasibilityStatus).toBe("priority_survey");
		expect(siteB.axes.feasibility.limitingReasons).toContain(
			"access_unchecked",
		);
		expect(siteB.verificationChecks.rent).toBe("verified");
	});

	test("VerificationPanel renders 3 axes, 4 verification badges, and reconciliation table", () => {
		const evaluation = evaluateCandidate({
			...base,
			maxOrdersPerDay: 40,
			verificationChecks: {
				presence: "verified",
				price: "conflict",
				rent: "verified",
				legal: "not_checked",
			},
			reconciliationObservations: [
				{
					id: "r1",
					claim: "Quán đối thủ",
					mapBasis: "Mở cửa",
					fieldObservation: "Đã đóng cửa",
					observedAt: "2026-03-15",
					status: "conflict",
					closedShop: true,
				},
			],
		});
		const html = renderToStaticMarkup(
			createElement(VerificationPanel, { evaluation, locale: "vi" }),
		);
		expect(html).toContain("1. Sàng lọc GIS");
		expect(html).toContain("2. Chất lượng bằng chứng");
		expect(html).toContain("3. Khả thi vận hành");
		expect(html).toContain("Hiện diện: Đã xác minh");
		expect(html).toContain("Giá: Mâu thuẫn");
		expect(html).toContain("Giá thuê: Đã xác minh");
		expect(html).toContain("Pháp lý: Chưa kiểm tra");
		expect(html).toContain("Đối chiếu bản đồ và hiện trường");
		expect(html).toContain("Đã đóng cửa");
	});

	test("renders distinct aria-labelledby and heading id values for multiple VerificationPanel instances", () => {
		const siteA = evaluateCandidate({
			...base,
			siteId: "site-a",
			label: "A",
			maxOrdersPerDay: 60,
		});
		const siteB = evaluateCandidate({
			...base,
			siteId: "site-b",
			label: "B",
			maxOrdersPerDay: 50,
		});
		const html = renderToStaticMarkup(
			createElement(
				"div",
				null,
				createElement(VerificationPanel, { evaluation: siteA, locale: "vi" }),
				createElement(VerificationPanel, { evaluation: siteB, locale: "vi" }),
			),
		);
		const labelledByMatches = Array.from(
			html.matchAll(/aria-labelledby="([^"]+)"/g),
		).map((m) => m[1]);
		const headingIdMatches = Array.from(
			html.matchAll(/<h2 id="([^"]+)">/g),
		).map((m) => m[1]);
		expect(labelledByMatches).toHaveLength(2);
		expect(headingIdMatches).toHaveLength(2);
		expect(labelledByMatches[0]).not.toBe(labelledByMatches[1]);
		expect(headingIdMatches).toEqual(labelledByMatches);
		expect(html).not.toContain('id="rf-verify-title"');
	});
});
