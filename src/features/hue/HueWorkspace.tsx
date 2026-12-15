"use client";

import {
	type ReactNode,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { formatNumber } from "../../lib/i18n";
import { useLocale } from "../../lib/i18n/provider";
import { CoffeeScore } from "./CoffeeScore";
import { filterIndustry, industries, industryLabel } from "./competition";
import {
	datasetMayStart,
	datasetPaths,
	datasetUrl,
	subscribeDataset,
} from "./dataset-loading";
import { HueMap } from "./HueMap";
import { HueSearch } from "./HueSearch";
import { HueTools } from "./HueTools";
import { HueDetailPanel } from "./hue-detail-panel";
import {
	type FooterPart,
	failureCodes,
	failureText,
	fill,
	type SheetSize,
	workspaceCopy,
} from "./hue-workspace-copy";
import { MarketAnalysis } from "./MarketAnalysis";
import { type Coordinates, drawSurvey } from "./map-tools";
import { colors, type Layer, type Selection } from "./model";
import { PointControls } from "./PointControls";
import { filterPoints, initialPoints } from "./points";
import { RoadControls } from "./RoadControls";
import { filterRoads, initialRoads, wardNames } from "./roads";
import { ScopeStats } from "./ScopeStats";
import { SurveyAnalysis } from "./SurveyAnalysis";
import {
	defaultShareState,
	encodeShareState,
	type PoiMode,
} from "./share-state";
import { useHueShare } from "./useHueShare";
import { WardAnalysis } from "./WardAnalysis";
import { WardControls } from "./WardControls";
import { initialWards, wardView } from "./wards";
import { type WemapMap, wemapCityBounds, wemapFitOptions } from "./wemap-map";
import {
	collectionsFromLoad,
	type DatasetKey,
	datasetOrder,
	type LoadMap,
	type LoadState,
} from "./workspace-data";
import {
	isSelectionVisible,
	reconcileAlleyFilter,
	reconcileSelection,
	roadsForDisplay,
	toggleLayer,
} from "./workspace-search";

/**
 * Footer keys are content-addressed: the same paragraph text and link hrefs read
 * in either locale, so a repeated ", " still gets a unique key.
 */
function keyedFooterParts(item: FooterPart[]) {
	const seen = new Map<string, number>();
	return item.map((part) => {
		const base = typeof part === "string" ? `t:${part}` : `a:${part.href}`;
		const count = seen.get(base) ?? 0;
		seen.set(base, count + 1);
		return { key: `${base}#${count}`, part };
	});
}

const layerSwatch: Record<Exclude<Layer, "population">, string> = {
	city: colors.city,
	wards: colors.wards,
	roads: colors.roads,
	pois: colors.pois,
	companies: colors.companies,
};

const defaultVisible: Record<Layer, boolean> = {
	city: true,
	wards: true,
	roads: true,
	pois: true,
	population: true,
	companies: true,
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
}: {
	version: string;
	onlineBasemap: boolean;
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

	const collections = useMemo(() => collectionsFromLoad(loads), [loads]);

	const [visible, setVisible] =
		useState<Record<Layer, boolean>>(defaultVisible);
	const [selection, setSelection] = useState<Selection | null>(null);
	const [namedAlleyOnly, setNamedAlleyOnly] = useState(false);
	const [map, setMap] = useState<WemapMap | null>(null);
	const [poiMode, setPoiMode] = useState<PoiMode>("points");
	const [industryKind, setIndustryKind] = useState("");
	const [compare, setCompare] = useState<string[]>([]);

	const [surveyCenters, setSurveyCenters] = useState<Coordinates[]>([]);
	const [polygon, setPolygon] = useState<Coordinates[]>([]);
	const [radiusKm, setRadiusKm] = useState<number | null>(null);
	const radius = radiusKm ?? 1;
	useEffect(() => {
		drawSurvey(map, { polygon, centers: surveyCenters, radiusKm: radius });
	}, [map, polygon, surveyCenters, radius]);
	const addCenter = useCallback(
		(center: Coordinates) =>
			setSurveyCenters((current) =>
				current.some((c) => c.lon === center.lon && c.lat === center.lat)
					? current
					: [...current.slice(-1), center],
			),
		[],
	);
	// Phone sheet size; ignored above 60rem, where the detail is a side column.
	const [sheet, setSheet] = useState<SheetSize>("half");

	const [pointFilters, setPointFilters] = useState(initialPoints);
	const [wardFilters, setWardFilters] = useState(initialWards);
	const [roadFilters, setRoadFilters] = useState(initialRoads);
	const outlines = useMemo(
		() => [...new Set([...compare, ...wardFilters.codes])],
		[compare, wardFilters.codes],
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
		() => filterIndustry(pointScope, industryKind),
		[pointScope, industryKind],
	);
	const territory = useMemo(
		() =>
			pointScope === collections
				? collections
				: { ...pointScope, wards: scope.data.wards },
		[collections, pointScope, scope.data.wards],
	);
	const share = useHueShare({
		map,
		data: collections,
		state: {
			visible,
			namedAlleyOnly,
			selection: selection
				? { dataset: selection.dataset, id: selection.feature.properties?.id }
				: null,
			ward: wardFilters,
			compare,
			points: pointFilters,
			roads: roadFilters,
			poiMode,
			industryKind,
			radiusKm,
			surveyCenters,
		},
		apply: {
			setVisible,
			setSelection,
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
		const id = selection.feature.properties?.id;
		if (
			!mapData[selection.dataset]?.features.some((f) => f.properties?.id === id)
		)
			setSelection(null);
	}, [mapData, selection]);

	// Closing the panel hands focus back to whatever opened it, without asking
	// the map to move: the camera stays where the visit left it.
	const returnTo = useRef<HTMLElement | null>(null);
	const clearSelection = useCallback(() => {
		setSelection(null);
		const target = returnTo.current;
		returnTo.current = null;
		const next = target?.isConnected
			? target
			: document.getElementById("hue-search");
		requestAnimationFrame(() => next?.focus({ preventScroll: true }));
	}, []);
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
			setVisible((current) =>
				isSelectionVisible(next, current)
					? current
					: { ...current, [next.dataset]: true },
			);
			setSelection(next);
			if (active?.id === "hue-search")
				requestAnimationFrame(() =>
					document
						.querySelector<HTMLButtonElement>(".hue-detail-bar button")
						?.focus({ preventScroll: true }),
				);
			// A collapsed sheet would hide the new selection, so reopen it.
			setSheet((current) => (current === "collapsed" ? "half" : current));
		},
		[clearSelection],
	);

	// The map owns its keyboard shortcuts: clearing from there must not pull
	// focus out of the canvas, and must never move the camera.
	const handleMapSelect = useCallback(
		(next: Selection | null) => {
			if (next) selectFeature(next);
			else setSelection(null);
		},
		[selectFeature],
	);

	function handleToggle(layer: Layer) {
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
		const bounds = wemapCityBounds(collections);
		if (map && bounds)
			map.fitBounds(wemapFitOptions(bounds).bounds as never, {
				duration: 0,
				padding: 24,
			});
	}
	const locate = useCallback(
		(next: Selection) => {
			selectFeature(next);
			document.querySelector(".hue-stage")?.scrollIntoView({ block: "center" });
		},
		[selectFeature],
	);
	const retry = (key: DatasetKey) =>
		setAttempts((current) => ({ ...current, [key]: current[key] + 1 }));

	const failure = (message: string) => failureText(copy, message);

	return (
		<main id="main-content" lang={locale} className="hue-page" tabIndex={-1}>
			<header className="hue-hero">
				<h1>{copy.heroTitle}</h1>
				<p className="hue-lede">{copy.heroLede}</p>
			</header>

			<ScopeStats
				raw={collections}
				data={mapData}
				selection={selection}
				map={map}
				onReset={resetScope}
			/>
			<div className="hue-layout">
				<form className="hue-rail" onSubmit={(event) => event.preventDefault()}>
					<HueSearch
						data={mapData}
						visible={visible}
						onSelect={selectFeature}
					/>
					<Fold id="hue-layers-heading" title={copy.panels.layers} defaultOpen>
						<fieldset className="hue-toggles">
							<legend className="hue-hint">{copy.layersHint}</legend>
							{(
								[
									"city",
									"wards",
									"roads",
									"pois",
									"population",
									"companies",
								] as Layer[]
							).map((layer) => (
								<label key={layer} className="hue-toggle">
									<input
										type="checkbox"
										checked={visible[layer]}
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
							))}
						</fieldset>
						<label className="hue-toggle">
							<input
								type="checkbox"
								disabled={!visible.roads}
								checked={namedAlleyOnly}
								onChange={handleNamedAlleyToggle}
							/>
							<span>{copy.alleyLabel}</span>
						</label>
						{visible.roads && collections.roads && (
							<p className="hue-hint" role="status">
								{fill(copy.roadsScope, {
									shown: number(roadsForMap.features.length),
									total: number(collections.roads.features.length),
								})}
							</p>
						)}
						<p className="hue-hint">{copy.layerFooterHint}</p>
						<label className="hue-field">
							<span>{locale === "vi" ? "Hiển thị POI" : "POI display"}</span>
							<select
								id="hue-mode"
								value={poiMode}
								onChange={(event) => setPoiMode(event.target.value as PoiMode)}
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
							<span>{locale === "vi" ? "Ngành phân tích" : "Industry"}</span>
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
							onClick={() => setVisible(defaultVisible)}
						>
							{locale === "vi" ? "Bật lại tất cả lớp" : "Show all layers"}
						</button>
					</Fold>

					<section className="hue-panel">
						<button
							type="button"
							className="hue-clear"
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
							showLegend={visible.population}
							data={points}
							filters={wardFilters}
							onChange={setWardFilters}
							selection={selection}
							onSelect={selectFeature}
						/>
					</Fold>
					<Fold id="hue-road-fold-heading" title={copy.panels.roads}>
						<RoadControls
							data={mapData}
							filters={roadFilters}
							onChange={setRoadFilters}
							visible={visible.roads}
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
								: datasetOrder.some((key) => loads[key]?.status === "loading")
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
				</form>

				<div className="hue-stage">
					<div className="hue-map">
						{datasetOrder.every((key) => loads[key]?.status === "failed") ? (
							<p className="hue-map-empty">{copy.files.emptyMap}</p>
						) : (
							<HueMap
								onlineBasemap={onlineBasemap}
								data={mapData}
								visible={visible}
								opacity={wardFilters.opacity}
								selectedCodes={outlines}
								selection={selection}
								onSelect={handleMapSelect}
								onMapReady={setMap}
								pointMode={poiMode}
							/>
						)}
						<details className="hue-toolbox">
							<summary>{locale === "vi" ? "Đo và vẽ" : "Map tools"}</summary>
							<HueTools
								centers={surveyCenters}
								polygon={polygon}
								map={map}
								onCenter={addCenter}
								onClearCenters={() => setSurveyCenters([])}
								onPolygon={setPolygon}
								radiusKm={radius}
								onRadius={setRadiusKm}
								locale={locale}
							/>
						</details>
					</div>
					<HueDetailPanel
						selection={selection}
						visible={visible}
						collections={mapData}
						points={points}
						wardFilters={wardFilters}
						onClear={clearSelection}
						onSelect={selectFeature}
						sheet={sheet}
						onSheet={setSheet}
					/>
				</div>
			</div>

			<MarketAnalysis
				map={map}
				raw={territory}
				restricted={scope.excludedCodes.length > 0}
				data={mapData}
				industry={industryKind}
				onIndustry={setIndustryKind}
				mode={poiMode}
				onMode={setPoiMode}
				centers={surveyCenters}
				radiusKm={radius}
				visible={visible.pois}
				onSelect={locate}
			/>
			<SurveyAnalysis
				data={mapData}
				centers={surveyCenters}
				polygon={polygon}
				radiusKm={radius}
				onCenters={setSurveyCenters}
				onPolygon={setPolygon}
				onRadius={setRadiusKm}
				selection={selection}
				onSelect={locate}
			/>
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
			<CoffeeScore data={territory} onSelect={locate} />
			<footer className="hue-sources">
				<h2>{copy.sources.heading}</h2>
				<ul>
					{copy.sources.items.map((item) => {
						const parts = keyedFooterParts(item);
						return (
							<li key={parts.map((entry) => entry.key).join("|")}>
								{parts.map(({ key, part }) =>
									typeof part === "string" ? (
										<span key={key}>{part}</span>
									) : (
										<a
											key={key}
											href={
												part.href.endsWith(".geojson")
													? datasetUrl(part.href, version)
													: part.href
											}
										>
											{part.label}
										</a>
									),
								)}
							</li>
						);
					})}
				</ul>
			</footer>
		</main>
	);
}
