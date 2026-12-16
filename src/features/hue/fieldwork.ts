import { type Coordinates, radiusCircle } from "./map-tools";
import type { Data, Selection } from "./model";
import { extraSights } from "./sights-data";
import { type ShareSelection, shareDatasets } from "./share-state";
import {
	type WemapMap,
	wemapBounds,
	wemapFindFeature,
	wemapFitOptions,
} from "./wemap-map";

export const passportKey = "hue-passport-stops-v1";

export function stopIds(stops: Selection[]): ShareSelection[] {
	const refs = new Map<string, ShareSelection>();
	for (const { dataset, feature } of stops) {
		const id = feature.properties?.id;
		if (typeof id === "string" && id)
			refs.set(`${dataset}:${id}`, { dataset, id });
	}
	return [...refs.values()];
}

export function readStops(raw: string | null): ShareSelection[] {
	try {
		const parsed = JSON.parse(raw ?? "[]");
		return Array.isArray(parsed)
			? parsed.filter(
					(ref) =>
						shareDatasets.includes(ref?.dataset) &&
						typeof ref.id === "string" &&
						ref.id,
				)
			: [];
	} catch {
		return [];
	}
}

export function resolveStops(refs: ShareSelection[], data: Data): Selection[] {
	return refs.flatMap(({ dataset, id }) => {
		const feature =
			wemapFindFeature(data, dataset, id) ??
			(dataset === "pois" && extraSights.find((f) => f.properties?.id === id));
		return feature ? [{ dataset, feature }] : [];
	});
}

export function fieldGeometry(
	pins: Coordinates[],
	radius: number,
	places: Selection[],
): GeoJSON.FeatureCollection {
	const features: GeoJSON.Feature[] = places.map(({ feature }) => ({
		type: "Feature",
		geometry: feature.geometry,
		properties: { color: "#aa365c" },
	}));
	for (const [i, pin] of pins.entries()) {
		const ring = radiusCircle(pin, radius);
		if (!ring) continue;
		const color = ["#802765", "#964100", "#00545d"][i];
		features.push(
			{ ...ring, properties: { color } },
			{
				type: "Feature",
				geometry: { type: "Point", coordinates: [pin.lon, pin.lat] },
				properties: { letter: "ABC"[i], color },
			},
		);
	}
	return { type: "FeatureCollection", features };
}

export function fitField(
	map: WemapMap | null,
	geometry: GeoJSON.FeatureCollection,
) {
	const box = wemapBounds(geometry);
	if (!map || !box) return;
	const { bounds, maxZoom, padding } = wemapFitOptions(box);
	map.fitBounds(bounds as never, { maxZoom, padding, duration: 0 });
}

const fieldSource = "hue-field";
/** The comparison sites' own source: a pin edit never rewrites the survey. */
export const hueSitesPinSourceId = "hue-sites-pins";

type FieldLayer = Record<string, unknown> & { id: string };

const fieldLayers: FieldLayer[] = [
	{
		id: "field-area",
		type: "fill",
		filter: ["==", ["geometry-type"], "Polygon"],
		paint: { "fill-color": ["get", "color"], "fill-opacity": 0.12 },
	},
	{
		id: "field-edge",
		type: "line",
		filter: ["!=", ["geometry-type"], "Point"],
		paint: { "line-color": ["get", "color"], "line-width": 2 },
	},
	{
		id: "field-points",
		type: "circle",
		filter: ["==", ["geometry-type"], "Point"],
		paint: {
			"circle-radius": 8,
			"circle-color": ["get", "color"],
			"circle-stroke-color": "white",
			"circle-stroke-width": 2,
		},
	},
];

const sitesPinLayers: FieldLayer[] = [
	{
		id: "field-pin-circle",
		type: "circle",
		paint: {
			"circle-radius": 13,
			"circle-color": ["get", "color"],
			"circle-stroke-color": "white",
			"circle-stroke-width": 2,
		},
	},
	{
		id: "field-letters",
		type: "symbol",
		layout: {
			"text-field": ["get", "letter"],
			"text-font": ["Arial Bold"],
			"text-size": 15,
			"text-allow-overlap": true,
		},
		paint: { "text-color": "white" },
	},
];

/** Creates one source with its layers on first use, then only replaces its data. */
function drawSource(
	map: WemapMap,
	id: string,
	data: GeoJSON.FeatureCollection,
	layers: FieldLayer[],
) {
	const existing = map.getSource(id) as
		| { setData: (data: GeoJSON.FeatureCollection) => void }
		| undefined;
	if (existing) {
		existing.setData(data);
		return;
	}
	if (!data.features.length) return;
	map.addSource(id, { type: "geojson", data });
	for (const layer of layers)
		map.addLayer({ ...layer, source: id } as Parameters<
			WemapMap["addLayer"]
		>[0]);
}

/**
 * Draws one fieldwork state: the survey rings and picked places on `hue-field`,
 * the A/B/C comparison marks on `hue-sites-pins`. Two sources keep a pin edit
 * from rewriting the survey, and neither touches the 30 444-segment road source.
 */
export function drawField(
	map: WemapMap | null,
	data: GeoJSON.FeatureCollection,
) {
	if (!map) return;
	const pins = data.features.filter(
		(feature) => feature.properties?.letter !== undefined,
	);
	const areas = data.features.filter(
		(feature) => feature.properties?.letter === undefined,
	);
	drawSource(
		map,
		fieldSource,
		{ type: "FeatureCollection", features: areas },
		fieldLayers,
	);
	drawSource(
		map,
		hueSitesPinSourceId,
		{ type: "FeatureCollection", features: pins },
		sitesPinLayers,
	);
}
