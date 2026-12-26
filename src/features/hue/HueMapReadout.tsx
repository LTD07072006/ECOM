"use client";

import { useEffect, useState } from "react";
import "../../app/styles/hue-coordinates.css";
import type { Locale } from "../../lib/i18n/locale";
import { formatDms, formatUtm, formatWgs84 } from "./coordinates";
import { fill, workspaceCopy } from "./hue-workspace-copy";
import type { Selection } from "./model";
import type { WemapMap } from "./wemap-map";

/** A geographic point, in the order MapLibre hands it over. */
export type HueMapPoint = { lng: number; lat: number };

/** An explicitly pinned or selected point coordinate for the HUD. */
export type HueSelectedPoint = {
	lat: number;
	lon: number;
	label?: string;
};

/** The three mutually exclusive coordinate sources the HUD distinguishes. */
export type HueReadoutSource = "selected" | "cursor" | "center";

const places = 5;

/** The four forms the HUD prints and copies: DD, DMS, UTM 48N, and WGS84. */
export type HueReadoutFormat = "dd" | "dms" | "utm" | "wgs84";

export const hueReadoutFormats: readonly HueReadoutFormat[] = [
	"dd",
	"dms",
	"utm",
	"wgs84",
];

function isValidLatLon(lat: number, lon: number): boolean {
	return (
		Number.isFinite(lat) &&
		Number.isFinite(lon) &&
		Math.abs(lat) <= 90 &&
		Math.abs(lon) <= 180
	);
}

/**
 * The pair a reader pastes into another map: latitude first, five places, a dot
 * for the decimal separator. `Intl` is deliberately not used — a Vietnamese
 * locale would print `16,46371`, which no other map reads back.
 */
export function formatHuePoint(point: HueMapPoint | null): string | null {
	if (!point) return null;
	const { lng, lat } = point;
	if (!isValidLatLon(lat, lng)) return null;
	return `${lat.toFixed(places)}, ${lng.toFixed(places)}`;
}

/**
 * Standard copy string: always plain dot-decimal `lat, lon`
 * (e.g. `"16.47388, 107.57602"`), never locale comma decimal.
 */
export function formatCopyLatLon(
	lat: number,
	lon: number,
	decimals = places,
): string {
	if (!isValidLatLon(lat, lon)) return "";
	const safeDecimals = Math.max(0, Math.min(10, Math.floor(decimals)));
	return `${lat.toFixed(safeDecimals)}, ${lon.toFixed(safeDecimals)}`;
}

/**
 * GeoJSON copy string: `[lon, lat]` order with plain dot-decimal coordinates
 * (e.g. `"[107.57602, 16.47388]"`).
 */
export function formatCopyGeoJson(
	lat: number,
	lon: number,
	decimals = places,
): string {
	if (!isValidLatLon(lat, lon)) return "";
	const safeDecimals = Math.max(0, Math.min(10, Math.floor(decimals)));
	return `[${lon.toFixed(safeDecimals)}, ${lat.toFixed(safeDecimals)}]`;
}

/** One reader for both shapes: a pointer event's `lngLat` and a camera's pair. */
export function hueMapPointOf(
	value: { lngLat?: { lng: number; lat: number } } | HueMapPoint | null,
): HueMapPoint | null {
	if (!value) return null;
	const point =
		"lngLat" in value && value.lngLat ? value.lngLat : (value as HueMapPoint);
	if (!Number.isFinite(point?.lng) || !Number.isFinite(point?.lat)) return null;
	return { lng: point.lng, lat: point.lat };
}

/**
 * Extracts a pinned coordinate ONLY for explicit point selections (`pois` or
 * `companies`). Ward polygons, roads, and city outlines never fabricate a
 * centroid or address coordinate.
 */
export function selectedPointFromSelection(
	selection: Selection | null,
): HueSelectedPoint | null {
	if (!selection) return null;
	if (selection.dataset !== "pois" && selection.dataset !== "companies") {
		return null;
	}
	if (selection.feature.geometry?.type !== "Point") return null;
	const [lon, lat] = selection.feature.geometry.coordinates;
	if (typeof lon !== "number" || typeof lat !== "number") return null;
	if (!isValidLatLon(lat, lon)) return null;
	const rawName = selection.feature.properties?.name;
	const label =
		typeof rawName === "string" && rawName.trim() ? rawName.trim() : undefined;
	return { lat, lon, label };
}

/**
 * Resolves the active HUD coordinate source in priority order:
 * explicit pinned/selected point > live cursor > map center.
 */
export function resolveReadoutSource({
	selectedPoint,
	cursor,
	center,
}: {
	selectedPoint?: HueSelectedPoint | null;
	cursor: HueMapPoint | null;
	center: HueMapPoint | null;
}): { source: HueReadoutSource; point: HueMapPoint | null } {
	if (selectedPoint && isValidLatLon(selectedPoint.lat, selectedPoint.lon)) {
		return {
			source: "selected",
			point: { lng: selectedPoint.lon, lat: selectedPoint.lat },
		};
	}
	if (cursor) {
		return { source: "cursor", point: cursor };
	}
	return { source: "center", point: center };
}

/** The live point in the chosen form from raw unrounded `{ lng, lat }`. */
export function hueReadoutText(
	point: HueMapPoint | null,
	format: HueReadoutFormat,
): string | null {
	const dd = formatHuePoint(point);
	if (!dd || !point) return null;
	if (format === "dms") return formatDms(point.lng, point.lat);
	if (format === "utm") {
		const utm = formatUtm(point.lng, point.lat);
		return utm === "—" ? null : utm;
	}
	if (format === "wgs84") return formatWgs84(point.lng, point.lat, 6);
	return dd;
}

/** The camera's scale to a tenth, or null when the map cannot state it. */
export function hueZoomLabel(zoom: number | null): string | null {
	return zoom !== null && Number.isFinite(zoom) ? `z${zoom.toFixed(1)}` : null;
}

export type HueMapReadoutProps = {
	map: WemapMap | null;
	locale: Locale;
	/** Explicit pinned/selected point; stays pinned in the HUD until unpinned. */
	selectedPoint?: HueSelectedPoint | null;
	/** Optional callback to unpin the active selected point. */
	onUnpin?: () => void;
};

/**
 * Live geographic readout: pinned selected point, live pointer position, or
 * the map centre. Raw unrounded `{ lat, lon }` values stay intact in memory
 * across DD / DMS / UTM / WGS84 format switches, basemap switches, and zooms.
 * Copy actions always emit plain dot-decimal `lat, lon` or GeoJSON `[lon, lat]`.
 */
export function HueMapReadout({
	map,
	locale,
	selectedPoint = null,
	onUnpin,
}: HueMapReadoutProps) {
	const text = workspaceCopy[locale].readout;
	const [center, setCenter] = useState<HueMapPoint | null>(null);
	const [cursor, setCursor] = useState<HueMapPoint | null>(null);

	useEffect(() => {
		setCursor(null);
		setCenter(null);
		if (!map) return;
		const canvas = map.getCanvas();
		let frame = 0;
		const read = () => {
			frame = 0;
			const next = hueMapPointOf(map.getCenter());
			// The same pair must not re-render the pill on every camera frame.
			setCenter((previous) =>
				previous?.lng === next?.lng && previous?.lat === next?.lat
					? previous
					: next,
			);
		};
		const onMove = () => {
			setCursor(null);
			if (!frame) frame = requestAnimationFrame(read);
		};
		const onPointer = (event: unknown) => {
			const next = hueMapPointOf(
				event as { lngLat: { lng: number; lat: number } },
			);
			setCursor((previous) =>
				previous?.lng === next?.lng && previous?.lat === next?.lat
					? previous
					: next,
			);
		};
		const onLeave = () => setCursor(null);
		read();
		map.on("move", onMove);
		map.on("mousemove", onPointer);
		canvas.addEventListener("pointerleave", onLeave);
		return () => {
			cancelAnimationFrame(frame);
			map.off("move", onMove);
			map.off("mousemove", onPointer);
			canvas.removeEventListener("pointerleave", onLeave);
		};
	}, [map]);

	const { source, point } = resolveReadoutSource({
		selectedPoint,
		cursor,
		center,
	});
	const shown = hueReadoutText(point, "dd");
	const label = fill(text.axis, {
		lat: point ? point.lat.toFixed(places) : "—",
		lon: point ? point.lng.toFixed(places) : "—",
	});
	const sourceLabel =
		source === "selected"
			? text.selected
			: source === "cursor"
				? text.cursor
				: text.center;

	return (
		<div className="hue-readout" data-source={source} data-format="dd">
			<span
				className="hue-readout-source"
				title={source === "selected" ? selectedPoint?.label : undefined}
			>
				{sourceLabel}
			</span>
			{source === "selected" && onUnpin ? (
				<button
					type="button"
					className="hue-readout-copy hue-readout-unpin"
					aria-label={text.unpin}
					title={text.unpin}
					onClick={onUnpin}
				>
					×
				</button>
			) : null}
			<output
				aria-live="off"
				className="hue-readout-value"
				title={label}
				aria-label={label}
			>
				{shown ?? "—"}
			</output>
		</div>
	);
}
