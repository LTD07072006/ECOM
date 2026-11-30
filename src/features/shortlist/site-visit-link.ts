import {
	type SiteVisitCandidate,
	serializeSiteVisitState,
} from "../site-visit/site-visit-state";

type ShortlistPlace = {
	label: string;
	longitude: number | null;
	latitude: number | null;
};

function toCandidate(place: ShortlistPlace): SiteVisitCandidate | null {
	if (
		!place.label.trim() ||
		place.longitude === null ||
		place.latitude === null ||
		!Number.isFinite(place.longitude) ||
		!Number.isFinite(place.latitude)
	)
		return null;
	return {
		label: place.label.trim(),
		longitude: place.longitude,
		latitude: place.latitude,
	};
}

export function buildSiteVisitUrlFromShortlist(
	places: readonly ShortlistPlace[],
): string | null {
	const candidates = places.flatMap((place) => {
		const candidate = toCandidate(place);
		return candidate ? [candidate] : [];
	});
	const [candidate] = candidates;
	if (!candidate) return null;
	const query = serializeSiteVisitState({
		candidate,
		destination: null,
		compareCandidates: candidates,
	});
	return `/site-visit?${query}`;
}
