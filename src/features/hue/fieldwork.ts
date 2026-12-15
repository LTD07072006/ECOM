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

const source = "hue-field";
// One additional source keeps the two-centre survey and its URL independent.
export function drawField(
	map: WemapMap | null,
	data: GeoJSON.FeatureCollection,
) {
	if (!map) return;
	const existing = map.getSource(source) as
		| { setData: (data: GeoJSON.FeatureCollection) => void }
		| undefined;
	if (existing) {
		existing.setData(data);
		return;
	}
	if (!data.features.length) return;
	map.addSource(source, { type: "geojson", data });
	const color = ["get", "color"];
	const layers = [
		{
			id: "field-area",
			type: "fill",
			filter: ["==", ["geometry-type"], "Polygon"],
			paint: { "fill-color": color, "fill-opacity": 0.12 },
		},
		{
			id: "field-edge",
			type: "line",
			filter: ["!=", ["geometry-type"], "Point"],
			paint: { "line-color": color, "line-width": 2 },
		},
		{
			id: "field-points",
			type: "circle",
			filter: ["==", ["geometry-type"], "Point"],
			paint: {
				"circle-radius": ["case", ["has", "letter"], 13, 8],
				"circle-color": color,
				"circle-stroke-color": "white",
				"circle-stroke-width": 2,
			},
		},
		{
			id: "field-letters",
			type: "symbol",
			filter: ["has", "letter"],
			layout: {
				"text-field": ["get", "letter"],
				"text-font": ["Arial Bold"],
				"text-size": 15,
				"text-allow-overlap": true,
			},
			paint: { "text-color": "white" },
		},
	];
	for (const layer of layers)
		map.addLayer({ ...layer, source } as Parameters<WemapMap["addLayer"]>[0]);
}
