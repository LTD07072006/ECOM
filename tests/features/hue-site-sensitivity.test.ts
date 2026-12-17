/**
 * Mặt bằng — độ nhạy của thứ hạng theo năm bộ trọng số ba trục.
 *
 * The five weight sets are a fixed stress test, so a reader sees whether the
 * order survives a different view of what matters. Ranks are computed inside
 * each set only; a site the score cannot place stays missing and is never
 * ranked last, and equal scores share a rank.
 */

import { describe, expect, test } from "bun:test";
import {
	sensitivityWeights,
	weightSensitivity,
} from "../../src/features/hue/site-sensitivity";

describe("năm bộ trọng số cố định", () => {
	test("đúng năm bộ và mỗi bộ cộng đủ 100", () => {
		expect(sensitivityWeights).toHaveLength(5);
		for (const weights of sensitivityWeights)
			expect(weights.demand + weights.competition + weights.access).toBe(100);
	});

	test("bộ đầu là 40/35/25 và bộ cuối gần đều 34/33/33", () => {
		expect(sensitivityWeights[0]).toEqual({
			demand: 40,
			competition: 35,
			access: 25,
		});
		expect(sensitivityWeights[4]).toEqual({
			demand: 34,
			competition: 33,
			access: 33,
		});
	});
});

const at = (
	weights: (typeof sensitivityWeights)[number],
	scores: (number | null)[],
) => ({ weights, scores });

describe("thứ hạng trong từng bộ trọng số", () => {
	test("A dẫn ở mọi bộ thì thắng cả năm, khoảng hạng bằng 0", () => {
		const rows = weightSensitivity(
			sensitivityWeights.map((weights) => at(weights, [82, 61, 55])),
		);
		expect(rows).toHaveLength(3);
		expect(rows[0]).toMatchObject({
			wins: 5,
			best: 1,
			worst: 1,
			range: 0,
			stable: true,
			ties: 0,
			missing: 0,
		});
		expect(rows[0].ranks).toEqual([1, 1, 1, 1, 1]);
		expect(rows[2].ranks).toEqual([3, 3, 3, 3, 3]);
	});

	test("đổi bộ trọng số thì đổi người dẫn và khoảng hạng mở ra", () => {
		// A wins on the default split; B wins when demand is weighted 60.
		const rows = weightSensitivity([
			at(sensitivityWeights[0], [80, 70]),
			at(sensitivityWeights[1], [65, 74]),
		]);
		expect(rows[0]).toMatchObject({
			wins: 1,
			best: 1,
			worst: 2,
			range: 1,
			stable: false,
			ties: 0,
			missing: 0,
		});
		expect(rows[1]).toMatchObject({ wins: 1, range: 1, stable: false });
		expect(rows[0].ranks).toEqual([1, 2]);
		expect(rows[1].ranks).toEqual([2, 1]);
	});

	test("điểm bằng nhau chia cùng hạng, cả hai cùng được tính là dẫn", () => {
		const rows = weightSensitivity([at(sensitivityWeights[0], [70, 70, 40])]);
		expect(rows[0].ranks).toEqual([1]);
		expect(rows[1].ranks).toEqual([1]);
		expect(rows[2].ranks).toEqual([3]);
		expect(rows[0]).toMatchObject({ wins: 1, ties: 1 });
		expect(rows[1]).toMatchObject({ wins: 1, ties: 1 });
		expect(rows[2]).toMatchObject({ wins: 0, ties: 0, best: 3, worst: 3 });
	});

	test("điểm không chấm được là thiếu, không phải hạng cuối", () => {
		const rows = weightSensitivity([
			at(sensitivityWeights[0], [80, 60, null]),
			at(sensitivityWeights[1], [null, 70, 65]),
		]);
		expect(rows[0].ranks).toEqual([1, null]);
		expect(rows[0]).toMatchObject({
			wins: 1,
			missing: 1,
			stable: false,
			best: 1,
			worst: 1,
			range: 0,
		});
		expect(rows[1].ranks).toEqual([2, 1]);
		expect(rows[1]).toMatchObject({
			wins: 1,
			missing: 0,
			stable: false,
			range: 1,
		});
		expect(rows[2].ranks).toEqual([null, 2]);
		expect(rows[2]).toMatchObject({ wins: 0, missing: 1, stable: false });
	});

	test("chỉ một điểm chấm được thì không ai thắng ai", () => {
		const rows = weightSensitivity([at(sensitivityWeights[0], [80, null])]);
		expect(rows[0]).toMatchObject({
			ranks: [1],
			wins: 0,
			ties: 0,
			missing: 0,
			best: 1,
			worst: 1,
			range: 0,
			stable: true,
		});
		expect(rows[1]).toMatchObject({
			ranks: [null],
			wins: 0,
			missing: 1,
			best: null,
			worst: null,
			range: null,
			stable: false,
		});
	});

	test("không điểm nào chấm được thì mọi dòng chỉ báo thiếu", () => {
		const rows = weightSensitivity([
			at(sensitivityWeights[0], [null, null]),
			at(sensitivityWeights[1], [null, null]),
		]);
		for (const row of rows) {
			expect(row).toMatchObject({
				ranks: [null, null],
				wins: 0,
				ties: 0,
				missing: 2,
				best: null,
				worst: null,
				range: null,
				stable: false,
			});
		}
	});

	test("không có bộ nào thì không có dòng", () => {
		expect(weightSensitivity([])).toEqual([]);
	});
});
