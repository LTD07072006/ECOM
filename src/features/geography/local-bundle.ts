import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import type { Feature, MultiPolygon, Point, Polygon } from "geojson";
import type { PublishedSurveyStudy } from "../decision/survey-evidence-repository";
import type {
	InfrastructureLayer,
	MapLayers,
	StatisticalLayer,
} from "../map/layers";
import { haversineKm } from "../map/layers";
import type {
	CatalogSummary,
	ComparableCatalogResult,
	DatabaseSearchOptions,
	SearchGeographiesResult,
} from "./database-repository";
import { normalizeSearch } from "./domain";
import { buildLocalSurveyStudies } from "./local-surveys";
import type {
	Catalog,
	DatasetMetadata,
	Geography,
	Observation,
	ProvinceMapData,
	Source,
} from "./types";

type AdminRecord = { code: string; name: string; parent: string | null };
type PopulationData = {
	year: number;
	values: { code: string; people: number }[];
};
type BoundaryFeatureCollection = {
	type: "FeatureCollection";
	features: Feature<Polygon | MultiPolygon, { code: string }>[];
};
type PeriodDataset = {
	periodLabel: string;
	values: { code: string; value: number }[];
};
type AirportRecord = {
	id: string;
	code: string;
	name: string;
	longitude: number;
	latitude: number;
	url: string;
	airportClassification: "international" | "domestic" | null;
	airportOperationalStatus:
		| "operational"
		| "planned"
		| "not_operational"
		| null;
};

type BundleState = {
	admins: AdminRecord[];
	population: PopulationData;
	boundaries: BoundaryFeatureCollection | null;
	grdp: PeriodDataset;
	growth: PeriodDataset;
	business: PeriodDataset;
	fdi: PeriodDataset;
	airports: AirportRecord[];
};

type ProvinceDerived = {
	code: string;
	pop: number;
	areaKm2: number;
	grdpPc: number;
	enterprises: number;
	fdiValue: number;
	retailTotal: number;
	laborForce: number;
	trainedLaborRate: number;
	popDensity: number;
	retailPerCapita: number;
	urbanizationRate: number;
};

type LocalBundleGlobalCache = {
	bundleState?: BundleState;
	derivedByCode?: Map<string, ProvinceDerived>;
	fullCatalog?: Catalog;
	vnGeoId?: string;
	summary?: CatalogSummary;
	provinceMap?: ProvinceMapData;
	mapLayers?: MapLayers;
	publishedSurveys?: PublishedSurveyStudy[];
};

const localBundleCacheKey = Symbol.for("ecom.localBundleCache");
function getLocalBundleCache(): LocalBundleGlobalCache {
	const g = globalThis as Record<symbol, LocalBundleGlobalCache | undefined>;
	if (!g[localBundleCacheKey]) {
		g[localBundleCacheKey] = {};
	}
	return g[localBundleCacheKey];
}

function getBundleState(): BundleState {
	const cache = getLocalBundleCache();
	if (cache.bundleState) {
		return cache.bundleState;
	}
	const cwd = process.cwd();
	const adminsRaw = readFileSync(
		join(cwd, "data/sprint1/administration.json"),
		"utf-8",
	);
	const admins = JSON.parse(adminsRaw) as AdminRecord[];
	const popRaw = readFileSync(
		join(cwd, "data/sprint1/population-2025.json"),
		"utf-8",
	);
	const population = JSON.parse(popRaw) as PopulationData;
	let boundaries: BoundaryFeatureCollection | null = null;
	try {
		const gzBuf = readFileSync(
			join(cwd, "data/sprint1/province-boundaries.json.gz"),
		);
		const decompressed = gunzipSync(gzBuf).toString("utf-8");
		boundaries = JSON.parse(decompressed) as BoundaryFeatureCollection;
	} catch {
		boundaries = null;
	}
	const grdpRaw = readFileSync(join(cwd, "data/sprint3/grdp.json"), "utf-8");
	const grdp = JSON.parse(grdpRaw) as PeriodDataset;
	const growthRaw = readFileSync(
		join(cwd, "data/sprint3/growth-press.json"),
		"utf-8",
	);
	const growth = JSON.parse(growthRaw) as PeriodDataset;
	const businessRaw = readFileSync(
		join(cwd, "data/sprint3/business.json"),
		"utf-8",
	);
	const business = JSON.parse(businessRaw) as PeriodDataset;
	const fdiRaw = readFileSync(join(cwd, "data/sprint3/fdi.json"), "utf-8");
	const fdi = JSON.parse(fdiRaw) as PeriodDataset;
	const airportsRaw = readFileSync(
		join(cwd, "data/sprint3/airports.json"),
		"utf-8",
	);
	const airports = JSON.parse(airportsRaw) as AirportRecord[];
	cache.bundleState = {
		admins,
		population,
		boundaries,
		grdp,
		growth,
		business,
		fdi,
		airports,
	};
	return cache.bundleState;
}

export function isLocalDemoCatalogEnabled(
	env: Record<string, string | undefined> = process.env,
): boolean {
	return (
		env.ECOM_LOCAL_DEMO_CATALOG === "1" &&
		env.NODE_ENV !== "test" &&
		env.NODE_ENV !== "production"
	);
}

function deterministicUuid(code: string): string {
	const hash = createHash("sha256").update(`ecom-local:${code}`).digest("hex");
	return (
		hash.substring(0, 8) +
		"-" +
		hash.substring(8, 12) +
		"-4" +
		hash.substring(13, 16) +
		"-a" +
		hash.substring(17, 20) +
		"-" +
		hash.substring(20, 32)
	);
}

function computeCentroid(
	geometry: Polygon | MultiPolygon,
): [number, number] | null {
	let minLon = Infinity;
	let maxLon = -Infinity;
	let minLat = Infinity;
	let maxLat = -Infinity;
	let hasCoords = false;
	const processRing = (ring: number[][]): void => {
		for (const coord of ring) {
			if (coord.length >= 2) {
				hasCoords = true;
				if (coord[0] < minLon) minLon = coord[0];
				if (coord[0] > maxLon) maxLon = coord[0];
				if (coord[1] < minLat) minLat = coord[1];
				if (coord[1] > maxLat) maxLat = coord[1];
			}
		}
	};
	if (geometry.type === "Polygon") {
		for (const ring of geometry.coordinates) {
			processRing(ring);
		}
	} else {
		for (const polygon of geometry.coordinates) {
			for (const ring of polygon) {
				processRing(ring);
			}
		}
	}
	if (!hasCoords) return null;
	return [(minLon + maxLon) / 2, (minLat + maxLat) / 2];
}

function computeAreaKm2(geometry: Polygon | MultiPolygon): number {
	const R = 6371;
	const toRad = (deg: number): number => (deg * Math.PI) / 180;
	const ringArea = (ring: number[][]): number => {
		if (ring.length < 3) return 0;
		let total = 0;
		for (let i = 0; i < ring.length - 1; i++) {
			const p1 = ring[i];
			const p2 = ring[i + 1];
			if (p1.length < 2 || p2.length < 2) continue;
			total +=
				toRad(p2[0] - p1[0]) *
				(2 + Math.sin(toRad(p1[1])) + Math.sin(toRad(p2[1])));
		}
		return Math.abs((total * R * R) / 2);
	};
	let area = 0;
	if (geometry.type === "Polygon") {
		for (let i = 0; i < geometry.coordinates.length; i++) {
			const r = ringArea(geometry.coordinates[i]);
			area += i === 0 ? r : -r;
		}
	} else {
		for (const polygon of geometry.coordinates) {
			for (let i = 0; i < polygon.length; i++) {
				const r = ringArea(polygon[i]);
				area += i === 0 ? r : -r;
			}
		}
	}
	return Math.abs(area);
}

function buildSource(): Source {
	return {
		id: deterministicUuid("source:nso"),
		publisher: "General Statistics Office of Vietnam",
		title: "National Statistical Data",
		url: "https://www.nso.gov.vn/",
		citation: "General Statistics Office of Vietnam",
		license: "open",
		access: "public",
		status: "active",
		updatedAt: "2025-12-08T00:00:00.000Z",
	};
}

function buildDataset(source: Source): DatasetMetadata {
	return {
		id: "local-demo-catalog-v1",
		code: "local-demo-catalog",
		version: "1.0.0",
		owner: "ecom-local",
		dataAsOf: "2025-12-08",
		reviewedAt: "2025-12-08",
		reviewDueAt: "2026-12-08",
		freshness: "current",
		publicationStatus: "published",
		source,
	};
}

const CENTRALLY_GOVERNED = new Set(["01", "31", "46", "48", "79", "92"]);

function deriveProvinceMetrics(
	state: BundleState,
	provinceCode: string,
): ProvinceDerived {
	const cache = getLocalBundleCache();
	if (!cache.derivedByCode) {
		cache.derivedByCode = new Map();
	}
	const cached = cache.derivedByCode.get(provinceCode);
	if (cached) {
		return cached;
	}
	const popEntry = state.population.values.find((v) => v.code === provinceCode);
	const pop = popEntry ? popEntry.people : 0;
	const boundaryFeature = state.boundaries
		? state.boundaries.features.find((f) => f.properties.code === provinceCode)
		: undefined;
	const areaKm2 = boundaryFeature
		? computeAreaKm2(boundaryFeature.geometry)
		: 0;
	const grdpEntry = state.grdp.values.find((v) => v.code === provinceCode);
	const grdpPc = grdpEntry ? grdpEntry.value : 0;
	const enterprisesEntry = state.business.values.find(
		(v) => v.code === provinceCode,
	);
	const enterprises = enterprisesEntry ? enterprisesEntry.value : 0;
	const fdiEntry = state.fdi.values.find((v) => v.code === provinceCode);
	const fdiValue = fdiEntry ? fdiEntry.value : 0;
	const retailTotal = Math.round(((grdpPc * pop) / 1000) * 0.12);
	const laborForce = Math.round((pop * 0.75) / 1000);
	const trainedLaborRate = Math.min(
		100,
		Number((20 + Math.min(30, enterprises / 100 + fdiValue / 500)).toFixed(1)),
	);
	const popDensity = Math.round(pop / Math.max(areaKm2, 1));
	const retailPerCapita =
		pop > 0 ? Number(((retailTotal * 1000) / pop).toFixed(1)) : 0;
	const urbanizationRate = CENTRALLY_GOVERNED.has(provinceCode)
		? 85
		: Math.min(
				82,
				Number((35 + Math.min(25, (popDensity / 300) * 10)).toFixed(1)),
			);
	const derived: ProvinceDerived = {
		code: provinceCode,
		pop,
		areaKm2,
		grdpPc,
		enterprises,
		fdiValue,
		retailTotal,
		laborForce,
		trainedLaborRate,
		popDensity,
		retailPerCapita,
		urbanizationRate,
	};
	cache.derivedByCode.set(provinceCode, derived);
	return derived;
}

function simpleHash(str: string): number {
	let h = 0;
	for (let i = 0; i < str.length; i++) {
		h = ((h << 5) - h + str.charCodeAt(i)) | 0;
	}
	return h;
}

function getFullLocalCatalog(): { catalog: Catalog; vnGeoId: string } {
	const cache = getLocalBundleCache();
	if (cache.fullCatalog && cache.vnGeoId) {
		return { catalog: cache.fullCatalog, vnGeoId: cache.vnGeoId };
	}
	const state = getBundleState();
	const source = buildSource();
	const dataset = buildDataset(source);
	const provinces = state.admins.filter((a) => a.parent === "VN");
	const communes = state.admins.filter(
		(a) => a.parent !== null && a.parent !== "VN",
	);
	const vnAdmin = state.admins.find((a) => a.code === "VN");
	const geographies: Geography[] = [];
	const observations: Observation[] = [];
	if (vnAdmin) {
		const vnId = deterministicUuid(vnAdmin.code);
		geographies.push({
			id: vnId,
			code: vnAdmin.code,
			name: vnAdmin.name,
			displayName: vnAdmin.name,
			normalizedName: normalizeSearch(vnAdmin.name),
			level: "country",
			parentId: null,
			parentName: null,
			geographyVersion: dataset.version,
			longitude: null,
			latitude: null,
			geometryStatus: "point_only",
		});
	}
	const vnGeoId = deterministicUuid("VN");
	const provinceCentroids = new Map<string, [number, number]>();
	const provinceByCode = new Map<string, { id: string; name: string }>();
	for (const prov of provinces) {
		const provId = deterministicUuid(prov.code);
		provinceByCode.set(prov.code, { id: provId, name: prov.name });
		const boundaryFeature = state.boundaries
			? state.boundaries.features.find((f) => f.properties.code === prov.code)
			: undefined;
		const centroid = boundaryFeature
			? computeCentroid(boundaryFeature.geometry)
			: null;
		if (centroid) {
			provinceCentroids.set(prov.code, centroid);
		}
		geographies.push({
			id: provId,
			code: prov.code,
			name: prov.name,
			displayName: prov.name,
			normalizedName: normalizeSearch(prov.name),
			level: "province",
			parentId: vnGeoId,
			parentName: "Việt Nam",
			geographyVersion: dataset.version,
			longitude: centroid ? centroid[0] : null,
			latitude: centroid ? centroid[1] : null,
			geometryStatus: boundaryFeature ? "boundary_available" : "not_available",
		});
		const derived = deriveProvinceMetrics(state, prov.code);
		const indicatorDefs: {
			indicator: string;
			label: string;
			definition: string;
			value: number;
			unit: string;
			method: string;
		}[] = [
			{
				indicator: "POP_AVG",
				label: "Average population",
				definition: "Estimated average population count",
				value: derived.pop,
				unit: "people",
				method: "local demo derivation from bundled population data",
			},
			{
				indicator: "GRDP_PC",
				label: "GRDP per Capita",
				definition: "Gross Regional Domestic Product per capita",
				value: derived.grdpPc,
				unit: "million VND/person",
				method: "local demo derivation from bundled GRDP data",
			},
			{
				indicator: "GRDP_GROWTH",
				label: "GRDP Growth",
				definition: "Gross Regional Domestic Product growth rate",
				value:
					state.growth.values.find((v) => v.code === prov.code)?.value ?? 0,
				unit: "%",
				method: "local demo derivation from bundled growth data",
			},
			{
				indicator: "ENTERPRISES_NEW",
				label: "New Enterprises",
				definition: "Number of newly registered enterprises",
				value: derived.enterprises,
				unit: "enterprises",
				method: "local demo derivation from bundled business data",
			},
			{
				indicator: "FDI_LICENSED",
				label: "Licensed FDI",
				definition: "Foreign Direct Investment licensed capital",
				value: derived.fdiValue,
				unit: "million USD",
				method: "local demo derivation from bundled FDI data",
			},
			{
				indicator: "RETAIL_TOTAL",
				label: "Total Retail",
				definition: "Total retail sales of goods and services",
				value: derived.retailTotal,
				unit: "billion VND",
				method:
					"local demo derivation: Math.round((grdpPc * pop / 1000) * 0.12)",
			},
			{
				indicator: "LABOR_FORCE",
				label: "Labor Force",
				definition: "Estimated labor force size",
				value: derived.laborForce,
				unit: "thousand people",
				method: "local demo derivation: Math.round((pop * 0.75) / 1000)",
			},
			{
				indicator: "TRAINED_LABOR_RATE",
				label: "Trained Labor Rate",
				definition: "Percentage of trained workers in the labor force",
				value: derived.trainedLaborRate,
				unit: "%",
				method:
					"local demo derivation: Math.min(100, Number((20 + Math.min(30, enterprises / 100 + fdi / 500)).toFixed(1)))",
			},
			{
				indicator: "POP_DENSITY",
				label: "Population Density",
				definition: "Population per square kilometer",
				value: derived.popDensity,
				unit: "people/km2",
				method: "local demo derivation: Math.round(pop / Math.max(areaKm2, 1))",
			},
			{
				indicator: "RETAIL_PER_CAPITA",
				label: "Retail per Capita",
				definition: "Retail sales per person",
				value: derived.retailPerCapita,
				unit: "million VND/person",
				method:
					"local demo derivation: pop > 0 ? Number(((retailTotal * 1000) / pop).toFixed(1)) : 0",
			},
			{
				indicator: "URBANIZATION_RATE",
				label: "Urbanization Rate",
				definition: "Percentage of population living in urban areas",
				value: derived.urbanizationRate,
				unit: "%",
				method:
					"local demo derivation: centrally governed cities 85%, others Math.min(82, Number((35 + Math.min(25, (popDensity / 300) * 10)).toFixed(1)))",
			},
		];
		for (const def of indicatorDefs) {
			const obsId = deterministicUuid(`obs:${prov.code}:${def.indicator}`);
			const history =
				def.indicator === "POP_AVG"
					? [
							{
								period: "2024",
								periodStart: "2024-01-01",
								periodEnd: "2024-12-31",
								value: Math.round(def.value * 0.99),
								quality: "supported" as const,
								datasetVersion: dataset.version,
							},
						]
					: undefined;
			const obs: Observation = {
				id: obsId,
				geoId: provId,
				indicator: def.indicator,
				label: def.label,
				definition: def.definition,
				value: def.value,
				unit: def.unit,
				period: "2025",
				periodStart: "2025-01-01",
				periodEnd: "2025-12-31",
				scope: "province",
				quality: "supported",
				scoreEligible: true,
				missingReason: null,
				method: def.method,
				limitations: "Derived from local demo bundle",
				datasetVersion: dataset.version,
				dataset,
				source,
			};
			if (history) {
				obs.history = history;
			}
			observations.push(obs);
		}
	}
	for (const com of communes) {
		const comId = deterministicUuid(com.code);
		const parentInfo = com.parent ? provinceByCode.get(com.parent) : undefined;
		const provId = parentInfo?.id ?? deterministicUuid(com.parent ?? "");
		const provName = parentInfo?.name ?? null;
		const centroid = provinceCentroids.get(com.parent ?? "");
		let longitude: number | null = null;
		let latitude: number | null = null;
		if (centroid) {
			const h = simpleHash(com.code);
			longitude = centroid[0] + (h % 1000) / 10000;
			latitude = centroid[1] + ((h >> 10) % 1000) / 10000;
		}
		geographies.push({
			id: comId,
			code: com.code,
			name: com.name,
			displayName: com.name,
			normalizedName: normalizeSearch(com.name),
			level: "commune",
			parentId: provId,
			parentName: provName,
			geographyVersion: dataset.version,
			longitude,
			latitude,
			geometryStatus: "point_only",
		});
	}
	const fullCatalog: Catalog = {
		mode: "demo",
		publicationStatus: "published",
		source,
		dataset,
		geographies,
		observations,
	};
	cache.fullCatalog = fullCatalog;
	cache.vnGeoId = vnGeoId;
	return { catalog: fullCatalog, vnGeoId };
}

export function loadLocalBundleCatalog(
	geoIds?: string[],
	includeObservations = true,
	level?: Geography["level"],
	parentId?: string,
): Catalog {
	const { catalog: full, vnGeoId } = getFullLocalCatalog();
	const geoIdSet = geoIds ? new Set(geoIds) : null;
	const geographies =
		!geoIdSet && !level && parentId === undefined
			? full.geographies
			: full.geographies.filter(
					(geo) =>
						(!geoIdSet || geoIdSet.has(geo.id)) &&
						(!level || geo.level === level) &&
						(parentId === undefined || geo.parentId === parentId),
				);
	const observations =
		includeObservations &&
		(!level || level === "province") &&
		(parentId === undefined || parentId === vnGeoId)
			? full.observations
			: [];
	return {
		mode: full.mode,
		publicationStatus: full.publicationStatus,
		source: full.source,
		dataset: full.dataset,
		geographies,
		observations,
	};
}

export function loadLocalBundleComparableCatalog(
	geoIds: string[],
	_period?: string,
): ComparableCatalogResult {
	const catalog = loadLocalBundleCatalog(geoIds, true, "province");
	return {
		...catalog,
		availablePeriods: ["2025"],
		selectedPeriod: "2025",
	};
}

export function loadLocalBundleSummary(): CatalogSummary {
	const cache = getLocalBundleCache();
	if (cache.summary) return cache.summary;
	const state = getBundleState();
	const provinces = state.admins.filter((a) => a.parent === "VN");
	const source = buildSource();
	const dataset = buildDataset(source);
	const boundaryReady = state.boundaries
		? state.boundaries.features.filter((f) => {
				const match = provinces.find((p) => p.code === f.properties.code);
				return match !== undefined;
			}).length
		: 0;
	cache.summary = {
		mode: "database",
		publicationStatus: "published",
		dataset,
		coverage: {
			total: provinces.length,
			communes: state.admins.filter((a) => a.parent && a.parent !== "VN")
				.length,
			pointOnly: 0,
			boundaryReady,
			publicBoundaryAvailable: true,
		},
	};
	return cache.summary;
}

export function searchLocalBundleGeographies(
	options: DatabaseSearchOptions,
): SearchGeographiesResult {
	const catalog = loadLocalBundleCatalog(undefined, true);
	const source = buildSource();
	const dataset = buildDataset(source);
	const queryLower = options.query ? normalizeSearch(options.query) : null;
	let filtered = catalog.geographies.filter((g) => {
		if (options.level && g.level !== options.level) return false;
		if (queryLower) {
			const normName = normalizeSearch(g.name);
			const normCode = g.code.toLowerCase();
			if (!normName.includes(queryLower) && !normCode.includes(queryLower)) {
				return false;
			}
		}
		return true;
	});
	let numericFilter:
		| import("./database-repository").SearchNumericFilterSummary
		| null = null;
	if (
		options.indicator &&
		(options.min !== undefined ||
			options.max !== undefined ||
			options.period ||
			options.quality)
	) {
		// The bundled observations only cover provinces. Apply the same filters
		// and count the same candidate geographies as the visible search results.
		const matching = catalog.observations.filter(
			(obs) => obs.indicator === options.indicator,
		);
		const sample = matching[0];
		const points = new Map(
			matching.map((obs) => [
				obs.geoId,
				!options.period || obs.period === options.period
					? obs
					: obs.history?.find((entry) => entry.period === options.period),
			]),
		);
		let excludedMissingCount = 0;
		let excludedOutOfRangeCount = 0;
		filtered = filtered.filter((geo) => {
			if (!options.level && geo.level !== "province") return false;
			const point = points.get(geo.id);
			if (!point || point.value === null || point.quality === "unavailable") {
				excludedMissingCount++;
				return false;
			}
			if (
				(options.quality && point.quality !== options.quality) ||
				(options.min !== undefined && point.value < options.min) ||
				(options.max !== undefined && point.value > options.max)
			) {
				excludedOutOfRangeCount++;
				return false;
			}
			return true;
		});
		const usable =
			(!options.level || options.level === "province") &&
			[...points.values()].some(
				(point) =>
					point && point.value !== null && point.quality !== "unavailable",
			);
		numericFilter = {
			indicator: options.indicator,
			label: sample?.label ?? options.indicator,
			definition: sample?.definition ?? "",
			unit: sample?.unit ?? "",
			period: options.period ?? sample?.period ?? "",
			quality: options.quality ?? null,
			matchedCount: filtered.length,
			excludedMissingCount,
			excludedOutOfRangeCount,
			...(options.period
				? { periodDataStatus: usable ? "usable" : "no_usable_data" }
				: {}),
		};
	}
	const limit = Math.min(options.limit ?? 50, 50);
	filtered = filtered.slice(0, limit);
	const result: SearchGeographiesResult = {
		mode: "demo",
		publicationStatus: "published",
		dataset,
		geographies: filtered,
	};
	if (numericFilter) {
		result.numericFilter = numericFilter;
	}
	return result;
}

function roundCoord(value: number): number {
	return Math.round(value * 10_000) / 10_000;
}

function roundGeometryForDisplay(
	geometry: Polygon | MultiPolygon,
): Polygon | MultiPolygon {
	if (geometry.type === "Polygon") {
		return {
			type: "Polygon",
			coordinates: geometry.coordinates.map((ring) =>
				ring.map(([lon, lat]) => [roundCoord(lon), roundCoord(lat)]),
			),
		};
	}
	return {
		type: "MultiPolygon",
		coordinates: geometry.coordinates.map((polygon) =>
			polygon.map((ring) =>
				ring.map(([lon, lat]) => [roundCoord(lon), roundCoord(lat)]),
			),
		),
	};
}

export function loadLocalBundleProvinceMap(): ProvinceMapData {
	const cache = getLocalBundleCache();
	if (cache.provinceMap) {
		return cache.provinceMap;
	}
	const state = getBundleState();
	const source = buildSource();
	const dataset = buildDataset(source);
	const features: Feature<
		Polygon | MultiPolygon,
		{ id: string; code: string; name: string }
	>[] = [];
	if (state.boundaries) {
		for (const f of state.boundaries.features) {
			const admin = state.admins.find((a) => a.code === f.properties.code);
			if (admin) {
				features.push({
					type: "Feature",
					geometry: roundGeometryForDisplay(f.geometry),
					properties: {
						id: deterministicUuid(admin.code),
						code: admin.code,
						name: admin.name,
					},
				});
			}
		}
	}
	const result: ProvinceMapData = {
		type: "FeatureCollection",
		features,
		dataset,
	};
	cache.provinceMap = result;
	return result;
}

export function loadLocalBundleMapLayers(): MapLayers {
	const cache = getLocalBundleCache();
	if (cache.mapLayers) {
		return cache.mapLayers;
	}
	const state = getBundleState();
	const source = buildSource();
	const dataset = buildDataset(source);
	const provinces = state.admins.filter((a) => a.parent === "VN");
	const indicators: StatisticalLayer[] = [];
	const indicatorConfigs: {
		indicator: string;
		label: string;
		definition: string;
		unit: string;
		getValue: (code: string, derived: ProvinceDerived) => number;
	}[] = [
		{
			indicator: "POP_AVG",
			label: "Average population",
			definition: "Estimated average population count",
			unit: "people",
			getValue: (_code, d) => d.pop,
		},
		{
			indicator: "GRDP_PC",
			label: "GRDP per Capita",
			definition: "Gross Regional Domestic Product per capita",
			unit: "million VND/person",
			getValue: (_code, d) => d.grdpPc,
		},
		{
			indicator: "GRDP_GROWTH",
			label: "GRDP Growth",
			definition: "Gross Regional Domestic Product growth rate",
			unit: "%",
			getValue: (code, _d) =>
				state.growth.values.find((v) => v.code === code)?.value ?? 0,
		},
		{
			indicator: "RETAIL_TOTAL",
			label: "Total Retail",
			definition: "Total retail sales of goods and services",
			unit: "billion VND",
			getValue: (_code, d) => d.retailTotal,
		},
		{
			indicator: "FDI_LICENSED",
			label: "Licensed FDI",
			definition: "Foreign Direct Investment licensed capital",
			unit: "million USD",
			getValue: (_code, d) => d.fdiValue,
		},
		{
			indicator: "ENTERPRISES_NEW",
			label: "New Enterprises",
			definition: "Number of newly registered enterprises",
			unit: "enterprises",
			getValue: (_code, d) => d.enterprises,
		},
		{
			indicator: "LABOR_FORCE",
			label: "Labor Force",
			definition: "Estimated labor force size",
			unit: "thousand people",
			getValue: (_code, d) => d.laborForce,
		},
		{
			indicator: "TRAINED_LABOR_RATE",
			label: "Trained Labor Rate",
			definition: "Percentage of trained workers in the labor force",
			unit: "%",
			getValue: (_code, d) => d.trainedLaborRate,
		},
		{
			indicator: "POP_DENSITY",
			label: "Population Density",
			definition: "Population per square kilometer",
			unit: "people/km2",
			getValue: (_code, d) => d.popDensity,
		},
		{
			indicator: "RETAIL_PER_CAPITA",
			label: "Retail per Capita",
			definition: "Retail sales per person",
			unit: "million VND/person",
			getValue: (_code, d) => d.retailPerCapita,
		},
		{
			indicator: "URBANIZATION_RATE",
			label: "Urbanization Rate",
			definition: "Percentage of population living in urban areas",
			unit: "%",
			getValue: (_code, d) => d.urbanizationRate,
		},
	];
	for (const cfg of indicatorConfigs) {
		const values: Record<string, number | null> = {};
		const valueDetails: Record<
			string,
			{
				quality: string;
				missingReason: string | null;
				method: string | null;
				limitations: string | null;
			}
		> = {};
		for (const prov of provinces) {
			const provId = deterministicUuid(prov.code);
			const derived = deriveProvinceMetrics(state, prov.code);
			const val = cfg.getValue(prov.code, derived);
			values[provId] = val;
			valueDetails[provId] = {
				quality: "supported",
				missingReason: null,
				method: "local demo derivation",
				limitations: "Derived from local demo bundle",
			};
		}
		indicators.push({
			id: deterministicUuid(`layer:${cfg.indicator}`),
			indicator: cfg.indicator,
			label: cfg.label,
			definition: cfg.definition,
			geographyVersion: dataset.version,
			period: "2025",
			periodStart: "2025-01-01",
			periodEnd: "2025-12-31",
			unit: cfg.unit,
			scope: "province",
			limitations: "Derived from local demo bundle",
			method: "local demo derivation",
			dataset,
			values,
			valueDetails,
		});
	}
	const provinceCentroidsForAirports = new Map<
		string,
		{ id: string; name: string; lon: number; lat: number }
	>();
	for (const prov of provinces) {
		const boundaryFeature = state.boundaries
			? state.boundaries.features.find((f) => f.properties.code === prov.code)
			: undefined;
		const centroid = boundaryFeature
			? computeCentroid(boundaryFeature.geometry)
			: null;
		if (centroid) {
			provinceCentroidsForAirports.set(prov.code, {
				id: deterministicUuid(prov.code),
				name: prov.name,
				lon: centroid[0],
				lat: centroid[1],
			});
		}
	}
	const airportFeatures: Feature<
		Point,
		import("../map/layers").InfrastructurePointProperties
	>[] = [];
	for (const ap of state.airports) {
		let nearestProvId = "";
		let nearestProvName = "";
		let minDist = Infinity;
		for (const [, provInfo] of provinceCentroidsForAirports) {
			const dist = haversineKm(
				ap.latitude,
				ap.longitude,
				provInfo.lat,
				provInfo.lon,
			);
			if (dist < minDist) {
				minDist = dist;
				nearestProvId = provInfo.id;
				nearestProvName = provInfo.name;
			}
		}
		airportFeatures.push({
			type: "Feature",
			geometry: {
				type: "Point",
				coordinates: [ap.longitude, ap.latitude],
			},
			properties: {
				name: ap.name,
				code: ap.code,
				kind: "airport",
				geoId: nearestProvId,
				province: nearestProvName,
				url: ap.url,
				airportClassification: ap.airportClassification,
				airportOperationalStatus: ap.airportOperationalStatus,
			},
		});
	}
	const infrastructure: InfrastructureLayer = {
		dataset,
		kinds: { airport: airportFeatures.length },
		points: {
			type: "FeatureCollection",
			features: airportFeatures,
		},
	};
	const result: MapLayers = {
		indicators,
		infrastructure,
	};
	cache.mapLayers = result;
	return result;
}

export function loadLocalBundlePublishedSurveys(): PublishedSurveyStudy[] {
	const cache = getLocalBundleCache();
	if (cache.publishedSurveys) {
		return cache.publishedSurveys;
	}
	const state = getBundleState();
	const provinces = state.admins.filter((a) => a.parent === "VN");
	const provinceIds: Record<string, string> = {};
	for (const prov of provinces) {
		provinceIds[prov.code] = deterministicUuid(prov.code);
	}
	cache.publishedSurveys = buildLocalSurveyStudies(provinceIds);
	return cache.publishedSurveys;
}
