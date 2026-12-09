import type { SiteVisitCandidate } from "./site-visit-state";

export type ItineraryLeg = {
	fromId: string;
	toId: string;
	distanceMeters: number;
	durationSeconds: number;
	status: "live" | "baseline" | "unavailable";
	provider?: string;
	calculatedOn?: string;
	observedOn?: string;
	sourceUrl?: string;
};

export function limitItinerary(stops: readonly string[]): string[] {
	return [...new Set(stops)].slice(0, 5);
}

export type LegRequest = {
	origin: readonly [number, number];
	destination: readonly [number, number];
	destinationId: string;
};

export function legRequest(
	from: SiteVisitCandidate,
	to: SiteVisitCandidate,
): LegRequest {
	return {
		origin: [from.longitude, from.latitude],
		destination: [to.longitude, to.latitude],
		destinationId: to.label,
	};
}

// Identity is the exact ordered request tuples: full coordinates plus the
// destination catalogue ID. No rounding takes part, and the adapter's fixed
// profile/provider stay out of the key until they ever become caller-selectable.
export function itineraryLegKey(request: LegRequest): string {
	return JSON.stringify([
		request.origin,
		request.destination,
		request.destinationId,
	]);
}

export function adjacentLegs(
	stops: readonly SiteVisitCandidate[],
	results: ReadonlyMap<string, ItineraryLeg>,
): Array<ItineraryLeg | null> {
	const legs: Array<ItineraryLeg | null> = [];
	for (let index = 1; index < stops.length; index += 1) {
		const from = stops[index - 1];
		const to = stops[index];
		legs.push(
			from && to
				? (results.get(itineraryLegKey(legRequest(from, to))) ?? null)
				: null,
		);
	}
	return legs;
}

export function itinerarySummary(legs: readonly ItineraryLeg[]) {
	return legs.reduce(
		(summary, leg) => ({
			distanceMeters:
				summary.distanceMeters +
				(leg.status === "unavailable" ? 0 : leg.distanceMeters),
			durationSeconds:
				summary.durationSeconds +
				(leg.status === "unavailable" ? 0 : leg.durationSeconds),
			unavailableLegs:
				summary.unavailableLegs + (leg.status === "unavailable" ? 1 : 0),
		}),
		{ distanceMeters: 0, durationSeconds: 0, unavailableLegs: 0 },
	);
}

export function serializeItinerary(stops: readonly string[]): string {
	return new URLSearchParams({
		stops: limitItinerary(stops).join(","),
	}).toString();
}

export function parseItinerary(search: string): string[] {
	return limitItinerary(
		new URLSearchParams(search).get("stops")?.split(",").filter(Boolean) ?? [],
	);
}
