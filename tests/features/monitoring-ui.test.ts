import { expect, test } from "bun:test";
import { describeCriteria } from "../../src/features/monitoring/ui-helpers";

test("describes saved criteria in Vietnamese", () => {
	expect(
		describeCriteria(
			{
				provinceCodes: ["31"],
				kinds: ["factory"],
				minAreaM2: 1000,
				leaseStatuses: ["available"],
				handoverBefore: "2027-01-01",
			},
			"vi",
		),
	).toContain("Tỉnh: 31");
	expect(describeCriteria({ kinds: ["factory"] }, "vi")).toContain("Nhà xưởng");
});

test("describes empty criteria and English labels", () => {
	expect(describeCriteria({}, "vi")).toBe("Tất cả lô đất");
	expect(describeCriteria({ leaseStatuses: ["reserved"] }, "en")).toContain(
		"Reserved",
	);
});
