"use client";

import { useCallback, useEffect, useState } from "react";
import "../../app/styles/hue-coordinates.css";
import type { Locale } from "../../lib/i18n/locale";
import { formatDms, formatUtm, formatWgs84 } from "./coordinates";
import { fill, workspaceCopy } from "./hue-workspace-copy";
import type { WemapMap } from "./wemap-map";

/** A geographic point, in the order MapLibre hands it over. */
export type HueMapPoint = { lng: number; lat: number };

const places = 5;

/** The four forms the HUD prints and copies: DD, DMS, UTM 48N, and WGS84. */
export type HueReadoutFormat = "dd" | "dms" | "utm" | "wgs84";

export const hueReadoutFormats: readonly HueReadoutFormat[] = [
	"dd",
	"dms",
	"utm",
	"wgs84",
];

/** `DD` prints `16.46419, 107.57525`; cycling visits DMS, UTM 48N, and WGS84. */
const formatLabels: Record<HueReadoutFormat, string> = {
	dd: "DD",
	dms: "DMS",
	utm: "UTM",
	wgs84: "WGS84",
};

const toggleTarget: Record<HueReadoutFormat, HueReadoutFormat> = {
	dd: "dms",
	dms: "utm",
	utm: "wgs84",
	wgs84: "dd",
};

/**
 * The pair a reader pastes into another map: latitude first, five places, a dot
 * for the decimal separator. `Intl` is deliberately not used — a Vietnamese
 * locale would print `16,46371`, which no other map reads back.
 */
export function formatHuePoint(point: HueMapPoint | null): string | null {
	if (!point) return null;
	const { lng, lat } = point;
	if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
	// A camera outside the world is a camera mid-flight, not a place.
	if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
	return `${lat.toFixed(places)}, ${lng.toFixed(places)}`;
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

/** The live point in the chosen form; the copied text is the printed text. */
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

/**
 * Live geographic readout: the map centre, or the pointer while it rests on the
 * canvas. The pair is one selectable run and one copy button, so it is equally
 * usable with a pointer, a keyboard or a clipboard API that is missing. A
 * one-tap switch prints the same angle as degrees–minutes–seconds, and the
 * camera's own scale sits beside the pair rather than inside it, so the copied
 * text stays a coordinate another tool reads. Nothing here writes to the map,
 * so the hybrid engine switch cannot affect it.
 */
export function HueMapReadout({
	map,
	locale,
}: {
	map: WemapMap | null;
	locale: Locale;
}) {
	const text = workspaceCopy[locale].readout;
	const [center, setCenter] = useState<HueMapPoint | null>(null);
	const [cursor, setCursor] = useState<HueMapPoint | null>(null);
	const [zoom, setZoom] = useState<number | null>(null);
	const [format, setFormat] = useState<HueReadoutFormat>("dd");
	const [copied, setCopied] = useState(false);

	useEffect(() => {
		setCursor(null);
		setCenter(null);
		setZoom(null);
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
			const level = map.getZoom();
			setZoom((previous) => (previous === level ? previous : level));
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

	useEffect(() => {
		if (!copied) return;
		const timer = setTimeout(() => setCopied(false), 1600);
		return () => clearTimeout(timer);
	}, [copied]);

	const point = cursor ?? center;
	const shown = hueReadoutText(point, format);
	const zoomText = hueZoomLabel(zoom);
	const label = fill(text.axis, {
		lat: point ? point.lat.toFixed(places) : "—",
		lon: point ? point.lng.toFixed(places) : "—",
	});
	const target = toggleTarget[format];
	const copy = useCallback(() => {
		// A refused or missing clipboard leaves the pair selectable, not emptied.
		const clipboard = navigator.clipboard;
		if (!shown || !clipboard) return;
		void clipboard.writeText(shown).then(
			() => setCopied(true),
			() => undefined,
		);
	}, [shown]);

	return (
		<div
			className="hue-readout"
			data-source={cursor ? "cursor" : "center"}
			data-format={format}
		>
			<span className="hue-readout-source">
				{cursor ? text.cursor : text.center}
			</span>
			<output
				aria-live="off"
				className="hue-readout-value"
				title={label}
				aria-label={label}
			>
				{shown ?? "—"}
			</output>
			{zoomText ? (
				<span
					className="hue-readout-zoom"
					title={fill(text.zoom, { zoom: zoomText.slice(1) })}
				>
					{zoomText}
				</span>
			) : null}
			<button
				type="button"
				className="hue-readout-mode"
				data-format={format}
				aria-pressed={format !== "dd"}
				aria-label={fill(text.format, { mode: formatLabels[target] })}
				title={fill(text.format, { mode: formatLabels[target] })}
				onClick={() => setFormat(target)}
			>
				{formatLabels[target]}
			</button>
			<button
				type="button"
				className="hue-readout-copy"
				disabled={!shown}
				aria-label={shown ? `${text.copy}: ${label}` : text.copy}
				onClick={copy}
			>
				{text.copy}
			</button>
			<span className="hue-search-sr" role="status">
				{copied ? text.copied : ""}
			</span>
		</div>
	);
}
