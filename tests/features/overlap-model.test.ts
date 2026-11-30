import { expect, test } from "bun:test";
import type { IsochroneResult } from "../../src/features/isochrone/model";
import {
	computeOverlap,
	GRID,
	overlapMode,
	summarizeOverlap,
} from "../../src/features/overlap/model";
import type { ReferencePoint } from "../../src/features/projects/types";

const square = (minLng: number, minLat: number, width: number) =>
	[
		[minLng, minLat],
		[minLng + width, minLat],
		[minLng + width, minLat + width],
		[minLng, minLat + width],
		[minLng, minLat],
	] as [number, number][];

const iso = (
	polygon: [number, number][],
	mode: IsochroneResult["mode"] = "network",
): IsochroneResult => ({
	origin: { lat: polygon[0][1], lng: polygon[0][0] },
	mode,
	provider: "test",
	bands: [
		{ minutes: 10, polygon },
		{ minutes: 20, polygon },
	],
});

const point = (
	id: string,
	kind: ReferencePoint["kind"] = "competitor",
): ReferencePoint => ({
	id,
	projectId: "project",
	kind,
	name: id,
	lat: 0,
	lng: 0,
});

test("samples identical rings as almost complete overlap", () => {
	const rows = computeOverlap(iso(square(105, 10, 1)), [
		{ point: point("same"), iso: iso(square(105, 10, 1)) },
	]);

	expect(GRID).toBe(80);
	expect(rows[0]?.overlapShare).toBeCloseTo(1, 2);
});

test("rejects disjoint rings", () => {
	const rows = computeOverlap(iso(square(105, 10, 1)), [
		{ point: point("far"), iso: iso(square(110, 10, 1)) },
	]);

	expect(rows[0]?.overlapKm2).toBe(0);
	expect(rows[0]?.overlapShare).toBe(0);
});

test("estimates half overlap for equal squares offset by half width", () => {
	const rows = computeOverlap(iso(square(105, 10, 1)), [
		{ point: point("half"), iso: iso(square(105.5, 10, 1)) },
	]);

	expect(rows[0]?.overlapShare).toBeCloseTo(0.5, 1);
});

test("detects simulated mode from either side", () => {
	const candidate = iso(square(105, 10, 1));
	const networkOther = {
		point: point("network"),
		iso: iso(square(105, 10, 1)),
	};
	const simulatedOther = {
		point: point("simulated"),
		iso: iso(square(105, 10, 1), "simulated"),
	};

	expect(overlapMode(candidate, [networkOther])).toBe("network");
	expect(overlapMode(candidate, [simulatedOther])).toBe("simulated");
	expect(overlapMode(iso(square(105, 10, 1), "simulated"), [])).toBe(
		"simulated",
	);
});

test("summarizes counts and maximum shares by kind", () => {
	const rows = [
		{
			pointId: "competitor-a",
			name: "A",
			kind: "competitor" as const,
			minutes: 20,
			overlapKm2: 1,
			overlapShare: 0.25,
		},
		{
			pointId: "competitor-b",
			name: "B",
			kind: "competitor" as const,
			minutes: 20,
			overlapKm2: 0,
			overlapShare: 0,
		},
		{
			pointId: "store",
			name: "Store",
			kind: "own_store" as const,
			minutes: 20,
			overlapKm2: 2,
			overlapShare: 0.5,
		},
	];

	expect(summarizeOverlap(rows)).toEqual([
		{
			minutes: 20,
			competitorMaxShare: 0.25,
			competitorCount: 1,
			ownStoreMaxShare: 0.5,
			ownStoreCount: 1,
		},
	]);
});

test("sorts by minutes and then descending overlap share", () => {
	const candidate = iso(square(105, 10, 1));
	const rows = computeOverlap(candidate, [
		{ point: point("small"), iso: iso(square(105.75, 10, 1)) },
		{ point: point("large"), iso: iso(square(105.25, 10, 1)) },
	]);

	expect(rows.map((row) => `${row.minutes}:${row.pointId}`)).toEqual([
		"10:large",
		"10:small",
		"20:large",
		"20:small",
	]);
});
