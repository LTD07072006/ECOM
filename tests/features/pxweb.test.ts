import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
	parseJsonStat,
	toProvinceSeries,
} from "../../src/features/pxweb/client";

const cells = parseJsonStat(
	JSON.parse(
		readFileSync("tests/fixtures/pxweb-V02.01-2025.json", "utf8").replace(
			/^\uFEFF/,
			"",
		),
	),
);
const AREA = "Diện tích(Km2)(*)";
const POP = "Dân số trung bình (Nghìn người)";

test("parses JSON-stat v1 into labelled cells", () => {
	expect(cells).toHaveLength(70 * 3);
	expect(cells[0]).toEqual({
		labels: { "Địa phương": "CẢ NƯỚC", Năm: "2025", "Chỉ tiêu": AREA },
		value: 331338.31,
	});
});

test("aggregates 63 old provinces into 34 new ones; national/regional rows ignored", () => {
	const area = toProvinceSeries(cells, {
		regionDim: "Địa phương",
		measureDim: "Chỉ tiêu",
		aggregation: { kind: "sum", measure: AREA },
	});
	expect(area.values).toHaveLength(34);
	expect(area.unmatched).toContain("CẢ NƯỚC");
	expect(area.sources["79"]).toHaveLength(3); // HCMC + Bình Dương + Bà Rịa–Vũng Tàu
	const total = area.values.reduce((s, v) => s + (v.value ?? 0), 0);
	// NSO national total differs from the province sum by rounding (~0.004%).
	expect(Math.abs(total - 331338.31) / 331338.31).toBeLessThan(0.0001);
});

test("recomputes density from summed components", () => {
	const density = toProvinceSeries(cells, {
		regionDim: "Địa phương",
		measureDim: "Chỉ tiêu",
		aggregation: {
			kind: "ratio",
			numerator: POP,
			denominator: AREA,
			scale: 1000,
		},
	});
	const hanoi = density.values.find((v) => v.code === "01")?.value ?? 0;
	expect(hanoi).toBeGreaterThan(2500);
	expect(hanoi).toBeLessThan(2800);
});

test("a missing component makes the merged value null", () => {
	const s = toProvinceSeries(
		[
			{ labels: { r: "Bình Dương", m: "x" }, value: 1 },
			{ labels: { r: "TP. Hồ Chí Minh", m: "x" }, value: null },
		],
		{
			regionDim: "r",
			measureDim: "m",
			aggregation: { kind: "sum", measure: "x" },
		},
	);
	expect(s.values).toEqual([{ code: "79", value: null }]);
});
