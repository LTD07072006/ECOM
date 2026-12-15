/**
 * Huế study — file contracts, independent load state and derived counts.
 * Pure module: no React, safe to unit test.
 */

export type DatasetKey = "city" | "wards" | "roads" | "pois" | "companies";

export type FeatureProperties = {
	id: string;
	name: string;
	code?: string;
	population?: number;
	areaKm2?: number;
	pcode?: string;
	kind?: string;
	alley?: boolean;
	ward?: string;
};

export type LoadState<T> =
	| { status: "loading" }
	| { status: "ready"; value: T }
	| { status: "failed"; message: string };

export type Collections = Partial<
	Record<DatasetKey, GeoJSON.FeatureCollection>
>;

export type LoadMap = Partial<
	Record<DatasetKey, LoadState<GeoJSON.FeatureCollection>>
>;

export const datasetOrder: readonly DatasetKey[] = [
	"city",
	"wards",
	"roads",
	"pois",
	"companies",
];

export const datasources: readonly {
	key: DatasetKey;
	path: string;
	label: string;
	detail: string;
}[] = [
	{
		key: "city",
		path: "/hue/city.geojson",
		label: "Đường bao thành phố",
		detail: "Hợp 40 phường, xã theo OCHA COD-AB",
	},
	{
		key: "wards",
		path: "/hue/wards.geojson",
		label: "40 phường, xã",
		detail: "Hồ sơ sắp xếp 2025, dân số theo hồ sơ",
	},
	{
		key: "roads",
		path: "/hue/roads.geojson",
		label: "Đường và kiệt",
		detail: "Đoạn đường OSM, đếm đoạn không phải phố",
	},
	{
		key: "pois",
		path: "/hue/pois.geojson",
		label: "Địa điểm, dịch vụ",
		detail: "POI OpenStreetMap trong đường bao",
	},
	{
		key: "companies",
		path: "/hue/companies.geojson",
		label: "Điểm công ty (mẫu)",
		detail: "Mẫu địa điểm OSM, không phải danh bạ đăng ký",
	},
];

export function cloneLoadMap(source: LoadMap): LoadMap {
	return { ...source };
}

export function featureProperties(feature: GeoJSON.Feature): FeatureProperties {
	const raw = (feature.properties ?? {}) as Partial<FeatureProperties>;
	return {
		id: typeof raw.id === "string" ? raw.id : "",
		name: typeof raw.name === "string" ? raw.name : "",
		code: typeof raw.code === "string" ? raw.code : undefined,
		population: typeof raw.population === "number" ? raw.population : undefined,
		areaKm2: typeof raw.areaKm2 === "number" ? raw.areaKm2 : undefined,
		pcode: typeof raw.pcode === "string" ? raw.pcode : undefined,
		kind: typeof raw.kind === "string" ? raw.kind : undefined,
		alley: raw.alley === true,
		ward: typeof raw.ward === "string" ? raw.ward : undefined,
	};
}

export function collectionsFromLoad(loads: LoadMap): Collections {
	const data: Collections = {};
	for (const key of datasetOrder) {
		const state = loads[key];
		if (state?.status === "ready") data[key] = state.value;
	}
	return data;
}

/** Ward counts are only meaningful for datasets that carry a `ward` code. */
export function countFeaturesByWard(
	collection: GeoJSON.FeatureCollection | undefined,
): Map<string, number> {
	const counts = new Map<string, number>();
	for (const feature of collection?.features ?? []) {
		const { ward } = featureProperties(feature);
		if (!ward) continue;
		counts.set(ward, (counts.get(ward) ?? 0) + 1);
	}
	return counts;
}

export type WardDetail = {
	name: string;
	code: string;
	population: number | null;
	areaKm2: number | null;
	pcode: string | null;
	pois: number;
	companies: number;
	/** True when at least one published point carries this ward code. */
	hasPoints: boolean;
};

export function wardDetail(
	feature: GeoJSON.Feature,
	collections: Collections,
): WardDetail {
	const props = featureProperties(feature);
	const code = props.code ?? "";
	const pois = countFeaturesByWard(collections.pois).get(code) ?? 0;
	const companies = countFeaturesByWard(collections.companies).get(code) ?? 0;
	return {
		name: props.name,
		code,
		population: props.population ?? null,
		areaKm2: props.areaKm2 ?? null,
		pcode: props.pcode ?? null,
		pois,
		companies,
		hasPoints: pois + companies > 0,
	};
}

export function formatCount(value: number): string {
	return value.toLocaleString("vi-VN");
}

export function formatAreaKm2(value: number | null): string {
	return value === null ? "—" : `${value.toLocaleString("vi-VN")} km²`;
}

/** OSM node/way/relation link from a feature id such as `node/123`. */
export function osmHref(id: string): string | null {
	const match = /^(node|way|relation)\/(\d+)$/.exec(id.trim());
	if (!match) return null;
	return `https://www.openstreetmap.org/${match[1]}/${match[2]}`;
}

export function coordinatesLabel(feature: GeoJSON.Feature): string | null {
	if (feature.geometry?.type !== "Point") return null;
	const [lon, lat] = feature.geometry.coordinates;
	if (typeof lon !== "number" || typeof lat !== "number") return null;
	return `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
}
