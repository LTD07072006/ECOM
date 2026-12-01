import { expect, test } from "bun:test";
import { previewBounds } from "../../src/features/candidate-import/preview";

test("previewBounds returns the bounding box of valid rows", () => {
	expect(
		previewBounds([
			{ ok: true, lat: 10.1, lng: 105.2 },
			{ ok: false, lat: 20, lng: 108 },
			{ ok: true, lat: 21.4, lng: 102.6 },
		]),
	).toEqual([
		[102.6, 10.1],
		[105.2, 21.4],
	]);
});

test("previewBounds ignores malformed coordinates and returns null when empty", () => {
	expect(
		previewBounds([
			{ ok: false, lat: 10, lng: 105 },
			{ ok: true, lat: "not-a-number", lng: 105 },
		]),
	).toBeNull();
});
