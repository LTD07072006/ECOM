import { expect, test } from "bun:test";
import {
	depthBars,
	parseScreenQuery,
} from "../../src/features/flood/ui-helpers";

test("depthBars returns all depth classes in display order with percentages", () => {
	const bars = depthBars({
		shareByClass: { low: 0.125, medium: 0.5, high: 0, very_high: 1.2 },
	});
	expect(bars.map((bar) => bar.cls)).toEqual([
		"low",
		"medium",
		"high",
		"very_high",
	]);
	expect(bars.map((bar) => bar.percentText)).toEqual([
		"13%",
		"50%",
		"0%",
		"100%",
	]);
	expect(bars[0]?.labelEn).toBe("<0.5 m");
	expect(bars[3]?.labelEn).toBe(">2 m");
});

test("parseScreenQuery accepts parcel queries exclusively", () => {
	const id = "123e4567-e89b-12d3-a456-426614174000";
	expect(parseScreenQuery(new URLSearchParams(`parcelId=${id}`))).toEqual({
		kind: "parcel",
		parcelId: id,
	});
	expect(
		parseScreenQuery(new URLSearchParams(`parcelId=${id}&lat=16`)),
	).toBeNull();
});

test("parseScreenQuery validates point bounds and optional buffer", () => {
	expect(parseScreenQuery(new URLSearchParams("lat=16.05&lng=108.2"))).toEqual({
		kind: "point",
		lat: 16.05,
		lng: 108.2,
	});
	expect(
		parseScreenQuery(new URLSearchParams("lat=16&lng=108&bufferM=250")),
	).toEqual({
		kind: "point",
		lat: 16,
		lng: 108,
		bufferM: 250,
	});
	expect(parseScreenQuery(new URLSearchParams("lat=7.9&lng=108"))).toBeNull();
	expect(
		parseScreenQuery(new URLSearchParams("lat=16&lng=108&bufferM=0")),
	).toBeNull();
	expect(parseScreenQuery(new URLSearchParams("lat=16"))).toBeNull();
});
