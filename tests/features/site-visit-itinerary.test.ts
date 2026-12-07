import { describe, expect, test } from "bun:test";
import {
	itineraryLegKey,
	itinerarySummary,
	legRequest,
	limitItinerary,
	serializeItinerary,
} from "../../src/features/site-visit/itinerary";
import type { SiteVisitCandidate } from "../../src/features/site-visit/site-visit-state";

const A: SiteVisitCandidate = {
	label: "HAN",
	longitude: 105.806999,
	latitude: 21.221201,
};
const B: SiteVisitCandidate = {
	label: "HPH",
	longitude: 106.724315,
	latitude: 20.817428,
};

function key(from: SiteVisitCandidate, to: SiteVisitCandidate): string {
	return itineraryLegKey(legRequest(from, to));
}

describe("site visit itinerary", () => {
	test("limits an itinerary to five stops", () => {
		expect(limitItinerary(["a", "b", "c", "d", "e", "f"])).toEqual([
			"a",
			"b",
			"c",
			"d",
			"e",
		]);
	});

	test("sums successful legs and preserves failed legs", () => {
		const summary = itinerarySummary([
			{
				fromId: "a",
				toId: "b",
				distanceMeters: 100,
				durationSeconds: 10,
				status: "live",
			},
			{
				fromId: "b",
				toId: "c",
				distanceMeters: 0,
				durationSeconds: 0,
				status: "unavailable",
			},
		]);
		expect(summary).toMatchObject({
			distanceMeters: 100,
			durationSeconds: 10,
			unavailableLegs: 1,
		});
	});

	test("serializes ordered stops for sharing", () => {
		expect(serializeItinerary(["site-a", "port-b"])).toBe(
			"stops=site-a%2Cport-b",
		);
	});

	test("keys a leg by its ordered request", () => {
		expect(key(A, B)).not.toBe(key(B, A));
	});

	test("keys a leg by the destination catalogue ID at identical coordinates", () => {
		expect(key(A, { ...B, label: "OTHER" })).not.toBe(key(A, B));
	});

	test("keys a leg by exact coordinates without rounding", () => {
		const precise = { ...B, longitude: 105.5294123456789 };
		const rounded = { ...B, longitude: 105.5294123456788 };
		expect(key(A, precise)).not.toBe(key(A, rounded));
	});

	test("matches the identity of the exact JSON request tuples", () => {
		const request = legRequest(A, B);
		const body = JSON.parse(
			JSON.stringify({
				origin: [A.longitude, A.latitude],
				destination: [B.longitude, B.latitude],
				destinationId: B.label,
				destinationName: B.label,
			}),
		) as {
			origin: [number, number];
			destination: [number, number];
			destinationId: string;
		};
		expect(
			itineraryLegKey({
				origin: body.origin,
				destination: body.destination,
				destinationId: body.destinationId,
			}),
		).toBe(itineraryLegKey(request));
		expect(itineraryLegKey(request)).toBe(
			'[[105.806999,21.221201],[106.724315,20.817428],"HPH"]',
		);
	});

	test("ignores an origin label when the coordinates match", () => {
		expect(key({ ...A, label: "Pinned location" }, B)).toBe(key(A, B));
	});
});
