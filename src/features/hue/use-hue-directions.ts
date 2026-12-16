"use client";

/**
 * The workspace's side of the directions panel: which place it is open for, and
 * the point the visitor picked on the map as a starting point.
 *
 * Nothing here reads the browser position, writes a coordinate to storage or to
 * the share URL, or calls the routing endpoint. A picked point lives in React
 * state until the visitor ticks the panel's consent box and presses the button;
 * closing the panel drops both the target and the point.
 */

import { useCallback, useEffect, useState } from "react";
import type { HueRouteCoordinates } from "./hue-routing";
import { screenCoordinates } from "./map-tools";
import type { Selection } from "./model";
import { coordinatesOf } from "./points";
import type { WemapMap } from "./wemap-map";

export type HueDirectionsTarget = {
	/** The published record id the server resolves; never a coordinate. */
	id: string;
	name: string;
	coordinates: HueRouteCoordinates;
};

/**
 * The destination a selection can be routed to, or null. A place without an id
 * cannot be named in a request, and a place without a point cannot be drawn, so
 * neither opens the panel.
 */
export function directionsTargetOf(
	selection: Selection | null,
): HueDirectionsTarget | null {
	if (!selection) return null;
	const id = selection.feature.properties?.id;
	if (typeof id !== "string" || !id.trim()) return null;
	const point = coordinatesOf(selection.feature);
	if (!point) return null;
	const name = selection.feature.properties?.name;
	return {
		id: id.trim(),
		name: typeof name === "string" && name.trim() ? name.trim() : id.trim(),
		coordinates: [point.lon, point.lat],
	};
}

export function useHueDirections(map: WemapMap | null) {
	const [target, setTarget] = useState<HueDirectionsTarget | null>(null);
	const [picked, setPicked] = useState<HueRouteCoordinates | null>(null);
	const [picking, setPicking] = useState(false);

	/** Opens the panel for a place; returns false when it cannot be routed to. */
	const open = useCallback((selection: Selection | null) => {
		const next = directionsTargetOf(selection);
		if (!next) return false;
		setTarget(next);
		setPicked(null);
		setPicking(false);
		return true;
	}, []);

	const close = useCallback(() => {
		setTarget(null);
		setPicked(null);
		setPicking(false);
	}, []);

	const pick = useCallback(() => {
		setPicking(true);
	}, []);

	const cancelPick = useCallback(() => {
		setPicking(false);
	}, []);

	/**
	 * While picking, the next left click on the canvas becomes the candidate
	 * origin. The capture runs first and is stopped there, so the same click
	 * cannot also select a feature underneath.
	 */
	useEffect(() => {
		if (!picking || !map) return;
		const canvas = map.getCanvas();
		const capture = (event: MouseEvent) => {
			if (event.button !== 0) return;
			const point = screenCoordinates(map, event.offsetX, event.offsetY);
			if (!point) return;
			event.preventDefault();
			event.stopImmediatePropagation();
			setPicking(false);
			setPicked([point.lon, point.lat]);
		};
		const cancel = (event: KeyboardEvent) => {
			if (event.key === "Escape") setPicking(false);
		};
		canvas.addEventListener("click", capture, true);
		window.addEventListener("keydown", cancel);
		return () => {
			canvas.removeEventListener("click", capture, true);
			window.removeEventListener("keydown", cancel);
		};
	}, [map, picking]);

	// A target that was replaced or closed never keeps a candidate point around.
	useEffect(() => {
		if (!target) setPicking(false);
	}, [target]);

	return { target, picked, picking, open, close, pick, cancelPick };
}
