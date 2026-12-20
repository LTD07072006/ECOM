import type { HueRoute } from "../hue-routing";
import { radiusCircle } from "../map-tools";
import type { Coordinates } from "../points";

export const FIELDWORK_WEMAP_OVERLAY_SOURCE = "fieldwork-overlays";

export type FieldworkOverlayLayer = {
	id: string;
	type: string;
	source: string;
	filter?: readonly unknown[];
	paint: Record<string, unknown>;
	layout?: Record<string, unknown>;
};

export const FIELDWORK_WEMAP_OVERLAY_LAYERS: readonly FieldworkOverlayLayer[] =
	[
		{
			id: "fieldwork-overlay-centers-fill",
			type: "fill",
			source: FIELDWORK_WEMAP_OVERLAY_SOURCE,
			filter: ["==", ["get", "role"], "center"],
			paint: { "fill-color": "#0f766e", "fill-opacity": 0.08 },
		},
		{
			id: "fieldwork-overlay-centers-line",
			type: "line",
			source: FIELDWORK_WEMAP_OVERLAY_SOURCE,
			filter: ["==", ["get", "role"], "center"],
			paint: {
				"line-color": "#0f766e",
				"line-width": 1.8,
				"line-dasharray": [3, 3],
			},
		},
		{
			id: "fieldwork-overlay-corridor-line",
			type: "line",
			source: FIELDWORK_WEMAP_OVERLAY_SOURCE,
			filter: ["==", ["get", "role"], "corridor"],
			paint: {
				"line-color": "#0f766e",
				"line-width": 6,
				"line-opacity": 0.9,
				"line-cap": "round",
			},
			layout: { "line-cap": "round", "line-join": "round" },
		},
		{
			id: "fieldwork-overlay-gps-fill",
			type: "fill",
			source: FIELDWORK_WEMAP_OVERLAY_SOURCE,
			filter: ["==", ["get", "role"], "gps-accuracy"],
			paint: { "fill-color": "#1a73e8", "fill-opacity": 0.14 },
		},
		{
			id: "fieldwork-overlay-gps-line",
			type: "line",
			source: FIELDWORK_WEMAP_OVERLAY_SOURCE,
			filter: ["==", ["get", "role"], "gps-accuracy"],
			paint: { "line-color": "#1a73e8", "line-width": 1.5 },
		},
		{
			id: "fieldwork-overlay-route-estimate",
			type: "line",
			source: FIELDWORK_WEMAP_OVERLAY_SOURCE,
			filter: [
				"all",
				["==", ["get", "role"], "route"],
				["==", ["get", "estimate"], true],
			],
			paint: {
				"line-color": "#5f6b7a",
				"line-width": 3.5,
				"line-dasharray": [4, 4],
				"line-cap": "round",
			},
			layout: { "line-cap": "round", "line-join": "round" },
		},
		{
			id: "fieldwork-overlay-route-live",
			type: "line",
			source: FIELDWORK_WEMAP_OVERLAY_SOURCE,
			filter: [
				"all",
				["==", ["get", "role"], "route"],
				["==", ["get", "estimate"], false],
			],
			paint: {
				"line-color": "#1a73e8",
				"line-width": 5,
				"line-cap": "round",
				"line-join": "round",
			},
			layout: { "line-cap": "round", "line-join": "round" },
		},
		{
			id: "fieldwork-overlay-gps-point",
			type: "circle",
			source: FIELDWORK_WEMAP_OVERLAY_SOURCE,
			filter: ["==", ["get", "role"], "gps-point"],
			paint: {
				"circle-radius": 8,
				"circle-color": "#ffffff",
				"circle-stroke-color": "#1a73e8",
				"circle-stroke-width": 2.5,
			},
		},
	];

type FieldworkGpsOverlay = {
	status: string;
	coords?: [number, number];
	accuracyMeters?: number;
};

export function fieldworkOverlayCollection({
	corridorFeatures = [],
	centers = [],
	radiusKm,
	route = null,
	gps,
}: {
	corridorFeatures?: readonly GeoJSON.Feature[];
	centers?: readonly Coordinates[];
	radiusKm?: number;
	route?: HueRoute | null;
	gps: FieldworkGpsOverlay;
}): GeoJSON.FeatureCollection {
	const features: GeoJSON.Feature[] = [];

	for (const feature of corridorFeatures) {
		if (!feature.geometry) continue;
		features.push({
			type: "Feature",
			properties: { ...(feature.properties ?? {}), role: "corridor" },
			geometry: feature.geometry,
		});
	}

	for (const center of centers) {
		const circle = radiusCircle(center, radiusKm ?? 0);
		if (!circle) continue;
		features.push({
			type: "Feature",
			properties: { ...(circle.properties ?? {}), role: "center" },
			geometry: circle.geometry,
		});
	}

	if (route && route.geometry.coordinates.length >= 2) {
		features.push({
			type: "Feature",
			properties: { role: "route", estimate: Boolean(route.estimate) },
			geometry: route.geometry,
		});
	}

	if (gps.status === "active" && gps.coords) {
		const [lat, lon] = gps.coords;
		const accuracyKm =
			Math.max(5, Math.min(2000, gps.accuracyMeters ?? 15)) / 1000;
		const circle = radiusCircle({ lat, lon }, accuracyKm);
		if (circle) {
			features.push({
				type: "Feature",
				properties: { ...(circle.properties ?? {}), role: "gps-accuracy" },
				geometry: circle.geometry,
			});
		}
		features.push({
			type: "Feature",
			properties: { role: "gps-point" },
			geometry: { type: "Point", coordinates: [lon, lat] },
		});
	}

	return { type: "FeatureCollection", features };
}
