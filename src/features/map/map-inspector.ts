import type {
	Feature,
	FeatureCollection,
	MultiPolygon,
	Point,
	Polygon,
} from "geojson";
import type { StatisticalLayer } from "./layers";
import type {
	MicroLocationCategory,
	ProvinceMicroLocation,
} from "./province-detail-locations";
import type { ProvinceDistrictProfile } from "./province-districts";

export interface ProvinceRankEntry {
	rank: number;
	total: number;
	value: number;
}

export function computeProvinceRankMap(
	layer: StatisticalLayer | null,
): Record<string, ProvinceRankEntry> {
	if (!layer) return {};
	const valid: Array<{ id: string; value: number }> = [];
	for (const [id, raw] of Object.entries(layer.values)) {
		if (typeof raw !== "number" || !Number.isFinite(raw)) continue;
		if (layer.valueDetails?.[id]?.quality === "unavailable") continue;
		valid.push({ id, value: raw });
	}
	if (valid.length === 0) return {};

	valid.sort((a, b) => b.value - a.value || a.id.localeCompare(b.id));
	const total = valid.length;
	const ranks: Record<string, ProvinceRankEntry> = {};
	let currentRank = 1;
	for (let i = 0; i < valid.length; i += 1) {
		if (i > 0 && valid[i].value < valid[i - 1].value) {
			currentRank = i + 1;
		}
		ranks[valid[i].id] = {
			rank: currentRank,
			total,
			value: valid[i].value,
		};
	}
	return ranks;
}

export interface CommuneOverlayProperties {
	id: string;
	code: string;
	nameVi: string;
	nameEn: string;
	population: number | null;
	density: number | null;
	urbanization: number | null;
	scope: "current" | "advisory";
}

export interface CommuneOverlayGeoJson {
	polygons: FeatureCollection<Polygon | MultiPolygon, CommuneOverlayProperties>;
	points: FeatureCollection<Point, CommuneOverlayProperties>;
	totalCount: number;
}

export function buildCommuneOverlayGeoJson(
	districts: readonly ProvinceDistrictProfile[],
	boundaries?: Record<string, Polygon | MultiPolygon>,
): CommuneOverlayGeoJson {
	const polygons: Feature<Polygon | MultiPolygon, CommuneOverlayProperties>[] =
		[];
	const points: Feature<Point, CommuneOverlayProperties>[] = [];

	for (const item of districts) {
		const properties: CommuneOverlayProperties = {
			id: item.id,
			code: item.code,
			nameVi: item.name.vi,
			nameEn: item.name.en,
			population: item.demographics.population,
			density: item.demographics.density,
			urbanization: item.demographics.urbanization,
			scope: item.scope,
		};

		const boundary = boundaries?.[item.id];
		if (boundary) {
			polygons.push({
				type: "Feature",
				id: item.id,
				geometry: boundary,
				properties,
			});
		} else if (item.longitude !== null && item.latitude !== null) {
			points.push({
				type: "Feature",
				id: item.id,
				geometry: {
					type: "Point",
					coordinates: [item.longitude, item.latitude],
				},
				properties,
			});
		}
	}

	return {
		polygons: { type: "FeatureCollection", features: polygons },
		points: { type: "FeatureCollection", features: points },
		totalCount: polygons.length + points.length,
	};
}

export function computeMicroCategoryCounts(
	locations: readonly ProvinceMicroLocation[],
): Record<MicroLocationCategory, number> {
	const counts: Record<MicroLocationCategory, number> = {
		industrial_zone: 0,
		residential_zone: 0,
		logistics_hub: 0,
	};
	for (const loc of locations) {
		counts[loc.category] += 1;
	}
	return counts;
}

export function formatCoordinatesHud(
	lng: number,
	lat: number,
	zoom: number,
): string {
	const latDir = lat >= 0 ? "N" : "S";
	const lngDir = lng >= 0 ? "E" : "W";
	return `${Math.abs(lat).toFixed(4)}°${latDir} · ${Math.abs(lng).toFixed(4)}°${lngDir} · Z${zoom.toFixed(1)}`;
}
