"use client";

/**
 * The state one chip needs: which filter is pressed, the points it leaves on the
 * canvas, and the camera it took over so clearing it is a real undo.
 *
 * A chip is a **map view**, not a user filter. Nothing here writes a ward limit,
 * the alley switch, an industry choice, a survey circle or a radius, so pressing
 * and clearing a chip leaves every figure and every control as the reader set
 * them. A selection the chip hides is dropped, because the renderer can no
 * longer draw it.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
	type QuickFilterId,
	quickFilterBounds,
	quickFilterData,
} from "./hue-quick-filters";
import type { Data, Selection } from "./model";
import { type WemapMap, wemapFitOptions } from "./wemap-map";

/** Room the floating search keeps from the canvas edge, in canvas pixels. */
const quickFilterPadding = 56;

export type QuickFilterCamera = {
	center: { lng: number; lat: number };
	zoom: number;
};

export type HueQuickFilters = {
	filter: QuickFilterId | null;
	/** Apply the chip the box reports, or `null` to undo it. */
	select: (next: QuickFilterId | null) => void;
	clear: () => void;
	/** The named points the chip leaves visible; the source data when idle. */
	mapData: Data;
};

function readCamera(map: WemapMap | null): QuickFilterCamera | null {
	if (!map) return null;
	try {
		const center = map.getCenter();
		return {
			center: { lng: center.lng, lat: center.lat },
			zoom: map.getZoom(),
		};
	} catch {
		return null;
	}
}

export function useHueQuickFilters({
	map,
	data,
	selection,
	onDeselect,
}: {
	map: WemapMap | null;
	/** The named points the page already draws, before any chip narrows them. */
	data: Data;
	selection: Selection | null;
	/** Drops a selection the pressed chip no longer draws. */
	onDeselect: () => void;
}): HueQuickFilters {
	const [filter, setFilter] = useState<QuickFilterId | null>(null);
	/** The camera to return to, read once when a chip takes over. */
	const saved = useRef<QuickFilterCamera | null>(null);
	/** A chip waiting for a map or for its layer's data before it frames itself. */
	const pendingFit = useRef<QuickFilterId | null>(null);

	const mapData = useMemo(() => quickFilterData(data, filter), [data, filter]);

	const clear = useCallback(() => {
		const camera = saved.current;
		saved.current = null;
		pendingFit.current = null;
		setFilter(null);
		if (!camera || !map) return;
		try {
			map.jumpTo({ center: camera.center, zoom: camera.zoom } as never);
		} catch {
			// A torn-down map needs no camera; the filter still clears.
		}
	}, [map]);

	const select = useCallback(
		(next: QuickFilterId | null) => {
			if (!next) {
				clear();
				return;
			}
			// The box owns the toggle, so pressing the pressed chip again arrives as
			// `null`; a repeated press of a different chip changes nothing.
			if (next === filter) return;
			// A second chip keeps the first undo point: clearing returns to the camera
			// the reader had before any chip, not to the previous chip.
			if (!saved.current) saved.current = readCamera(map);
			pendingFit.current = next;
			setFilter(next);
		},
		[clear, filter, map],
	);

	useEffect(() => {
		const id = pendingFit.current;
		// The press sets the ref and the state together; the fit belongs to the
		// chip that is now in force, so a stale press never moves the camera.
		if (!id || id !== filter || !map) return;
		pendingFit.current = null;
		const bounds = quickFilterBounds(data, id);
		if (!bounds) return;
		const fit = wemapFitOptions(bounds, quickFilterPadding);
		try {
			map.fitBounds(
				fit.bounds as never,
				{
					padding: quickFilterPadding,
					maxZoom: fit.maxZoom,
					duration: 0,
				} as never,
			);
		} catch {
			// The SDK is not ready; the chip still filters and can be pressed again.
		}
	}, [filter, data, map]);

	useEffect(() => {
		if (!filter || !selection) return;
		const collection = mapData[selection.dataset];
		// A layer still loading cannot judge the selection; the parent's own
		// reconciliation covers a feature that leaves the source data.
		if (!collection) return;
		const id = selection.feature.properties?.id;
		if (!collection.features.some((feature) => feature.properties?.id === id))
			onDeselect();
	}, [filter, mapData, selection, onDeselect]);

	return { filter, select, clear, mapData };
}
