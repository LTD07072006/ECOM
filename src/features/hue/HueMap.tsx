"use client";

import "../../app/styles/hue-market.css";
import "../../app/styles/hue-map-icons.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Locale } from "../../lib/i18n/locale";
import { useLocale } from "../../lib/i18n/provider";
import {
	type GoogleMapsCamera,
	type GoogleMapType,
	googleBasemapFor,
} from "./google-maps";
import { HueBasemapAttribution } from "./HueBasemapAttribution";
import { HueGoogleBasemap } from "./HueGoogleBasemap";
import { HueMapModes } from "./HueMapModes";
import {
	type GoogleMapsStatus,
	HueMapProviders,
	UnifiedBasemapMenu,
} from "./HueMapProviders";
import type { HueSelectedPoint } from "./HueMapReadout";
import type { HueMapMode } from "./hue-basemap";
import type {
	BasemapSource,
	HueDisplayPolicyResult,
	VietmapPurpose,
} from "./hue-display-policy";
import { workspaceCopy } from "./hue-workspace-copy";
import {
	marketCategories,
	marketCategoryCounts,
	marketCategoryLabel,
} from "./market-categories";
import {
	colors,
	type Data,
	type MapEngine,
	type MapProps,
	type PointMode,
	type Selection,
} from "./model";
import {
	kindLabel,
	pointProperties,
	siteTypeCounts,
	siteTypeLabel,
} from "./points";
import { wardNames } from "./roads";
import { sightById } from "./sights-data";
import {
	basemapSwitchPending,
	computeFocusPadding,
	createWemapRenderer,
	type HueBasemapKind,
	hueEngineFallback,
	hueInitialBasemap,
	hueMapEngine,
	hueMapNotice,
	readMapCamera,
	type WemapCamera,
	type WemapHit,
	type WemapRenderer,
	WemapUnsupportedError,
	wemapFindFeature,
} from "./wemap-map";
import { wardDetail, wardPoiCounts } from "./workspace-data";

export type HueMapStatus = "loading" | "ready" | "unsupported" | "error";
type Status = HueMapStatus;
type BasemapStatus = "idle" | "loading" | "failed";

/** The map box a fullscreen switch acts on, from any element inside the frame. */
function mapFrameOf(element: HTMLElement | null | undefined) {
	return element?.closest<HTMLElement>(".hue-map") ?? element ?? null;
}

const copy = {
	vi: {
		mapLabel: "Bản đồ toàn thành phố Huế",
		sdk: "WeMap SDK · Phím + / − / 0",
		maplibre: "MapLibre GL · Phím + / − / 0",
		zoomIn: "Phóng to",
		zoomOut: "Thu nhỏ",
		reset: "Toàn cảnh",
		labelsToggle: "Bật, tắt nhãn địa danh",
		categories: "Nhóm thị trường",
		categoryHint:
			"Chỉ hiện địa điểm có tên. Phân tích vẫn tính cả điểm chưa có tên.",
		labelsOn: "Nhãn: bật",
		labelsOff: "Nhãn: tắt",
		fullscreen: "Toàn màn hình",
		exitFullscreen: "Thoát toàn màn hình",
		basemapToggle: "Đổi nền bản đồ",
		vietmapToggle: "Bật hoặc tắt nền VIETMAP",
		basemapLocal: "Nền: tối giản",
		switchToWemap: "WeMap",
		switchToLocal: "MapLibre",
		switchToVietmap: "VIETMAP",
		basemapWemap: "Nền: WeMap",
		wemapUnavailable: "Chưa cấu hình WeMap",
		basemapLoading: "Đang tải nền WeMap…",
		vietmapLoading: "Đang tải nền VIETMAP…",
		basemapFailed: "Không tải được nền WeMap. Bản đồ vẫn dùng nền tối giản.",
		retry: "Thử lại",
		retryWemap: "Thử WeMap",
		retryVietmap: "Thử VIETMAP",
		basemapFallback:
			"Không tải được WeMap. Bản đồ đang dùng MapLibre nội bộ, đủ đường, phường và tên phố.",
		vietmapFallbackWemap:
			"Chưa tải được VIETMAP. Bản đồ đã tự chuyển sang nền WeMap.",
		vietmapFallbackLocal:
			"Chưa tải được VIETMAP. Bản đồ đang dùng MapLibre nội bộ, đủ đường, phường và tên phố.",
		loading: "Đang dựng bản đồ…",
		unsupported: "Phiên trình duyệt này hiện không khởi tạo được bản đồ WebGL.",
		unsupportedHint:
			"Kiểm tra tăng tốc phần cứng hoặc thử lại ở phiên trình duyệt/thiết bị khác. Bảng điểm bên dưới vẫn đọc dữ liệu đã tải.",
		error: "Không dựng được bản đồ. Bạn vẫn có thể tìm kiếm và xem chi tiết.",
		errorHint:
			"Bảng điểm bên dưới vẫn đọc dữ liệu đã tải; chỗ thiếu hiện trống, không phải 0.",
		fallbackTitle:
			"Phiên trình duyệt này hiện không khởi tạo được bản đồ WebGL",
		fallbackErrorTitle: "Bản đồ không khởi động được ở phiên trình duyệt này",
		fallbackFigures: "Dữ liệu bản đồ đang dùng:",
		wards: "Phường, xã",
		roads: "Đoạn đường",
		fallbackHint:
			"Tìm kiếm, danh sách điểm và sáu tab nghiên cứu vẫn dùng được; chỉ phần vẽ bản đồ bị tắt.",
		fallbackLink: "Danh sách điểm & tọa độ",
		hoverHint: "Rê chuột lên phường, xã để xem nhanh số liệu.",
		population: "Dân số hồ sơ",
		area: "Diện tích",
		density: "Mật độ",
		pois: "Điểm dịch vụ",
		companies: "Cơ sở kinh doanh",
		noPoints: "Chưa có điểm trong mẫu",
		people: "người",
		km2: "km²",
		densityUnit: "người/km²",
		unnamedPoint: "Địa điểm chưa có tên trên OSM",
		overlapTitle: "Chọn đối tượng tại vị trí này",
		overlapHint: "Nhiều điểm cùng tọa độ. Mỗi điểm vẫn giữ vị trí gốc.",
		overlapClose: "Đóng danh sách chọn",
		pointDataset: "Điểm dịch vụ",
		companyDataset: "Điểm kinh doanh (mẫu)",
	},
	en: {
		mapLabel: "Huế city map",
		sdk: "WeMap SDK · Keys + / − / 0",
		maplibre: "MapLibre GL · Keys + / − / 0",
		zoomIn: "Zoom in",
		zoomOut: "Zoom out",
		reset: "Whole city",
		labelsToggle: "Turn place labels on or off",
		categories: "Market categories",
		categoryHint:
			"Only named places are shown. Analyses still count unnamed places.",
		labelsOn: "Labels: on",
		labelsOff: "Labels: off",
		fullscreen: "Fullscreen",
		exitFullscreen: "Exit fullscreen",
		basemapToggle: "Change the basemap",
		vietmapToggle: "Toggle VIETMAP basemap",
		basemapLocal: "Basemap: plain",
		switchToWemap: "Use WeMap",
		switchToLocal: "Use MapLibre",
		switchToVietmap: "VIETMAP",
		basemapWemap: "Basemap: WeMap",
		wemapUnavailable: "WeMap is not configured",
		basemapLoading: "Loading the WeMap basemap…",
		vietmapLoading: "Loading the VIETMAP basemap…",
		basemapFailed:
			"The WeMap basemap did not load. The map keeps the plain background.",
		retry: "Retry",
		retryWemap: "Retry WeMap",
		retryVietmap: "Retry VIETMAP",
		basemapFallback:
			"Could not load WeMap. The map is using the built-in MapLibre engine, with its roads, wards and street names.",
		vietmapFallbackWemap:
			"VIETMAP did not load. The map switched to the WeMap basemap.",
		vietmapFallbackLocal:
			"VIETMAP did not load. The map is using the built-in MapLibre engine, with its roads, wards and street names.",
		loading: "Building the map…",
		unsupported: "This browser session could not initialize the WebGL map.",
		unsupportedHint:
			"Check hardware acceleration or retry in another browser session or device. The point table below still reads the loaded layers.",
		error: "The map could not start. Search and the detail panel still work.",
		errorHint:
			"The point table below still reads the loaded layers; a missing value stays blank, never 0.",
		fallbackTitle: "This browser session could not initialize the WebGL map",
		fallbackErrorTitle: "The map could not start in this browser session",
		fallbackFigures: "The data this map is using:",
		wards: "Wards and communes",
		roads: "Road segments",
		fallbackHint:
			"Search, the point list and the six study tabs still work; only the drawn map is off.",
		fallbackLink: "Points & coordinates",
		hoverHint: "Hover a ward to see quick figures.",
		population: "Profile population",
		area: "Area",
		density: "Density",
		pois: "Service points",
		companies: "Businesses",
		noPoints: "No points in the sample",
		people: "people",
		km2: "km²",
		densityUnit: "people/km²",
		unnamedPoint: "Place without a name in OSM",
		overlapTitle: "Choose the object at this place",
		overlapHint:
			"Several points share these coordinates. Each one keeps its source position.",
		overlapClose: "Close the chooser",
		pointDataset: "Service point",
		companyDataset: "Sample business site",
	},
} as const;

export function MarketLegend({
	data,
	visible,
	hiddenCategories,
	onCategories,
}: Pick<MapProps, "data" | "visible"> & {
	hiddenCategories: readonly string[];
	onCategories: (hidden: string[]) => void;
}) {
	const locale = useLocale();
	const text = copy[locale];
	const format = new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US")
		.format;
	// Counts come from the loaded POIs, so a legend row always equals its pins.
	const categoryCounts = useMemo(() => {
		const counts = new Map<string, number>();
		for (const row of marketCategoryCounts(data)) counts.set(row.id, row.count);
		return counts;
	}, [data]);

	const sites = useMemo(() => siteTypeCounts(data, true), [data]);

	return (
		<fieldset
			className="hue-market-categories"
			aria-describedby="hue-market-hint"
		>
			<legend>
				{text.categories} ·{" "}
				<span id="hue-market-hint">{text.categoryHint}</span>
			</legend>
			<div className="hue-market-category-items">
				{marketCategories.map((category) => {
					const active = !hiddenCategories.includes(category.id);
					const count = categoryCounts.get(category.id) ?? 0;
					return (
						<label
							key={category.id}
							className="hue-market-category"
							data-category={category.id}
							data-active={active ? "true" : "false"}
						>
							<input
								type="checkbox"
								checked={active}
								disabled={!visible.pois}
								onChange={() =>
									onCategories(
										active
											? [...hiddenCategories, category.id]
											: hiddenCategories.filter((id) => id !== category.id),
									)
								}
							/>
							<span
								aria-hidden="true"
								className="hue-swatch"
								style={{ background: category.color }}
							/>
							<span>{marketCategoryLabel(category.id, locale)}</span>
							<span className="hue-market-count">
								{data.pois ? `(${format(count)})` : "—"}
							</span>
						</label>
					);
				})}
				{visible.companies &&
					sites.map(({ kind, count }) => (
						<span className="hue-market-category hue-market-site" key={kind}>
							<span
								aria-hidden="true"
								className="hue-swatch"
								style={{
									borderColor:
										kind === "overture-place"
											? colors.establishments
											: colors.companies,
								}}
							/>
							{`${siteTypeLabel(kind, locale)} (${format(count)})`}
						</span>
					))}
			</div>
		</fieldset>
	);
}

/**
 * §2.1: a canvas that never starts leaves the frame to the reader anyway. A
 * WebGL-less browser (or a dead engine) still gets the figures the loaded files
 * answer, and the two surfaces that never needed the canvas: search and the
 * point list. Counts are the served layers, so no figure is guessed or copied
 * from a publication.
 */
function wardOutlinePaths(wards: GeoJSON.FeatureCollection | undefined): {
	paths: { key: string; d: string; fill?: string }[];
	viewBox: string;
} | null {
	if (!wards?.features.length) return null;
	const ringsByFeature: { key: string; rings: number[][][]; fill?: string }[] =
		[];
	let minLon = Number.POSITIVE_INFINITY;
	let maxLon = Number.NEGATIVE_INFINITY;
	let minLat = Number.POSITIVE_INFINITY;
	let maxLat = Number.NEGATIVE_INFINITY;
	for (let idx = 0; idx < wards.features.length; idx += 1) {
		const feature = wards.features[idx];
		const geometry = feature.geometry;
		if (!geometry) continue;
		const rings: number[][][] =
			geometry.type === "Polygon"
				? geometry.coordinates
				: geometry.type === "MultiPolygon"
					? geometry.coordinates.flat()
					: [];
		if (!rings.length) continue;
		for (const ring of rings) {
			for (const coord of ring) {
				const lon = coord[0];
				const lat = coord[1];
				if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
				if (lon < minLon) minLon = lon;
				if (lon > maxLon) maxLon = lon;
				if (lat < minLat) minLat = lat;
				if (lat > maxLat) maxLat = lat;
			}
		}
		const props = (feature.properties ?? {}) as Record<string, unknown>;
		const key =
			typeof props.code === "string"
				? props.code
				: typeof props.id === "string"
					? props.id
					: String(idx);
		const fill =
			typeof props.fillColor === "string" ? props.fillColor : undefined;
		ringsByFeature.push({ key, rings, fill });
	}
	if (
		!ringsByFeature.length ||
		!Number.isFinite(minLon) ||
		!Number.isFinite(minLat) ||
		maxLon <= minLon ||
		maxLat <= minLat
	)
		return null;
	const width = 280;
	const height = 140;
	const pad = 8;
	const midLatRad = (((minLat + maxLat) / 2) * Math.PI) / 180;
	const cosLat = Math.max(0.2, Math.cos(midLatRad));
	const dataW = (maxLon - minLon) * cosLat;
	const dataH = maxLat - minLat;
	const scale = Math.min((width - pad * 2) / dataW, (height - pad * 2) / dataH);
	const offsetX = (width - dataW * scale) / 2;
	const offsetY = (height - dataH * scale) / 2;
	const projectX = (lon: number) => offsetX + (lon - minLon) * cosLat * scale;
	const projectY = (lat: number) => offsetY + (maxLat - lat) * scale;
	const paths: { key: string; d: string; fill?: string }[] = [];
	for (const item of ringsByFeature) {
		const segments: string[] = [];
		for (const ring of item.rings) {
			if (ring.length < 3) continue;
			const cmd = ring
				.map(
					(coord, i) =>
						`${i === 0 ? "M" : "L"}${projectX(coord[0]).toFixed(1)} ${projectY(coord[1]).toFixed(1)}`,
				)
				.join(" ");
			segments.push(`${cmd} Z`);
		}
		if (segments.length)
			paths.push({ key: item.key, d: segments.join(" "), fill: item.fill });
	}
	return paths.length ? { paths, viewBox: `0 0 ${width} ${height}` } : null;
}

export function HueMapFallback({
	data,
	rawPois,
	totalPois,
	locale,
	reason,
	retry,
	study = false,
	fallbackHref,
	fallbackLabel,
}: {
	retry?: () => void;
	study?: boolean;
	fallbackHref?: string;
	fallbackLabel?: string;
	data: Data;
	rawPois?: GeoJSON.FeatureCollection;
	totalPois?: number;
	locale: Locale;
	reason: "unsupported" | "error";
}) {
	const text = copy[locale];
	const format = new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US")
		.format;
	// A layer that is not loaded gets no row: an absent file is not a zero.
	const rows: { label: string; value: string }[] = [];
	if (data.wards)
		rows.push({
			label: text.wards,
			value: format(data.wards.features.length),
		});
	if (data.roads)
		rows.push({
			label: text.roads,
			value: format(data.roads.features.length),
		});
	const poiPool = rawPois ?? data.pois;
	const resolvedTotalPois =
		typeof totalPois === "number" ? totalPois : (poiPool?.features.length ?? 0);
	if (poiPool || typeof totalPois === "number") {
		const namedPois = (poiPool?.features ?? []).filter(
			(f) => pointProperties(f).name.trim() !== "",
		).length;
		rows.push({
			label: text.pois,
			value:
				resolvedTotalPois > 0
					? locale === "vi"
						? `${format(namedPois)} POI có tên / ${format(resolvedTotalPois)} tổng`
						: `${format(namedPois)} named POIs / ${format(resolvedTotalPois)} total`
					: format(0),
		});
	}
	if (data.companies)
		rows.push({
			label: text.companies,
			value: format(
				data.companies.features.filter((f) => pointProperties(f).sample).length,
			),
		});
	const outline = useMemo(() => wardOutlinePaths(data.wards), [data.wards]);
	const jumpHref =
		fallbackHref ?? (study ? undefined : "#hue-point-table-heading");
	const jumpLabel =
		fallbackLabel ??
		(study
			? locale === "vi"
				? "Xem bảng dữ liệu bên dưới"
				: "Jump to data table"
			: text.fallbackLink);
	return (
		<div
			className="hue-map-fallback"
			role="status"
			aria-live="polite"
			data-map-status={reason}
		>
			<h2>
				{reason === "unsupported"
					? text.fallbackTitle
					: text.fallbackErrorTitle}
			</h2>
			<p>
				{study
					? locale === "vi"
						? "Các bảng nghiên cứu và tìm kiếm vẫn dùng được; chỉ phần vẽ WebGL tạm tắt trong phiên này."
						: "The study tables and search still work; only WebGL rendering is unavailable in this session."
					: reason === "unsupported"
						? text.unsupportedHint
						: text.errorHint}
			</p>
			<div
				className="hue-map-fallback-actions"
				style={{
					display: "flex",
					flexWrap: "wrap",
					alignItems: "center",
					gap: "0.5rem",
				}}
			>
				{retry && (
					<button type="button" className="hue-retry" onClick={retry}>
						{text.retry}
					</button>
				)}
				{jumpHref ? (
					<a className="hue-fallback-jump" href={jumpHref}>
						{jumpLabel}
					</a>
				) : null}
			</div>
			{outline ? (
				<svg
					className="hue-map-fallback-svg"
					viewBox={outline.viewBox}
					role="img"
					aria-label={
						locale === "vi"
							? "Bản xem trước ranh giới phường/xã (2D SVG)"
							: "Ward boundary outline preview (2D SVG)"
					}
					style={{
						display: "block",
						inlineSize: "100%",
						maxInlineSize: "280px",
						blockSize: "auto",
						marginBlock: "0.5rem",
						borderRadius: "0.375rem",
						background: "var(--lane-paper, #f8f5ef)",
						border: "1px solid var(--lane-rule-strong, #cbd5e1)",
					}}
				>
					{outline.paths.map((item) => (
						<path
							key={item.key}
							d={item.d}
							fill={item.fill ?? "var(--lane-rule, #cbd5e1)"}
							fillOpacity={item.fill ? 0.55 : 0.25}
							stroke="var(--lane-ink-3, #475569)"
							strokeWidth={0.6}
						/>
					))}
				</svg>
			) : null}
			{rows.length > 0 ? (
				<>
					<p className="hue-map-fallback-lede">{text.fallbackFigures}</p>
					<dl>
						{rows.map((row) => (
							<div key={row.label}>
								<dt>{row.label}</dt>
								<dd>{row.value}</dd>
							</div>
						))}
					</dl>
				</>
			) : null}
			{!study && (
				<p>
					{text.fallbackHint}{" "}
					<a href="#hue-point-table-heading">{text.fallbackLink}</a>
				</p>
			)}
		</div>
	);
}

export type HueMapProps = MapProps & {
	/** True only when server-side VIETMAP tilemap proxy is enabled and keyed. */
	vietmapAvailable?: boolean;
	/** Additional attribution links (e.g. OpenFreeMap when active on a study tab). */
	extraCredits?: readonly { label: string; href: string }[];
	/** Resolved display policy applied in-place without recreating the map. */
	displayPolicy?: HueDisplayPolicyResult;
	/** Active VIETMAP display purpose (`original` | `explore` | `analysis`). */
	vietmapPurpose?: VietmapPurpose;
	/** Called when the reader switches VIETMAP display purpose. */
	onVietmapPurposeChange?: (purpose: VietmapPurpose) => void;
	/** Resets VIETMAP mode and layer overrides back to defaults. */
	onResetDisplayDefaults?: () => void;
	/** Reports the actual active basemap source whenever it settles or falls back. */
	onActiveBasemapChange?: (source: BasemapSource) => void;
	/** Reports the camera zoom on `zoomend` / `moveend`. */
	onZoomChange?: (zoom: number) => void;
	/** True when the left detail panel is open over the canvas. */
	detailPanelOpen?: boolean;
	/** Explicitly pinned/selected coordinate for the coordinate HUD. */
	selectedPoint?: HueSelectedPoint | null;
	/** Unpins the active selected coordinate from the coordinate HUD. */
	onUnpinPoint?: () => void;
	/** Renders the unified basemap source menu + 3 VIETMAP modes pill (enabled on `/hue`). */
	unifiedBasemapMenu?: boolean;
	/** Controlled extra overlay labels toggle (defaults to uncontrolled internal state). */
	extraLabelsEnabled?: boolean;
	/** Called when the reader toggles the overlay labels button. */
	onExtraLabelsChange?: (enabled: boolean) => void;
	/** True when an industry/category filter is actively narrowed (for symbol priority). */
	hasActiveIndustryFilter?: boolean;
	/** True when a search query is actively filtering points (for symbol priority). */
	hasActiveSearchQuery?: boolean;
	/** Reports map lifecycle status transitions (`loading` | `ready` | `unsupported` | `error`). */
	onStatusChange?: (status: HueMapStatus) => void;
	/** Optional unfiltered POI layer so hover tooltips and fallback preserve named/total counts. */
	rawPois?: GeoJSON.FeatureCollection;
	/** Optional total POI count when the displayed layer filters out unnamed POIs. */
	totalPois?: number;
	/** Optional anchor link shown in the WebGL fallback to jump straight to the data table. */
	fallbackHref?: string;
	/** Optional label for the WebGL fallback jump link. */
	fallbackLabel?: string;
	/** Page default source when the parent owns the starting basemap choice. */
	initialBasemap?: HueBasemapKind;
	/** Controlled requested source, e.g. a Compare pane choosing MapLibre or WeMap. */
	requestedBasemap?: HueBasemapKind;
	/** Hide the built-in source menu/toggle when the parent owns the switch. */
	hideBasemapControls?: boolean;
	/** Reports the requested source failed and the canvas fell back. */
	onBasemapFailure?: (source: "wemap" | "vietmap") => void;
};

/**
 * Local GeoJSON stays selectable even when the proxied street style fails.
 */
export function HueMap({
	data,
	visible,
	selection,
	touring = false,
	onSelect,
	opacity,
	selectedCodes,
	onlineBasemap = false,
	vietmapAvailable = false,
	extraCredits,
	heritageTheme = false,
	study = false,
	hybrid = false,
	pointMode = "points",
	hiddenCategories = [],
	googleMaps,
	onMapReady,
	mapMode: controlledMode,
	onMapModeChange,
	displayPolicy,
	vietmapPurpose = "explore",
	onVietmapPurposeChange,
	onResetDisplayDefaults,
	onActiveBasemapChange,
	onZoomChange,
	detailPanelOpen = false,
	selectedPoint = null,
	onUnpinPoint,
	unifiedBasemapMenu = false,
	extraLabelsEnabled,
	onExtraLabelsChange,
	hasActiveIndustryFilter = false,
	hasActiveSearchQuery = false,
	onStatusChange,
	rawPois,
	totalPois,
	fallbackHref,
	fallbackLabel,
	initialBasemap,
	requestedBasemap,
	hideBasemapControls = false,
	onBasemapFailure,
	children,
}: React.PropsWithChildren<HueMapProps>) {
	const locale = useLocale();
	const text = copy[locale];
	const sharedCopy = workspaceCopy[locale];
	const surface = useRef<HTMLDivElement>(null);
	const renderer = useRef<WemapRenderer | null>(null);
	const overlapRef = useRef<HTMLDivElement>(null);
	/**
	 * The camera the live map is showing. It survives the one remount a hybrid
	 * map makes when the basemap toggle hands the canvas to the other engine.
	 */
	const camera = useRef<WemapCamera | null>(null);
	const onMapReadyRef = useRef(onMapReady);
	const onActiveBasemapChangeRef = useRef(onActiveBasemapChange);
	const onStatusChangeRef = useRef(onStatusChange);
	const onZoomChangeRef = useRef(onZoomChange);
	const onBasemapFailureRef = useRef(onBasemapFailure);
	const textRef = useRef(text);
	const localeRef = useRef(locale);
	onMapReadyRef.current = onMapReady;
	onActiveBasemapChangeRef.current = onActiveBasemapChange;
	onStatusChangeRef.current = onStatusChange;
	onZoomChangeRef.current = onZoomChange;
	onBasemapFailureRef.current = onBasemapFailure;
	textRef.current = text;
	localeRef.current = locale;
	// A cached SDK can resolve in the same React batch as teardown. Readiness
	// belongs to an engine, so the new renderer still receives every effect.
	const [readyEngine, setReadyEngine] = useState<MapEngine | null>(null);
	const [loadStatus, setStatus] = useState<Status>("loading");
	/** A retry re-runs the mount instead of leaving a spinner that never ends. */
	const [attempt, setAttempt] = useState(0);
	const [ownLabels, setOwnLabels] = useState(true);
	const labels = extraLabelsEnabled ?? ownLabels;
	const onExtraLabelsChangeRef = useRef(onExtraLabelsChange);
	onExtraLabelsChangeRef.current = onExtraLabelsChange;
	const toggleLabels = useCallback(() => {
		const next = !labels;
		if (extraLabelsEnabled === undefined) setOwnLabels(next);
		onExtraLabelsChangeRef.current?.(next);
	}, [extraLabelsEnabled, labels]);
	// §3.1/§3.2: the page default, a parent's requested source and the source
	// actually drawing stay distinct. A missing WeMap token only limits
	// availability: it never silently turns a requested WeMap into the SDK.
	const resolveBasemap = useCallback(
		(candidate: HueBasemapKind): HueBasemapKind => {
			if (candidate === "wemap" && !onlineBasemap) return "local";
			if (candidate === "vietmap" && !vietmapAvailable) return "local";
			return candidate;
		},
		[onlineBasemap, vietmapAvailable],
	);
	const controlledRequested =
		requestedBasemap === undefined
			? undefined
			: resolveBasemap(requestedBasemap);
	const startBasemap = resolveBasemap(
		controlledRequested ?? initialBasemap ?? hueInitialBasemap(onlineBasemap),
	);
	const [basemap, setBasemap] = useState<HueBasemapKind>(startBasemap);
	const [activeBasemap, setActiveBasemap] =
		useState<BasemapSource>(startBasemap);
	const activeBasemapRef = useRef<BasemapSource>(activeBasemap);
	activeBasemapRef.current = activeBasemap;
	const [basemapStatus, setBasemapStatus] = useState<BasemapStatus>(
		startBasemap === "local" ? "idle" : "loading",
	);
	const [basemapRetryCount, setBasemapRetryCount] = useState(0);
	const lastRequestedRef = useRef<HueBasemapKind | undefined>(
		controlledRequested,
	);
	useEffect(() => {
		if (controlledRequested === undefined) return;
		if (controlledRequested === lastRequestedRef.current) return;
		lastRequestedRef.current = controlledRequested;
		basemapSeqRef.current += 1;
		setFellBack(false);
		setFallbackFrom(null);
		if (controlledRequested === "local") {
			setBasemapStatus("idle");
			setBasemap("local");
			return;
		}
		setBasemapStatus("loading");
		setBasemap(controlledRequested);
		setBasemapRetryCount((count) => count + 1);
	}, [controlledRequested]);
	/** Monotonic sequence counter so rapid VIETMAP → WeMap → VIETMAP switches ignore stale responses. */
	const basemapSeqRef = useRef(0);
	/** Set once an online basemap failed and fell back (VIETMAP → WeMap/MapLibre, WeMap → MapLibre). */
	const [fellBack, setFellBack] = useState(false);
	const [fallbackFrom, setFallbackFrom] = useState<"wemap" | "vietmap" | null>(
		null,
	);
	const [pmtilesStatus, setPmtilesStatus] = useState<
		"idle" | "pmtiles" | "fallback"
	>("idle");
	const reportActiveBasemap = useCallback((next: BasemapSource) => {
		activeBasemapRef.current = next;
		setActiveBasemap(next);
		onActiveBasemapChangeRef.current?.(next);
	}, []);
	/**
	 * Which library draws this canvas. A study tab, and the general page at the
	 * WeMap basemap, keep the genuine SDK; the general page draws its local or
	 * proxied VIETMAP basemap on MapLibre, even when a WeMap token exists.
	 */
	const engine =
		requestedBasemap === undefined
			? hueMapEngine(hybrid, basemap)
			: hueMapEngine(true, basemap);
	const status =
		loadStatus === "ready" && readyEngine !== engine ? "loading" : loadStatus;
	useEffect(() => {
		onStatusChangeRef.current?.(status);
	}, [status]);
	/**
	 * §5.1: a WeMap or VIETMAP network failure hands the canvas down the fallback
	 * chain (`vietmap` → `wemap` → `local` MapLibre) instead of an error, keeping
	 * camera and selection. A study tab and a WebGL-less browser report as before.
	 */
	const fallBackToLocal = useCallback(
		(source: "wemap" | "vietmap" = "wemap") => {
			basemapSeqRef.current += 1;
			if (source === "vietmap") {
				onBasemapFailureRef.current?.("vietmap");
				setFellBack(true);
				setFallbackFrom("vietmap");
				if (onlineBasemap) {
					setBasemapStatus("loading");
					setBasemap("wemap");
				} else {
					setBasemapStatus("idle");
					setBasemap("local");
					reportActiveBasemap("local");
				}
				return true;
			}
			const fallback = hueEngineFallback({
				hybrid: requestedBasemap !== undefined || hybrid,
				engine,
			});
			if (fallback === null) return false;
			onBasemapFailureRef.current?.("wemap");
			setFellBack(true);
			setFallbackFrom("wemap");
			setBasemapStatus("idle");
			setBasemap("local");
			reportActiveBasemap("local");
			return true;
		},
		[engine, hybrid, onlineBasemap, reportActiveBasemap, requestedBasemap],
	);
	const retryWemap = useCallback(() => {
		if (!onlineBasemap) {
			setBasemapStatus("idle");
			return;
		}
		basemapSeqRef.current += 1;
		setFellBack(false);
		setFallbackFrom(null);
		setBasemapStatus("loading");
		setBasemap("wemap");
		setBasemapRetryCount((count) => count + 1);
	}, [onlineBasemap]);
	const retryVietmap = useCallback(() => {
		if (!vietmapAvailable) return;
		basemapSeqRef.current += 1;
		setFellBack(false);
		setFallbackFrom(null);
		setBasemapStatus("loading");
		setBasemap("vietmap");
		setBasemapRetryCount((count) => count + 1);
	}, [vietmapAvailable]);
	const selectBasemapSource = useCallback(
		(next: BasemapSource) => {
			if (next === "vietmap" && !vietmapAvailable) return;
			if (next === "wemap" && !onlineBasemap) return;
			basemapSeqRef.current += 1;
			setFellBack(false);
			setFallbackFrom(null);
			if (next === "local") {
				setBasemapStatus("idle");
				setBasemap("local");
				setBasemapRetryCount((count) => count + 1);
				return;
			}
			setBasemapStatus("loading");
			setBasemap(next);
			setBasemapRetryCount((count) => count + 1);
		},
		[onlineBasemap, vietmapAvailable],
	);
	/** Critique 4.4: the same canvas, mounted again, after the browser or host changed. */
	const retryMap = useCallback(() => {
		setStatus("loading");
		setAttempt((count) => count + 1);
	}, []);
	/**
	 * The mode switcher of §2.3: uncontrolled by default, so the map works on its
	 * own, and driven by a parent (a tour, a shared link) when it passes `mapMode`.
	 */
	const [ownMode, setOwnMode] = useState<HueMapMode>("light");
	const mapMode = controlledMode ?? ownMode;
	const effectiveMode: HueMapMode = displayPolicy?.effectiveStyle ?? mapMode;
	const onMapModeChangeRef = useRef(onMapModeChange);
	onMapModeChangeRef.current = onMapModeChange;
	const focusCity = useRef(false);
	const changeMapMode = useCallback(
		(next: HueMapMode) => {
			// Only an explicit switch from the overview may move the user to Ngọ Môn.
			focusCity.current =
				next === "3d" && !study && !touring && !selection && !selectedPoint;
			if (controlledMode === undefined) setOwnMode(next);
			onMapModeChangeRef.current?.(next);
		},
		[controlledMode, study, touring, selection, selectedPoint],
	);
	const [hover, setHover] = useState<WemapHit | null>(null);
	/**
	 * The opt-in Google basemap. `googleOn` starts false on the server *and* on the
	 * first client render. Consent applies only to this mounted map.
	 */
	const googleKey = googleMaps?.available ? googleMaps.apiKey : null;
	const [googleOn, setGoogleOn] = useState(false);
	const [googleType, setGoogleType] = useState<GoogleMapType>("roadmap");
	const [googleStatus, setGoogleStatus] = useState<GoogleMapsStatus>("idle");
	/** Moves the Google canvas when the data canvas pans; set once it is ready. */
	const googleFollow = useRef<((camera: GoogleMapsCamera) => void) | null>(
		null,
	);

	/**
	 * Turning it on hands the basemap to Google: the WeMap tiles stop being
	 * requested and the local backdrop turns transparent so Google's canvas shows
	 * through. Turning it off restores the basemap the page opened with.
	 */
	const changeGoogle = useCallback(
		(enabled: boolean) => {
			if (!googleKey) return;
			setGoogleOn(enabled);
			setGoogleStatus(enabled ? "loading" : "idle");
			if (enabled) {
				const map = renderer.current?.map;
				if (map) {
					map.jumpTo({ pitch: 0, bearing: 0 });
					const { lng, lat } = map.getCenter();
					camera.current = {
						center: [lng, lat],
						zoom: map.getZoom(),
						pitch: map.getPitch(),
						bearing: map.getBearing(),
					};
				}
			}
			setBasemapStatus("idle");
			setBasemap(googleBasemapFor(enabled, onlineBasemap));
		},
		[googleKey, onlineBasemap],
	);
	/** Google draws only while it is on and has not failed. */
	const googleActive = googleOn && googleStatus === "ready";
	useEffect(() => {
		if (googleOn && mapMode === "3d") changeGoogle(false);
	}, [googleOn, mapMode, changeGoogle]);
	/**
	 * The frame the corner cluster's fullscreen button hands to the API: the map
	 * box, so the canvas keeps its overlays (search, chips, readout, tour).
	 */
	const frame = useRef<HTMLDivElement>(null);
	const [fullscreen, setFullscreen] = useState(false);
	/**
	 * A chooser only describes the layers and selection it was opened over, so it
	 * carries that scope: a stale list is never rendered instead of being cleared.
	 */
	const overlapScope = [
		hiddenCategories.join(","),
		pointMode,
		visible.pois,
		visible.companies,
		selection?.dataset ?? "",
		String(selection?.feature.properties?.id ?? ""),
	].join("|");
	const [overlap, setOverlap] = useState<{
		scope: string;
		hits: WemapHit[];
	} | null>(null);
	const scopeRef = useRef(overlapScope);
	scopeRef.current = overlapScope;

	const dataRef = useRef(data);
	const visibleRef = useRef(visible);
	const onSelectRef = useRef(onSelect);
	const pointModeRef = useRef<PointMode>(pointMode);
	const basemapRef = useRef<HueBasemapKind>(basemap);
	const displayPolicyRef = useRef<HueDisplayPolicyResult | undefined>(
		displayPolicy,
	);
	const selectionRef = useRef<Selection | null>(selection);
	const effectiveModeRef = useRef<HueMapMode>(effectiveMode);
	const labelsRef = useRef(labels);
	const opacityRef = useRef(opacity);
	const hasActiveIndustryFilterRef = useRef(hasActiveIndustryFilter);
	const hasActiveSearchQueryRef = useRef(hasActiveSearchQuery);
	dataRef.current = data;
	visibleRef.current = visible;
	onSelectRef.current = onSelect;
	pointModeRef.current = pointMode;
	basemapRef.current = basemap;
	displayPolicyRef.current = displayPolicy;
	selectionRef.current = selection;
	effectiveModeRef.current = effectiveMode;
	labelsRef.current = labels;
	opacityRef.current = opacity;
	hasActiveIndustryFilterRef.current = hasActiveIndustryFilter;
	hasActiveSearchQueryRef.current = hasActiveSearchQuery;

	const hit = useCallback(({ dataset, id }: WemapHit) => {
		if (!id) {
			onSelectRef.current(null);
			return;
		}
		// Match the id against the untouched source data, not the tiled copy.
		const feature = wemapFindFeature(dataRef.current, dataset, id);
		if (feature) onSelectRef.current({ dataset, feature } as Selection);
	}, []);

	const hovered = useCallback((next: WemapHit | null) => {
		setHover(next);
	}, []);

	useEffect(() => {
		const element = surface.current;
		if (!element) return;
		// A retry mounts the same engine again: the nonce is read so this effect re-runs.
		void attempt;
		let cancelled = false;
		const abort = new AbortController();
		let observer: ResizeObserver | undefined;
		let instance: WemapRenderer | null = null;
		// A remount rebuilds the canvas on the other engine: the parent's state is
		// pushed again once the new map is ready, and the camera is handed over.
		setStatus("loading");
		const remember = () => {
			const live = instance?.map;
			if (!live) return;
			const view = readMapCamera(live);
			if (!view) return;
			camera.current = view;
			onZoomChangeRef.current?.(view.zoom);
		};
		const reportZoom = () => {
			const live = instance?.map;
			if (!live) return;
			const zoom = live.getZoom();
			if (Number.isFinite(zoom)) onZoomChangeRef.current?.(zoom);
		};
		/** The opt-in Google canvas follows this one; it never leads it. */
		const followGoogle = () => {
			remember();
			if (camera.current && googleFollow.current) {
				if (camera.current.pitch || camera.current.bearing) {
					setGoogleOn(false);
					return;
				}
				googleFollow.current(camera.current);
			}
		};

		void createWemapRenderer(element, {
			engine,
			initialCamera: camera.current ?? undefined,
			heritageTheme,
			signal: abort.signal,
			cancelled: () => cancelled,
			getData: () => dataRef.current,
			visible: visibleRef.current,
			initialDisplayPolicy: displayPolicyRef.current,
			pointMode: pointModeRef.current,
			unnamedPoint: textRef.current.unnamedPoint,
			locale: localeRef.current,
			onHit: (event) => {
				if (!cancelled) hit(event);
			},
			onOverlap: (hits) => {
				if (!cancelled) setOverlap({ scope: scopeRef.current, hits });
			},
			onBasemapError: () => {
				if (cancelled || basemapRef.current === "local") return;
				basemapSeqRef.current += 1;
				// A dead proxy or expired token falls back cleanly (VIETMAP → WeMap/MapLibre, WeMap → MapLibre).
				const source = basemapRef.current === "vietmap" ? "vietmap" : "wemap";
				if (fallBackToLocal(source)) return;
				setBasemapStatus("failed");
				reportActiveBasemap("local");
			},
			onPmtilesStatus: (nextStatus) => {
				if (!cancelled) setPmtilesStatus(nextStatus);
			},
			onHover: (event) => {
				if (!cancelled) hovered(event);
			},
		})
			.then((renderer_) => {
				if (cancelled) {
					renderer_.dispose();
					return;
				}
				instance = renderer_;
				renderer.current = renderer_;
				renderer_.map.on("moveend", remember);
				renderer_.map.on("zoomend", reportZoom);
				renderer_.map.on("move", followGoogle);
				renderer_.setData(dataRef.current);
				renderer_.setVisible(visibleRef.current);
				if (displayPolicyRef.current) {
					const sel = selectionRef.current;
					const selId = sel ? String(sel.feature.properties?.id ?? "") : null;
					const selDataset = sel?.dataset ?? null;
					renderer_.setDisplayPolicy(displayPolicyRef.current, {
						pointMode: pointModeRef.current,
						labelsOn: labelsRef.current,
						selectedId: selId,
						selectedDataset: selDataset,
						selectedRoadId: selDataset === "roads" ? selId : null,
						dark: effectiveModeRef.current === "dark",
						basemapMode: effectiveModeRef.current,
						hasActiveIndustryFilter: hasActiveIndustryFilterRef.current,
						hasActiveSearchQuery: hasActiveSearchQueryRef.current,
						legacyWardOpacity: opacityRef.current,
					});
				}
				observer = new ResizeObserver(() => renderer_.resize());
				observer.observe(element);
				reportZoom();
				setReadyEngine(engine);
				setStatus("ready");
				// No resize here: the SDK measured this box when it was constructed, and
				// the box is final because the chrome above it was measured before the
				// paint. A later size change reaches the canvas through the observer.
				// Map tools live in the parent; they take the instance from here, and the
				// engine that drew it, so a marker comes from the same library.
				onMapReadyRef.current?.(renderer_.map, engine);
			})
			.catch((error: unknown) => {
				if (cancelled) return;
				if (error instanceof WemapUnsupportedError) {
					setStatus("unsupported");
					return;
				}
				// An SDK that cannot start (no token, dead chunk) is no dead page.
				if (fallBackToLocal()) return;
				setStatus("error");
			});

		return () => {
			// The next engine resumes this camera, so read it before the map goes.
			remember();
			cancelled = true;
			abort.abort();
			observer?.disconnect();
			instance?.map.off("moveend", remember);
			instance?.map.off("zoomend", reportZoom);
			instance?.map.off("move", followGoogle);
			instance?.dispose();
			renderer.current = null;
			onMapReadyRef.current?.(null);
			setHover(null);
			setOverlap(null);
		};
	}, [
		attempt,
		engine,
		fallBackToLocal,
		hit,
		hovered,
		heritageTheme,
		reportActiveBasemap,
	]);

	useEffect(() => {
		renderer.current?.setData(data);
	}, [data]);

	useEffect(() => {
		renderer.current?.setVisible(visible);
	}, [visible]);

	const wasTouring = useRef(false);
	const previousRenderer = useRef<WemapRenderer | null>(null);
	const detailPanelOpenRef = useRef(Boolean(detailPanelOpen));
	detailPanelOpenRef.current = Boolean(detailPanelOpen);
	useEffect(() => {
		if (status === "ready" && renderer.current) {
			// A provider change restores the user's last pan, not the selection's bounds.
			const resumed =
				previousRenderer.current !== null &&
				previousRenderer.current !== renderer.current;
			const containerWidth =
				surface.current?.clientWidth ||
				(typeof window !== "undefined" ? window.innerWidth : 1280);
			const focusPadding = computeFocusPadding(
				containerWidth,
				detailPanelOpenRef.current,
			);
			renderer.current.setSelection(
				selection,
				!resumed && !touring && !wasTouring.current,
				focusPadding,
			);
			previousRenderer.current = renderer.current;
		}
		wasTouring.current = touring;
	}, [selection, status, touring]);

	// Apply resolved display policy in-place without ever recreating the map.
	useEffect(() => {
		if (status !== "ready" || !renderer.current || !displayPolicy) return;
		const selectedId = selection
			? String(selection.feature.properties?.id ?? "")
			: null;
		const selectedDataset = selection?.dataset ?? null;
		renderer.current.setDisplayPolicy(displayPolicy, {
			pointMode,
			labelsOn: labels,
			selectedId,
			selectedDataset,
			selectedRoadId: selectedDataset === "roads" ? selectedId : null,
			dark: effectiveMode === "dark",
			basemapMode: effectiveMode,
			hasActiveIndustryFilter,
			hasActiveSearchQuery,
			legacyWardOpacity: opacity,
		});
	}, [
		displayPolicy,
		effectiveMode,
		hasActiveIndustryFilter,
		hasActiveSearchQuery,
		labels,
		opacity,
		pointMode,
		selection,
		status,
	]);

	useEffect(() => {
		if (status !== "ready") return;
		renderer.current?.setLabels(labels);
	}, [labels, status]);

	useEffect(() => {
		if (status === "ready") renderer.current?.setOpacity(opacity);
	}, [opacity, status]);

	useEffect(() => {
		if (status === "ready") renderer.current?.setSelectedCodes(selectedCodes);
	}, [selectedCodes, status]);

	useEffect(() => {
		if (status === "ready") renderer.current?.setPointMode(pointMode);
	}, [pointMode, status]);

	// The opt-in Google canvas draws beneath this one, so its own fill goes away.
	useEffect(() => {
		if (status !== "ready") return;
		renderer.current?.setBackdrop(googleActive);
	}, [googleActive, status]);

	// The SDK popup and the hover card are drawn outside React, so a locale switch
	// has to reach them both.
	useEffect(() => {
		if (status === "ready") {
			renderer.current?.setUnnamedPoint(text.unnamedPoint);
			renderer.current?.setLocale(locale);
		}
	}, [text.unnamedPoint, locale, status]);

	useEffect(() => {
		const refresh = () => setFullscreen(Boolean(document.fullscreenElement));
		document.addEventListener("fullscreenchange", refresh);
		return () => document.removeEventListener("fullscreenchange", refresh);
	}, []);

	/**
	 * The map box goes fullscreen, canvas and overlays together. A browser that
	 * refuses the API (or an embedded frame) expands the same box in place with
	 * the class HueTools also uses for its own fallback, so Escape still exits.
	 */
	const toggleFullscreen = useCallback(async () => {
		const element = mapFrameOf(frame.current);
		if (!element) return;
		if (document.fullscreenElement) {
			await document.exitFullscreen?.().catch(() => undefined);
			return;
		}
		try {
			if (typeof element.requestFullscreen !== "function")
				throw new Error("unsupported");
			await element.requestFullscreen();
		} catch {
			const next = !element.classList.contains("is-hue-tools-fullscreen");
			element.classList.toggle("is-hue-tools-fullscreen", next);
			setFullscreen(next);
		}
	}, []);

	const applyBasemap = useCallback(
		async (requestedKind: HueBasemapKind, mode: HueMapMode) => {
			const instance = renderer.current;
			if (!instance) return;
			// Never request `/api/hue/vietmap/...` when VIETMAP is unconfigured.
			const kind: HueBasemapKind =
				requestedKind === "vietmap" && !vietmapAvailable
					? "local"
					: requestedKind;
			const seq = ++basemapSeqRef.current;
			if (kind === "local") {
				setBasemapStatus("idle");
				await instance.setBasemap("local", mode);
				if (seq !== basemapSeqRef.current || renderer.current !== instance) {
					return;
				}
				reportActiveBasemap("local");
				return;
			}
			// A mode switch repaints layers the renderer already fetched, so it is not
			// a load; only a basemap that is still missing says so.
			setBasemapStatus((current) =>
				current === "idle" && activeBasemapRef.current === kind
					? current
					: "loading",
			);
			try {
				await instance.setBasemap(kind, mode);
				if (seq !== basemapSeqRef.current || renderer.current !== instance) {
					return;
				}
				setBasemapStatus("idle");
				reportActiveBasemap(kind);
			} catch {
				if (seq !== basemapSeqRef.current || renderer.current !== instance) {
					return;
				}
				// The style never arrived: fall down the basemap chain without erroring.
				if (fallBackToLocal(kind)) return;
				setBasemapStatus("failed");
				reportActiveBasemap("local");
			}
		},
		[fallBackToLocal, reportActiveBasemap, vietmapAvailable],
	);

	useEffect(() => {
		if (status !== "ready") return;
		void basemapRetryCount;
		void applyBasemap(basemap, effectiveMode);
		if (!focusCity.current) return;
		focusCity.current = false;
		const map = renderer.current?.map;
		const gate = sightById("ngo-mon");
		if (effectiveMode === "3d" && map && gate && map.getZoom() < 13) {
			map.easeTo({
				center: [gate.lon, gate.lat],
				zoom: 18.3,
				duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches
					? 0
					: 850,
			} as never);
		}
	}, [applyBasemap, basemap, basemapRetryCount, effectiveMode, status]);

	const format = useMemo(() => {
		const numbers = new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US", {
			maximumFractionDigits: 2,
		});
		return (value: number) => numbers.format(value);
	}, [locale]);

	// Quick facts come from the source features, not a second derived store.
	// §3.2 Deduplicate hover tooltip when detail panel is open for the same object.
	const hoverMatchesSelected = Boolean(
		detailPanelOpen &&
			selection &&
			hover &&
			selection.dataset === hover.dataset &&
			hover.id !== "" &&
			(String(selection.feature.properties?.id ?? "") === hover.id ||
				(selection.dataset === "wards" &&
					String(selection.feature.properties?.code ?? "") === hover.id)),
	);
	const facts = useMemo(() => {
		if (!hover || hoverMatchesSelected) return null;
		const feature = wemapFindFeature(data, "wards", hover.id);
		if (!feature) return null;
		const detail = wardDetail(feature, data);
		const poiCounts = wardPoiCounts(detail.code, rawPois, data.pois);
		const density =
			detail.population !== null &&
			detail.areaKm2 !== null &&
			detail.areaKm2 > 0
				? detail.population / detail.areaKm2
				: null;
		return { ...detail, density, poiCounts };
	}, [hover, hoverMatchesSelected, data, rawPois]);

	// Dismiss hover tooltip cleanly on Escape.
	useEffect(() => {
		if (!hover) return;
		const onDocKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") setHover(null);
		};
		document.addEventListener("keydown", onDocKeyDown);
		return () => document.removeEventListener("keydown", onDocKeyDown);
	}, [hover]);

	// Each choice names its own source feature, so the list never invents a point.
	const names = useMemo(() => wardNames(data), [data]);
	const choices = useMemo(() => {
		if (!overlap || overlap.scope !== overlapScope) return null;
		const hits = overlap.hits.map((choice) => ({
			...choice,
			feature: wemapFindFeature(data, choice.dataset, choice.id),
		}));
		return hits.every((choice) => choice.feature) ? hits : null;
	}, [overlap, overlapScope, data]);

	// Close co-located establishments picker on outside click or Escape.
	useEffect(() => {
		if (!choices) return;
		const onPointerDown = (event: PointerEvent) => {
			const target = event.target as Node | null;
			if (
				target &&
				frame.current?.contains(target) &&
				!overlapRef.current?.contains(target)
			) {
				setOverlap(null);
			}
		};
		const onDocKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				setOverlap(null);
			}
		};
		document.addEventListener("pointerdown", onPointerDown);
		document.addEventListener("keydown", onDocKeyDown);
		return () => {
			document.removeEventListener("pointerdown", onPointerDown);
			document.removeEventListener("keydown", onDocKeyDown);
		};
	}, [choices]);

	const choose = (choice: Selection) => {
		setOverlap(null);
		onSelect(choice);
	};

	const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
		if (event.target instanceof Element && event.target.closest(".hue-toolbox"))
			return;
		if (
			event.target instanceof HTMLCanvasElement &&
			event.key !== "0" &&
			event.key !== "Escape"
		)
			return;
		if (event.key === "+" || event.key === "=") {
			event.preventDefault();
			renderer.current?.zoomBy(1);
		} else if (event.key === "-" || event.key === "_") {
			event.preventDefault();
			renderer.current?.zoomBy(-1);
		} else if (event.key === "0") {
			event.preventDefault();
			onSelectRef.current(null);
			renderer.current?.fitCity();
		} else if (event.key === "Escape") {
			if (fullscreen && !document.fullscreenElement) {
				// The API was refused: escape the expanded box, not the selection.
				mapFrameOf(frame.current)?.classList.remove("is-hue-tools-fullscreen");
				setFullscreen(false);
				return;
			}
			if (choices) {
				setOverlap(null);
				return;
			}
			if (hover) {
				setHover(null);
				return;
			}
			onSelectRef.current(null);
		}
	};

	const notice = hueMapNotice({ status, basemap, basemapStatus, fellBack });
	// A cross-engine switch replaces the canvas before its tiles arrive.
	const switching = basemapSwitchPending({
		basemap,
		activeBasemap,
		basemapStatus,
	});
	const canvasHidden = notice.canvas !== null && !switching;
	const fallbackText = notice.canvas === null ? null : text[notice.canvas];
	const basemapText = {
		loading: basemap === "vietmap" ? text.vietmapLoading : text.basemapLoading,
		failed: text.basemapFailed,
		fallback:
			fallbackFrom === "vietmap"
				? basemap === "wemap"
					? text.vietmapFallbackWemap
					: text.vietmapFallbackLocal
				: text.basemapFallback,
	} as const;
	const fallbackReason =
		status === "unsupported" || status === "error" ? status : null;
	/** The mode strip needs a live SDK map; the switch and the retry stay below. */
	const showModes = status === "ready";

	return (
		<div
			ref={frame}
			onKeyDown={onKeyDown}
			role="group"
			aria-label={text.mapLabel}
			data-map-engine={engine}
			data-map-basemap={basemap}
			data-map-provider={googleActive ? "google" : basemap}
			data-pinned-point={selectedPoint ? "true" : undefined}
			data-unpin-ready={onUnpinPoint ? "true" : undefined}
			style={{
				position: "relative",
				display: "flex",
				flexDirection: "column",
				inlineSize: "100%",
				blockSize: "100%",
				minBlockSize: "18rem",
			}}
		>
			<div className="hue-tools">
				<button
					type="button"
					className="hue-tools-zoom"
					aria-label={text.zoomIn}
					onClick={() => renderer.current?.zoomBy(1)}
				>
					+
				</button>
				<button
					type="button"
					className="hue-tools-zoom"
					aria-label={text.zoomOut}
					onClick={() => renderer.current?.zoomBy(-1)}
				>
					−
				</button>
				<button
					type="button"
					aria-label={text.reset}
					title={text.reset}
					onClick={() => {
						onSelect(null);
						renderer.current?.fitCity();
					}}
				>
					<span className="hue-tool-caption">{text.reset}</span>
					<svg
						className="hue-tool-icon"
						aria-hidden="true"
						width="20"
						height="20"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						strokeWidth="1.8"
					>
						<circle cx="12" cy="12" r="7" />
						<path d="M12 1v6m0 10v6M1 12h6m10 0h6" />
					</svg>
				</button>
				<button
					type="button"
					aria-pressed={labels}
					aria-label={
						activeBasemap === "vietmap"
							? sharedCopy.labels.toggleAria
							: text.labelsToggle
					}
					title={
						activeBasemap === "vietmap"
							? sharedCopy.labels.overlayNote
							: undefined
					}
					onClick={toggleLabels}
				>
					<svg
						className="hue-tool-icon"
						aria-hidden="true"
						width="20"
						height="20"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						strokeWidth="1.8"
					>
						<path d="M4 9V5h16v4M12 5v14m-4 0h8" />
						{!labels && <path d="M3 3l18 18" />}
					</svg>
					<span className="hue-tool-caption">
						{activeBasemap === "vietmap"
							? labels
								? sharedCopy.labels.on
								: sharedCopy.labels.off
							: labels
								? text.labelsOn
								: text.labelsOff}
					</span>
				</button>
				{hideBasemapControls ? null : unifiedBasemapMenu ? (
					<UnifiedBasemapMenu
						online={onlineBasemap}
						vietmapAvailable={vietmapAvailable}
						localAvailable
						basemap={basemap}
						activeSource={basemapStatus === "loading" ? basemap : activeBasemap}
						loading={status === "loading" || basemapStatus === "loading"}
						fallbackReason={fellBack ? basemapText.fallback : null}
						onChange={selectBasemapSource}
						onRetry={
							fellBack
								? fallbackFrom === "vietmap"
									? retryVietmap
									: retryWemap
								: undefined
						}
						vietmapPurpose={vietmapPurpose}
						onVietmapPurposeChange={onVietmapPurposeChange}
						onResetDefaults={onResetDisplayDefaults}
						customInOriginal={displayPolicy?.customInOriginal}
						temporaryLightOverride={displayPolicy?.temporaryLightOverride}
						disabled={
							status === "loading" ||
							status === "unsupported" ||
							status === "error" ||
							googleOn
						}
						mapError={status === "unsupported" || status === "error"}
					/>
				) : (
					<>
						<button
							type="button"
							aria-pressed={basemap === "wemap" && basemapStatus !== "failed"}
							aria-label={text.basemapToggle}
							title={!onlineBasemap ? text.wemapUnavailable : undefined}
							disabled={
								status === "loading" ||
								googleOn ||
								(!onlineBasemap && basemap !== "wemap")
							}
							onClick={() => {
								if (basemap === "wemap") {
									basemapSeqRef.current += 1;
									setFellBack(false);
									setFallbackFrom(null);
									setBasemapStatus("idle");
									setBasemap("local");
									return;
								}
								retryWemap();
							}}
						>
							{hybrid
								? engine === "maplibre"
									? text.switchToWemap
									: text.switchToLocal
								: basemap === "wemap" && basemapStatus !== "failed"
									? text.basemapWemap
									: text.basemapLocal}
						</button>
						{vietmapAvailable && hybrid ? (
							<button
								type="button"
								aria-pressed={
									basemap === "vietmap" && basemapStatus !== "failed"
								}
								aria-label={text.vietmapToggle}
								disabled={status === "loading" || googleOn}
								onClick={() => {
									if (basemap === "vietmap") {
										basemapSeqRef.current += 1;
										setFellBack(false);
										setFallbackFrom(null);
										if (onlineBasemap) {
											retryWemap();
										} else {
											setBasemapStatus("idle");
											setBasemap("local");
										}
										return;
									}
									retryVietmap();
								}}
							>
								{text.switchToVietmap}
							</button>
						) : null}
					</>
				)}
				{/* Spec §2.3: the browser's own fullscreen, in the corner cluster. */}
				<button
					type="button"
					aria-pressed={fullscreen}
					aria-label={fullscreen ? text.exitFullscreen : text.fullscreen}
					title={fullscreen ? text.exitFullscreen : text.fullscreen}
					onClick={() => void toggleFullscreen()}
				>
					<span aria-hidden="true">⛶</span>
				</button>
			</div>
			<div style={{ position: "relative", flex: 1, minBlockSize: "14rem" }}>
				{/* The opt-in Google canvas, under the data canvas and only while on. */}
				{googleKey && googleOn ? (
					<HueGoogleBasemap
						apiKey={googleKey}
						mapType={googleType}
						camera={camera.current}
						onReady={(handle) => {
							googleFollow.current = handle?.follow ?? null;
							if (handle && camera.current) handle.follow(camera.current);
							setGoogleStatus(handle ? "ready" : "idle");
						}}
						onError={() => {
							googleFollow.current = null;
							setGoogleStatus("failed");
						}}
					/>
				) : null}
				<div
					ref={surface}
					aria-hidden={canvasHidden}
					style={{
						position: "absolute",
						inset: 0,
						background: googleActive ? "transparent" : "var(--lane-paper)",
						opacity: canvasHidden ? 0 : 1,
					}}
				/>
				{children}
				{googleKey && showModes && mapMode !== "3d" ? (
					<HueMapProviders
						enabled={googleOn}
						mapType={googleType}
						status={googleStatus}
						onEnabledChange={changeGoogle}
						onMapTypeChange={setGoogleType}
					/>
				) : null}
				{showModes && !googleOn ? (
					<HueMapModes
						footerCredit
						mode={effectiveMode}
						basemap={activeBasemap}
						temporaryLightOverride={displayPolicy?.temporaryLightOverride}
						onModeChange={changeMapMode}
						local={activeBasemap === "local" || basemapStatus !== "idle"}
						localBuildings={engine === "maplibre"}
						basemapStatus={
							// Only 3D has something to explain when the vector is missing, so
							// the strip stays compact in the other modes.
							effectiveMode === "3d" && basemapStatus !== "idle"
								? basemapStatus
								: undefined
						}
					/>
				) : null}
				<HueBasemapAttribution
					provider={fallbackReason ? "local" : activeBasemap}
					locale={locale}
					googleActive={googleActive}
					extraCredits={
						effectiveMode === "3d" && engine === "maplibre" && !heritageTheme
							? [
									...(extraCredits ?? []),
									{
										label: "Mapzen · USGS · NOAA",
										href: "https://github.com/tilezen/joerd/blob/master/docs/attribution.md",
									},
								]
							: extraCredits
					}
				/>
			</div>
			{facts && status === "ready" ? (
				<div
					aria-hidden="true"
					className="hue-map-hover"
					data-map-hover={facts.code || undefined}
				>
					<strong style={{ display: "block" }}>
						{facts.name || facts.code || text.noPoints}
					</strong>
					<div>
						{text.population}:{" "}
						{facts.population === null
							? "—"
							: `${format(facts.population)} ${text.people}`}
					</div>
					<div>
						{text.area}:{" "}
						{facts.areaKm2 === null
							? "—"
							: `${format(facts.areaKm2)} ${text.km2}`}
					</div>
					<div>
						{text.density}:{" "}
						{facts.density === null
							? "—"
							: `${format(facts.density)} ${text.densityUnit}`}
					</div>
					<div>
						{text.pois}:{" "}
						{facts.poiCounts.hasLayer
							? facts.poiCounts.total > 0
								? locale === "vi"
									? `${format(facts.poiCounts.named)} POI có tên / ${format(facts.poiCounts.total)} tổng`
									: `${format(facts.poiCounts.named)} named POIs / ${format(facts.poiCounts.total)} total`
								: format(0)
							: "—"}{" "}
						· {text.companies}:{" "}
						{data.companies
							? facts.companies
								? format(facts.companies)
								: text.noPoints
							: "—"}
					</div>
				</div>
			) : null}
			{choices && status === "ready" ? (
				<div
					ref={overlapRef}
					role="group"
					className="hue-overlap-picker"
					aria-label={text.overlapTitle}
					data-map-overlap={choices.length}
					style={{
						position: "absolute",
						insetBlockStart: "3rem",
						insetInlineStart: "0.5rem",
						maxInlineSize: "min(22rem, 92%, 78vw)",
						overflowWrap: "anywhere",
						padding: "0.5rem",
						borderRadius: "0.5rem",
						background: "var(--lane-card)",
						color: "var(--lane-ink)",
						fontSize: "0.8rem",
						boxShadow: "0 2px 10px rgb(20 45 67 / 22%)",
					}}
				>
					<div style={{ display: "flex", gap: "0.5rem", alignItems: "start" }}>
						<p style={{ margin: 0, flex: 1 }}>{text.overlapHint}</p>
						<button
							type="button"
							aria-label={text.overlapClose}
							onClick={() => setOverlap(null)}
						>
							×
						</button>
					</div>
					<ul
						className="hue-overlap-picker-list"
						style={{
							listStyle: "none",
							margin: "0.25rem 0 0",
							padding: 0,
							display: "grid",
							gap: "0.25rem",
							maxBlockSize: "min(35vh, 17rem)",
							overflowY: "auto",
						}}
					>
						{choices.map((choice) => {
							const props = choice.feature?.properties ?? {};
							const kind = props.kind
								? kindLabel(String(props.kind), locale)
								: "";
							const meta = [
								choice.dataset === "companies"
									? props.sample === false
										? locale === "vi"
											? "Công ty · cần duyệt"
											: "Company · needs review"
										: props.siteType
											? siteTypeLabel(props.siteType, locale)
											: text.companyDataset
									: text.pointDataset,
								kind,
								props.address,
								props.ward
									? (names.get(String(props.ward)) ?? String(props.ward))
									: "",
								choice.id,
							]
								.filter(Boolean)
								.join(" · ");
							return (
								<li key={`${choice.dataset}:${choice.id}`}>
									<button
										type="button"
										disabled={!choice.feature}
										onClick={() =>
											choice.feature
												? choose({
														dataset: choice.dataset,
														feature: choice.feature,
													})
												: undefined
										}
										style={{ inlineSize: "100%", textAlign: "start" }}
									>
										<span style={{ display: "block", fontWeight: 600 }}>
											{props.name || text.unnamedPoint}
										</span>
										<span
											style={{
												display: "block",
												fontSize: "0.72rem",
												color: "var(--lane-ink-2)",
											}}
										>
											{meta}
										</span>
									</button>
								</li>
							);
						})}
					</ul>
				</div>
			) : null}
			{status === "loading" ? (
				<p
					className="hue-map-status"
					role="status"
					aria-live="polite"
					data-map-status={status}
				>
					{switching ? basemapText.loading : fallbackText}
				</p>
			) : null}
			{fallbackReason ? (
				<HueMapFallback
					data={data}
					rawPois={rawPois}
					totalPois={totalPois}
					locale={locale}
					reason={fallbackReason}
					retry={retryMap}
					study={study}
					fallbackHref={fallbackHref}
					fallbackLabel={fallbackLabel}
				/>
			) : null}
			{notice.basemap !== null && (
				<p
					className="hue-map-basemap-status"
					role="status"
					aria-live="polite"
					data-basemap-status={notice.basemap}
				>
					<span>{basemapText[notice.basemap]}</span>
					{notice.basemap === "fallback" ? (
						<button
							type="button"
							className="hue-retry"
							onClick={fallbackFrom === "vietmap" ? retryVietmap : retryWemap}
						>
							{fallbackFrom === "vietmap" ? text.retryVietmap : text.retryWemap}
						</button>
					) : notice.basemap === "failed" ? (
						<button
							type="button"
							className="hue-retry"
							onClick={() =>
								void applyBasemap(
									basemap === "vietmap" ? "vietmap" : "wemap",
									effectiveMode,
								)
							}
						>
							{text.retry}
						</button>
					) : null}
				</p>
			)}
			{pmtilesStatus === "fallback" ? (
				<p
					role="status"
					data-pmtiles-status="fallback"
					style={{
						margin: 0,
						padding: "0.2rem 0.5rem",
						fontSize: "0.75rem",
						color: "var(--lane-ink-2)",
					}}
				>
					{locale === "vi"
						? "Lớp công trình PMTiles không phản hồi — đang dùng 6.037 công trình OSM nội bộ."
						: "PMTiles buildings unavailable — using local 6,037 OSM building footprints."}
				</p>
			) : null}
		</div>
	);
}
