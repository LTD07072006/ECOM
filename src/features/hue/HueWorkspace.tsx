"use client";

import {
	type ReactNode,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { formatNumber } from "../../lib/i18n";
import { useLocale } from "../../lib/i18n/provider";
import { CoffeeScore } from "./CoffeeScore";
import {
	filterIndustry,
	industries,
	industryLabel,
	isIndustry,
} from "./competition";
import {
	datasetMayStart,
	datasetPaths,
	datasetUrl,
	subscribeDataset,
} from "./dataset-loading";
import { DemoCaseBar } from "./demo-cases/DemoCaseBar";
import hueCasesBundle from "./demo-cases/hue-cases.json";
import {
	type HueDemoCase,
	type HueMapDemoState,
	parseDemoCaseJson,
	validateHueMapDemoState,
} from "./demo-cases/schema";
import { useMasterDemoAutoApply } from "./demo-cases/storage";
import { FieldPanel } from "./FieldPanel";
import { HueAiDrawer } from "./HueAiDrawer";
import { HueAnalyticsDeck, type HueSectionFilter } from "./HueAnalyticsDeck";
import { HueDirections } from "./HueDirections";
import { HueMap, MarketLegend } from "./HueMap";
import {
	HueMapReadout,
	type HueSelectedPoint,
	selectedPointFromSelection,
} from "./HueMapReadout";
import { HuePointTable } from "./HuePointTable";
import { HueSearch } from "./HueSearch";
import { HueStoryTour } from "./HueStoryTour";
import { HueTools } from "./HueTools";
import {
	extractValidWardCode,
	type HueAiWardScopeMode,
	resolveHueAiWardScope,
} from "./hue-ai-scope";
import { filterCompanyKind, filterPoiGroup } from "./hue-analytics";
import type { HueMapMode } from "./hue-basemap";
import { HueDetailPanel, shareablePlace } from "./hue-detail-panel";
import {
	type BasemapSource,
	createInitialVietmapModeState,
	loadVietmapSessionPrefs,
	resetVietmapSessionPrefs,
	resolveHueDisplayPolicy,
	saveVietmapSessionPrefs,
	transitionVietmapPurpose,
	updateBasemapSessionPrefs,
	type VietmapModeState,
	type VietmapPurpose,
} from "./hue-display-policy";
import {
	createDraggableJumpPin,
	type DraggableJumpPinHandle,
	drawJumpPin,
	type JumpPinMarkerSdk,
} from "./hue-jump-pin";
import {
	drawHueRoute,
	type HueRouteLine,
	hueRouteLineOf,
	removeHueRoute,
} from "./hue-route-overlay";
import { hueStoryTourPlan } from "./hue-story-tour";
import {
	applyStoryFrame,
	restoreStoryCamera,
	type StoryCameraView,
	type StoryView,
	storyCameraOf,
} from "./hue-tour-frames";
import {
	failureCodes,
	failureText,
	fill,
	type SheetSize,
	workspaceCopy,
} from "./hue-workspace-copy";
import { LegalSubset } from "./LegalSubset";
import { buildLayerOverview } from "./layer-overview";
import { MarketAnalysis } from "./MarketAnalysis";
import { type Coordinates, drawSurvey } from "./map-tools";
import {
	colors,
	type Data,
	type Layer,
	type MapProps,
	type Selection,
} from "./model";
import { PointControls } from "./PointControls";
import {
	coordinatesOf,
	filterPoints,
	initialPoints,
	namedMapPoints,
} from "./points";
import { RoadControls } from "./RoadControls";
import { focusRadius, wardCodesAt } from "./radius-focus";
import { filterRoads, initialRoads, wardNames } from "./roads";
import { ScopeStats } from "./ScopeStats";
import { SurveyAnalysis } from "./SurveyAnalysis";
import { fileFigures } from "./scope-stats";
import {
	defaultShareState,
	encodeShareState,
	type PoiMode,
} from "./share-state";
import { useHueDirections } from "./use-hue-directions";
import { type FieldMode, useFieldwork } from "./useFieldwork";
import { useHueQuickFilters } from "./useHueQuickFilters";
import { useHueShare } from "./useHueShare";
import { WardAnalysis } from "./WardAnalysis";
import { WardControls } from "./WardControls";
import { wardSelection } from "./ward-analysis";
import {
	initialWards,
	isWardOpacityManual,
	type WardFilters,
	wardView,
} from "./wards";
import {
	computeFocusPadding,
	hueDefaultBasemap,
	type WemapMap,
	wemapBounds,
	wemapCityBounds,
	wemapFitOptions,
} from "./wemap-map";
import {
	collectionsFromLoad,
	type DatasetKey,
	datasetOrder,
	featureProperties,
	type LoadMap,
	type LoadState,
} from "./workspace-data";
import {
	isSelectionVisible,
	layerKeys,
	reconcileAlleyFilter,
	reconcileSelection,
	roadsForDisplay,
	toggleLayer,
} from "./workspace-search";

const layerSwatch: Record<Exclude<Layer, "population">, string> = {
	city: colors.city,
	wards: colors.wards,
	roads: colors.roads,
	pois: colors.pois,
	companies: colors.companies,
};

const allLayersVisible: Record<Layer, boolean> = {
	city: true,
	wards: true,
	roads: true,
	pois: true,
	population: true,
	companies: true,
};

const initialHueVisible: Record<Layer, boolean> = {
	...allLayersVisible,
	population: false,
};

const defaultAttempts: Record<DatasetKey, number> = {
	city: 0,
	wards: 0,
	roads: 0,
	pois: 0,
	companies: 0,
};

/** Each file loads on its own so one failure cannot hide the other four. */
function useDataset(
	key: DatasetKey,
	attempt: number,
	version: string,
	start = true,
): LoadState<GeoJSON.FeatureCollection> {
	const [state, setState] = useState<LoadState<GeoJSON.FeatureCollection>>({
		status: "loading",
	});

	useEffect(() => {
		// A gated layer waits for its boundaries; a retry changes the URL, not the data.
		if (!start) return;
		let live = true;
		// Keep a loaded body on screen while it is refetched: no flicker on a retry.
		setState((current) =>
			current.status === "ready" ? current : { status: "loading" },
		);
		const request = subscribeDataset(
			key,
			datasetUrl(datasetPaths[key], version, attempt),
		);
		request.result
			.then((value) => {
				if (live) setState({ status: "ready", value });
			})
			.catch((error: unknown) => {
				if (!live) return;
				setState({
					status: "failed",
					message:
						error instanceof Error ? error.message : failureCodes.network,
				});
			});
		return () => {
			live = false;
			request.release();
		};
	}, [key, version, attempt, start]);

	return state;
}

/**
 * One collapsible rail panel. Native `details` gives the disclosure, keyboard
 * handling and screen-reader state for free; the open flag survives a locale
 * switch because it lives in React state, not in a remounted subtree.
 */
function Fold({
	id,
	title,
	hint,
	defaultOpen = false,
	keepMounted = false,
	children,
}: {
	id: string;
	title: string;
	hint?: string;
	defaultOpen?: boolean;
	keepMounted?: boolean;
	children: ReactNode;
}) {
	const [open, setOpen] = useState(defaultOpen);
	return (
		<details
			className="hue-panel hue-fold"
			aria-labelledby={id}
			open={open}
			onToggle={(event) => setOpen(event.currentTarget.open)}
		>
			<summary className="hue-fold-summary">
				<h2 id={id}>{title}</h2>
				{hint ? <span className="hue-fold-hint">{hint}</span> : null}
			</summary>
			<div className="hue-fold-body">
				{open || keepMounted ? children : null}
			</div>
		</details>
	);
}

export function HueWorkspace({
	version,
	onlineBasemap,
	vietmapAvailable = false,
	googleMaps,
}: {
	version: string;
	onlineBasemap: boolean;
	/** True only when the server-side VIETMAP tilemap proxy is enabled and keyed. */
	vietmapAvailable?: boolean;
	/** Present only when the operator configured the opt-in Google basemap. */
	googleMaps?: MapProps["googleMaps"];
}) {
	const locale = useLocale();
	const copy = workspaceCopy[locale];
	const number = useCallback(
		(value: number) => formatNumber(locale, value),
		[locale],
	);

	const [attempts, setAttempts] =
		useState<Record<DatasetKey, number>>(defaultAttempts);
	const city = useDataset("city", attempts.city, version);
	const wards = useDataset("wards", attempts.wards, version);
	// Boundaries and profiles land first; the 13 MB road file starts after them.
	const roads = useDataset(
		"roads",
		attempts.roads,
		version,
		datasetMayStart("roads", { city, wards }),
	);
	const pois = useDataset("pois", attempts.pois, version);
	const companies = useDataset("companies", attempts.companies, version);

	const loads: LoadMap = useMemo(
		() => ({ city, wards, roads, pois, companies }),
		[city, wards, roads, pois, companies],
	);

	// The served digest travels with the layers: derived work may reuse it only
	// while these are the same bytes.
	const collections = useMemo(
		(): Data => ({ ...collectionsFromLoad(loads), version }),
		[loads, version],
	);

	const [visible, setVisible] =
		useState<Record<Layer, boolean>>(initialHueVisible);
	const [selection, select] = useState<Selection | null>(null);
	const [scan, setScan] = useState<{
		centers: Coordinates[];
		radiusKm: number;
	} | null>(null);
	const clearScan = useCallback(() => {
		setScan(null);
		setFitRequest(null);
	}, []);
	const setSelection = useCallback(
		(next: Selection | null) => {
			if (
				!next ||
				next.dataset !== selection?.dataset ||
				featureProperties(next.feature).id !==
					featureProperties(selection.feature).id
			)
				clearScan();
			select(next);
		},
		[clearScan, selection],
	);
	const [namedAlleyOnly, setNamedAlleyOnly] = useState(false);
	const [map, setMap] = useState<WemapMap | null>(null);
	const [mapEngine, setMapEngine] = useState<"wemap" | "maplibre">("maplibre");
	const [activeBasemap, setActiveBasemap] = useState<BasemapSource>(() =>
		hueDefaultBasemap("map", onlineBasemap),
	);
	const [mapZoom, setMapZoom] = useState<number>(13.5);
	const [overlayLabels, setOverlayLabels] = useState<boolean>(true);
	const [vietmapModeState, setVietmapModeState] = useState<VietmapModeState>(
		() => createInitialVietmapModeState(),
	);
	const vietmapModeStateRef = useRef<VietmapModeState>(vietmapModeState);
	vietmapModeStateRef.current = vietmapModeState;
	const [unpinnedPointKey, setUnpinnedPointKey] = useState<string | null>(null);
	// Hydrate saved per-basemap VIETMAP session preferences after mount (SSR-safe).
	useEffect(() => {
		const saved = loadVietmapSessionPrefs().byBasemap.vietmap;
		if (!saved) return;
		const purpose: VietmapPurpose = saved.purpose ?? "explore";
		const activeSnap = saved.byPurpose?.[purpose];
		setVietmapModeState(
			createInitialVietmapModeState({
				purpose,
				style: activeSnap?.style ?? saved.style ?? "light",
				userLayerOverrides: activeSnap?.userLayerOverrides ?? {},
				wardOpacity: activeSnap?.wardOpacity ?? initialWards.opacity,
				wardOpacityManual: activeSnap?.wardOpacityManual ?? false,
				extraLabelsEnabled: activeSnap?.extraLabelsEnabled ?? false,
				purposeSnapshots: saved.byPurpose,
			}),
		);
	}, []);
	const persistVietmapPrefs = useCallback(
		(basemap: BasemapSource, state: VietmapModeState) => {
			if (basemap !== "vietmap") return;
			const nextPrefs = updateBasemapSessionPrefs(
				loadVietmapSessionPrefs(),
				"vietmap",
				state,
			);
			saveVietmapSessionPrefs(nextPrefs);
		},
		[],
	);
	// §4.4: the point a pasted coordinate landed on. Never stored, never shared.
	const [jumpPoint, setJumpPoint] = useState<Coordinates | null>(null);
	const [draggedJumpPoint, setDraggedJumpPoint] = useState<Coordinates | null>(
		null,
	);
	const jumpPointRef = useRef<Coordinates | null>(null);
	jumpPointRef.current = jumpPoint;
	const skipJumpFly = useRef(false);
	const jumpPinHandle = useRef<DraggableJumpPinHandle | null>(null);
	const jumpPinMap = useRef<WemapMap | null>(null);
	const handleMapReady = useCallback(
		(nextMap: WemapMap | null, nextEngine?: "wemap" | "maplibre") => {
			setMap(nextMap);
			if (nextEngine) setMapEngine(nextEngine);
		},
		[],
	);
	const [privateCamera, setPrivateCamera] = useState(false);
	// The frame is sized from the chrome that actually sits above it: a measured
	// top beats a rem guess, so no part of the canvas hangs below the fold.
	const stage = useRef<HTMLDivElement>(null);
	// Even a small desktop scroll moves the Tour and GeoJSON buttons under the fixed launcher.
	const [mapPassed, setMapPassed] = useState(false);
	useEffect(() => {
		const element = stage.current;
		if (!element || typeof IntersectionObserver === "undefined") return;
		const desktop = window.matchMedia("(min-width: 64rem)");
		let pastMap = false;
		const sync = () =>
			setMapPassed(desktop.matches ? window.scrollY > 0 : pastMap);
		const observer = new IntersectionObserver(
			([entry]) => {
				pastMap =
					entry.intersectionRatio < 0.5 && entry.boundingClientRect.top < 0;
				sync();
			},
			{ threshold: 0.5 },
		);
		observer.observe(element);
		window.addEventListener("scroll", sync, { passive: true });
		desktop.addEventListener("change", sync);
		return () => {
			observer.disconnect();
			window.removeEventListener("scroll", sync);
			desktop.removeEventListener("change", sync);
		};
	}, []);
	// A layout effect, not a passive one: the frame keeps its stylesheet guess
	// until this runs, so a later run resized a map that was already drawn into
	// it. Here the measured chrome lands in the same commit as the frame, before
	// the paint and before the map's own creation effect measures its container.
	useLayoutEffect(() => {
		const element = stage.current;
		if (!element) return;
		const measure = () => {
			const top = element.getBoundingClientRect().top + window.scrollY;
			element.style.setProperty("--hue-stage-top", `${Math.round(top)}px`);
		};
		measure();
		const observer = new ResizeObserver(measure);
		const hero = document.querySelector(".hue-hero");
		if (hero) observer.observe(hero);
		window.addEventListener("resize", measure);
		return () => {
			observer.disconnect();
			window.removeEventListener("resize", measure);
		};
	}, []);

	// HUE §4.2 — the tour and the directions panel own the map mode and the one
	// line the page draws. A running tour paints its frames into `tourView`, a
	// view scoped to the tour, so the reader's own selection, circles, radius,
	// fieldwork pins and share URL are never written; `preTour` only has to hold
	// the mode and the camera the reader was looking at.
	const [mapMode, setMapMode] = useState<HueMapMode>("light");
	const directions = useHueDirections(map);
	const [routeLine, setRouteLine] = useState<HueRouteLine | null>(null);
	const [tourView, setTourView] = useState<StoryView | null>(null);
	const preTour = useRef<{
		mapMode: HueMapMode;
		camera: StoryCameraView | null;
		vietmapModeState: VietmapModeState;
	} | null>(null);
	const work = useFieldwork(collections, map);
	const field = work.mode !== "map";
	const drawing = work.mode === "sites";
	const vi = locale === "vi";
	// FIX-02: one left dock, one overlay corner. On the map the directions panel
	// replaces the place card in the dock and the corner keeps the story tour; in a
	// field mode the corner carries whichever of the two the reader opened.
	const dockedDirections = !field && Boolean(directions.target);
	const cornerTools = field ? Boolean(directions.target) : !directions.target;
	const [poiMode, setPoiMode] = useState<PoiMode>("points");
	const [industryKind, setIndustryKind] = useState("");
	// A deck filter narrows only what the canvas draws: every analysis below keeps
	// reading the layers it already counted, so no denominator moves.
	const [deckFilter, setDeckFilter] = useState<{
		group: string | null;
		kind: string | null;
	}>({ group: null, kind: null });
	const [sectionFilter, setSectionFilter] =
		useState<HueSectionFilter>("overview");
	const [compare, setCompare] = useState<string[]>([]);
	const [aiWardMode, setAiWardMode] = useState<HueAiWardScopeMode>("selected");
	const prevSelectedWardRef = useRef<string | null>(null);
	const selectedWardCode = useMemo(
		() => extractValidWardCode(selection, collections.wards),
		[selection, collections.wards],
	);
	useEffect(() => {
		if (
			selectedWardCode !== null &&
			selectedWardCode !== prevSelectedWardRef.current
		) {
			setAiWardMode("selected");
		}
		prevSelectedWardRef.current = selectedWardCode;
	}, [selectedWardCode]);
	const resolvedAiScope = useMemo(
		() =>
			resolveHueAiWardScope({
				selection,
				compare,
				preferredMode: aiWardMode,
				wards: collections.wards,
			}),
		[selection, compare, aiWardMode, collections.wards],
	);

	const [surveyCenters, setSurveyCenters] = useState<Coordinates[]>([]);
	const [polygon, setPolygon] = useState<Coordinates[]>([]);
	const [radiusKm, setRadiusKm] = useState<number | null>(null);
	// While a tour runs, the circles and radius it paints are the tour's own; the
	// reader's saved values sit untouched underneath and come back on `end`.
	const radius = tourView?.radiusKm ?? scan?.radiusKm ?? radiusKm ?? 1;
	/** Circles in force: from a link, a place scan or the reader's own picks. */
	const effectiveCenters = tourView?.centers ?? scan?.centers ?? surveyCenters;
	// A circle the workspace has to frame: a link's own, or one just scanned.
	const [fitRequest, setFitRequest] = useState<{
		centers: Coordinates[];
		radiusKm: number;
	} | null>(null);
	useEffect(() => {
		drawSurvey(
			map,
			field ? {} : { polygon, centers: effectiveCenters, radiusKm: radius },
		);
	}, [map, polygon, effectiveCenters, radius, field]);
	// The directions line lives on the SDK instance, so it is written here and
	// this feature's own layers are removed when the page lets go of the map.
	useEffect(() => {
		drawHueRoute(map, routeLine);
	}, [map, routeLine]);
	useEffect(() => () => removeHueRoute(map), [map]);
	// One temporary draggable pin for the last pasted coordinate; dragging it
	// updates the live coordinate readout, ward and nearby POIs without re-flying.
	useEffect(() => {
		drawJumpPin(map, jumpPoint);
		if (!map || !jumpPoint) {
			jumpPinHandle.current?.remove();
			jumpPinHandle.current = null;
			jumpPinMap.current = null;
			return;
		}
		if (jumpPinMap.current && jumpPinMap.current !== map) {
			jumpPinHandle.current?.remove();
			jumpPinHandle.current = null;
			jumpPinMap.current = null;
		}
		if (skipJumpFly.current) {
			skipJumpFly.current = false;
		} else {
			map.flyTo({
				center: [jumpPoint.lon, jumpPoint.lat],
				zoom: Math.max(map.getZoom(), 15),
				duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches
					? 0
					: 650,
			});
		}
		if (jumpPinHandle.current && jumpPinMap.current === map) {
			jumpPinHandle.current.setPoint(jumpPoint);
			return;
		}
		let cancelled = false;
		const loadSdk =
			mapEngine === "maplibre"
				? import("maplibre-gl")
				: import("wemap-gl-js/esm");
		void loadSdk
			.then((mod) => {
				if (cancelled) return;
				// SAFETY: both installed map libraries export Marker with the same constructor shape.
				const sdk = mod as unknown as JumpPinMarkerSdk;
				jumpPinMap.current = map;
				jumpPinHandle.current = createDraggableJumpPin(
					sdk,
					map,
					jumpPoint,
					([lon, lat]) => {
						skipJumpFly.current = true;
						const next = { lon, lat };
						setJumpPoint(next);
						setDraggedJumpPoint(next);
					},
				);
			})
			.catch(() => undefined);
		return () => {
			cancelled = true;
		};
	}, [map, mapEngine, jumpPoint]);
	useEffect(
		() => () => {
			jumpPinHandle.current?.remove();
			jumpPinHandle.current = null;
			jumpPinMap.current = null;
		},
		[],
	);
	// The renderer fits the city as soon as its boundaries land, so the circle is
	// only framed once they are here; otherwise that later fit would win.
	const territoryReady = Boolean(collections.city || collections.wards);
	useEffect(() => {
		if (!fitRequest || !map || !territoryReady) return;
		focusRadius(map, fitRequest.centers, fitRequest.radiusKm);
		setFitRequest(null);
	}, [fitRequest, map, territoryReady]);
	const addCenter = useCallback(
		(center: Coordinates) => {
			const current = scan?.centers ?? surveyCenters;
			clearScan();
			setRadiusKm(radius);
			setSurveyCenters(
				current.some((c) => c.lon === center.lon && c.lat === center.lat)
					? current
					: [...current.slice(-1), center],
			);
		},
		[scan, surveyCenters, clearScan, radius],
	);
	function changeRadius(km: number) {
		if (scan) {
			setSurveyCenters(scan.centers);
			clearScan();
		}
		setRadiusKm(km);
	}
	// Phone sheet size; ignored above 60rem, where the detail is a side column.
	const [sheet, setSheet] = useState<SheetSize>("half");
	// Spec §2.2: the six switches start folded behind one 32 px button, so the
	// map owns the first viewport instead of sharing it with a 300 px column.
	const [railFolded, setRailFolded] = useState(true);
	const [pointFilters, setPointFilters] = useState(initialPoints);
	const [wardFilters, setWardFilters] = useState(initialWards);
	const [roadFilters, setRoadFilters] = useState(initialRoads);
	const outlines = useMemo(
		() => [
			...new Set([
				...compare,
				...wardFilters.codes,
				...wardCodesAt(collections, effectiveCenters),
			]),
		],
		[compare, wardFilters.codes, collections, effectiveCenters],
	);
	const roadScope = useMemo(() => {
		if (
			!collections.roads ||
			(!namedAlleyOnly &&
				!roadFilters.kind &&
				!roadFilters.ward &&
				!roadFilters.query)
		)
			return collections.roads;
		return filterRoads(
			{ ...collections, roads: roadsForDisplay(collections, namedAlleyOnly) },
			roadFilters,
			[],
		);
	}, [collections, namedAlleyOnly, roadFilters]);
	const points = useMemo(
		() => ({
			...filterIndustry(filterPoints(collections, pointFilters), industryKind),
			roads: roadScope,
		}),
		[collections, pointFilters, industryKind, roadScope],
	);
	const names = useMemo(() => wardNames(collections), [collections]);
	// The hero badge: the same four whole-file figures ScopeStats reports below, so
	// the one-line summary and the full row can never disagree.
	const counts = useMemo(() => {
		const figures = new Map(fileFigures(collections).map((f) => [f.key, f]));
		return (["units", "roads", "pois", "companies"] as const).map((key) => {
			const figure = figures.get(key);
			return {
				key,
				status: figure?.status ?? "unavailable",
				text:
					figure?.status === "value" && figure.value !== null
						? fill(copy.heroCounts[key], { count: number(figure.value) })
						: "—",
			};
		});
	}, [collections, copy.heroCounts, number]);
	const layersOn = useMemo(
		() => layerKeys.filter((layer) => visible[layer]).length,
		[visible],
	);
	const filterLabel =
		encodeShareState({
			...defaultShareState(),
			industryKind,
			ward: wardFilters,
			namedAlleyOnly,
			roads: roadFilters,
			points: { ...pointFilters, center: null },
		}) || (locale === "vi" ? "Toàn thành phố" : "Whole city");
	const scope = useMemo(
		() => wardView(points, wardFilters),
		[points, wardFilters],
	);
	const roadsForMap = useMemo(
		() =>
			!scope.codes.length && collections.wards
				? { type: "FeatureCollection" as const, features: [] }
				: roadScope && scope.codes.length === scope.records.length
					? roadScope
					: filterRoads(points, initialRoads, scope.codes),
		[collections.wards, roadScope, scope.codes, scope.records.length, points],
	);
	const mapData = useMemo(
		() => ({
			...scope.data,
			roads: collections.roads ? roadsForMap : undefined,
		}),
		[scope.data, collections.roads, roadsForMap],
	);
	const activeData = field ? work.painted : mapData;
	const displayed = useMemo(() => namedMapPoints(activeData), [activeData]);
	const namedCollections = useMemo(
		() => namedMapPoints(collections),
		[collections],
	);
	// The five one-tap filters (spec §2.4): a view of the same named points, never
	// a change to the survey, the ward limit or any analysis denominator.
	const chips = useHueQuickFilters({
		map,
		data: displayed,
		selection,
		onDeselect: () => setSelection(null),
	});
	const deckView = useMemo(
		() =>
			filterCompanyKind(
				filterPoiGroup(chips.mapData, deckFilter.group),
				deckFilter.kind,
			),
		[chips.mapData, deckFilter],
	);
	const drawnData = field ? displayed : deckView;
	const shown = field
		? { ...allLayersVisible, population: work.gapActive }
		: visible;
	const opacity = field ? (work.gapActive ? 0.82 : 0) : wardFilters.opacity;
	const activeSelection = tourView ? tourView.selection : selection;
	const hasActiveIndustryFilter = Boolean(
		industryKind ||
			pointFilters.groups.length > 0 ||
			pointFilters.kinds.length > 0 ||
			pointFilters.siteTypes.length > 0 ||
			pointFilters.hiddenCategories.length > 0 ||
			chips.filter !== null ||
			deckFilter.group !== null ||
			deckFilter.kind !== null,
	);
	const hasActiveSearchQuery = Boolean(roadFilters.query.trim());
	const displayPolicy = useMemo(
		() =>
			resolveHueDisplayPolicy({
				activeBasemap,
				renderer: mapEngine === "wemap" ? "wemap-sdk" : "maplibre",
				style: mapMode,
				purpose: vietmapModeState.purpose,
				zoom: mapZoom,
				userVisible: shown,
				userLayerOverrides: vietmapModeState.userLayerOverrides,
				wardOpacity: opacity,
				wardOpacityManual: field
					? work.gapActive
					: isWardOpacityManual(wardFilters),
				extraLabelsEnabled: overlayLabels,
				hasSelectedFeature: Boolean(activeSelection),
				selectedDataset: activeSelection?.dataset ?? null,
				hasActiveIndustryFilter,
				hasActiveSearchQuery,
				isStudyTab: false,
				fieldMode: work.mode,
				gapActive: work.gapActive,
				dataReady: {
					city: city.status !== "loading",
					wards: wards.status !== "loading",
					roads: roads.status !== "loading",
					pois: pois.status !== "loading",
					population: wards.status !== "loading",
					companies: companies.status !== "loading",
				},
			}),
		[
			activeBasemap,
			activeSelection,
			city.status,
			companies.status,
			field,
			hasActiveIndustryFilter,
			hasActiveSearchQuery,
			mapEngine,
			mapMode,
			mapZoom,
			opacity,
			overlayLabels,
			pois.status,
			roads.status,
			shown,
			vietmapModeState.purpose,
			vietmapModeState.userLayerOverrides,
			wardFilters,
			wards.status,
			work.gapActive,
			work.mode,
		],
	);
	const layerOverview = useMemo(
		() =>
			buildLayerOverview({
				raw: collections,
				filtered: mapData,
				drawn: drawnData,
				loads,
				effectiveVisible: displayPolicy.effectiveVisible,
				hiddenReasons: displayPolicy.hiddenReasons,
				zoom: mapZoom,
			}),
		[
			collections,
			displayPolicy.effectiveVisible,
			displayPolicy.hiddenReasons,
			drawnData,
			loads,
			mapData,
			mapZoom,
		],
	);
	const rawSelectedPoint = useMemo<HueSelectedPoint | null>(() => {
		if (jumpPoint) return { lat: jumpPoint.lat, lon: jumpPoint.lon };
		return selectedPointFromSelection(activeSelection);
	}, [activeSelection, jumpPoint]);
	const currentPointKey = useMemo<string | null>(() => {
		if (jumpPoint) return `jump:${jumpPoint.lat}:${jumpPoint.lon}`;
		if (
			activeSelection &&
			(activeSelection.dataset === "pois" ||
				activeSelection.dataset === "companies")
		) {
			return `${activeSelection.dataset}:${String(activeSelection.feature.properties?.id ?? "")}`;
		}
		return null;
	}, [activeSelection, jumpPoint]);
	const resolvedSelectedPoint =
		currentPointKey && unpinnedPointKey === currentPointKey
			? null
			: rawSelectedPoint;
	const handleUnpinPoint = useCallback(() => {
		if (jumpPoint) {
			setJumpPoint(null);
			setDraggedJumpPoint(null);
			return;
		}
		if (currentPointKey) setUnpinnedPointKey(currentPointKey);
	}, [currentPointKey, jumpPoint]);
	const basemapWardOpacityRef = useRef<
		Partial<Record<BasemapSource, { opacity: number; opacityManual: boolean }>>
	>({});
	const activeBasemapRef = useRef<BasemapSource>(activeBasemap);
	activeBasemapRef.current = activeBasemap;
	const wardFiltersRef = useRef(wardFilters);
	wardFiltersRef.current = wardFilters;
	const handleActiveBasemapChange = useCallback((next: BasemapSource) => {
		const prevBasemap = activeBasemapRef.current;
		if (prevBasemap !== next) {
			basemapWardOpacityRef.current[prevBasemap] = {
				opacity: wardFiltersRef.current.opacity,
				opacityManual: isWardOpacityManual(wardFiltersRef.current),
			};
		}
		setActiveBasemap(next);
		if (next === "vietmap") {
			const saved = vietmapModeStateRef.current;
			setWardFilters((prev) => ({
				...prev,
				opacity: saved.wardOpacityManual
					? saved.wardOpacity
					: initialWards.opacity,
				opacityManual: saved.wardOpacityManual,
			}));
			if (saved.purpose !== "original") {
				setMapMode(saved.style);
			}
			setOverlayLabels(saved.extraLabelsEnabled);
		} else {
			const restored = basemapWardOpacityRef.current[next];
			setWardFilters((prev) => ({
				...prev,
				opacity: restored ? restored.opacity : initialWards.opacity,
				opacityManual: restored ? restored.opacityManual : false,
			}));
		}
	}, []);
	const handleMapModeChange = useCallback(
		(nextMode: HueMapMode) => {
			setMapMode(nextMode);
			if (activeBasemap !== "vietmap") return;
			const current = vietmapModeStateRef.current;
			const updated: VietmapModeState =
				current.purpose === "original" && current.returnFromOriginal
					? {
							...current,
							returnFromOriginal: {
								...current.returnFromOriginal,
								snapshot: {
									...current.returnFromOriginal.snapshot,
									style: nextMode,
								},
							},
						}
					: { ...current, style: nextMode };
			setVietmapModeState(updated);
			persistVietmapPrefs(activeBasemap, updated);
		},
		[activeBasemap, persistVietmapPrefs],
	);
	const handlePurposeChange = useCallback(
		(nextPurpose: VietmapPurpose) => {
			const current = vietmapModeStateRef.current;
			const synced: VietmapModeState = {
				...current,
				style: current.purpose === "original" ? current.style : mapMode,
				wardOpacity: wardFilters.opacity,
				wardOpacityManual: isWardOpacityManual(wardFilters),
				extraLabelsEnabled: overlayLabels,
			};
			const transitioned = transitionVietmapPurpose(synced, nextPurpose);
			setVietmapModeState(transitioned);
			persistVietmapPrefs(activeBasemap, transitioned);
			setWardFilters((prev) => ({
				...prev,
				opacity: transitioned.wardOpacityManual
					? transitioned.wardOpacity
					: initialWards.opacity,
				opacityManual: transitioned.wardOpacityManual,
			}));
			if (nextPurpose !== "original") {
				setMapMode(transitioned.style);
			}
			setOverlayLabels(transitioned.extraLabelsEnabled);
		},
		[activeBasemap, mapMode, overlayLabels, persistVietmapPrefs, wardFilters],
	);
	const handleResetDisplayDefaults = useCallback(() => {
		resetVietmapSessionPrefs({ basemap: "vietmap" });
		const fresh = createInitialVietmapModeState({ style: mapMode });
		setVietmapModeState(fresh);
		setWardFilters((prev) => ({
			...prev,
			opacity: initialWards.opacity,
			opacityManual: false,
		}));
		setOverlayLabels(true);
	}, [mapMode]);
	const handleWardFiltersChange = useCallback(
		(next: WardFilters) => {
			setWardFilters(next);
			if (activeBasemap !== "vietmap") return;
			const current = vietmapModeStateRef.current;
			const updated: VietmapModeState = {
				...current,
				wardOpacity: next.opacity,
				wardOpacityManual: isWardOpacityManual(next),
			};
			setVietmapModeState(updated);
			persistVietmapPrefs(activeBasemap, updated);
		},
		[activeBasemap, persistVietmapPrefs],
	);
	const handleResetOpacityAuto = useCallback(() => {
		setWardFilters((prev) => ({ ...prev, opacityManual: false }));
		if (activeBasemap !== "vietmap") return;
		const current = vietmapModeStateRef.current;
		const updated: VietmapModeState = {
			...current,
			wardOpacityManual: false,
		};
		setVietmapModeState(updated);
		persistVietmapPrefs(activeBasemap, updated);
	}, [activeBasemap, persistVietmapPrefs]);
	const handleExtraLabelsChange = useCallback(
		(enabled: boolean) => {
			setOverlayLabels(enabled);
			if (activeBasemap !== "vietmap") return;
			const current = vietmapModeStateRef.current;
			const updated: VietmapModeState = {
				...current,
				extraLabelsEnabled: enabled,
			};
			setVietmapModeState(updated);
			persistVietmapPrefs(activeBasemap, updated);
		},
		[activeBasemap, persistVietmapPrefs],
	);
	const pointScope = useMemo(() => {
		if (
			!collections.wards ||
			scope.codes.length === collections.wards.features.length
		)
			return collections;
		const allowed = new Set(scope.codes);
		const restrict = (value?: GeoJSON.FeatureCollection) =>
			value && {
				...value,
				features: value.features.filter((f) => allowed.has(f.properties?.ward)),
			};
		return {
			...collections,
			pois: restrict(collections.pois),
			companies: restrict(collections.companies),
		};
	}, [collections, scope.codes]);
	const industryScope = useMemo(
		() => namedMapPoints(filterIndustry(pointScope, industryKind)),
		[pointScope, industryKind],
	);
	const territory = useMemo(
		() =>
			pointScope === collections
				? collections
				: { ...pointScope, wards: scope.data.wards },
		[collections, pointScope, scope.data.wards],
	);
	const shareVisible = useMemo<Record<Layer, boolean>>(() => {
		if (!displayPolicy.policyActive) {
			return visible;
		}
		const overrides = vietmapModeState.userLayerOverrides;
		return {
			city: overrides.city ?? initialHueVisible.city,
			wards: overrides.wards ?? initialHueVisible.wards,
			roads: overrides.roads ?? initialHueVisible.roads,
			pois: overrides.pois ?? initialHueVisible.pois,
			population: overrides.population ?? initialHueVisible.population,
			companies: overrides.companies ?? initialHueVisible.companies,
		};
	}, [
		displayPolicy.policyActive,
		vietmapModeState.userLayerOverrides,
		visible,
	]);
	const handleShareSetVisible = useCallback(
		(next: Record<Layer, boolean>) => {
			setVisible(next);
			const hasExplicitLayers =
				typeof window !== "undefined" &&
				new URLSearchParams(window.location.search).has("layers");
			if (!hasExplicitLayers) return;
			const current = vietmapModeStateRef.current;
			const updated: VietmapModeState = {
				...current,
				userLayerOverrides: { ...next },
			};
			vietmapModeStateRef.current = updated;
			setVietmapModeState(updated);
			if (activeBasemapRef.current === "vietmap") {
				persistVietmapPrefs("vietmap", updated);
			}
		},
		[persistVietmapPrefs],
	);
	const frameScan = useCallback((center: Coordinates, km: number) => {
		const request = { centers: [center], radiusKm: km };
		setScan(request);
		setFitRequest(request);
	}, []);
	const share = useHueShare({
		clearScan,
		scanKm: scan?.radiusKm ?? null,
		map,
		privateCamera,
		data: namedCollections,
		state: {
			visible: shareVisible,
			namedAlleyOnly,
			selection: shareablePlace(selection)
				? {
						dataset: selection.dataset,
						id: String(selection.feature.properties?.id ?? "").trim(),
					}
				: null,
			ward: wardFilters,
			compare,
			points: pointFilters,
			roads: roadFilters,
			poiMode,
			industryKind,
			radiusKm: scan?.radiusKm ?? radiusKm,
			// The tour's own circles are painted on the map, never shared: this is the
			// reader's own survey, so a tour can never rewrite a centre-carrying URL.
			surveyCenters: scan?.centers ?? surveyCenters,
		},
		onRadiusFocus: (focus, place) =>
			place
				? frameScan(focus.center, focus.radiusKm)
				: setFitRequest({ centers: [focus.center], radiusKm: focus.radiusKm }),
		apply: {
			setVisible: handleShareSetVisible,
			setSelection: select,
			setNamedAlleyOnly,
			setPointFilters,
			setRoadFilters,
			setWardFilters,
			setCompare,
			setPoiMode,
			setIndustryKind,
			setRadiusKm,
			setSurveyCenters,
		},
	});
	useEffect(() => {
		if (!selection) return;
		// A catalogued sight keeps its own label point: the search lists Kỳ Đài and
		// Lăng Tự Đức, and the published layer has no row to find them by.
		if (selection.feature.properties?.discoveryOnly) return;
		const id = selection.feature.properties?.id;
		if (
			!displayed[selection.dataset]?.features.some(
				(f) => f.properties?.id === id,
			)
		)
			setSelection(null);
	}, [displayed, selection, setSelection]);

	// Closing the panel hands focus back to whatever opened it, without asking
	// the map to move: the camera stays where the visit left it.
	const returnTo = useRef<HTMLElement | null>(null);
	const { cancelRestore } = share;
	const clearSelection = useCallback(() => {
		cancelRestore();
		setSelection(null);
		const target = returnTo.current;
		returnTo.current = null;
		const next = target?.isConnected
			? target
			: document.getElementById("hue-search");
		requestAnimationFrame(() => {
			if (!next) return;
			// Restore keyboard focus without reopening the search sheet over the map.
			next.dataset.returningFocus = "true";
			next.focus({ preventScroll: true });
			delete next.dataset.returningFocus;
		});
	}, [setSelection, cancelRestore]);
	const selectFeature = useCallback(
		(next: Selection | null) => {
			if (!next) {
				clearSelection();
				return;
			}
			const active = document.activeElement;
			// The map canvas is not focusable; keep the last real control instead.
			if (active instanceof HTMLElement && active !== document.body)
				returnTo.current = active;
			if (!field) {
				setVisible((current) =>
					isSelectionVisible(next, current)
						? current
						: { ...current, [next.dataset]: true },
				);
				const currentVm = vietmapModeStateRef.current;
				if (currentVm.userLayerOverrides[next.dataset] === false) {
					const updatedVm: VietmapModeState = {
						...currentVm,
						userLayerOverrides: {
							...currentVm.userLayerOverrides,
							[next.dataset]: true,
						},
					};
					setVietmapModeState(updatedVm);
					persistVietmapPrefs(activeBasemap, updatedVm);
				}
			}
			setSelection(next);
			setUnpinnedPointKey(null);
			setJumpPoint(null);
			setDraggedJumpPoint(null);
			if (active?.id === "hue-search")
				requestAnimationFrame(() =>
					document
						.querySelector<HTMLButtonElement>(".hue-detail-bar button")
						?.focus({ preventScroll: true }),
				);
			// A collapsed sheet would hide the new selection, so reopen it.
			setSheet((current) =>
				field && window.innerWidth < 1024
					? "collapsed"
					: current === "collapsed"
						? "half"
						: current,
			);
		},
		[clearSelection, field, activeBasemap, persistVietmapPrefs, setSelection],
	);

	// The map owns its keyboard shortcuts: clearing from there must not pull
	// focus out of the canvas, and must never move the camera.
	const handleMapSelect = useCallback(
		(next: Selection | null) => {
			if (next) selectFeature(next);
			else setSelection(null);
		},
		[selectFeature, setSelection],
	);

	function handleToggle(layer: Layer) {
		if (displayPolicy.policyActive) {
			const nextValue = !displayPolicy.effectiveVisible[layer];
			const current = vietmapModeStateRef.current;
			const updated: VietmapModeState = {
				...current,
				userLayerOverrides: {
					...current.userLayerOverrides,
					[layer]: nextValue,
				},
			};
			setVietmapModeState(updated);
			persistVietmapPrefs(activeBasemap, updated);
			if (current.purpose !== "original") {
				setVisible((prev) => ({ ...prev, [layer]: nextValue }));
			}
			if (layer === "roads" && !nextValue) setNamedAlleyOnly(false);
			if (!nextValue) {
				const nextEffective: Record<Layer, boolean> = {
					...displayPolicy.effectiveVisible,
					[layer]: false,
				};
				setSelection(reconcileSelection(selection, nextEffective));
			}
			return;
		}
		const next = toggleLayer(visible, layer);
		setVisible(next);
		if (!next.roads) setNamedAlleyOnly(false);
		setSelection(reconcileSelection(selection, next));
	}

	function handleNamedAlleyToggle() {
		setNamedAlleyOnly(!namedAlleyOnly);
		setSelection(reconcileAlleyFilter(selection, !namedAlleyOnly));
	}

	function resetScope() {
		cancelRestore();
		setDeckFilter({ group: null, kind: null });
		chips.clear();
		setJumpPoint(null);
		setDraggedJumpPoint(null);
		setSelection(null);
		setWardFilters(initialWards);
		setRoadFilters(initialRoads);
		setPointFilters(initialPoints);
		setIndustryKind("");
		setNamedAlleyOnly(false);
		setCompare([]);
		setSurveyCenters([]);
		setPolygon([]);
		setRadiusKm(null);
		setFitRequest(null);
		const bounds = wemapCityBounds(collections);
		if (map && bounds) {
			map.fitBounds(wemapFitOptions(bounds).bounds as never, {
				duration: 0,
				padding: 24,
			});
			setPrivateCamera(false);
		}
	}
	const locate = useCallback(
		(next: Selection) => {
			selectFeature(next);
			document.querySelector(".hue-stage")?.scrollIntoView({ block: "center" });
		},
		[selectFeature],
	);
	/**
	 * §4.4: a pasted coordinate flies the camera to the point and drops the
	 * temporary pin there. The search box already named the ward and the nearest
	 * points, so this only moves the camera and paints the pin.
	 */
	const jumpTo = useCallback(
		(point: Coordinates | null) => {
			if (!point) {
				setJumpPoint(null);
				setDraggedJumpPoint(null);
				return;
			}
			const prev = jumpPointRef.current;
			if (
				prev &&
				Math.abs(prev.lon - point.lon) < 1e-6 &&
				Math.abs(prev.lat - point.lat) < 1e-6
			) {
				return;
			}
			cancelRestore();
			setJumpPoint(point);
			setPrivateCamera(true);
			setSelection(null);
			document.querySelector(".hue-stage")?.scrollIntoView({ block: "center" });
		},
		[setSelection, cancelRestore],
	);
	const handleJumpAdjust = useCallback(([lon, lat]: [number, number]) => {
		skipJumpFly.current = true;
		setJumpPoint({ lon, lat });
		setPrivateCamera(true);
	}, []);
	/**
	 * A ward picked in the analytics deck: its polygon becomes the selection, the
	 * camera frames it and the page scrolls back up to the map. Nothing else is
	 * written, so a press on a chart never rewrites a filter or a figure.
	 */
	const focusWard = useCallback(
		(code: string) => {
			const next = wardSelection(collections, code);
			if (next) selectFeature(next);
			const bounds = next
				? wemapBounds({ type: "FeatureCollection", features: [next.feature] })
				: null;
			if (map && bounds) {
				const fit = wemapFitOptions(bounds, 48);
				const containerWidth =
					map.getCanvas?.()?.clientWidth ||
					(typeof window !== "undefined" ? window.innerWidth : 1280);
				const focusPadding = computeFocusPadding(containerWidth, true);
				try {
					map.fitBounds(
						fit.bounds as never,
						{
							padding: focusPadding,
							maxZoom: fit.maxZoom,
							duration: 0,
						} as never,
					);
				} catch {
					// A torn-down map still scrolls: the selection is already set.
				}
			}
			document.querySelector(".hue-stage")?.scrollIntoView({
				block: "center",
				behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
					? "instant"
					: "smooth",
			});
		},
		[collections, map, selectFeature],
	);
	/**
	 * "Quét bán kính": the selected place becomes the centre of a circle of `km`
	 * and that circle is framed. Exposed for the Place Card; the panel's preset
	 * row is its first reader.
	 */
	const scanSelection = useCallback(
		(km: number) => {
			const point = selection ? coordinatesOf(selection.feature) : null;
			if (!point) return;
			frameScan(point, km);
		},
		[selection, frameScan],
	);
	/**
	 * Opens the directions panel for a place, from the Place Card or a discovery
	 * card. Exposed for the parent to call with whatever selection a card holds;
	 * a place without a published id or a point opens nothing.
	 */
	const directionsTrigger = useRef<HTMLElement | null>(null);
	const openDirections = useCallback(
		(place: Selection | null) => {
			if (!directions.open(place)) return;
			directionsTrigger.current =
				document.activeElement instanceof HTMLElement
					? document.activeElement
					: null;
			setRouteLine(null);
			if (window.innerWidth < 1024) setSheet("collapsed");
			requestAnimationFrame(() => {
				const panel = document.querySelector<HTMLElement>(".hue-directions");
				// QA-02: the dock is what scrolls, and it opens at its own top. Centring
				// the directions panel scrolled "← Quay lại thẻ" and × above the chip row.
				const dock = panel?.closest<HTMLElement>(".hue-dock");
				dock?.scrollTo({ top: 0 });
				panel
					?.querySelector<HTMLInputElement>("input:checked")
					?.focus({ preventScroll: true });
			});
		},
		[directions],
	);
	const closeDirections = useCallback(() => {
		directions.close();
		setRouteLine(null);
		const trigger = directionsTrigger.current;
		requestAnimationFrame(() => {
			const target = trigger?.checkVisibility()
				? trigger
				: document.querySelector<HTMLElement>(".hue-sheet-handle");
			target?.focus();
		});
	}, [directions]);
	const tourPlan = useMemo(() => hueStoryTourPlan(collections), [collections]);
	/**
	 * Applies one frame's mode, selection, line and circles to the tour-scoped
	 * view, then the tour panel flies the camera to it. The reader's own state is
	 * never written, so nothing here can reach the share URL or the saved pins;
	 * the camera and mode the tour started on are kept for `endTour`.
	 */
	const applyTourStop = useCallback(
		(index: number) => {
			const state = tourPlan.stops[index]?.state;
			if (!state) return;
			preTour.current ??= {
				mapMode,
				camera: storyCameraOf(map),
				vietmapModeState: createInitialVietmapModeState(
					vietmapModeStateRef.current,
				),
			};
			const view = applyStoryFrame(collections, state, {
				centers: surveyCenters,
				radiusKm,
			});
			setMapMode(view.mapMode);
			setTourView(view);
			// The dashed estimate goes up at once; the tour replaces it with the
			// provider's line (or the same estimate) through `onRoute`.
			setRouteLine(view.route);
		},
		[collections, map, mapMode, radiusKm, surveyCenters, tourPlan],
	);
	/**
	 * Ends a tour — a stop, a replay, or autoplay reaching the last frame — by
	 * dropping the tour view and putting the reader's mode and camera back. With
	 * nothing captured there is nothing to restore, so a repeated exit is a no-op.
	 */
	const endTour = useCallback(() => {
		const saved = preTour.current;
		preTour.current = null;
		setTourView(null);
		setRouteLine(null);
		if (!saved) return;
		setMapMode(saved.mapMode);
		setVietmapModeState(saved.vietmapModeState);
		restoreStoryCamera(map, saved.camera);
	}, [map]);
	const retry = (key: DatasetKey) =>
		setAttempts((current) => ({ ...current, [key]: current[key] + 1 }));

	const failure = (message: string) => failureText(copy, message);
	const scrollMap = () =>
		document.querySelector(".hue-stage")?.scrollIntoView({ block: "center" });
	const openMode = (next: FieldMode) => {
		if (tourView) endTour();
		// FIX-02: a panel opened on the map never stays stuck over another mode.
		if (next !== "map" && directions.target) closeDirections();
		if (next === "map") setSelection(reconcileSelection(selection, visible));
		// The map-first tray starts folded; a field mode's own controls live in it,
		// so opening one unfolds the tray and coming back folds it again.
		setRailFolded(next === "map");
		work.changeMode(next);
		if (next !== "map")
			requestAnimationFrame(() => {
				const panel = document.getElementById("hue-fieldwork");
				panel?.focus({ preventScroll: true });
				panel?.scrollIntoView({ block: "start", behavior: "instant" });
			});
	};
	const addPick = () => {
		const pin = selection && coordinatesOf(selection.feature);
		if (!pin) return;
		const pins = work.sites.pins;
		if (
			!pins.some((p) => p.lon === pin.lon && p.lat === pin.lat) &&
			pins.length < 3
		)
			work.sites.onPins([
				...pins,
				{
					...pin,
					name:
						selection.feature.properties?.name ||
						selection.feature.properties?.id,
				},
			]);
		setSelection(null);
		openMode("sites");
	};

	const BUILT_IN_HUE_CASES = useMemo<
		readonly HueDemoCase<HueMapDemoState>[]
	>(() => {
		const parsed = parseDemoCaseJson(
			JSON.stringify(hueCasesBundle),
			"hue",
			validateHueMapDemoState,
		);
		return parsed.ok ? parsed.cases : [];
	}, []);

	const [pendingDemoSelection, setPendingDemoSelection] = useState<{
		dataset: Layer;
		id: string;
	} | null>(null);

	useEffect(() => {
		if (!pendingDemoSelection) return;
		const { dataset, id } = pendingDemoSelection;
		if (dataset === "population") {
			setPendingDemoSelection(null);
			return;
		}
		const collection = collections[dataset];
		if (!collection) return;
		if (dataset === "wards") {
			const found = wardSelection(collections, id);
			if (found) selectFeature(found);
			setPendingDemoSelection(null);
			return;
		}
		const feature = collection.features.find(
			(item) => String(item.properties?.id ?? "") === id,
		);
		if (feature) {
			selectFeature({ dataset, feature });
		}
		setPendingDemoSelection(null);
	}, [pendingDemoSelection, collections, selectFeature]);

	const applyHueDemoCase = useCallback(
		(demoCase: HueDemoCase<HueMapDemoState>) => {
			cancelRestore();
			const { state } = demoCase;
			if (tourView) endTour();
			const nextWorkMode = state.workMode ?? "map";
			if (nextWorkMode !== "map" && directions.target) closeDirections();
			work.changeMode(nextWorkMode);
			setRailFolded(state.railFolded ?? nextWorkMode === "map");

			handleMapModeChange(state.mapMode ?? "light");

			const nextVisible: Record<Layer, boolean> = {
				...initialHueVisible,
				...state.visible,
			};
			setVisible(nextVisible);
			if (displayPolicy.policyActive) {
				const current = vietmapModeStateRef.current;
				const updated: VietmapModeState = {
					...current,
					userLayerOverrides: { ...nextVisible },
				};
				setVietmapModeState(updated);
				persistVietmapPrefs(activeBasemap, updated);
			}

			setNamedAlleyOnly(
				nextVisible.roads ? Boolean(state.namedAlleyOnly) : false,
			);
			setPoiMode(state.poiMode ?? "points");
			setIndustryKind(state.industryKind ?? "");

			if (state.quickFilter !== undefined && state.quickFilter !== null) {
				setDeckFilter({ group: null, kind: null });
				chips.select(state.quickFilter);
			} else {
				chips.clear();
				setDeckFilter({
					group: state.deckFilter?.group ?? null,
					kind: state.deckFilter?.kind ?? null,
				});
			}

			handleWardFiltersChange({
				...initialWards,
				...state.ward,
				codes: state.ward?.codes ? [...state.ward.codes] : [],
				bins: [],
				opacityManual: state.ward?.opacity !== undefined,
			});

			setCompare(state.compare ? [...state.compare] : []);
			setRoadFilters({ ...initialRoads, ...state.roads });
			setSectionFilter(state.sectionFilter ?? "all");

			clearScan();
			const centers = state.surveyCenters ? [...state.surveyCenters] : [];
			const nextRadius =
				state.radiusKm !== undefined
					? state.radiusKm
					: centers.length
						? 1
						: null;
			setSurveyCenters(centers);
			setRadiusKm(nextRadius);
			setFitRequest(
				centers.length ? { centers, radiusKm: nextRadius ?? 1 } : null,
			);

			if (state.sites) {
				if (state.sites.sector) work.sites.onSector(state.sites.sector);
				if (state.sites.radiusKm !== undefined) {
					work.sites.onRadius(state.sites.radiusKm);
				}
				if (state.sites.gap !== undefined) work.sites.onGap(state.sites.gap);
				if (state.sites.pins !== undefined) {
					work.sites.onPins([...state.sites.pins]);
				}
			}

			if (state.selection) {
				const { dataset, id } = state.selection;
				const collection = collections[dataset];
				if (!collection) {
					setPendingDemoSelection({ dataset, id });
				} else if (dataset === "wards") {
					const found = wardSelection(collections, id);
					if (found) selectFeature(found);
					setPendingDemoSelection(null);
				} else {
					const feature = collection.features.find(
						(item) => String(item.properties?.id ?? "") === id,
					);
					if (feature) {
						selectFeature({ dataset, feature });
						setPendingDemoSelection(null);
					} else {
						setPendingDemoSelection({ dataset, id });
					}
				}
			} else {
				setPendingDemoSelection(null);
				setSelection(null);
			}

			if (state.scrollTo && typeof document !== "undefined") {
				const target = state.scrollTo;
				requestAnimationFrame(() => {
					if (target === "fieldwork") {
						const panel = document.getElementById("hue-fieldwork");
						panel?.scrollIntoView({
							block: "start",
							behavior: window.matchMedia("(prefers-reduced-motion: reduce)")
								.matches
								? "instant"
								: "smooth",
						});
					} else if (target === "analytics") {
						document.getElementById("hue-analytics")?.scrollIntoView({
							block: "start",
							behavior: window.matchMedia("(prefers-reduced-motion: reduce)")
								.matches
								? "instant"
								: "smooth",
						});
					} else {
						document.querySelector(".hue-stage")?.scrollIntoView({
							block: "center",
							behavior: window.matchMedia("(prefers-reduced-motion: reduce)")
								.matches
								? "instant"
								: "smooth",
						});
					}
				});
			}
		},
		[
			activeBasemap,
			cancelRestore,
			chips,
			clearScan,
			closeDirections,
			collections,
			directions.target,
			displayPolicy.policyActive,
			endTour,
			handleMapModeChange,
			handleWardFiltersChange,
			persistVietmapPrefs,
			selectFeature,
			setSelection,
			tourView,
			work,
		],
	);

	const getCurrentHueState = useCallback((): HueMapDemoState => {
		const activeSel = selection
			? {
					dataset: selection.dataset,
					id: String(
						selection.dataset === "wards"
							? (selection.feature.properties?.code ??
									selection.feature.properties?.id ??
									"")
							: (selection.feature.properties?.id ?? ""),
					),
				}
			: null;
		return {
			workMode: work.mode,
			mapMode,
			visible: { ...visible },
			namedAlleyOnly,
			poiMode,
			industryKind: industryKind as HueMapDemoState["industryKind"],
			quickFilter: chips.filter,
			ward: {
				codes: [...wardFilters.codes],
				metric: wardFilters.metric as NonNullable<
					HueMapDemoState["ward"]
				>["metric"],
				binCount: wardFilters.binCount,
				binMode: wardFilters.binMode,
				admin: wardFilters.admin,
				isolate: wardFilters.isolate,
				opacity: wardFilters.opacity,
			},
			compare: [...compare],
			roads: { ...roadFilters },
			deckFilter: { ...deckFilter },
			selection: activeSel && activeSel.id ? activeSel : null,
			surveyCenters: surveyCenters.map((c) => ({ ...c })),
			radiusKm,
			sectionFilter,
			railFolded,
			sites: {
				pins: work.sites.pins.map((p) => ({ ...p })),
				sector: work.sites.sector,
				radiusKm: work.sites.radiusKm,
				gap: work.sites.gap,
			},
		};
	}, [
		chips.filter,
		compare,
		deckFilter,
		industryKind,
		mapMode,
		namedAlleyOnly,
		poiMode,
		radiusKm,
		railFolded,
		roadFilters,
		sectionFilter,
		selection,
		surveyCenters,
		visible,
		wardFilters,
		work.mode,
		work.sites.gap,
		work.sites.pins,
		work.sites.radiusKm,
		work.sites.sector,
	]);

	const handleResetDemoCase = () => {
		if (tourView) endTour();
		setPendingDemoSelection(null);
		resetScope();
		setVisible(initialHueVisible);
		if (displayPolicy.policyActive) {
			const current = vietmapModeStateRef.current;
			const updated: VietmapModeState = {
				...current,
				userLayerOverrides: {},
			};
			setVietmapModeState(updated);
			persistVietmapPrefs(activeBasemap, updated);
		}
		setPoiMode("points");
		handleMapModeChange("light");
		setSectionFilter("overview");
		setRailFolded(true);
		work.changeMode("map");
		work.sites.onPins([]);
		work.sites.onGap(false);
		work.sites.onSector("food");
		work.sites.onRadius(1);
	};

	useMasterDemoAutoApply("hue", applyHueDemoCase);

	const showAllSections = sectionFilter === "all";
	const showOverviewStats = showAllSections || sectionFilter === "overview";
	const showDeckSection =
		showAllSections ||
		sectionFilter === "overview" ||
		sectionFilter === "screening" ||
		sectionFilter === "river-radius";
	const showMarketSurveySection =
		showAllSections || sectionFilter === "market-survey";
	const showWardCompareSection =
		showAllSections || sectionFilter === "ward-compare";
	const showPointTableSection =
		showAllSections ||
		sectionFilter === "point-table" ||
		(sectionFilter === "overview" && !!scan);
	const showCoffeeLegalSection =
		showAllSections || sectionFilter === "coffee-legal";

	return (
		<main
			id="main-content"
			lang={locale}
			className="hue-page hue-map-first"
			tabIndex={-1}
		>
			{/* One 40 px row above a full-viewport map: short title, the four
			    published figures, the three modes and the jump to the deck. */}
			<header className="hue-hero">
				<h1>{copy.heroTitle}</h1>
				<ul className="hue-hero-counts">
					{counts.map((figure) => (
						<li key={figure.key} data-state={figure.status}>
							{figure.text}
						</li>
					))}
				</ul>
				<div
					className="hue-field-nav"
					role="group"
					aria-label={vi ? "Chế độ nghiên cứu" : "Research mode"}
				>
					{(["map", "sites", "discover"] as const).map((mode, i) => (
						<button
							key={mode}
							type="button"
							aria-pressed={work.mode === mode}
							onClick={() => openMode(mode)}
						>
							{
								(vi
									? ["Bản đồ", "Chấm vị trí", "Khám phá Huế"]
									: ["Map", "Site screening", "Discover Huế"])[i]
							}
						</button>
					))}
				</div>
				<DemoCaseBar<HueMapDemoState>
					locale={locale}
					page="hue"
					align="end"
					cases={BUILT_IN_HUE_CASES}
					validateState={validateHueMapDemoState}
					onApplyCase={applyHueDemoCase}
					getCurrentState={getCurrentHueState}
					onReset={handleResetDemoCase}
				/>
				{/* A native anchor: it works before hydration, keeps the URL hash and
				    lands on the chart deck the other section builds at #hue-analytics. */}
				{!field && (
					<a className="hue-analytics-jump" href="#hue-analytics">
						<svg
							width="13"
							height="13"
							viewBox="0 0 16 16"
							fill="none"
							stroke="currentColor"
							strokeWidth="1.75"
							strokeLinecap="round"
							strokeLinejoin="round"
							aria-hidden="true"
						>
							<path d="M8 3v10M3.5 8.5 8 13l4.5-4.5" />
						</svg>
						<span>{copy.jumpAnalytics}</span>
					</a>
				)}
			</header>

			<div
				className="hue-layout"
				data-field={field}
				data-placing={work.placing}
				data-rail={railFolded ? "folded" : "open"}
			>
				<form
					className="hue-rail"
					onSubmit={(event) => event.preventDefault()}
					onKeyDown={(event) => {
						// Escape closes the popover; the map keeps its own Escape handling.
						if (event.defaultPrevented || event.key !== "Escape" || railFolded)
							return;
						event.stopPropagation();
						event.currentTarget
							.querySelector<HTMLButtonElement>(".hue-rail-fold")
							?.focus();
						setRailFolded(true);
					}}
				>
					<button
						type="button"
						className="hue-rail-fold"
						aria-expanded={!railFolded}
						aria-controls="hue-rail-body"
						onClick={() => setRailFolded(!railFolded)}
					>
						{field
							? vi
								? "Bảng điều khiển"
								: "Controls"
							: fill(copy.layersButton, {
									on: displayPolicy.policyActive
										? displayPolicy.effectiveLayersCount.on
										: layersOn,
									total: displayPolicy.policyActive
										? displayPolicy.effectiveLayersCount.total
										: layerKeys.length,
								})}
						<span aria-hidden="true" className="hue-rail-fold-glyph">
							<svg
								width="12"
								height="12"
								viewBox="0 0 16 16"
								fill="none"
								stroke="currentColor"
								strokeWidth="2"
								strokeLinecap="round"
								strokeLinejoin="round"
								aria-hidden="true"
								style={{
									transform: railFolded ? "none" : "rotate(180deg)",
									transition: "transform 150ms ease",
								}}
							>
								<path d="M4 6l4 4 4-4" />
							</svg>
						</span>
					</button>
					<div className="hue-rail-body" id="hue-rail-body" hidden={railFolded}>
						{field && (
							<div className="hue-panel hue-field-controls">
								<p className="hue-hint">
									{vi
										? "Dùng toàn bộ dữ liệu công bố, không áp dụng bộ lọc bản đồ."
										: "Uses all published data, independent of map filters."}
								</p>
								{drawing && (
									<>
										<button
											className="hue-retry"
											type="button"
											aria-pressed={work.placing}
											disabled={!map || work.sites.pins.length >= 3}
											onClick={() => work.setPlacing(!work.placing)}
										>
											{work.placing
												? vi
													? "Hủy đặt ghim"
													: "Cancel pin"
												: vi
													? "Đặt ghim trên bản đồ"
													: "Drop a pin on the map"}
										</button>
										<p className="hue-hint" role="status">
											{work.placing
												? vi
													? "Chạm bản đồ để chọn tâm. Esc để hủy."
													: "Tap to set the centre. Esc cancels."
												: vi
													? "Chọn điểm từ ô tìm kiếm hoặc ghim trực tiếp."
													: "Use search or drop a pin."}{" "}
											· {work.sites.pins.length}/3
										</p>
										{work.sites.pins.map((pin, i) => (
											<p className="hue-hint" key={`${pin.lon}:${pin.lat}`}>
												<b>{"ABC"[i]}</b> · {pin.name}
											</p>
										))}
										{work.gapActive && (
											<p className="hue-hint">
												{vi
													? "Người/điểm cùng ngành · màu đậm: tỷ lệ cao; vàng: 0 điểm ghi nhận; xám: thiếu dữ liệu."
													: "People per sector POI · darker: higher; amber: zero recorded; grey: missing."}
											</p>
										)}
									</>
								)}
								<button
									type="button"
									className="hue-clear"
									onClick={() => openMode(work.mode)}
								>
									{drawing
										? vi
											? "Xem bảng so sánh"
											: "View comparison"
										: vi
											? "Xem chủ đề"
											: "View topics"}{" "}
									↓
								</button>
							</div>
						)}
						<div className="hue-default-rail" hidden={field}>
							<Fold
								id="hue-layers-heading"
								title={copy.panels.layers}
								defaultOpen
							>
								<fieldset className="hue-toggles">
									<legend className="hue-hint">
										{vi ? "Sáu lớp, bật hoặc tắt" : "Six layers, on or off"}
									</legend>
									{layerOverview.items.map((item) => {
										const { layer } = item;
										const checked = displayPolicy.effectiveVisible[layer];
										const countText =
											item.totalCount === null || item.visibleCount === null
												? copy.layerOverview.countUnavailable
												: item.visibleCount !== item.totalCount
													? fill(copy.layerOverview.countPair, {
															visible: number(item.visibleCount),
															total: number(item.totalCount),
														})
													: number(item.totalCount);
										const metaLine = fill(copy.layerOverview.metaLine, {
											unit: item.unit[locale],
											source: item.source[locale],
											period: item.period[locale],
										});
										return (
											<div
												key={layer}
												className="hue-toggle-row"
												data-layer={layer}
												data-state={item.state}
											>
												<div className="hue-layer-head">
													<label className="hue-toggle">
														<input
															type="checkbox"
															checked={checked}
															onChange={() => handleToggle(layer)}
														/>
														{layer === "population" ? null : (
															<span
																aria-hidden="true"
																className="hue-swatch"
																style={{ background: layerSwatch[layer] }}
															/>
														)}
														<span>{copy.layerLabels[layer]}</span>
													</label>
													<span className="hue-layer-count" title={metaLine}>
														{countText}
													</span>
												</div>
											</div>
										);
									})}
								</fieldset>
								<details className="hue-layer-explain">
									<summary>{copy.layerOverview.explainSummary}</summary>
									{layerOverview.items.map((item) => {
										const { layer } = item;
										const reason = item.hiddenReason;
										const showReason =
											Boolean(reason) &&
											reason !== "user-off" &&
											(displayPolicy.policyActive || reason === "data-loading");
										const metaLine = fill(copy.layerOverview.metaLine, {
											unit: item.unit[locale],
											source: item.source[locale],
											period: item.period[locale],
										});
										const statusBadge =
											showReason && reason
												? {
														kind: "reason",
														text: copy.hiddenReasons[reason],
													}
												: item.state === "zoom-gated" &&
														item.minZoom !== undefined
													? {
															kind: "zoom",
															text: fill(copy.layerOverview.zoomFrom, {
																zoom: number(item.minZoom),
															}),
														}
													: item.state === "loading" ||
															item.state === "failed" ||
															item.state === "missing" ||
															item.state === "hidden"
														? {
																kind: item.state,
																text: copy.layerOverview.states[item.state],
															}
														: null;
										const detailBadge =
											item.state === "active" &&
											item.pinZoom !== undefined &&
											Number.isFinite(mapZoom) &&
											mapZoom < item.pinZoom
												? fill(copy.layerOverview.pinFrom, {
														zoom: number(item.pinZoom),
													})
												: item.state === "active" &&
														item.labelZoom !== undefined &&
														item.labelsVisible === false
													? fill(copy.layerOverview.labelsFrom, {
															zoom: number(item.labelZoom),
														})
													: null;
										return (
											<div key={layer} className="hue-layer-meta">
												<span className="hue-layer-source">
													{copy.layerLabels[layer]}: {metaLine}
												</span>
												{statusBadge ? (
													<span
														className="hue-layer-badge"
														data-kind={statusBadge.kind}
													>
														{statusBadge.text}
													</span>
												) : null}
												{detailBadge ? (
													<span className="hue-layer-badge" data-kind="zoom">
														{detailBadge}
													</span>
												) : null}
											</div>
										);
									})}
									{(() => {
										const rec = layerOverview.reconciliation;
										const lines: string[] = [];
										if (rec.poiNamed !== null && rec.poiTotal !== null) {
											lines.push(
												fill(copy.layerOverview.reconcilePois, {
													named: number(rec.poiNamed),
													total: number(rec.poiTotal),
												}),
											);
										}
										if (
											rec.cafeNamed !== null &&
											rec.cafeTotal !== null &&
											rec.cafeUnnamed !== null
										) {
											lines.push(
												fill(copy.layerOverview.reconcileCafes, {
													named: number(rec.cafeNamed),
													total: number(rec.cafeTotal),
													unnamed: number(rec.cafeUnnamed),
												}),
											);
										}
										if (
											rec.companiesTotal !== null &&
											rec.companiesSample !== null &&
											rec.companiesVerified !== null &&
											rec.companiesReference !== null &&
											rec.companiesReview !== null
										) {
											lines.push(
												fill(copy.layerOverview.reconcileCompanies, {
													total: number(rec.companiesTotal),
													sample: number(rec.companiesSample),
													verified: number(rec.companiesVerified),
													reference: number(rec.companiesReference),
													review: number(rec.companiesReview),
												}),
											);
										}
										if (
											rec.populationPopulatedWards !== null &&
											rec.populationTotalWards !== null
										) {
											lines.push(
												fill(copy.layerOverview.reconcilePopulation, {
													populated: number(rec.populationPopulatedWards),
													total: number(rec.populationTotalWards),
												}),
											);
										}
										if (!lines.length) {
											return (
												<p className="hue-hint">
													{copy.layerOverview.reconcileUnavailable}
												</p>
											);
										}
										return (
											<ul className="hue-layer-explain-list">
												{lines.map((line) => (
													<li key={line}>{line}</li>
												))}
											</ul>
										);
									})()}
								</details>
								<label className="hue-toggle">
									<input
										type="checkbox"
										disabled={!displayPolicy.effectiveVisible.roads}
										checked={namedAlleyOnly}
										onChange={handleNamedAlleyToggle}
									/>
									<span>{copy.alleyLabel}</span>
								</label>
								{displayPolicy.effectiveVisible.roads && collections.roads && (
									<p className="hue-hint" role="status">
										{fill(copy.roadsScope, {
											shown: number(roadsForMap.features.length),
											total: number(collections.roads.features.length),
										})}
									</p>
								)}
								{/* The four-line reading note lives behind the info icon, so the popover stays
							    short enough to open over the map. */}
								<details className="hue-help">
									<summary>
										<span aria-hidden="true" className="hue-help-icon">
											<svg
												width="14"
												height="14"
												viewBox="0 0 16 16"
												fill="none"
												stroke="currentColor"
												strokeWidth="1.6"
												strokeLinecap="round"
												strokeLinejoin="round"
												aria-hidden="true"
											>
												<circle cx="8" cy="8" r="6.25" />
												<path d="M8 7.25v3.5M8 4.9h.01" />
											</svg>
										</span>{" "}
										{vi ? "Cách đọc lớp" : "How to read the layers"}
									</summary>
									<p className="hue-hint">{copy.layersHint}</p>
									<p className="hue-hint">{copy.layerFooterHint}</p>
								</details>
								<label className="hue-field">
									<span>
										{locale === "vi" ? "Hiển thị POI" : "POI display"}
									</span>
									<select
										id="hue-mode"
										value={poiMode}
										onChange={(event) =>
											setPoiMode(event.target.value as PoiMode)
										}
									>
										<option value="points">
											{locale === "vi" ? "Từng điểm" : "Points"}
										</option>
										<option value="heat">
											{locale === "vi" ? "Bản đồ nhiệt" : "Heat map"}
										</option>
										<option value="clusters">
											{locale === "vi" ? "Gom cụm" : "Clusters"}
										</option>
									</select>
								</label>
								<label className="hue-field">
									<span>
										{locale === "vi" ? "Ngành phân tích" : "Industry"}
									</span>
									<select
										id="hue-industry"
										value={industryKind}
										onChange={(event) => setIndustryKind(event.target.value)}
									>
										{["", ...industries].map((k) => (
											<option key={k} value={k}>
												{industryLabel(k, locale)}
											</option>
										))}
									</select>
								</label>
								<button
									type="button"
									className="hue-clear"
									onClick={() => {
										if (displayPolicy.policyActive) {
											const current = vietmapModeStateRef.current;
											const updated: VietmapModeState = {
												...current,
												userLayerOverrides: { ...allLayersVisible },
											};
											setVietmapModeState(updated);
											persistVietmapPrefs(activeBasemap, updated);
											if (current.purpose !== "original") {
												setVisible(allLayersVisible);
											}
											return;
										}
										setVisible(allLayersVisible);
									}}
								>
									{locale === "vi" ? "Bật lại tất cả lớp" : "Show all layers"}
								</button>
							</Fold>

							<section className="hue-panel">
								<button
									type="button"
									className="hue-clear"
									disabled={
										share.restoringCamera &&
										Boolean(map) &&
										!datasetOrder.some((key) => loads[key]?.status === "failed")
									}
									onClick={() => void share.share()}
								>
									{share.label}
								</button>
								<p className="hue-hint">{share.hint}</p>
								<div role="status">
									{share.notice} {share.message}
								</div>
								{share.status !== "idle" && (
									<input
										className="control-input hue-share-input"
										aria-label={share.label}
										value={share.href}
										readOnly
										onFocus={(e) => e.target.select()}
									/>
								)}
							</section>
							<Fold id="hue-ward-fold-heading" title={copy.panels.wards}>
								<WardControls
									filterLabel={filterLabel}
									showLegend={
										displayPolicy.effectiveVisible.population &&
										displayPolicy.wardFillOpacity > 0
									}
									data={points}
									filters={wardFilters}
									onChange={handleWardFiltersChange}
									selection={selection}
									onSelect={selectFeature}
									vietmapAutoOpacity={
										displayPolicy.policyActive &&
										!isWardOpacityManual(wardFilters)
									}
									effectiveOpacity={displayPolicy.wardFillOpacity}
									onResetOpacityAuto={handleResetOpacityAuto}
								/>
							</Fold>
							<Fold id="hue-road-fold-heading" title={copy.panels.roads}>
								<RoadControls
									data={mapData}
									filters={roadFilters}
									onChange={setRoadFilters}
									visible={displayPolicy.effectiveVisible.roads}
									onSelect={selectFeature}
								/>
							</Fold>
							<Fold id="hue-point-fold-heading" title={copy.panels.points}>
								<PointControls
									data={industryScope}
									filters={pointFilters}
									onChange={setPointFilters}
									selection={selection}
									onSelect={selectFeature}
								/>
							</Fold>

							<Fold
								id="hue-load-heading"
								keepMounted
								title={copy.panels.files}
								hint={
									datasetOrder.some((key) => loads[key]?.status === "failed")
										? copy.files.retry
										: datasetOrder.some(
													(key) => loads[key]?.status === "loading",
												)
											? copy.files.loading
											: undefined
								}
							>
								<ul className="hue-statuses">
									{datasetOrder.map((key) => {
										const state = loads[key];
										return (
											<li key={key}>
												<span className="hue-status-name">
													{copy.layerLabels[key]}
												</span>
												<span
													className={`hue-status is-${state?.status ?? "loading"}`}
													role="status"
												>
													{state?.status === "ready"
														? fill(copy.files.ready, {
																count: number(state.value.features.length),
															})
														: state?.status === "failed"
															? failure(state.message)
															: copy.files.loading}
												</span>
												{state?.status !== "ready" &&
												datasetMayStart(key, loads) ? (
													<button
														type="button"
														className="hue-retry"
														onClick={() => retry(key)}
													>
														{copy.files.retry}
													</button>
												) : null}
											</li>
										);
									})}
								</ul>
							</Fold>
						</div>
					</div>
				</form>

				<div
					className="hue-stage"
					data-map-mode={displayPolicy.effectiveStyle}
					ref={stage}
				>
					<div className="hue-map">
						{datasetOrder.every((key) => loads[key]?.status === "failed") ? (
							<p className="hue-map-empty">{copy.files.emptyMap}</p>
						) : (
							<HueMap
								hybrid
								unifiedBasemapMenu
								onlineBasemap={onlineBasemap}
								vietmapAvailable={vietmapAvailable}
								googleMaps={googleMaps}
								mapMode={mapMode}
								onMapModeChange={handleMapModeChange}
								displayPolicy={displayPolicy}
								vietmapPurpose={vietmapModeState.purpose}
								onVietmapPurposeChange={handlePurposeChange}
								onResetDisplayDefaults={handleResetDisplayDefaults}
								onActiveBasemapChange={handleActiveBasemapChange}
								onZoomChange={setMapZoom}
								detailPanelOpen={Boolean(selection) && !dockedDirections}
								selectedPoint={resolvedSelectedPoint}
								onUnpinPoint={handleUnpinPoint}
								extraLabelsEnabled={overlayLabels}
								onExtraLabelsChange={handleExtraLabelsChange}
								hasActiveIndustryFilter={hasActiveIndustryFilter}
								hasActiveSearchQuery={hasActiveSearchQuery}
								// A chip is a map-mode view; fieldwork keeps every painted point.
								// A chart filter rides on top of it and only changes the drawing.
								data={drawnData}
								rawPois={collections.pois}
								totalPois={collections.pois?.features.length}
								visible={shown}
								opacity={opacity}
								selectedCodes={field ? undefined : outlines}
								touring={!!tourView}
								selection={activeSelection}
								onSelect={handleMapSelect}
								hiddenCategories={pointFilters.hiddenCategories}
								onMapReady={handleMapReady}
								pointMode={field ? "points" : poiMode}
							>
								<HueSearch
									data={displayed}
									visible={allLayersVisible}
									onSelect={selectFeature}
									onJump={jumpTo}
									onJumpAdjust={handleJumpAdjust}
									externalJumpPoint={draggedJumpPoint}
									jumpData={collections}
									filter={field ? undefined : chips.filter}
									onFilter={
										field
											? undefined
											: (next) => {
													setDeckFilter({ group: null, kind: null });
													chips.select(next);
												}
									}
									showChips={!field}
								/>
								{!field && (
									<details
										className="hue-toolbox"
										onToggle={(event) => {
											if (
												event.currentTarget.open &&
												window.matchMedia("(max-width: 40rem)").matches
											)
												setSheet("collapsed");
										}}
									>
										<summary>
											{locale === "vi" ? "Đo và vẽ" : "Map tools"}
										</summary>
										<HueTools
											centers={effectiveCenters}
											polygon={polygon}
											map={map}
											onCenter={addCenter}
											onClearCenters={() => {
												clearScan();
												setSurveyCenters([]);
											}}
											onPolygon={setPolygon}
											radiusKm={radius}
											onRadius={changeRadius}
											locale={locale}
										/>
									</details>
								)}
								<HueMapReadout
									map={map}
									locale={locale}
									selectedPoint={resolvedSelectedPoint}
									onUnpin={handleUnpinPoint}
								/>
								{cornerTools && (
									<div className="hue-route-tools">
										{field ? (
											<>
												{directions.picking ? (
													<p className="hue-hint" role="status">
														{vi
															? "Chạm bản đồ để chọn điểm xuất phát. Esc để huỷ."
															: "Tap the map to pick a starting point. Esc cancels."}
													</p>
												) : null}
												{directions.target ? (
													<HueDirections
														key={directions.target.id}
														destination={directions.target}
														locale={locale}
														pickedOrigin={directions.picked}
														onPickOrigin={map ? directions.pick : undefined}
														onRoute={(route) =>
															setRouteLine(route ? hueRouteLineOf(route) : null)
														}
														onClose={closeDirections}
													/>
												) : null}
											</>
										) : (
											<>
												<HueStoryTour
													data={collections}
													map={map}
													locale={locale}
													mode={mapMode}
													onStop={applyTourStop}
													onRoute={setRouteLine}
													onExit={endTour}
												/>{" "}
												{routeLine?.mode === "estimate" ? (
													<p className="hue-hint" role="status">
														{vi
															? "Đường nối ước lượng (nét đứt) — không phải tuyến đường thực tế."
															: "Dashed straight-line estimate — not an actual street route."}
													</p>
												) : null}
											</>
										)}
									</div>
								)}
							</HueMap>
						)}
					</div>
					{!field && (
						<MarketLegend
							data={deckView}
							visible={displayPolicy.effectiveVisible}
							hiddenCategories={pointFilters.hiddenCategories}
							onCategories={(hiddenCategories) =>
								setPointFilters({ ...pointFilters, hiddenCategories })
							}
						/>
					)}
					{dockedDirections && directions.target ? (
						<section
							className="hue-dock"
							aria-label={vi ? "Bảng chỉ đường" : "Directions panel"}
						>
							<button
								type="button"
								className="hue-dock-back"
								onClick={closeDirections}
							>
								{vi ? "← Quay lại thẻ" : "← Back to the place card"}
							</button>
							{directions.picking ? (
								<p className="hue-hint" role="status">
									{vi
										? "Chạm bản đồ để chọn điểm xuất phát. Esc để huỷ."
										: "Tap the map to pick a starting point. Esc cancels."}
								</p>
							) : null}
							<HueDirections
								key={directions.target.id}
								destination={directions.target}
								locale={locale}
								pickedOrigin={directions.picked}
								onPickOrigin={map ? directions.pick : undefined}
								onRoute={(route) =>
									setRouteLine(route ? hueRouteLineOf(route) : null)
								}
								onClose={closeDirections}
							/>
						</section>
					) : (
						<HueDetailPanel
							selection={selection}
							visible={
								displayPolicy.policyActive
									? {
											...displayPolicy.effectiveVisible,
											...(selection ? { [selection.dataset]: true } : {}),
										}
									: shown
							}
							collections={displayed}
							raw={collections}
							centers={effectiveCenters}
							radiusKm={scan?.radiusKm ?? radiusKm}
							poiStatus={pois.status}
							onScan={scanSelection}
							onDirections={openDirections}
							points={field ? collections : points}
							wardFilters={field ? initialWards : wardFilters}
							unobstructed={field}
							actions={
								field && selection ? (
									<div className="hue-field-nav">
										{coordinatesOf(selection.feature) && (
											<button
												type="button"
												disabled={work.sites.pins.length >= 3}
												onClick={addPick}
											>
												{vi ? "Thêm vào so sánh" : "Add to comparison"}
											</button>
										)}
										<button
											type="button"
											onClick={() => work.discovery.onSave(selection)}
										>
											{vi ? "Lưu vào hộ chiếu" : "Save to passport"} ·{" "}
											{work.discovery.saved.length}
										</button>
									</div>
								) : null
							}
							onClear={clearSelection}
							onSelect={selectFeature}
							sheet={sheet}
							onSheet={setSheet}
						/>
					)}
				</div>
			</div>

			{field && (
				<FieldPanel
					onDirections={openDirections}
					work={work}
					data={collections}
					selection={selection}
					onSelect={locate}
					onMap={scrollMap}
				/>
			)}
			{!field && (
				<div
					className="hue-analytics-shell"
					id="hue-analytics"
					data-filter={sectionFilter}
				>
					<nav
						className="hue-map-tasks"
						aria-label={vi ? "Nghiên cứu Huế" : "Explore Huế"}
					>
						<a
							className="hue-analytics-jump"
							href={vi ? "/customers#nen-mo" : "/customers?lang=en#nen-mo"}
						>
							{vi ? "Nên mở gì ở đây?" : "What should I open here?"}
						</a>
						<a
							className="hue-analytics-jump"
							href={vi ? "/compare" : "/compare?lang=en"}
						>
							{vi ? "So sánh vị trí" : "Compare sites"}
						</a>
						<a
							className="hue-analytics-jump"
							href={
								vi
									? "/customers#hue-customers-tourism"
									: "/customers?lang=en#hue-customers-tourism"
							}
						>
							{vi ? "Du lịch" : "Tourism"}
						</a>
						<a
							className="hue-analytics-jump"
							href={vi ? "/atlas" : "/atlas?lang=en"}
						>
							{vi ? "Khám phá bản đồ" : "Explore the atlas"}
						</a>
					</nav>
					<div className="hue-analytics-toolbar" id="hue-analytics-section">
						<h2 className="hue-analytics-toolbar-title">
							{vi ? "Phân tích thị trường Huế" : "Huế market analysis"}
						</h2>
						<div className="hue-analytics-filter-group">
							<label
								htmlFor="hue-section-filter"
								className="hue-analytics-filter-label"
							>
								{vi ? "Hiển thị khu vực" : "Show section"}
							</label>
							<select
								id="hue-section-filter"
								className="hue-section-select"
								value={sectionFilter}
								onChange={(event) =>
									setSectionFilter(event.target.value as HueSectionFilter)
								}
							>
								<option value="all">
									{vi ? "Xem tất cả phân tích" : "Show all analyses"}
								</option>
								<option value="overview">
									{vi ? "Tổng quan và xếp hạng" : "Overview and rankings"}
								</option>
								<option value="screening">
									{vi ? "Ma trận sàng lọc phường, xã" : "Ward screening matrix"}
								</option>
								<option value="river-radius">
									{vi
										? "Hai bờ sông Hương & Bán kính"
										: "Two river banks & radius"}
								</option>
								<option value="market-survey">
									{vi
										? "Phân tích thị trường & Khảo sát"
										: "Market & Survey analysis"}
								</option>
								<option value="ward-compare">
									{vi
										? "So sánh & Xếp hạng 40 phường, xã"
										: "40-ward comparison & ranking"}
								</option>
								<option value="point-table">
									{vi
										? "Danh sách điểm & tọa độ"
										: "Points & coordinates table"}
								</option>
								<option value="coffee-legal">
									{vi
										? "Đánh giá cà phê & Pháp nhân"
										: "Coffee score & legal subset"}
								</option>
							</select>
						</div>
					</div>
					<div className="hue-analytics-grid" data-view={sectionFilter}>
						{showOverviewStats && (
							<div className="hue-grid-full">
								<ScopeStats
									raw={collections}
									data={mapData}
									mapData={chips.mapData}
									selection={selection}
									map={map}
									onReset={resetScope}
								/>
							</div>
						)}
						{showDeckSection && (
							<div className="hue-grid-full">
								<HueAnalyticsDeck
									id="hue-analytics-deck"
									raw={territory}
									circle={collections}
									center={effectiveCenters[effectiveCenters.length - 1] ?? null}
									radiusKm={radius}
									selectedWard={
										selection?.dataset === "wards"
											? selection.feature.properties?.code
											: selection?.feature.properties?.ward
									}
									poiGroup={deckFilter.group}
									onPoiGroup={(group) => {
										setDeckFilter({ group, kind: null });
										if (group) {
											chips.clear();
											if (displayPolicy.policyActive) {
												const current = vietmapModeStateRef.current;
												const updated: VietmapModeState = {
													...current,
													userLayerOverrides: {
														...current.userLayerOverrides,
														pois: true,
													},
												};
												setVietmapModeState(updated);
												persistVietmapPrefs(activeBasemap, updated);
												if (current.purpose !== "original") {
													setVisible((prev) => ({ ...prev, pois: true }));
												}
											} else {
												setVisible((current) => ({ ...current, pois: true }));
											}
											scrollMap();
										}
									}}
									companyKind={deckFilter.kind}
									onCompanyKind={(kind) => {
										setDeckFilter({ kind, group: null });
										if (kind) {
											chips.clear();
											if (displayPolicy.policyActive) {
												const current = vietmapModeStateRef.current;
												const updated: VietmapModeState = {
													...current,
													userLayerOverrides: {
														...current.userLayerOverrides,
														companies: true,
													},
												};
												setVietmapModeState(updated);
												persistVietmapPrefs(activeBasemap, updated);
												if (current.purpose !== "original") {
													setVisible((prev) => ({ ...prev, companies: true }));
												}
											} else {
												setVisible((current) => ({
													...current,
													companies: true,
												}));
											}
											scrollMap();
										}
									}}
									onWard={focusWard}
									onMap={scrollMap}
									sectionFilter={sectionFilter}
								/>
							</div>
						)}
						{showMarketSurveySection && (
							<>
								<div className="hue-grid-half">
									<MarketAnalysis
										map={map}
										raw={territory}
										restricted={scope.excludedCodes.length > 0}
										data={mapData}
										drawn={chips.mapData.pois?.features.length ?? 0}
										industry={industryKind}
										onIndustry={setIndustryKind}
										mode={poiMode}
										onMode={setPoiMode}
										centers={effectiveCenters}
										radiusKm={radius}
										visible={!field && displayPolicy.effectiveVisible.pois}
										onSelect={locate}
									/>
								</div>
								<div className="hue-grid-half">
									<SurveyAnalysis
										data={mapData}
										centers={effectiveCenters}
										polygon={polygon}
										radiusKm={radius}
										onCenters={(centers) => {
											clearScan();
											setSurveyCenters(centers);
										}}
										onPolygon={setPolygon}
										onRadius={changeRadius}
										selection={selection}
										onSelect={locate}
									/>
								</div>
							</>
						)}
						{showWardCompareSection && (
							<div className="hue-grid-full">
								<WardAnalysis
									filterLabel={filterLabel}
									names={names}
									data={mapData}
									metric={wardFilters.metric}
									onMetric={(metric) =>
										setWardFilters({ ...wardFilters, metric, bins: [] })
									}
									codes={compare}
									onCodes={setCompare}
									onSelect={locate}
								/>
							</div>
						)}
						{showPointTableSection && (
							<div className="hue-grid-full">
								{/* Spec §4.3: every point on screen, with its coordinates and the CSV. */}
								<HuePointTable
									data={mapData}
									centers={effectiveCenters}
									radiusKm={radius}
									locale={locale}
									onSelect={locate}
								/>
							</div>
						)}
						{showCoffeeLegalSection && (
							<>
								<div className="hue-grid-full">
									<CoffeeScore data={territory} onSelect={locate} />
								</div>
								<div className="hue-grid-full">
									{/* #37: a separate verified legal subset, never a seventh layer. */}
									<LegalSubset data={collections} />
								</div>
							</>
						)}
					</div>
				</div>
			)}
			<HueAiDrawer
				locale={locale}
				data={collections}
				scope={{
					wards: resolvedAiScope.wards,
					centers: effectiveCenters,
					industry: isIndustry(industryKind) ? industryKind : "cafe",
					radiusKm: radius,
				}}
				wardScopeMeta={resolvedAiScope}
				onWardScopeModeChange={setAiWardMode}
				launcherHidden={mapPassed || Boolean(tourView)}
				onlineBasemap={onlineBasemap}
			/>
		</main>
	);
}
