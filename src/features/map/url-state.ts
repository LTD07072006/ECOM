import { ECOMMERCE_INDICATOR_CODES } from "./ecommerce-layers";
import {
	type LayerFilter,
	parseFilterBound,
	readFilterInputs,
} from "./filters";
import {
	MAX_ADDITIONAL_CRITERIA,
	type ResearchCriterion,
} from "./map-research";
import { isProvincial2026Id } from "./provincial-2026";
import { TIME_SERIES_YEARS, type TimeSeriesYear } from "./time-series";

export type MapViewState = {
	layer: string;
	year?: TimeSeriesYear;
	province: string;
	filter: LayerFilter;
	airports: boolean;
	criteria?: ResearchCriterion[];
	retail?: boolean;
};

export const BOUNDARIES_LAYER = "boundaries";

/** Query keys this workspace writes; `compare` has its own caller-owned writer. */
export const MAP_OWNED_PARAMS = [
	"layer",
	"year",
	"province",
	"min",
	"max",
	"airports",
	"filters",
	"retail",
	"regionA",
	"regionB",
] as const;

const uuidPattern =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const maxLayerIdLength = 400;
const maxLayerPartLength = 120;

/**
 * Layer identifiers are JSON tuples produced by the map repository, registered derived indicators and the explicit
 * "boundaries" sentinel for boundary-only mode. Reject anything else so a shared link
 * cannot inject arbitrary text into the layer select.
 */
export function parseLayerId(value: string | null): string {
	if (!value || value.length > maxLayerIdLength) return "";
	if (uuidPattern.test(value)) return value.toLowerCase();
	if (
		value === BOUNDARIES_LAYER ||
		isProvincial2026Id(value) ||
		ECOMMERCE_INDICATOR_CODES.some((code) => value === `ecom-derived::${code}`)
	)
		return value;
	try {
		const parsed: unknown = JSON.parse(value);
		if (!Array.isArray(parsed) || parsed.length !== 6) return "";
		if (
			!parsed.every(
				(part) =>
					typeof part === "string" &&
					part.length > 0 &&
					part.length <= maxLayerPartLength,
			)
		)
			return "";
		return value;
	} catch {
		return "";
	}
}

export function readMapState(search: string): MapViewState {
	const params = new URLSearchParams(search);
	const layer = parseLayerId(params.get("layer"));
	const year =
		TIME_SERIES_YEARS.find((y) => String(y) === params.get("year")) ??
		(isProvincial2026Id(layer) ? 2026 : undefined);
	const province = params.get("province") ?? "";
	const criteria = readCriteria(params.get("filters"));
	return {
		layer,
		...(year ? { year } : {}),
		province: uuidPattern.test(province) ? province.toLowerCase() : "",
		filter: {
			min: parseFilterBound(params.get("min") ?? ""),
			max: parseFilterBound(params.get("max") ?? ""),
		},
		airports: params.get("airports") === "1",
		...(criteria.length > 0 ? { criteria } : {}),
		...(params.get("retail") === "1" ? { retail: true } : {}),
	};
}

function readCriteria(raw: string | null): ResearchCriterion[] {
	if (!raw || raw.length > 1400) return [];
	try {
		const entries: unknown = JSON.parse(raw);
		if (!Array.isArray(entries)) return [];
		return entries.slice(0, MAX_ADDITIONAL_CRITERIA).flatMap((entry) => {
			if (!Array.isArray(entry) || entry.length !== 3) return [];
			const [id, min, max] = entry;
			const layerId = typeof id === "string" ? parseLayerId(id) : "";
			if (
				!layerId ||
				layerId === BOUNDARIES_LAYER ||
				(min !== null && !Number.isFinite(min)) ||
				(max !== null && !Number.isFinite(max))
			)
				return [];
			const inputs = readFilterInputs(
				min === null ? "" : String(min),
				max === null ? "" : String(max),
			);
			return inputs.active && !inputs.invalid && !inputs.inverted
				? [
						{
							layerId,
							min: min === null ? "" : String(min),
							max: max === null ? "" : String(max),
						},
					]
				: [];
		});
	} catch {
		return [];
	}
}

export function mapStateQuery(state: MapViewState): string {
	const params = new URLSearchParams();
	if (state.layer) params.set("layer", state.layer);
	if (state.year) params.set("year", String(state.year));
	if (state.province) params.set("province", state.province);
	if (state.filter.min !== null) params.set("min", String(state.filter.min));
	if (state.filter.max !== null) params.set("max", String(state.filter.max));
	if (state.airports) params.set("airports", "1");
	const active = state.criteria
		?.slice(0, MAX_ADDITIONAL_CRITERIA)
		.flatMap((criterion) => {
			const inputs = readFilterInputs(criterion.min, criterion.max);
			const id = parseLayerId(criterion.layerId);
			return id &&
				id !== BOUNDARIES_LAYER &&
				inputs.active &&
				!inputs.invalid &&
				!inputs.inverted
				? [[id, inputs.filter.min, inputs.filter.max]]
				: [];
		});
	if (active?.length) params.set("filters", JSON.stringify(active));
	if (state.retail) params.set("retail", "1");
	return params.toString();
}

function parseUuidList(raw: string | null, limit: number): string[] {
	if (!raw) return [];
	const seen = new Set<string>();
	const result: string[] = [];
	for (const part of raw.split(",")) {
		const candidate = part.trim().toLowerCase();
		if (!uuidPattern.test(candidate) || seen.has(candidate)) continue;
		seen.add(candidate);
		result.push(candidate);
		if (result.length >= limit) break;
	}
	return result;
}

export function readCompareIds(search: string): string[] {
	const params = new URLSearchParams(search);
	const ids = parseUuidList(params.get("compare"), 3);
	return ids.length >= 2 && ids.length <= 3 ? ids : [];
}

export function compareQuery(ids: readonly string[]): string {
	const valid = parseUuidList(ids.join(","), 3);
	if (valid.length < 2) return "";
	return new URLSearchParams({ compare: valid.join(",") }).toString();
}

export function readRegionIds(search: string): [string[], string[]] {
	const params = new URLSearchParams(search);
	const regionA = parseUuidList(params.get("regionA"), 10);
	const seenA = new Set(regionA);
	const regionB = parseUuidList(params.get("regionB"), 10).filter(
		(id) => !seenA.has(id),
	);
	return [regionA, regionB];
}

export function regionQueryParams(
	regions: readonly [readonly string[], readonly string[]],
): {
	regionA: string | null;
	regionB: string | null;
} {
	const a = parseUuidList(regions[0].join(","), 10);
	const seenA = new Set(a);
	const b = parseUuidList(regions[1].join(","), 10).filter(
		(id) => !seenA.has(id),
	);
	return {
		regionA: a.length > 0 ? a.join(",") : null,
		regionB: b.length > 0 ? b.join(",") : null,
	};
}
