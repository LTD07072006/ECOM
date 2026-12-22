import { describe, expect, test } from "bun:test";
import { evaluateCandidate } from "../../src/features/hue/research-flow/evaluation";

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
