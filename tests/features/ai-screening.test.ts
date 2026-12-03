import { expect, test } from "bun:test";
import { AI_MODEL, resolveAiModel } from "../../src/features/ai/client";
import {
	EMPTY_REQUEST,
	groundRequest,
	parseScreeningRules,
	quarterDeadline,
	quarterEndDeadline,
} from "../../src/features/ai/screening-request";

const Q =
	"Cần 8 ha đất công nghiệp gần cảng Hải Phòng < 45 phút, không ngập sâu, điện ≥ 20 MVA, bàn giao trước Q4/2027";

test("rule parser understands the reference Vietnamese query", () => {
	const r = parseScreeningRules(Q);
	expect(r.minAreaM2).toBe(80_000);
	expect(r.kinds).toEqual(["land"]);
	expect(r.gateway).toEqual({
		kind: "seaport",
		name: "hai phong",
		maxMinutes: 45,
	});
	expect(r.maxFloodClass).toBe("low");
	expect(r.minPowerMva).toBe(20);
	expect(r.handoverBefore).toBe("2027-09-30");
	// "Hải Phòng" here locates the port; it is not a province filter.
	expect(r.provinces).toEqual([]);
});

test("rule parser handles English and warehouses", () => {
	const r = parseScreeningRules(
		"Warehouse 12000 m2 in Binh Duong within 60 minutes of an ICD, flood free, before 2028",
	);
	expect(r.kinds).toEqual(["warehouse"]);
	expect(r.minAreaM2).toBe(12_000);
	expect(r.provinces).toEqual(["binh duong"]);
	expect(r.gateway).toEqual({ kind: "icd", name: null, maxMinutes: 60 });
	expect(r.maxFloodClass).toBe("none");
	expect(r.handoverBefore).toBe("2027-12-31");
});

test("quarter deadlines", () => {
	expect(quarterDeadline(4, 2027)).toBe("2027-09-30");
	expect(quarterDeadline(1, 2027)).toBe("2026-12-31");
	expect(quarterDeadline(3, 2026)).toBe("2026-06-30");
	expect(quarterDeadline(null, 2028)).toBe("2027-12-31");
});

test("grounding drops numbers and provinces that are not in the user's words", () => {
	const invented = {
		...EMPTY_REQUEST,
		minAreaM2: 100_000, // user said 8 ha = 80,000
		minPowerMva: 20,
		provinces: ["Hải Phòng", "Atlantis"],
		gateway: { kind: "seaport" as const, name: "Hải Phòng", maxMinutes: 30 }, // user said 45
		handoverBefore: "2030-01-01",
	};
	const { request, warnings } = groundRequest(Q, invented);
	expect(request.minAreaM2).toBeNull();
	expect(request.minPowerMva).toBe(20);
	expect(request.gateway?.maxMinutes).toBeNull();
	expect(request.handoverBefore).toBeNull();
	expect(request.provinces).toEqual(["Hải Phòng"]);
	expect(warnings.length).toBe(4);
	// Legitimate conversions survive.
	expect(
		groundRequest(Q, {
			...EMPTY_REQUEST,
			minAreaM2: 80_000,
			handoverBefore: "2027-09-30",
		}).request,
	).toMatchObject({ minAreaM2: 80_000, handoverBefore: "2027-09-30" });
});

test("resolveAiModel supports global, task-specific, default, and rejects invalid slugs", () => {
	expect(resolveAiModel("screening", {})).toBe(AI_MODEL);
	expect(
		resolveAiModel("screening", { ECOM_AI_MODEL: "claude-sonnet-4-6" }),
	).toBe("claude-sonnet-4-6");
	expect(
		resolveAiModel("extraction", {
			ECOM_AI_MODEL: "claude-sonnet-4-6",
			ECOM_AI_EXTRACTION_MODEL: "claude-opus-4-6",
		}),
	).toBe("claude-opus-4-6");
	expect(
		resolveAiModel("rfi", { ECOM_AI_RFI_MODEL: "bad slug with spaces!" }),
	).toBe(AI_MODEL);
});

test("rule parser handles Vietnamese thousands, area ranges, max-only, hours, in-quarter deadlines, HCMC aliases, and avoids 'thue' -> 'hue'", () => {
	const rangeReq = parseScreeningRules(
		"Cần thuê 5 - 10 ha đất công nghiệp tại Đà Nẵng, < 1.5 giờ tới cảng, bàn giao trong Q1/2027",
	);
	expect(rangeReq.minAreaM2).toBe(50_000);
	expect(rangeReq.maxAreaM2).toBe(100_000);
	expect(rangeReq.provinces).toEqual(["da nang"]);
	expect(rangeReq.gateway?.maxMinutes).toBe(90);
	expect(rangeReq.handoverBefore).toBe(quarterEndDeadline(1, 2027));

	const maxOnlyReq = parseScreeningRules(
		"Tìm kho tối đa 5 ha tại TPHCM gần ICD",
	);
	expect(maxOnlyReq.minAreaM2).toBeNull();
	expect(maxOnlyReq.maxAreaM2).toBe(50_000);
	expect(maxOnlyReq.provinces).toEqual(["ho chi minh"]);

	const thousandsReq = parseScreeningRules(
		"Kho 10.000 m2 tại Bình Dương, bàn giao trong Q4/2027",
	);
	expect(thousandsReq.minAreaM2).toBe(10_000);
	expect(thousandsReq.handoverBefore).toBe("2027-12-31");

	const grounded = groundRequest(
		"Kho 10.000 m2 tại TPHCM, < 1.5 giờ, trong Q4/2027",
		{
			...EMPTY_REQUEST,
			minAreaM2: 10_000,
			maxAreaM2: 5_000, // inverted range must drop maxAreaM2
			provinces: ["TP.HCM", "Hồ Chí Minh"], // same new code -> deduplicated
			gateway: { kind: "icd", name: null, maxMinutes: 90 },
			handoverBefore: "2027-02-31", // invalid calendar date must drop
		},
	);
	expect(grounded.request.minAreaM2).toBe(10_000);
	expect(grounded.request.maxAreaM2).toBeNull();
	expect(grounded.request.provinces).toEqual(["Hồ Chí Minh"]);
	expect(grounded.request.gateway?.maxMinutes).toBe(90);
	expect(grounded.request.handoverBefore).toBeNull();
	expect(grounded.warnings.length).toBeGreaterThanOrEqual(2);
});
