import { expect, test } from "bun:test";
import {
	EMPTY_REQUEST,
	groundRequest,
	parseScreeningRules,
	quarterDeadline,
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
