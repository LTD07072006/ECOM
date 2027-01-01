import { dedupeFeaturesById } from "../competition";
import { discoverySector, discoverySectors } from "../discovery-sectors";
import {
	type Coordinates,
	coordinatesOf,
	distanceKm,
	pointProperties,
} from "../points";

// Screening rules, not confidence estimates. Never rank an unrecorded sector.
export const minimumSample = 20;
export const minimumSector = 3;

export function compareSectors(
	features: readonly GeoJSON.Feature[],
	centers: readonly Coordinates[],
	radiusKm: number,
) {
	if (!centers.length) return [];
	const city = new Map<string, number>();
	let cityTotal = 0;
	const sites = centers.map((center) => ({
		center,
		counts: new Map<string, number>(),
		localTotal: 0,
	}));
	for (const feature of dedupeFeaturesById(features)) {
		const point = coordinatesOf(feature);
		const sector = discoverySector(pointProperties(feature).kind);
		if (!point || !sector) continue;
		cityTotal++;
		city.set(sector, (city.get(sector) ?? 0) + 1);
		for (const site of sites) {
			if (distanceKm(site.center, point) <= radiusKm) {
				site.localTotal++;
				site.counts.set(sector, (site.counts.get(sector) ?? 0) + 1);
			}
		}
	}
	return sites.map(({ counts, localTotal }) => {
		const ideas =
			localTotal < minimumSample
				? []
				: discoverySectors
						.map((sector) => ({
							sector,
							local: counts.get(sector) ?? 0,
							city: city.get(sector) ?? 0,
						}))
						.filter(
							(row) =>
								row.local >= minimumSector &&
								row.city * localTotal > row.local * cityTotal,
						)
						.sort(
							(a, b) =>
								(b.city - a.city) * localTotal -
								(b.local - a.local) * cityTotal,
						)
						.slice(0, 3);
		return { cityTotal, localTotal, ideas, counts, city };
	});
}
