import { describe, expect, test } from "bun:test";
import {
	adjacentLegs,
	type ItineraryLeg,
	itineraryLegKey,
	itinerarySummary,
	legRequest,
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
const C: SiteVisitCandidate = {
	label: "DAD",
	longitude: 108.198997,
	latitude: 16.0439,
};

function leg(
	from: SiteVisitCandidate,
	to: SiteVisitCandidate,
	overrides: Partial<ItineraryLeg> = {},
): ItineraryLeg {
	return {
		fromId: from.label,
		toId: to.label,
		distanceMeters: 0,
		durationSeconds: 0,
		status: "live",
		...overrides,
	};
}

function measured(
	...legs: Array<{
		from: SiteVisitCandidate;
		to: SiteVisitCandidate;
		leg: ItineraryLeg;
	}>
): Map<string, ItineraryLeg> {
	return new Map(
		legs.map(({ from, to, leg }) => [
			itineraryLegKey(legRequest(from, to)),
			leg,
		]),
	);
}

function current(legs: Array<ItineraryLeg | null>): ItineraryLeg[] {
	return legs.filter((item): item is ItineraryLeg => item !== null);
}

describe("site visit itinerary legs", () => {
	test("excludes the reverse of a measured pair", () => {
		const aToB = leg(A, B, { distanceMeters: 100, durationSeconds: 10 });
		expect(
			adjacentLegs([B, A], measured({ from: A, to: B, leg: aToB })),
		).toEqual([null]);
	});

	test("excludes results that no longer describe an adjacent pair", () => {
		const aToB = leg(A, B);
		const bToC = leg(B, C);
		const results = measured(
			{ from: A, to: B, leg: aToB },
			{ from: B, to: C, leg: bToC },
		);
		expect(adjacentLegs([A, C], results)).toEqual([null]);
		expect(adjacentLegs([C, B], results)).toEqual([null]);
	});

	test("reuses an unchanged leg and keeps its measurement metadata", () => {
		const aToB = leg(A, B, {
			distanceMeters: 100,
			durationSeconds: 10,
			calculatedOn: "2026-01-02T03:04:05.000Z",
			observedOn: "2026-01-01",
			status: "baseline",
			provider: "dated-baseline",
			sourceUrl: "https://example.test/baseline",
		});
		const bToC = leg(B, C, { distanceMeters: 50, durationSeconds: 5 });
		const legs = adjacentLegs(
			[A, B, C],
			measured({ from: A, to: B, leg: aToB }, { from: B, to: C, leg: bToC }),
		);
		expect(legs).toHaveLength(2);
		expect(legs[0]).toBe(aToB);
		expect(legs[0]).toMatchObject({
			status: "baseline",
			calculatedOn: "2026-01-02T03:04:05.000Z",
			observedOn: "2026-01-01",
			provider: "dated-baseline",
			sourceUrl: "https://example.test/baseline",
		});
		expect(itinerarySummary(current(legs))).toMatchObject({
			distanceMeters: 150,
			durationSeconds: 15,
			unavailableLegs: 0,
		});
	});

	test("keeps an unavailable leg visible without letting its fixture distance count", () => {
		const aToB = leg(A, B, { distanceMeters: 100, durationSeconds: 10 });
		// A stale/fixture distance on an unavailable leg must never reach the totals.
		const bToC = leg(B, C, {
			distanceMeters: 999,
			durationSeconds: 999,
			status: "unavailable",
		});
		const legs = adjacentLegs(
			[A, B, C],
			measured({ from: A, to: B, leg: aToB }, { from: B, to: C, leg: bToC }),
		);
		expect(legs[1]).toBe(bToC);
		expect(itinerarySummary(current(legs))).toMatchObject({
			distanceMeters: 100,
			durationSeconds: 10,
			unavailableLegs: 1,
		});
	});

	test("reports a not-yet-calculated leg as absent from the summary", () => {
		const aToB = leg(A, B, { distanceMeters: 100, durationSeconds: 10 });
		const summary = itinerarySummary(
			current(adjacentLegs([A, B, C], measured({ from: A, to: B, leg: aToB }))),
		);
		expect(summary).toMatchObject({
			distanceMeters: 100,
			durationSeconds: 10,
			unavailableLegs: 0,
		});
	});

	test("reuses a result when only the origin label differs", () => {
		const aToB = leg(A, B);
		const pinnedOrigin = { ...A, label: "Pinned location" };
		expect(
			adjacentLegs([pinnedOrigin, B], measured({ from: A, to: B, leg: aToB })),
		).toEqual([aToB]);
	});
});
