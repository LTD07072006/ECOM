"use client";

/**
 * Huế study — keeps the workspace state in the URL and restores it (HUE-15).
 *
 * The camera is read from the live WeMap instance only when the reader presses
 * share. Selection changes create history entries; filter edits update the current one.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocale } from "../../lib/i18n/provider";
import type { Data, Layer, Selection } from "./model";
import type { Coordinates } from "./points";
import {
	decodeShareState,
	encodeShareState,
	type PoiMode,
	type ShareCamera,
	type ShareDecode,
	type ShareSelection,
	type ShareViewState,
	shareCopy,
	shareUrl,
} from "./share-state";
import { featureProperties } from "./workspace-data";

/** The slice of the WeMap instance the camera needs; `WemapMap` fits as is. */
export type ShareMapView = {
	getCenter(): { lng: number; lat: number };
	getZoom(): number;
	jumpTo(view: { center: [number, number]; zoom: number }): void;
};

export type HueShareApply = {
	setVisible(next: Record<Layer, boolean>): void;
	setNamedAlleyOnly(next: boolean): void;
	setWardFilters(next: ShareViewState["ward"]): void;
	setPointFilters(next: ShareViewState["points"]): void;
	setRoadFilters(next: ShareViewState["roads"]): void;
	setSelection(next: Selection | null): void;
	setSurveyCenters(next: Coordinates[]): void;
	setCompare(next: string[]): void;
	setRadiusKm(next: number | null): void;
	setPoiMode(next: PoiMode): void;
	setIndustryKind(next: string): void;
};

export type HueShareOptions = {
	/** Live state, without a camera: the hook owns that field. */
	state: ShareViewState;
	/** Workspace setters, called when a link or a history step is restored. */
	apply: HueShareApply;
	/** The map instance once it exists; null until the SDK is ready. */
	map: ShareMapView | null;
	/** Published collections, used to resolve a selection id after its file loads. */
	data: Data;
};

export type ShareStatus = "idle" | "copied" | "manual" | "failed";

export type HueShare = {
	/** Link for the current state; the camera appears only after `share`. */
	href: string;
	status: ShareStatus;
	/** Feedback for the last share attempt, in the reader's language. */
	message: string | null;
	/** Button label, in the reader's language. */
	label: string;
	hint: string;
	/** Rejected parameters, or a selection that is no longer in the data. */
	notice: string | null;
	/** Explicit share: capture the camera, mirror the state and copy the link. */
	share: () => Promise<ShareStatus>;
};

function round(value: number, digits: number): number {
	const factor = 10 ** digits;
	return Math.round(value * factor) / factor;
}

function cameraFromMap(map: ShareMapView | null): ShareCamera | null {
	if (!map) return null;
	const { lng, lat } = map.getCenter();
	const zoom = map.getZoom();
	if (!Number.isFinite(lng) || !Number.isFinite(lat) || !Number.isFinite(zoom))
		return null;
	return { lon: round(lng, 5), lat: round(lat, 5), zoom: round(zoom, 2) };
}

export function useHueShare({
	state,
	apply,
	map,
	data,
}: HueShareOptions): HueShare {
	const locale = useLocale();
	const copy = shareCopy[locale];

	// Setters and live values move every render; refs keep the effects below
	// from re-subscribing and from feeding their own output back in.
	const applyRef = useRef(apply);
	applyRef.current = apply;
	const stateRef = useRef(state);
	stateRef.current = state;

	const [camera, setCamera] = useState<ShareCamera | null>(null);
	const [status, setStatus] = useState<ShareStatus>("idle");
	const [href, setHref] = useState<string | null>(null);
	const [invalidParams, setInvalidParams] = useState(false);
	const [missingSelection, setMissingSelection] = useState(false);
	const [pendingCamera, setPendingCamera] = useState<ShareCamera | null>(null);
	const lastSelection = useRef<string | null>(null);
	const restoredQuery = useRef("");
	const pendingSelection = useRef<ShareSelection | null>(null);

	/**
	 * A shared id can arrive before its file does, so the request waits for the
	 * dataset and is then resolved or dropped on its own.
	 */
	const resolvePending = useCallback(
		(source: Data, visible: Record<Layer, boolean>) => {
			const pending = pendingSelection.current;
			if (!pending) return;
			const collection = source[pending.dataset];
			if (!collection) return;
			pendingSelection.current = null;
			const feature = collection.features.find(
				(candidate) => featureProperties(candidate).id === pending.id,
			);
			if (!feature) {
				applyRef.current.setSelection(null);
				setMissingSelection(true);
				return;
			}
			setMissingSelection(false);
			applyRef.current.setSelection({ dataset: pending.dataset, feature });
			if (
				!visible[pending.dataset] &&
				!(pending.dataset === "wards" && visible.population)
			) {
				applyRef.current.setVisible({
					...visible,
					[pending.dataset]: true,
				});
			}
		},
		[],
	);

	const applyDecoded = useCallback(
		(decoded: ShareDecode, source: Data) => {
			const next = decoded.state;
			const target = applyRef.current;
			target.setVisible(next.visible);
			target.setNamedAlleyOnly(next.namedAlleyOnly);
			target.setWardFilters(next.ward);
			target.setPointFilters(next.points);
			target.setRoadFilters(next.roads);
			target.setSurveyCenters(next.surveyCenters);
			target.setCompare(next.compare);
			target.setRadiusKm(next.radiusKm);
			target.setPoiMode(next.poiMode);
			target.setIndustryKind(next.industryKind);
			pendingSelection.current = next.selection;
			target.setSelection(null);
			setPendingCamera(next.camera);
			setCamera(next.camera);
			setStatus("idle");
			restoredQuery.current = window.location.search;
			lastSelection.current = next.selection
				? `${next.selection.dataset}:${next.selection.id}`
				: null;
			setInvalidParams(decoded.issues.length > 0);
			setMissingSelection(false);
			resolvePending(source, next.visible);
		},
		[resolvePending],
	);

	const started = useRef(false);
	useEffect(() => {
		if (started.current) return;
		started.current = true;
		setHref(window.location.href);
		applyDecoded(decodeShareState(window.location.search), data);
	}, [applyDecoded, data]);
	useEffect(() => {
		const onPopState = () =>
			applyDecoded(decodeShareState(window.location.search), data);
		window.addEventListener("popstate", onPopState);
		return () => window.removeEventListener("popstate", onPopState);
	}, [applyDecoded, data]);

	// Wait for the file behind a shared id instead of dropping the id first.
	useEffect(() => {
		resolvePending(data, state.visible);
	}, [data, resolvePending, state.visible]);

	useEffect(() => {
		const next = pendingCamera;
		if (
			!next ||
			!map ||
			pendingSelection.current ||
			(!data.city && !data.wards)
		)
			return;
		// Resolving a late file clears the ref before React commits the selection.
		// Wait for its fit, otherwise it can overwrite the shared camera.
		if (lastSelection.current && !state.selection && !missingSelection) return;
		const frame = requestAnimationFrame(() => {
			map.jumpTo({
				center: [next.lon, next.lat],
				zoom: next.zoom ?? map.getZoom(),
			});
			setPendingCamera(null);
		});
		return () => cancelAnimationFrame(frame);
	}, [map, pendingCamera, data, state.selection, missingSelection]);

	const shared = useMemo(() => ({ ...state, camera }), [state, camera]);
	// A new, manually entered centre must not leak into browser history until shared.
	const [consent, setConsent] = useState("");
	const centers = JSON.stringify([state.surveyCenters, state.points.center]);
	useEffect(() => {
		if (!href || pendingSelection.current) return;
		const restored = decodeShareState(restoredQuery.current).state;
		const allowed =
			consent === centers ||
			JSON.stringify([restored.surveyCenters, restored.points.center]) ===
				centers;
		const mirrored = allowed
			? shared
			: {
					...shared,
					surveyCenters: [],
					points: { ...shared.points, center: null },
				};
		const query = encodeShareState(mirrored);
		const id = state.selection
			? `${state.selection.dataset}:${state.selection.id}`
			: null;
		const push = id !== null && id !== lastSelection.current;
		lastSelection.current = id;
		if (window.location.search.slice(1) === query) return;
		const url = shareUrl(href, mirrored);
		if (push) window.history.pushState(null, "", url);
		else window.history.replaceState(null, "", url);
	}, [href, shared, centers, consent, state.selection]);

	const share = useCallback(async (): Promise<ShareStatus> => {
		const captured = cameraFromMap(map) ?? camera;
		setCamera(captured);
		setConsent(centers);
		const link = shareUrl(window.location.href, {
			...stateRef.current,
			camera: captured,
		});
		const clipboard = navigator.clipboard;
		if (!clipboard?.writeText) {
			setStatus("manual");
			return "manual";
		}
		try {
			await clipboard.writeText(link);
			setStatus("copied");
			return "copied";
		} catch {
			setStatus("failed");
			return "failed";
		}
	}, [camera, map, centers]);

	const notices = [
		invalidParams ? copy.invalidParams : null,
		missingSelection ? copy.missingSelection : null,
	].filter((entry): entry is string => Boolean(entry));

	return {
		href: shareUrl(
			href ?? (typeof window === "undefined" ? "/hue" : window.location.href),
			shared,
		),
		status,
		message: status === "idle" ? null : copy[status],
		label: copy.button,
		hint: copy.hint,
		notice: notices.length ? notices.join(" ") : null,
		share,
	};
}
