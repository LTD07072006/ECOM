/**
 * So sánh mặt bằng — hai khung bản đồ, phần giao của hai vòng khảo sát.
 *
 * The overlap is geometry only: two circles of the radius the page draws, at the
 * two centres the user placed. A shared point is counted once per pair, and no
 * reading claims a driveway, a catchment or a travel time from the shape.
 */

import { describe, expect, test } from "bun:test";
import {
	circleOverlap,
	sharedPoints,
} from "../../src/features/hue/compare-geometry";
import type { Coordinates } from "../../src/features/hue/points";

const a: Coordinates = { lon: 107.58, lat: 16.46 };
/** 0,005 độ vĩ ≈ 0,556 km về phía bắc. */
const b: Coordinates = { lon: 107.58, lat: 16.465 };

/** Độ vĩ đúng bằng `km` km ở đường xích đạo, để phép đo trong bài là chính xác. */
const north = (km: number): number => (km / 6371) * (180 / Math.PI);

describe("diện tích phần giao", () => {
	test("cùng một tâm thì giao bằng cả vòng", () => {
		const overlap = circleOverlap(a, a, 0.5);
		expect(overlap.distanceKm).toBe(0);
		expect(overlap.overlapKm2).toBeCloseTo(Math.PI * 0.25, 6);
		expect(overlap.shareOfSmaller).toBeCloseTo(1, 6);
	});

	test("hai vòng rời nhau thì giao bằng 0, không âm", () => {
		const overlap = circleOverlap(a, { lon: 107.62, lat: 16.46 }, 0.5);
		expect(overlap.overlapKm2).toBe(0);
		expect(overlap.shareOfSmaller).toBe(0);
	});

	test("vừa chạm nhau ở 2 × bán kính thì giao bằng 0", () => {
		const overlap = circleOverlap(
			{ lon: 0, lat: 0 },
			{ lon: 0, lat: north(2) },
			1,
		);
		expect(overlap.distanceKm).toBeCloseTo(2, 6);
		expect(overlap.overlapKm2).toBeCloseTo(0, 10);
	});

	test("cách nhau đúng một bán kính: r = 1 km, d = 1 km", () => {
		// 2r²·acos(d/2r) − (d/2)·√(4r² − d²) = 2π/3 − √3/2 ≈ 1,2284 km².
		const overlap = circleOverlap(
			{ lon: 0, lat: 0 },
			{ lon: 0, lat: north(1) },
			1,
		);
		expect(overlap.overlapKm2).toBeCloseTo(1.228_4, 3);
		expect(overlap.shareOfSmaller).toBeCloseTo(1.228_4 / Math.PI, 3);
	});

	test("bán kính hỏng thì không có diện tích", () => {
		expect(circleOverlap(a, b, 0).overlapKm2).toBe(0);
		expect(circleOverlap(a, b, Number.NaN).overlapKm2).toBe(0);
	});
});

describe("điểm nằm trong cả hai vòng", () => {
	const points: Coordinates[] = [
		{ lon: 107.58, lat: 16.46 }, // đúng tâm A
		{ lon: 107.58, lat: 16.465 }, // đúng tâm B
		{ lon: 107.58, lat: 16.4625 }, // giữa hai tâm, cách mỗi tâm ~0,278 km
		{ lon: 107.58, lat: 16.475 }, // ngoài cả hai
	];

	test("đếm điểm chung ở 0,4 km: chỉ điểm giữa", () => {
		expect(sharedPoints(a, b, 0.4, points)).toBe(1);
	});

	test("hai vòng rời nhau thì không có điểm chung", () => {
		expect(sharedPoints(a, b, 0.2, points)).toBe(0);
	});

	test("cùng tâm thì điểm của một vòng là điểm chung", () => {
		expect(sharedPoints(a, a, 0.4, points)).toBe(2);
	});
});
