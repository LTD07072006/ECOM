"use client";

import { useCallback, useEffect, useState } from "react";
import type { Locale } from "../../lib/i18n/locale";
import { fill, workspaceCopy } from "./hue-workspace-copy";
import type { WemapMap } from "./wemap-map";

/** A geographic point, in the order MapLibre hands it over. */
export type HueMapPoint = { lng: number; lat: number };

const places = 5;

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

/**
 * Live geographic readout: the map centre, or the pointer while it rests on the
 * canvas. The pair is one selectable run and one copy button, so it is equally
 * usable with a pointer, a keyboard or a clipboard API that is missing.
 * Nothing here writes to the map, so the hybrid engine switch cannot affect it.
 */
export function HueMapReadout({
	map,
	locale,
}: {
	map: WemapMap | null;
	locale: Locale;
}) {
	const text = workspaceCopy[locale].readout;
	// Formatted text, not a point: an unchanged reading never re-renders the pill.
	const [center, setCenter] = useState<string | null>(null);
	const [cursor, setCursor] = useState<string | null>(null);
	const [copied, setCopied] = useState(false);

	useEffect(() => {
		setCursor(null);
		setCenter(null);
		if (!map) return;
		const canvas = map.getCanvas();
		let frame = 0;
		const read = () => {
			frame = 0;
			setCenter(formatHuePoint(hueMapPointOf(map.getCenter())));
		};
		const onMove = () => {
			setCursor(null);
			if (!frame) frame = requestAnimationFrame(read);
		};
		const onPointer = (event: unknown) =>
			setCursor(
				formatHuePoint(
					hueMapPointOf(event as { lngLat: { lng: number; lat: number } }),
				),
			);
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

	const shown = cursor ?? center;
	const label = fill(text.axis, {
		lat: shown?.split(", ")[0] ?? "—",
		lon: shown?.split(", ")[1] ?? "—",
	});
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
		<div className="hue-readout" data-source={cursor ? "cursor" : "center"}>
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
