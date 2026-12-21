import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
	drawField,
	fieldGeometry,
	fitField,
	passportKey,
	readStops,
	resolveStops,
	stopIds,
} from "./fieldwork";
import { screenCoordinates } from "./map-tools";
import type { Data, Selection } from "./model";
import type { ShareSelection } from "./share-state";
import { extraSights } from "./sights-data";
import { marketGaps, type Sector, type SitePin } from "./site-score";
import { wardMissingColor } from "./wards";
import type { WemapMap } from "./wemap-map";

export type FieldMode = "map" | "sites" | "discover";

export function useFieldwork(data: Data, map: WemapMap | null) {
	const [mode, setMode] = useState<FieldMode>("map");
	useEffect(() => {
		function openDiscovery() {
			if (
				["#discover-food", "#discover-craft"].includes(window.location.hash)
			) {
				setMode("discover");
				setPlaces([]);
				setPlacing(false);
			}
		}
		openDiscovery();
		window.addEventListener("hashchange", openDiscovery);
		return () => window.removeEventListener("hashchange", openDiscovery);
	}, []);
	const [pins, setPins] = useState<SitePin[]>([]);
	const [sector, setSector] = useState<Sector>("food");
	const [radius, setRadius] = useState(1);
	const [gap, setGap] = useState(false);
	const [placing, setPlacing] = useState(false);
	const [places, setPlaces] = useState<Selection[]>([]);
	const [refs, setRefs] = useState<ShareSelection[]>([]);
	const [privateSession, setPrivateSession] = useState(false);
	const saved = useMemo(() => resolveStops(refs, data), [refs, data]);
	useEffect(() => {
		try {
			setRefs(readStops(localStorage.getItem(passportKey)));
		} catch {
			setPrivateSession(true);
		}
	}, []);
	const updateStops = useCallback(
		(next: Selection[]) => {
			const ids = [
				...stopIds(next),
				...refs.filter((ref) => !data[ref.dataset]),
			];
			setRefs(ids);
			try {
				if (ids.length) localStorage.setItem(passportKey, JSON.stringify(ids));
				else localStorage.removeItem(passportKey);
				setPrivateSession(false);
			} catch {
				setPrivateSession(true);
			}
		},
		[refs, data],
	);
	const save = useCallback(
		(s: Selection) => updateStops([...saved, s]),
		[saved, updateStops],
	);
	const show = useCallback(
		(list: Selection[]) => {
			setPlaces(list);
			fitField(map, fieldGeometry([], 0, list));
		},
		[map],
	);
	const changeMode = (next: FieldMode) => {
		setPlacing(false);
		setMode(next);
	};
	const geometry = useMemo(
		() =>
			fieldGeometry(
				mode === "sites" ? pins : [],
				radius,
				mode === "discover" ? places : [],
			),
		[mode, pins, radius, places],
	);
	// The scoring controls are below the map. Avoid a WebGL camera move and
	// retiling behind the table; refresh the current rings when the map returns.
	const [inView, setInView] = useState(true);
	const needsFit = useRef(false);
	useEffect(() => {
		if (!map || typeof IntersectionObserver === "undefined") return;
		const observer = new IntersectionObserver(
			// The sticky header can leave a sliver of canvas above the panel.
			([entry]) => setInView(entry.intersectionRatio >= 0.25),
			{ threshold: 0.25 },
		);
		observer.observe(map.getCanvas());
		return () => observer.disconnect();
	}, [map]);
	useEffect(() => {
		// A provider handoff detaches the old canvas before the parent gets the new map.
		if (!map?.getCanvas()?.isConnected || (mode === "sites" && !inView)) return;
		drawField(map, geometry);
		if (mode === "sites" && needsFit.current && map) {
			fitField(map, geometry);
			needsFit.current = false;
		}
	}, [geometry, map, mode, inView]);
	const changePins = useCallback((next: SitePin[]) => {
		setPins(next);
		setPlacing(false);
		needsFit.current = next.length > 0;
	}, []);
	useEffect(() => {
		if (!placing || !map) return;
		const canvas = map.getCanvas();
		const capture = (event: MouseEvent) => {
			if (event.button !== 0) return;
			event.preventDefault();
			event.stopImmediatePropagation();
			const point = screenCoordinates(map, event.offsetX, event.offsetY);
			if (!point) return;
			setPlacing(false);
			setPins((current) =>
				current.length >= 3 ||
				current.some((p) => p.lon === point.lon && p.lat === point.lat)
					? current
					: [
							...current,
							{
								...point,
								name: `${point.lat.toFixed(5)}, ${point.lon.toFixed(5)}`,
							},
						],
			);
		};
		const cancel = (event: KeyboardEvent) => {
			if (event.key === "Escape") setPlacing(false);
		};
		canvas.addEventListener("click", capture, true);
		window.addEventListener("keydown", cancel);
		return () => {
			canvas.removeEventListener("click", capture, true);
			window.removeEventListener("keydown", cancel);
		};
	}, [map, placing]);
	const gapActive = mode === "sites" && gap;
	const painted = useMemo(() => {
		if (mode === "discover" && data.pois)
			return {
				...data,
				pois: {
					...data.pois,
					features: [...data.pois.features, ...extraSights],
				},
			};
		if (!gapActive || !data.wards) return data;
		const colors = new Map(
			marketGaps(data, sector).map((row) => [row.code, row.color]),
		);
		return {
			...data,
			wards: {
				...data.wards,
				features: data.wards.features.map((ward) => ({
					...ward,
					properties: {
						...ward.properties,
						fillColor:
							colors.get(ward.properties?.code || ward.properties?.id) ??
							wardMissingColor,
					},
				})),
			},
		};
	}, [gapActive, data, sector, mode]);
	const fit = useCallback(() => {
		needsFit.current = false;
		fitField(map, geometry);
	}, [map, geometry]);
	// QA-04: the panel's props keep their identity across a workspace render that
	// does not touch the comparison (a map selection, a share notice, a fold), so
	// `SiteComparison`'s own memo holds and the table and radar are not rebuilt
	// for state they do not read. A radius, a sector or a pin edit still changes
	// them, which is exactly when the readout has to be recomputed.
	const sites = useMemo(
		() => ({
			pins,
			onPins: changePins,
			sector,
			onSector: setSector,
			radiusKm: radius,
			onRadius: setRadius,
			gap,
			onGap: setGap,
			onFit: fit,
		}),
		[changePins, fit, gap, pins, radius, sector],
	);
	const discovery = useMemo(
		() => ({
			onShow: show,
			onSave: save,
			saved,
			onChange: updateStops,
			privateSession,
		}),
		[privateSession, save, saved, show, updateStops],
	);
	return {
		mode,
		changeMode,
		painted,
		placing,
		setPlacing,
		gapActive,
		sites,
		discovery,
	};
}
