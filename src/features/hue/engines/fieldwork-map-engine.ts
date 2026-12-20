/**
 * Shared camera/engine helpers for the Fieldwork map. Leaflet uses 256 px
 * tiles and the WeMap (WebGL) SDK uses 512 px tiles, so the same visual scale
 * is one zoom level apart; bounds are also handed over so a switch preserves
 * the exact visible area rather than trusting a copied zoom number.
 */
export type FieldworkMapEngine = "leaflet" | "wemap";

export type FieldworkCameraBounds = {
	west: number;
	south: number;
	east: number;
	north: number;
};

export type FieldworkMapCamera = {
	source: FieldworkMapEngine;
	/** GeoJSON/WGS84 `[lon, lat]`. */
	center: [number, number];
	zoom: number;
	bounds: FieldworkCameraBounds | null;
};

export type FieldworkMapControl = {
	zoomIn(): void;
	zoomOut(): void;
	fitView(): void;
};

export type WeMapFieldworkFailure =
	| "timeout"
	| "sdk"
	| "basemap"
	| "unsupported";

export const FIELDWORK_WEMAP_MOUNT_TIMEOUT_MS = 15_000;

/** Converts one engine's zoom scale into the other's. */
export function convertFieldworkZoom(
	from: FieldworkMapEngine,
	to: FieldworkMapEngine,
	zoom: number,
): number {
	if (from === to || !Number.isFinite(zoom)) return zoom;
	return to === "wemap" ? zoom - 1 : zoom + 1;
}

function validPair(lng: number, lat: number): boolean {
	return (
		Number.isFinite(lng) &&
		Number.isFinite(lat) &&
		Math.abs(lng) <= 180 &&
		Math.abs(lat) <= 90
	);
}

function validBounds(bounds: FieldworkCameraBounds): boolean {
	return (
		validPair(bounds.west, bounds.south) &&
		validPair(bounds.east, bounds.north) &&
		bounds.west <= bounds.east &&
		bounds.south <= bounds.north
	);
}

export function normalizeFieldworkCamera(
	camera: FieldworkMapCamera,
): FieldworkMapCamera | null {
	if (
		!camera ||
		(camera.source !== "leaflet" && camera.source !== "wemap") ||
		!Number.isFinite(camera.zoom) ||
		!Array.isArray(camera.center) ||
		camera.center.length !== 2 ||
		!validPair(camera.center[0], camera.center[1])
	)
		return null;
	if (camera.bounds !== null) {
		if (!camera.bounds || !validBounds(camera.bounds)) return null;
	}
	return {
		source: camera.source,
		center: [camera.center[0], camera.center[1]],
		zoom: camera.zoom,
		bounds: camera.bounds ? { ...camera.bounds } : null,
	};
}

/** Leaflet's `fitBounds`/constructor order: `[[south, west], [north, east]]`. */
export function leafletBoundsOfCamera(
	camera: FieldworkMapCamera,
): [[number, number], [number, number]] | null {
	const bounds = normalizeFieldworkCamera(camera)?.bounds;
	if (!bounds) return null;
	return [
		[bounds.south, bounds.west],
		[bounds.north, bounds.east],
	];
}

/** The WeMap/GL bounds order: `[[west, south], [east, north]]`. */
export function wemapBoundsOfCamera(
	camera: FieldworkMapCamera,
): [[number, number], [number, number]] | null {
	const bounds = normalizeFieldworkCamera(camera)?.bounds;
	if (!bounds) return null;
	return [
		[bounds.west, bounds.south],
		[bounds.east, bounds.north],
	];
}

/** Rounds dragged/clicked map coordinates without changing the 7-decimal precision. */
export function normalizeFieldworkMapCoordinates(
	lon: number,
	lat: number,
): { lat: number; lon: number } {
	return {
		lat: Number(lat.toFixed(7)),
		lon: Number(lon.toFixed(7)),
	};
}
