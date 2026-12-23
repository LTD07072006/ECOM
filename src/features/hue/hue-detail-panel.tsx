"use client";

import {
	type ReactNode,
	useEffect,
	useId,
	useMemo,
	useRef,
	useState,
} from "react";
import "../../app/styles/hue-place-card.css";
import { formatNumber } from "../../lib/i18n";
import type { Locale } from "../../lib/i18n/locale";
import { useLocale } from "../../lib/i18n/provider";
import { RadiusBreakdownChart } from "./HueCharts";
import { hueRouteExternalUrl } from "./hue-routing";
import {
	fill,
	type SheetSize,
	sheetSizeOrder,
	type WorkspaceCopy,
	workspaceCopy,
} from "./hue-workspace-copy";
import { creditedPhoto, PointMedia } from "./IndustryArt";
import { formatDistance } from "./map-tools";
import { companyPhotoSearch } from "./media";
import type { Data, Layer, Selection } from "./model";
import { PointDetail } from "./PointControls";
import {
	type Coordinates,
	coordinatesOf,
	dropSurveyPoint,
	initialPoints,
	isSaved,
	kindLabel,
	mapHref,
	mergeSurveyPoint,
	parseSurveyPoints,
	pointProperties,
	radiusCount,
	type SurveyPoint,
	surveyPointFrom,
	surveyStorageKey,
} from "./points";
import { RoadDetail } from "./RoadControls";
import { clippedLengthMeters, roadKindLabel } from "./roads";
import {
	defaultShareState,
	scanLink,
	shareDatasets,
	shareUrl,
} from "./share-state";
import { sightById } from "./sights-data";
import type { WardFilters } from "./wards";
import {
	type Collections,
	featureProperties,
	wardDetail,
	wardPoiCounts,
} from "./workspace-data";
import { isSelectionVisible } from "./workspace-search";

/**
 * Nominal collapsed sheet height in pixels, used when snapping a drag. The
 * stylesheet lets the collapsed sheet size itself (`block-size: auto`) with a
 * 12rem ceiling, so a wrapped heading is never cut in half.
 */
export const collapsedSheetHeight = 184;

/** Gap the fixed sheet keeps under the sticky header and above the fold. */
const sheetHeaderGap = 16;

/**
 * The tallest a sheet may grow: the viewport minus the measured sticky header
 * and the sheet's own bottom gap. The stylesheet proves the same figure with
 * `--hue-header-offset`, so a drag and a CSS size can never disagree.
 */
export function sheetCeiling(
	viewportHeight: number,
	headerHeight: number,
): number {
	return viewportHeight - Math.max(headerHeight, 0) - sheetHeaderGap;
}

/**
 * Pixel height of each sheet size for a given viewport height. `headerHeight` is
 * the measured `header.site-header`; omitting it keeps the first paint, before
 * the header has been measured, on the plain viewport arithmetic.
 */
export function sheetHeight(
	size: SheetSize,
	viewportHeight: number,
	headerHeight = 0,
): number {
	if (size === "collapsed") return collapsedSheetHeight;
	const ceiling = sheetCeiling(viewportHeight, headerHeight);
	if (size === "full")
		return Math.min(viewportHeight * 0.88, viewportHeight - 64, ceiling);
	return Math.min(viewportHeight * 0.43, ceiling);
}

/** The sheet size whose height is closest to a dragged height. */
export function nearestSheetSize(
	height: number,
	viewportHeight: number,
	headerHeight = 0,
): SheetSize {
	return sheetSizeOrder.reduce((best, size) =>
		Math.abs(sheetHeight(size, viewportHeight, headerHeight) - height) <
		Math.abs(sheetHeight(best, viewportHeight, headerHeight) - height)
			? size
			: best,
	);
}

/**
 * A fixed sheet steps aside once the whole map has scrolled up behind the
 * sticky header, which is the point where it would cover the section below.
 * `mapBottom` is `null` when the map is not on the page.
 */
export function unobstructedCollapse(
	mapBottom: number | null,
	headerHeight: number,
): boolean {
	return mapBottom !== null && mapBottom <= headerHeight;
}

/** Below 64rem the panel is a fixed sheet; above it, it floats in the stage. */
function fixedSheet(): boolean {
	return window.matchMedia("(max-width: 63.999rem)").matches;
}

/** Move one step in the size order, clamped at both ends. */
export function stepSheet(size: SheetSize, direction: 1 | -1): SheetSize {
	const index = sheetSizeOrder.indexOf(size) + direction;
	return sheetSizeOrder[
		Math.min(Math.max(index, 0), sheetSizeOrder.length - 1)
	];
}

/** The one visible focus heading: the feature's own name, never translated. */
export function focusLabel(
	selection: Selection,
	locale: "vi" | "en",
	copy: WorkspaceCopy,
): string {
	const props = featureProperties(selection.feature);
	if (selection.dataset === "pois" && props.id) {
		const sight = sightById(props.id);
		if (sight) return sight.name[locale];
	}
	if (props.name) return props.name;
	if (selection.dataset === "roads" && props.id)
		return `${roadKindLabel(props.kind ?? "", locale)} · ${props.id}`;
	if (selection.dataset === "pois" || selection.dataset === "companies") {
		const kind = kindLabel(props.kind ?? "", locale);
		return kind ? `${copy.detail.unnamed} · ${kind}` : copy.detail.unnamed;
	}
	return copy.detail.unnamed;
}

/**
 * The two or three figures the phone sheet keeps pinned, so a selection is
 * readable without scrolling the body.
 */
export function detailGlance(
	selection: Selection,
	collections: Collections,
	locale: "vi" | "en",
	copy: WorkspaceCopy,
): string[] {
	const text = copy.detail;
	const number = (value: number) => formatNumber(locale, value);
	if (selection.dataset === "wards") {
		const detail = wardDetail(selection.feature, collections);
		const figures = [
			detail.population === null
				? null
				: fill(text.numberUnit, { count: number(detail.population) }),
			detail.areaKm2 === null
				? null
				: fill(text.areaUnit, { value: number(detail.areaKm2) }),
		];
		return figures.filter((entry): entry is string => entry !== null);
	}
	if (selection.dataset === "roads") {
		const kind = featureProperties(selection.feature).kind ?? "";
		return [
			roadKindLabel(kind, locale),
			`${Math.round(clippedLengthMeters(selection.feature))} m`,
		];
	}
	if (selection.dataset === "pois" || selection.dataset === "companies") {
		const props = pointProperties(selection.feature);
		return [
			kindLabel(props.kind, locale),
			props.address || props.ward || null,
		].filter((entry): entry is string => Boolean(entry));
	}
	return [];
}

export type HueDetailPanelProps = {
	actions?: ReactNode;
	/**
	 * The active mode left the map. A fixed sheet then has to fold itself so it
	 * never covers the controls of the panel that just opened.
	 */
	unobstructed?: boolean;
	selection: Selection | null;
	visible: Record<Layer, boolean>;
	collections: Collections;
	/**
	 * The unfiltered published layers. The place card counts its own circle over
	 * these, so a ward filter never shrinks the bars the circle's radius states.
	 */
	raw?: Data;
	/** Point dataset after the point filters, for the ward figure card. */
	points: Data;
	wardFilters: WardFilters;
	sheet: SheetSize;
	onSheet: (size: SheetSize) => void;
	onClear: () => void;
	onSelect?: (selection: Selection) => void;
	/**
	 * Draw the route to this place on the map. Optional: without the seam the
	 * card still offers directions, through the external map link.
	 */
	onDirections?: (selection: Selection) => void;
	/** Make this place the centre of a `km` circle. Without it no preset is shown. */
	onScan?: (km: number) => void;
	/** Circles currently drawn, so the card charts only a circle around itself. */
	centers?: readonly Coordinates[];
	/** Analysis radius in kilometres, or null when no circle is on. */
	radiusKm?: number | null;
	poiStatus?: string;
};

/**
 * The selection panel: one pinned focus heading with the close button, then a
 * scrollable body. Below 64rem it is a bottom sheet with three sizes that can be
 * dragged, stepped with the keyboard, or left collapsed. The map keeps its own
 * camera; closing here never asks it to move.
 */
export function HueDetailPanel({
	actions,
	selection,
	visible,
	collections,
	raw,
	sheet,
	onSheet,
	onClear,
	onSelect,
	onDirections,
	onScan,
	centers = [],
	radiusKm = null,
	poiStatus,
	unobstructed = false,
}: HueDetailPanelProps) {
	const locale = useLocale();
	const copy = workspaceCopy[locale];
	const text = copy.detail;
	const section = useRef<HTMLElement>(null);
	const drag = useRef<{
		startY: number;
		startHeight: number;
		currentHeight: number;
	} | null>(null);
	const moved = useRef(false);
	const header = useRef(0);
	const wasOffMap = useRef(unobstructed);
	const shown =
		selection && isSelectionVisible(selection, visible) ? selection : null;
	// A mode that brings its own actions owns the action surface; on the map the
	// card is the one place a place's quick actions live.
	const card = actions == null;
	const compact =
		card && (shown?.dataset === "companies" || shown?.dataset === "pois");
	const at = compact ? coordinatesOf(shown.feature) : null;
	const poiLayer = (raw ?? collections).pois;
	const scanRadius =
		at && centers.some((center) => samePlace(center, at)) ? radiusKm : null;
	const count = useMemo(() => {
		const center = shown && coordinatesOf(shown.feature);
		return center && scanRadius && poiLayer
			? radiusCount(
					{ pois: poiLayer },
					{ ...initialPoints, center, radiusKm: scanRadius },
				)
			: null;
	}, [shown, scanRadius, poiLayer]);
	const glance = compact
		? [
				scanRadius
					? count !== null
						? locale === "vi"
							? `Trong ${scanRadius} km có ${count} POI ghi nhận`
							: `${count} POIs recorded within ${scanRadius} km`
						: poiStatus === "failed"
							? locale === "vi"
								? "Thiếu lớp POI"
								: "POI layer unavailable"
							: locale === "vi"
								? "Đang tải POI…"
								: "Loading POIs…"
					: locale === "vi"
						? "Chọn bán kính"
						: "Choose radius",
			]
		: shown
			? detailGlance(shown, collections, locale, copy)
			: [];
	const isCollapsed = sheet === "collapsed";
	const sheetActionLabel = isCollapsed
		? copy.sheet.actions.expand
		: copy.sheet.actions.collapse;
	const viewport = () => window.innerHeight;

	// The sheet is sized from the header that is actually on screen: the static
	// stylesheet figure is only a first-paint guess.
	useEffect(() => {
		const element = document.querySelector<HTMLElement>("header.site-header");
		if (!element) return;
		const measure = () => {
			header.current = element.getBoundingClientRect().height;
			document.documentElement.style.setProperty(
				"--hue-header-offset",
				`${header.current}px`,
			);
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(element);
		return () => {
			observer.disconnect();
			document.documentElement.style.removeProperty("--hue-header-offset");
		};
	}, []);

	/**
	 * QA-02: a new place starts its card at the top. The dock keeps its own scroll
	 * position between places, so a reader who scrolled to the radius chart would
	 * otherwise open the next company halfway down its facts.
	 */
	const shownId = shown
		? `${shown.dataset}:${featureProperties(shown.feature).id}`
		: null;
	useEffect(() => {
		if (!shownId) return;
		const root = section.current;
		root?.querySelector<HTMLElement>(".hue-detail-body")?.scrollTo({ top: 0 });
	}, [shownId]);

	// Leaving the map for a full-width mode folds a fixed sheet to its pill, so it
	// never covers the controls of the panel that was just opened.
	useEffect(() => {
		if (unobstructed && !wasOffMap.current && shown && fixedSheet())
			onSheet("collapsed");
		wasOffMap.current = unobstructed;
	}, [unobstructed, shown, onSheet]);

	// Scrolling the map up behind the header does the same: from there on the
	// fixed sheet would sit on top of the section being read.
	useEffect(() => {
		if (!shown || sheet === "collapsed") return;
		let frame = 0;
		const onScroll = () => {
			if (frame) return;
			frame = requestAnimationFrame(() => {
				frame = 0;
				if (!fixedSheet()) return;
				const map = document.querySelector(".hue-map");
				if (!map) return;
				if (
					unobstructedCollapse(
						map.getBoundingClientRect().bottom,
						header.current,
					)
				)
					onSheet("collapsed");
			});
		};
		window.addEventListener("scroll", onScroll, { passive: true });
		return () => {
			window.removeEventListener("scroll", onScroll);
			if (frame) cancelAnimationFrame(frame);
		};
	}, [shown, sheet, onSheet]);

	const resize = (height: number) => {
		const element = section.current;
		if (element) element.style.blockSize = `${Math.max(height, 0)}px`;
	};

	const endDrag = () => {
		const state = drag.current;
		if (!state) return;
		drag.current = null;
		const element = section.current;
		if (!element) return;
		element.style.transition = "";
		element.style.blockSize = "";
		if (!moved.current) return;
		onSheet(nearestSheetSize(state.currentHeight, viewport(), header.current));
	};

	return (
		<section
			ref={section}
			className="hue-detail"
			aria-labelledby="hue-detail-heading"
			data-filled={selection ? "true" : "false"}
			data-sheet={sheet}
			data-selection={shown?.dataset}
			onKeyDown={(event) => {
				if (event.key !== "Escape" || !selection) return;
				event.stopPropagation();
				onClear();
			}}
		>
			<header className="hue-detail-head">
				<button
					type="button"
					className="hue-sheet-handle"
					aria-controls="hue-detail-body"
					aria-expanded={!isCollapsed}
					aria-label={`${copy.sheet.handle} · ${sheetActionLabel}`}
					onClick={() => {
						if (moved.current) {
							moved.current = false;
							return;
						}
						onSheet(isCollapsed ? "half" : "collapsed");
					}}
					onPointerDown={(event) => {
						const element = section.current;
						if (!element) return;
						moved.current = false;
						const startHeight = element.getBoundingClientRect().height;
						drag.current = {
							startY: event.clientY,
							startHeight,
							currentHeight: startHeight,
						};
						element.style.transition = "none";
						event.currentTarget.setPointerCapture(event.pointerId);
					}}
					onPointerMove={(event) => {
						const state = drag.current;
						if (!state) return;
						const next = state.startHeight + (state.startY - event.clientY);
						if (Math.abs(next - state.startHeight) > 8) moved.current = true;
						const clamped = Math.min(
							Math.max(next, sheetHeight("collapsed", viewport()) * 0.7),
							sheetHeight("full", viewport(), header.current),
						);
						state.currentHeight = clamped;
						resize(clamped);
					}}
					onPointerUp={endDrag}
					onPointerCancel={endDrag}
					onKeyDown={(event) => {
						const key = event.key;
						const next =
							key === "ArrowUp"
								? stepSheet(sheet, 1)
								: key === "ArrowDown"
									? stepSheet(sheet, -1)
									: key === "Home"
										? "collapsed"
										: key === "End"
											? "full"
											: null;
						if (!next) return;
						event.preventDefault();
						onSheet(next);
					}}
				>
					<span className="hue-sheet-grip" aria-hidden="true" />
					<span className="hue-sheet-size">{sheetActionLabel}</span>
				</button>
				<div className="hue-detail-bar">
					<h2 id="hue-detail-heading">
						{selection ? text.heading : text.emptyHeading}
					</h2>
					{selection ? (
						<button type="button" className="hue-clear" onClick={onClear}>
							{text.clear}
						</button>
					) : null}
				</div>
				{shown ? (
					<p className="hue-focus" aria-live="polite">
						{focusLabel(shown, locale, copy)}
					</p>
				) : null}
				{shown && glance.length ? (
					<p className="hue-detail-glance">
						{scanRadius && compact && (
							<button
								type="button"
								className="hue-place-action"
								onClick={(event) => {
									const details = event.currentTarget
										.closest(".hue-detail")
										?.querySelector<HTMLDetailsElement>(
											".hue-detail-body > .hue-place-more",
										);
									if (details) {
										details.open = true;
										details.querySelector("summary")?.focus();
										details.scrollIntoView({ block: "nearest" });
									}
								}}
							>
								{locale === "vi" ? "Xem phân tích vùng" : "View area analysis"}
							</button>
						)}
						{glance.map((figure) => (
							<span key={figure}>{figure}</span>
						))}
					</p>
				) : null}
				{shown && card ? (
					<PlaceCardHead
						selection={shown}
						radiusKm={radiusKm}
						centers={centers}
						layers={raw ?? collections}
						onDirections={onDirections}
						onScan={onScan}
					/>
				) : null}
			</header>
			<div key={shownId} className="hue-detail-body" id="hue-detail-body">
				{!selection ? (
					<p className="hue-hint">{text.emptyHint}</p>
				) : !shown ? (
					<p className="hue-hint">{text.hiddenLayer}</p>
				) : (
					<>
						{card ? <PlaceCardMedia selection={shown} locale={locale} /> : null}
						{actions}
						<SelectionDetail
							embedded={card}
							onSelect={onSelect}
							selection={shown}
							collections={collections}
							raw={raw}
							copy={copy}
							locale={locale}
						/>
						{compact ? (
							<details className="hue-place-more">
								<summary>
									{locale === "vi"
										? "Tra cứu và phân tích vùng"
										: "Look up and explore area"}
								</summary>
								<PlaceCardLookup selection={shown} locale={locale} />
								<PlaceCardCircle
									selection={shown}
									layers={raw ?? collections}
									centers={centers}
									radiusKm={radiusKm}
								/>
							</details>
						) : null}
					</>
				)}
			</div>
		</section>
	);
}

function SelectionDetail({
	selection,
	onSelect,
	collections,
	raw,
	copy,
	locale,
	embedded,
}: {
	selection: Selection;
	onSelect?: (selection: Selection) => void;
	collections: Collections;
	raw?: Data;
	copy: WorkspaceCopy;
	locale: "vi" | "en";
	embedded?: boolean;
}) {
	const text = copy.detail;
	const number = (value: number) => formatNumber(locale, value);

	if (selection.dataset === "wards") {
		const detail = wardDetail(selection.feature, collections);
		const poiCounts = wardPoiCounts(detail.code, raw?.pois, collections.pois);
		const featureId = featureProperties(selection.feature).id;
		return (
			<>
				<dl className="hue-facts">
					<div>
						<dt>{text.wardCode}</dt>
						<dd>{detail.code || text.missing}</dd>
					</div>
					{detail.population === null ? (
						<div>
							<dt>{text.population}</dt>
							<dd>{text.missing}</dd>
						</div>
					) : null}
					{detail.areaKm2 === null ? (
						<div>
							<dt>{text.area}</dt>
							<dd>{text.missing}</dd>
						</div>
					) : null}
					<div>
						<dt>{text.pois}</dt>
						<dd>
							{!poiCounts.hasLayer
								? text.notLoaded
								: poiCounts.total > 0
									? locale === "vi"
										? `${number(poiCounts.named)} POI có tên / ${number(poiCounts.total)} tổng`
										: `${number(poiCounts.named)} named POIs / ${number(poiCounts.total)} total`
									: text.noPois}
						</dd>
					</div>
					<div>
						<dt>{text.companies}</dt>
						<dd>
							{!collections.companies
								? text.notLoaded
								: detail.companies
									? number(detail.companies)
									: text.noCompanies}
						</dd>
					</div>
				</dl>
				<details className="hue-about">
					<summary>{text.sourceAndAdminIds}</summary>
					<dl className="hue-facts">
						<div>
							<dt>{text.pcode}</dt>
							<dd>{detail.pcode ?? text.missing}</dd>
						</div>
						{featureId ? (
							<div>
								<dt>{text.featureId}</dt>
								<dd>{featureId}</dd>
							</div>
						) : null}
						<div>
							<dt>{text.adminSource}</dt>
							<dd>{text.adminSourceValue}</dd>
						</div>
					</dl>
				</details>
			</>
		);
	}

	if (selection.dataset === "companies" || selection.dataset === "pois")
		return (
			<PointDetail
				embedded={embedded}
				selection={selection}
				data={collections}
			/>
		);
	if (selection.dataset === "roads")
		return (
			<RoadDetail
				onSelect={onSelect}
				selection={selection}
				data={collections}
			/>
		);

	return (
		<dl className="hue-facts">
			<div>
				<dt>{text.cityScope}</dt>
				<dd>{text.cityScopeValue}</dd>
			</div>
		</dl>
	);
}

/* ------------------------------------------------------------- place card */

/** Radius presets on the place card, in kilometres. */
export const scanPresets = [1, 2, 5] as const;

/** Two coordinate pairs name the same place, to the precision a link keeps. */
function samePlace(a: Coordinates, b: Coordinates): boolean {
	return Math.abs(a.lon - b.lon) < 1e-5 && Math.abs(a.lat - b.lat) < 1e-5;
}

/**
 * True when the published layers can address this place by id. A discovery
 * label has no row in any file, so it shares nothing rather than a link that
 * opens on an empty map.
 */
export function shareablePlace(
	selection: Selection | null,
): selection is Selection {
	if (!selection) return false;
	const properties = selection.feature.properties ?? {};
	if (properties.discoveryOnly === true) return false;
	const id = typeof properties.id === "string" ? properties.id.trim() : "";
	return Boolean(id) && shareDatasets.includes(selection.dataset);
}

/**
 * The public link for one place: the selection id only, never a radius, centre
 * or camera. A clean tab therefore opens the place without inventing a scan
 * circle; the analysis area link is the separate share action.
 */
export function publicPlaceHref(
	baseHref: string,
	selection: Selection | null,
): string | null {
	if (!selection || !shareablePlace(selection)) return null;
	const state = defaultShareState();
	state.selection = {
		dataset: selection.dataset,
		id: String(selection.feature.properties?.id ?? "").trim(),
	};
	return shareUrl(baseHref, state);
}

/** The viewed place, and the centre(s) the analysis currently uses. */
function placeName(selection: Selection, locale: Locale): string {
	const props = pointProperties(selection.feature);
	if (selection.dataset === "pois" && props.id) {
		const sight = sightById(props.id);
		if (sight) return sight.name[locale];
	}
	return (
		props.name ||
		String(featureProperties(selection.feature).name ?? "") ||
		(locale === "vi" ? "địa điểm" : "place")
	);
}

function centerName(
	center: Coordinates,
	layers: Data | undefined,
	locale: Locale,
): string {
	for (const dataset of ["pois", "companies"] as const) {
		const feature = layers?.[dataset]?.features.find((candidate) => {
			const at = coordinatesOf(candidate);
			return at !== null && samePlace(at, center);
		});
		if (!feature) continue;
		const props = featureProperties(feature);
		const id = typeof props.id === "string" ? props.id : "";
		const sight = id ? sightById(id) : undefined;
		if (sight) return sight.name[locale];
		const name = pointProperties(feature).name || String(props.name ?? "");
		if (name) return name;
	}
	return `${center.lat.toFixed(5)}, ${center.lon.toFixed(5)}`;
}

type CardStatus = "idle" | "saved" | "removed" | "shared" | "manual";

export const cardCopy = {
	vi: {
		actions: "Thao tác nhanh cho địa điểm này",
		directions: "Chỉ đường",
		directionsExternal: "Chỉ đường ↗",
		scan: "Quét quanh điểm",
		scanPreset: (km: number) => `Quét ${km} km`,
		scanAround: (name: string) => `Quét quanh ${name}`,
		viewing: (name: string) => `Đang xem ${name}`,
		analysing: (name: string, distance: string) =>
			`Đang phân tích ${name} · ${distance}`,
		analysingPair: (first: string, second: string, distance: string) =>
			`Đang phân tích Tâm A: ${first} · Tâm B: ${second} · ${distance}`,
		save: "Lưu",
		saved: "Đã lưu",
		savedStatus: "Đã lưu điểm cần khảo sát.",
		removedStatus: "Đã bỏ điểm khỏi danh sách khảo sát.",
		share: "Chia sẻ",
		shared: "Đã sao chép liên kết địa điểm.",
		manual: "Trình duyệt không cho sao chép. Liên kết địa điểm ở ô bên dưới.",
		circle: (distance: string) => `Xung quanh trong bán kính ${distance}`,
	},
	en: {
		actions: "Quick actions for this place",
		directions: "Directions",
		directionsExternal: "Directions ↗",
		scan: "Scan around this point",
		scanPreset: (km: number) => `Scan ${km} km`,
		scanAround: (name: string) => `Scan around ${name}`,
		viewing: (name: string) => `Viewing ${name}`,
		analysing: (name: string, distance: string) =>
			`Analysing ${name} · ${distance}`,
		analysingPair: (first: string, second: string, distance: string) =>
			`Analysing Centre A: ${first} · Centre B: ${second} · ${distance}`,
		save: "Save",
		saved: "Saved",
		savedStatus: "Saved as a survey point.",
		removedStatus: "Removed from the survey list.",
		share: "Share",
		shared: "The place link was copied.",
		manual:
			"The browser blocked the copy. The place link is in the field below.",
		circle: (distance: string) => `Around within ${distance}`,
	},
} as const;

/**
 * QA-01: the pinned top of the card — the six quick actions — lives in the
 * detail header, above the scrolling body, so the buttons are on screen the
 * moment a place is selected. The cover scrolls with the facts below it. A ward
 * or a road has no card: its figures already name what they describe.
 */
function PlaceCardHead({
	selection,
	radiusKm,
	centers,
	layers,
	onDirections,
	onScan,
}: {
	selection: Selection;
	radiusKm: number | null;
	centers: readonly Coordinates[];
	layers?: Data;
	onDirections?: (selection: Selection) => void;
	onScan?: (km: number) => void;
}) {
	if (selection.dataset !== "pois" && selection.dataset !== "companies")
		return null;
	const at = coordinatesOf(selection.feature);
	return (
		<div className="hue-place-card">
			{at ? (
				<PlaceActions
					selection={selection}
					radiusKm={radiusKm}
					centers={centers}
					layers={layers}
					onDirections={onDirections}
					onScan={onScan}
				/>
			) : null}
		</div>
	);
}

/**
 * QA-01: the card's cover opens the scrolling body. It is a credited photograph
 * of these premises only; no placeholder for a missing or broken photo.
 */
function PlaceCardMedia({
	selection,
	locale,
}: {
	selection: Selection;
	locale: Locale;
}) {
	if (selection.dataset !== "pois" && selection.dataset !== "companies")
		return null;
	return <PointMedia photoOnly feature={selection.feature} locale={locale} />;
}

const lookupCopy = {
	vi: {
		label: "Tra cứu bên ngoài",
		map: "Xem trên bản đồ",
		directions: "Chỉ đường bằng Google Maps",
		photo: "Tìm ảnh trên Wikimedia Commons",
		hint: "Ảnh tìm được có thể không đúng địa điểm.",
	},
	en: {
		label: "External lookup",
		map: "Open the place on a map",
		directions: "Directions in Google Maps",
		photo: "Search photos on Wikimedia Commons",
		hint: "Search results may show a different place.",
	},
} as const;

// Never embed remote search results or present them as a verified match.
function PlaceCardLookup({
	selection,
	locale,
}: {
	selection: Selection;
	locale: Locale;
}) {
	const text = lookupCopy[locale];
	if (selection.dataset !== "pois" && selection.dataset !== "companies")
		return null;
	const map = mapHref(selection.feature);
	const at = coordinatesOf(selection.feature);
	if (!map || !at) return null;
	const { id, name, sample } = pointProperties(selection.feature);
	if (selection.dataset === "companies" && !sample) return null;
	const photographed = Boolean(
		(id && sightById(id)) || creditedPhoto(selection.feature),
	);
	const photo = photographed ? null : companyPhotoSearch(name);
	return (
		<div className="hue-place-lookup" role="group" aria-label={text.label}>
			{selection.dataset === "companies" ? (
				<a
					className="hue-place-lookup-link"
					href={hueRouteExternalUrl([at.lon, at.lat])}
					target="_blank"
					rel="noopener noreferrer"
				>
					{text.directions} ↗
				</a>
			) : null}
			<a
				className="hue-place-lookup-link"
				href={map}
				target="_blank"
				rel="noopener noreferrer"
			>
				{text.map} ↗
			</a>
			{photo ? (
				<a
					className="hue-place-lookup-link"
					href={photo}
					target="_blank"
					rel="noopener noreferrer"
				>
					{text.photo} ↗
				</a>
			) : null}
			{photo ? <p className="hue-place-lookup-hint">{text.hint}</p> : null}
		</div>
	);
}

/**
 * What the live circle holds, when that circle is this place's own. It stays in
 * the scrolling body: the pinned head only carries what a reader acts on.
 */
function PlaceCardCircle({
	selection,
	layers,
	centers,
	radiusKm,
}: {
	selection: Selection;
	layers: Data;
	centers: readonly Coordinates[];
	radiusKm: number | null;
}) {
	const locale = useLocale();
	const text = cardCopy[locale];
	if (selection.dataset !== "pois" && selection.dataset !== "companies")
		return null;
	const at = coordinatesOf(selection.feature);
	// Only a circle centred on this place describes this place; one centred
	// elsewhere is another place's figure and never borrows this heading.
	if (!at || radiusKm === null) return null;
	if (!centers.some((center) => samePlace(center, at))) return null;
	return (
		<section className="hue-place-circle">
			<h3>{text.circle(formatDistance(radiusKm, locale))}</h3>
			<RadiusBreakdownChart data={layers} center={at} radiusKm={radiusKm} />
		</section>
	);
}

/**
 * The four quick actions. Directions draws the route when the parent offers the
 * seam and opens an external map otherwise, so the button is never dead; the
 * scan presets only appear with a parent that can frame the circle; save is the
 * same local survey list the rest of the page writes; share copies the public
 * place link and falls back to a field the reader can copy by hand.
 */
function PlaceActions({
	selection,
	radiusKm,
	centers,
	layers,
	onDirections,
	onScan,
}: {
	selection: Selection;
	radiusKm: number | null;
	centers: readonly Coordinates[];
	layers?: Data;
	onDirections?: (selection: Selection) => void;
	onScan?: (km: number) => void;
}) {
	const locale = useLocale();
	const text = cardCopy[locale];
	const uid = useId();
	const [saved, setSaved] = useState<SurveyPoint[]>([]);
	const [status, setStatus] = useState<CardStatus>("idle");
	const [link, setLink] = useState<string | null>(null);

	useEffect(() => {
		try {
			setSaved(
				parseSurveyPoints(window.localStorage.getItem(surveyStorageKey)),
			);
		} catch {
			setSaved([]);
		}
	}, []);

	useEffect(() => {
		if (status === "idle") return;
		const timer = window.setTimeout(() => setStatus("idle"), 4000);
		return () => window.clearTimeout(timer);
	}, [status]);

	const at = coordinatesOf(selection.feature);
	if (!at) return null;
	const properties = pointProperties(selection.feature);
	const savedPoint = properties.id ? isSaved(saved, properties.id) : false;
	// QA-02: a preset is only pressed for the place whose circle is on the map.
	// A radius left over from the last company must not light this one's button.
	const scanned = centers.some((center) => samePlace(center, at));
	const place = placeName(selection, locale);
	const distance = formatDistance(radiusKm ?? 1, locale);
	const [firstCenter, secondCenter] = centers;

	function toggleSave() {
		const entry = surveyPointFrom(
			selection.feature as GeoJSON.Feature,
			new Date().toISOString(),
		);
		if (!entry) return;
		const next = savedPoint
			? dropSurveyPoint(saved, entry.id)
			: mergeSurveyPoint(saved, entry);
		setSaved(next);
		try {
			window.localStorage.setItem(surveyStorageKey, JSON.stringify(next));
		} catch {
			// Storage can be unavailable; the card still shows the change.
		}
		setStatus(savedPoint ? "removed" : "saved");
	}

	async function sharePlace() {
		if (!shareablePlace(selection)) return;
		const href = scanLink(
			window.location.href,
			{
				dataset: selection.dataset,
				id: String(featureProperties(selection.feature).id),
			},
			scanned && radiusKm && [1, 2, 5].includes(radiusKm) ? radiusKm : null,
		);
		const clipboard = navigator.clipboard;
		if (!clipboard?.writeText) {
			setLink(href);
			setStatus("manual");
			return;
		}
		try {
			await clipboard.writeText(href);
			setLink(null);
			setStatus("shared");
		} catch {
			setLink(href);
			setStatus("manual");
		}
	}

	const message =
		status === "saved"
			? text.savedStatus
			: status === "removed"
				? text.removedStatus
				: status === "shared"
					? text.shared
					: status === "manual"
						? text.manual
						: "";

	return (
		<>
			<div className="hue-place-actions" role="group" aria-label={text.actions}>
				{selection.dataset === "companies" &&
				!properties.sample ? null : onDirections ? (
					<button
						type="button"
						className="hue-place-action"
						onClick={() => onDirections(selection)}
					>
						{text.directions}
					</button>
				) : (
					<a
						className="hue-place-action"
						href={hueRouteExternalUrl([at.lon, at.lat])}
						target="_blank"
						rel="noreferrer"
					>
						{text.directionsExternal}
					</a>
				)}
				{onScan ? (
					<div className="hue-place-scan" role="group" aria-label={text.scan}>
						{scanPresets.map((km) => (
							<button
								key={km}
								type="button"
								className="hue-place-action"
								aria-pressed={scanned && radiusKm === km}
								onClick={() => onScan(km)}
							>
								{text.scanPreset(km)}
							</button>
						))}
					</div>
				) : null}
				{onScan && !scanned && centers.length > 0 ? (
					<button
						type="button"
						className="hue-place-action"
						onClick={() => onScan(radiusKm ?? 1)}
					>
						{text.scanAround(place)}
					</button>
				) : null}
				<button
					type="button"
					className="hue-place-action"
					aria-pressed={savedPoint}
					onClick={toggleSave}
				>
					{savedPoint ? text.saved : text.save}
				</button>
				{shareablePlace(selection) ? (
					<button
						type="button"
						className="hue-place-action"
						onClick={() => void sharePlace()}
					>
						{text.share}
					</button>
				) : null}
			</div>
			{firstCenter && (!scanned || secondCenter) ? (
				<div className="hue-place-status" aria-live="polite">
					<p>{text.viewing(place)}</p>
					<p>
						{secondCenter
							? text.analysingPair(
									centerName(firstCenter, layers, locale),
									centerName(secondCenter, layers, locale),
									distance,
								)
							: text.analysing(
									centerName(firstCenter, layers, locale),
									distance,
								)}
					</p>
				</div>
			) : null}
			<p className="hue-place-status" role="status" id={`${uid}-status`}>
				{message}
			</p>
			{link ? (
				<input
					className="hue-place-link"
					aria-label={text.share}
					readOnly
					value={link}
					onFocus={(event) => event.currentTarget.select()}
				/>
			) : null}
		</>
	);
}
