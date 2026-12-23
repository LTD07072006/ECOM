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
import { type Coordinates, coordinatesOf } from "./points";
import {
	autoSurveyCenter,
	centersKey,
	consentedShareState,
	decodeShareState,
	encodeShareState,
	linkSafeShareState,
	type PoiMode,
	publicScan,
	type ShareCamera,
	type ShareDecode,
	type ShareSelection,
	type ShareViewState,
	scanLink,
	shareCopy,
	shareUrl,
} from "./share-state";
import { studyKey, studyScope } from "./studies/study";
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
	privateCamera?: boolean;
	scanKm: number | null;
	clearScan: () => void;
	/** Published collections, used to resolve a selection id after its file loads. */
	data: Data;
	/** A link that names a place and a radius asks for that circle to come into view. */
	onRadiusFocus?: (focus: RadiusFocus, scan?: Selection) => void;
};

export type ShareStatus = "idle" | "copied" | "manual" | "failed";

/** The circle a link asked for once its place has loaded. */
export type RadiusFocus = { center: Coordinates; radiusKm: number };

/** A shared selection still waiting for the file behind its id. */
type PendingSelection = {
	selection: ShareSelection;
	/** Centres the link stated outright; those win over the selected place. */
	centers: readonly Coordinates[];
	radiusKm: number | null;
	/** A link that carries a camera keeps it, so no fit is imposed on it. */
	camera: boolean;
	scanKm: number | null;
};

export type HueShare = {
	cancelRestore: () => void;
	restoringCamera: boolean;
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
	privateCamera = false,
	scanKm,
	clearScan,
	data,
	onRadiusFocus,
}: HueShareOptions): HueShare {
	const locale = useLocale();
	const copy = shareCopy[locale];

	// Setters and live values move every render; refs keep the effects below
	// from re-subscribing and from feeding their own output back in.
	const applyRef = useRef(apply);
	applyRef.current = apply;
	const stateRef = useRef(state);
	stateRef.current = state;
	const focusRef = useRef(onRadiusFocus);
	focusRef.current = onRadiusFocus;

	const [camera, setCamera] = useState<ShareCamera | null>(null);
	const [status, setStatus] = useState<ShareStatus>("idle");
	const [sharedLink, setSharedLink] = useState("");
	const [href, setHref] = useState<string | null>(null);
	const [invalidParams, setInvalidParams] = useState(false);
	const [missingSelection, setMissingSelection] = useState(false);
	const [historyPlaceOnly, setHistoryPlaceOnly] = useState(false);
	const [pendingCamera, setPendingCamera] = useState<ShareCamera | null>(null);
	const lastScan = useRef<number | null>(null);
	const lastSelection = useRef<string | null>(null);
	const restoredQuery = useRef("");
	const mirroredQuery = useRef("");
	const pendingSelection = useRef<PendingSelection | null>(null);
	// The render that resolves a late layer still holds the previous selection.
	const resolving = useRef<ShareViewState | null>(null);

	/**
	 * A shared id can arrive before its file does, so the request waits for the
	 * dataset and is then resolved or dropped on its own.
	 */
	const resolvePending = useCallback(
		(source: Data, visible: Record<Layer, boolean>) => {
			const pending = pendingSelection.current;
			if (!pending) return;
			const collection = source[pending.selection.dataset];
			if (!collection) return;
			pendingSelection.current = null;
			resolving.current = stateRef.current;
			const feature = collection.features.find(
				(candidate) => featureProperties(candidate).id === pending.selection.id,
			);
			if (!feature) {
				applyRef.current.setSelection(null);
				setMissingSelection(true);
				return;
			}
			setMissingSelection(false);
			applyRef.current.setSelection({
				dataset: pending.selection.dataset,
				feature,
			});
			if (
				!visible[pending.selection.dataset] &&
				!(pending.selection.dataset === "wards" && visible.population)
			) {
				applyRef.current.setVisible({
					...visible,
					[pending.selection.dataset]: true,
				});
			}
			if (pending.scanKm) {
				const center = coordinatesOf(feature);
				if (center)
					focusRef.current?.(
						{ center, radiusKm: pending.scanKm },
						{ dataset: pending.selection.dataset, feature },
					);
				return;
			}
			// A link that names a place and a radius but no centre: the place is the
			// centre of its own circle, drawn and framed once the file is here.
			const center = autoSurveyCenter({
				radiusKm: pending.radiusKm,
				dataset: pending.selection.dataset,
				explicitCenters: pending.centers,
				point: coordinatesOf(feature),
			});
			if (!center || pending.radiusKm === null) return;
			applyRef.current.setSurveyCenters([center]);
			if (!pending.camera)
				focusRef.current?.({ center, radiusKm: pending.radiusKm });
		},
		[],
	);

	const applyDecoded = useCallback(
		(decoded: ShareDecode, source: Data) => {
			const next = decoded.state;
			clearScan();
			const scan = publicScan(
				new URLSearchParams(window.location.search),
				next.selection,
			);
			lastScan.current = scan;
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
			pendingSelection.current = next.selection
				? {
						selection: next.selection,
						centers: next.surveyCenters,
						radiusKm: next.radiusKm,
						camera: next.camera !== null,
						scanKm: scan,
					}
				: null;
			target.setSelection(null);
			setPendingCamera(scan ? null : next.camera);
			setCamera(next.camera);
			setStatus("idle");
			restoredQuery.current = window.location.search;
			mirroredQuery.current = window.location.search;
			lastSelection.current = next.selection
				? `${next.selection.dataset}:${next.selection.id}`
				: null;
			setInvalidParams(decoded.issues.length > 0);
			setMissingSelection(false);
			resolvePending(source, next.visible);
		},
		[resolvePending, clearScan],
	);

	const cancelRestore = useCallback(() => {
		pendingSelection.current = null;
		setPendingCamera(null);
	}, []);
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
		if (state.selection && pendingSelection.current) {
			pendingSelection.current = null;
			setPendingCamera(null);
			return;
		}
		resolvePending(data, state.visible);
	}, [data, resolvePending, state.visible, state.selection]);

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
	useEffect(() => {
		if (!href || pendingSelection.current || resolving.current === state)
			return;
		// A history traversal updates location before popstate and before passive effects settle.
		if (window.location.search !== mirroredQuery.current) return;
		const restored = decodeShareState(restoredQuery.current).state;
		const mirrored = consentedShareState(shared, {
			shared: consent,
			link: centersKey(restored.surveyCenters, restored.points.center),
		});
		setHistoryPlaceOnly(
			!scanKm &&
				shared.surveyCenters.length > 0 &&
				mirrored.surveyCenters.length === 0,
		);
		// Keep an in-tab handoff, never append private centers to navigation URLs.
		if (
			shared.selection ||
			shared.surveyCenters.length ||
			shared.compare.length ||
			shared.ward.codes.length ||
			shared.industryKind ||
			shared.radiusKm
		) {
			try {
				sessionStorage.setItem(
					studyKey,
					JSON.stringify(studyScope(encodeShareState(shared), null, data)),
				);
			} catch {
				/* Storage is optional. */
			}
		}
		const safe = scanKm
			? { ...mirrored, camera: null, surveyCenters: [], radiusKm: null }
			: mirrored;
		const current = new URL(window.location.href);
		const extras = new URLSearchParams(current.search);
		for (const key of "layers alley ward compare metric classes binmode admin isolate bins opacity groups kinds verify evidence sites hidepoi industrial review establish poicenter poiradius road roadq roadward sel lon lat zoom survey radius poimode industry scanKm".split(
			" ",
		))
			extras.delete(key);
		if (scanKm) extras.set("scanKm", String(scanKm));
		const query = [encodeShareState(safe), extras.toString()]
			.filter(Boolean)
			.join("&");
		const id = state.selection
			? `${state.selection.dataset}:${state.selection.id}`
			: null;
		const push = id !== lastSelection.current || lastScan.current !== scanKm;
		lastScan.current = scanKm;
		lastSelection.current = id;
		if (window.location.search.slice(1) === query) return;
		current.search = query;
		mirroredQuery.current = current.search;
		const url = current.href;
		if (push) window.history.pushState(null, "", url);
		else window.history.replaceState(null, "", url);
	}, [href, shared, consent, state, data, scanKm]);

	const share = useCallback(async (): Promise<ShareStatus> => {
		// Never replace the linked view with the temporary city overview during startup.
		// A temporary pin can leave its coordinates in the camera even after clearing.
		const captured = privateCamera
			? null
			: (pendingCamera ?? cameraFromMap(map) ?? camera);
		setCamera(captured);
		setConsent(
			centersKey(
				stateRef.current.surveyCenters,
				stateRef.current.points.center,
			),
		);
		const link = scanKm
			? scanLink(window.location.href, stateRef.current.selection, scanKm)
			: shareUrl(
					window.location.href,
					linkSafeShareState({
						...stateRef.current,
						camera: captured,
					}),
				);
		setSharedLink(link);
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
	}, [camera, map, pendingCamera, privateCamera, scanKm]);

	const notices = [
		invalidParams ? copy.invalidParams : null,
		missingSelection ? copy.missingSelection : null,
		historyPlaceOnly ? copy.historyPlaceOnly : null,
	].filter((entry): entry is string => Boolean(entry));

	return {
		cancelRestore,
		restoringCamera: pendingCamera !== null,
		href: sharedLink,
		status,
		message: status === "idle" ? null : copy[status],
		label: copy.button,
		hint: copy.hint,
		notice: notices.length ? notices.join(" ") : null,
		share,
	};
}
