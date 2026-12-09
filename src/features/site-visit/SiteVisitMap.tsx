"use client";

import "wemap-gl-js/dist/wemap-gl.css";
import type { FeatureCollection, LineString, Point } from "geojson";
import type React from "react";
import { useEffect, useRef, useState } from "react";
import type wemap from "wemap-gl-js";
import type { StyleSpecification } from "wemap-gl-js";
import { useI18n } from "../../lib/i18n/provider";
import type { LogisticsOverview } from "../map/logistics-overview";
import { driveColors, type DriveContours } from "./drive-time";
import type { RouteAssessment } from "./route-assessment";
import type { SiteContextProperties } from "./site-context";
import {
	createPinnedCandidate,
	type SiteVisitCandidate,
} from "./site-visit-state";

type WemapMap = InstanceType<typeof wemap.Map>;
type WemapMarker = InstanceType<typeof wemap.Marker>;
const wemapStyle = "/api/site-visit/wemap/style.json";
const driveSource = "site-drive-time";
const emptyDriveContours: DriveContours = {
	type: "FeatureCollection",
	features: [],
};

let wemapSdkPromise: Promise<typeof import("wemap-gl-js")> | null = null;
function loadWemapSdk() {
	wemapSdkPromise ??= import("wemap-gl-js");
	return wemapSdkPromise;
}

function waitMs(ms: number, signal: AbortSignal): Promise<void> {
	return new Promise((resolve) => {
		if (signal.aborted) {
			resolve();
			return;
		}
		const onAbort = () => {
			clearTimeout(timer);
			resolve();
		};
		const timer = setTimeout(() => {
			signal.removeEventListener("abort", onAbort);
			resolve();
		}, ms);
		signal.addEventListener("abort", onAbort, { once: true });
	});
}

function fallbackStyle(): StyleSpecification {
	return {
		version: 8,
		sources: {
			osm: {
				type: "raster",
				tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
				tileSize: 256,
				maxzoom: 19,
				attribution:
					'<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>',
			},
		},
		layers: [{ id: "osm", type: "raster", source: "osm" }],
	};
}

async function fetchWemapStyleOnce(
	signal: AbortSignal,
): Promise<StyleSpecification> {
	const options = {
		signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
	};
	const response = await fetch(wemapStyle, options);
	if (!response.ok) throw new Error("WeMap style is unavailable");
	const style = (await response.json()) as StyleSpecification;
	if (
		style.version !== 8 ||
		!style.sources ||
		!Array.isArray(style.layers) ||
		!style.layers.length
	)
		throw new Error("Invalid WeMap style");
	// The WeMap SDK parses sprite and glyph URLs before making a request.
	if (typeof style.sprite === "string" && style.sprite.startsWith("/"))
		style.sprite = `${window.location.origin}${style.sprite}`;
	if (style.glyphs?.startsWith("/"))
		style.glyphs = `${window.location.origin}${style.glyphs}`;
	await Promise.all(
		Object.entries(style.sources).map(async ([id, source]) => {
			if (
				source.type !== "vector" ||
				!source.url?.startsWith("/api/site-visit/wemap/data/")
			)
				return;
			const metadata = await fetch(source.url, options);
			if (!metadata.ok) throw new Error("WeMap tile metadata is unavailable");
			const { tiles, bounds, minzoom, maxzoom } = await metadata.json();
			if (!Array.isArray(tiles) || !tiles.length)
				throw new Error("Invalid WeMap tile metadata");
			style.sources[id] = {
				type: "vector",
				bounds,
				minzoom,
				maxzoom,
				tiles: tiles.map((path: string) => `${window.location.origin}${path}`),
			};
		}),
	);
	return style;
}

async function loadWemapStyle(
	signal: AbortSignal,
): Promise<StyleSpecification | null> {
	try {
		return await fetchWemapStyleOnce(signal);
	} catch {
		if (signal.aborted) return null;
		await waitMs(350, signal);
		if (signal.aborted) return null;
		try {
			return await fetchWemapStyleOnce(signal);
		} catch {
			return null;
		}
	}
}

function fitLineCoordinates(
	map: WemapMap,
	coordinates: Array<[number, number] | number[]>,
	padding: number,
	maxZoom: number,
	duration: number,
) {
	let west = Infinity;
	let east = -Infinity;
	let south = Infinity;
	let north = -Infinity;
	for (const coord of coordinates) {
		const longitude = coord[0];
		const latitude = coord[1];
		if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) continue;
		west = Math.min(west, longitude);
		east = Math.max(east, longitude);
		south = Math.min(south, latitude);
		north = Math.max(north, latitude);
	}
	if (west < east && south < north) {
		map.fitBounds(
			[
				[west, south],
				[east, north],
			],
			{ padding, maxZoom, duration },
		);
	}
}

export type SiteVisitMapProps = {
	wemapEnabled: boolean;
	candidate: SiteVisitCandidate | null;
	context: FeatureCollection<Point, SiteContextProperties>;
	driveContours: DriveContours | null;
	route: RouteAssessment | null;
	network: LogisticsOverview | null;
	selectedDestinationCode: string | null;
	onCandidateChange: (candidate: SiteVisitCandidate) => void;
	onDestinationSelect: (destinationCode: string) => void;
	onContextSelect: (properties: SiteContextProperties) => void;
};

export function SiteVisitMap(props: SiteVisitMapProps) {
	const [retryKey, setRetryKey] = useState(0);
	return (
		<SiteVisitMapInner
			key={retryKey}
			{...props}
			onRetry={() => setRetryKey((current) => current + 1)}
		/>
	);
}

function SiteVisitMapInner({
	wemapEnabled,
	candidate,
	context,
	driveContours,
	route,
	network,
	selectedDestinationCode,
	onCandidateChange,
	onDestinationSelect,
	onContextSelect,
	onRetry,
}: SiteVisitMapProps & { onRetry: () => void }) {
	const { t } = useI18n();
	const [status, setStatus] = useState<"loading" | "ready" | "unavailable">(
		"loading",
	);
	const [provider, setProvider] = useState<"wemap" | "openstreetmap">(
		"openstreetmap",
	);
	const container = useRef<HTMLDivElement>(null);
	const mapRef = useRef<WemapMap>(null);
	const candidateMarker = useRef<WemapMarker>(null);
	const networkMarkers = useRef<WemapMarker[]>([]);
	const networkRenderVersion = useRef(0);
	const suppressNextFlyToRef = useRef(false);
	const contextRef = useRef(context);
	const driveContoursRef = useRef(driveContours);
	const candidateRef = useRef(candidate);
	const routeRef = useRef(route);
	const networkRef = useRef(network);
	const selectedDestinationRef = useRef(selectedDestinationCode);
	const onCandidateChangeRef = useRef(onCandidateChange);
	const onDestinationSelectRef = useRef(onDestinationSelect);
	const onContextSelectRef = useRef(onContextSelect);
	contextRef.current = context;
	driveContoursRef.current = driveContours;
	candidateRef.current = candidate;
	routeRef.current = route;
	networkRef.current = network;
	selectedDestinationRef.current = selectedDestinationCode;
	onCandidateChangeRef.current = onCandidateChange;
	onDestinationSelectRef.current = onDestinationSelect;
	onContextSelectRef.current = onContextSelect;

	useEffect(() => {
		const request = new AbortController();
		let loadTimer: ReturnType<typeof setTimeout> | undefined;
		let resizeObserver: ResizeObserver | undefined;
		let resizeRaf = 0;
		setStatus("loading");
		const styleRequest = wemapEnabled
			? loadWemapStyle(request.signal)
			: Promise.resolve(null);
		void Promise.all([loadWemapSdk(), styleRequest])
			.then(([{ default: wemap }, style]) => {
				if (request.signal.aborted || !container.current) return;
				let usingWemap = Boolean(style);
				setProvider(usingWemap ? "wemap" : "openstreetmap");
				const initialSite = candidateRef.current;
				const map = new wemap.Map({
					container: container.current,
					style: style ?? fallbackStyle(),
					center: initialSite
						? [initialSite.longitude, initialSite.latitude]
						: [105.8542, 21.0285],
					zoom: initialSite ? 11 : 6,
				});
				mapRef.current = map;
				map.addControl(
					new wemap.NavigationControl({ showCompass: false }),
					"top-right",
				);

				if (typeof ResizeObserver !== "undefined" && container.current) {
					resizeObserver = new ResizeObserver(() => {
						if (resizeRaf) cancelAnimationFrame(resizeRaf);
						resizeRaf = requestAnimationFrame(() => {
							resizeRaf = 0;
							if (!request.signal.aborted && mapRef.current === map) {
								map.resize();
							}
						});
					});
					resizeObserver.observe(container.current);
				}

				const interactiveLayers = () =>
					["site-visit-context", "site-visit-network-routes"].filter((id) =>
						map.getLayer(id),
					);

				map.on("mousemove", (event) => {
					const layers = interactiveLayers();
					const features = layers.length
						? map.queryRenderedFeatures(event.point, { layers })
						: [];
					map.getCanvas().style.cursor = features.length > 0 ? "pointer" : "";
				});

				map.on("click", (event) => {
					const layers = interactiveLayers();
					const features = layers.length
						? map.queryRenderedFeatures(event.point, { layers })
						: [];
					const contextFeature = features.find(
						(feature) => feature.layer?.id === "site-visit-context",
					);
					if (contextFeature?.properties) {
						onContextSelectRef.current(
							contextFeature.properties as SiteContextProperties,
						);
						return;
					}
					const routeFeature = features.find(
						(feature) => feature.layer?.id === "site-visit-network-routes",
					);
					const destinationCode = routeFeature?.properties?.destinationCode;
					if (typeof destinationCode === "string") {
						onDestinationSelectRef.current(destinationCode);
						return;
					}
					if (features.length > 0) return;
					suppressNextFlyToRef.current = true;
					onCandidateChangeRef.current(
						createPinnedCandidate(event.lngLat.lng, event.lngLat.lat),
					);
				});

				map.on("error", () => {
					// Ignore transient single-tile fetch errors so map pan/zoom stays smooth.
				});

				const onTimeout = () => {
					if (!usingWemap) {
						setStatus("unavailable");
						return;
					}
					usingWemap = false;
					setProvider("openstreetmap");
					map.setStyle(fallbackStyle(), {
						diff: false,
						localFontFamily: null,
						localIdeographFontFamily: "sans-serif",
					});
					loadTimer = setTimeout(onTimeout, 15_000);
				};
				loadTimer = setTimeout(onTimeout, 15_000);

				map.on("style.load", () => {
					clearTimeout(loadTimer);
					addDriveTimeLayers(
						map,
						driveContoursRef.current ?? emptyDriveContours,
					);
					if (!map.getSource("site-visit-context")) {
						map.addSource("site-visit-context", {
							type: "geojson",
							data: contextRef.current,
						});
					}
					if (!map.getLayer("site-visit-context")) {
						map.addLayer({
							id: "site-visit-context",
							type: "circle",
							source: "site-visit-context",
							paint: {
								"circle-radius": 6,
								"circle-color": [
									"match",
									["get", "kind"],
									"airport",
									"#26406B",
									"seaport",
									"#3E7C67",
									"industrial_park",
									"#B5432F",
									"icd",
									"#E0AE3A",
									"#1C1C1A",
								],
								"circle-stroke-width": 2,
								"circle-stroke-color": "#FAFAF7",
							},
						});
					}
					if (routeRef.current) {
						addRoute(map, routeRef.current.geometry);
					}
					if (networkRef.current) {
						addNetwork(
							map,
							networkRef.current,
							networkMarkers,
							networkRenderVersion,
							mapRef,
							selectedDestinationRef.current,
						);
					}
					setStatus("ready");
				});
			})
			.catch(() => {
				if (!request.signal.aborted) setStatus("unavailable");
			});
		return () => {
			request.abort();
			clearTimeout(loadTimer);
			if (resizeRaf) cancelAnimationFrame(resizeRaf);
			resizeObserver?.disconnect();
			networkRenderVersion.current += 1;
			for (const marker of networkMarkers.current) marker.remove();
			networkMarkers.current = [];
			candidateMarker.current?.remove();
			mapRef.current?.remove();
			mapRef.current = null;
		};
	}, [wemapEnabled]);

	useEffect(() => {
		const map = mapRef.current;
		const source = map?.getSource("site-visit-context");
		if (source && "setData" in source) source.setData(context);
	}, [context]);

	useEffect(() => {
		if (status !== "ready") return;
		let cancelled = false;
		const shouldSkipFly = suppressNextFlyToRef.current;
		suppressNextFlyToRef.current = false;
		void loadWemapSdk().then(({ default: wemap }) => {
			const map = mapRef.current;
			if (cancelled || !map) return;
			candidateMarker.current?.remove();
			if (!candidate) return;
			candidateMarker.current = new wemap.Marker({
				color: "#B5432F",
				draggable: true,
				className: "site-visit-candidate-marker",
			})
				.setLngLat([candidate.longitude, candidate.latitude])
				.addTo(map);
			candidateMarker.current.on("dragend", () => {
				const position = candidateMarker.current?.getLngLat();
				if (!position) return;
				suppressNextFlyToRef.current = true;
				onCandidateChangeRef.current({
					label: candidateRef.current?.label ?? "Pinned location",
					longitude: position.lng,
					latitude: position.lat,
				});
			});
			if (!shouldSkipFly && !driveContoursRef.current)
				map.flyTo({
					center: [candidate.longitude, candidate.latitude],
					zoom: Math.max(map.getZoom(), 11),
					duration: 650,
					essential: true,
				});
		});
		return () => {
			cancelled = true;
		};
	}, [candidate, status]);

	useEffect(() => {
		const map = mapRef.current;
		if (!map || status !== "ready") return;
		const source = map.getSource(driveSource);
		if (!source || !("setData" in source)) return;
		source.setData(driveContours ?? emptyDriveContours);
		if (!driveContours) return;
		const outer = driveContours.features.find(
			({ properties }) => properties.minutes === 30,
		);
		if (!outer) return;
		const rings =
			outer.geometry.type === "Polygon"
				? outer.geometry.coordinates
				: outer.geometry.coordinates.flat();
		fitLineCoordinates(map, rings.flat(), 42, 13, 500);
	}, [driveContours, status]);

	useEffect(() => {
		const map = mapRef.current;
		if (!map || status !== "ready") return;
		if (route) {
			addRoute(map, route.geometry);
			if (!networkRef.current) {
				fitLineCoordinates(map, route.geometry.coordinates, 64, 14, 550);
			}
		} else {
			const source = map.getSource("site-visit-route");
			if (source && "setData" in source)
				source.setData({ type: "FeatureCollection", features: [] });
		}
	}, [route, status]);

	useEffect(() => {
		const map = mapRef.current;
		if (!map || status !== "ready") return;
		if (network) {
			addNetwork(
				map,
				network,
				networkMarkers,
				networkRenderVersion,
				mapRef,
				selectedDestinationCode,
			);
			return;
		}
		networkRenderVersion.current += 1;
		for (const marker of networkMarkers.current) marker.remove();
		networkMarkers.current = [];
		const source = map.getSource("site-visit-network-routes");
		if (source && "setData" in source)
			source.setData({ type: "FeatureCollection", features: [] });
	}, [network, selectedDestinationCode, status]);

	const canRetryWemap =
		wemapEnabled &&
		(status === "unavailable" ||
			(status === "ready" && provider === "openstreetmap"));

	return (
		<>
			<div
				ref={container}
				className="site-visit-map"
				role="img"
				aria-label="Site visit map"
				data-map-status={status}
				data-map-provider={provider}
				data-selected-destination={selectedDestinationCode ?? undefined}
				data-drive-contours={driveContours?.features.length ?? 0}
			/>
			{(status !== "ready" || provider === "openstreetmap") && (
				<div className="site-visit-map-status" role="status">
					<span>
						{t(
							status === "loading"
								? "siteVisit.mapLoading"
								: status === "unavailable"
									? "siteVisit.mapUnavailable"
									: "siteVisit.mapFallback",
						)}
					</span>
					{canRetryWemap && (
						<button
							type="button"
							className="btn site-visit-map-retry"
							onClick={onRetry}
						>
							{t("siteVisit.mapRetry")}
						</button>
					)}
				</div>
			)}
			{status === "ready" && (
				<p className="site-visit-map-hint">
					Click the map to place a survey point. Drag the pin to adjust it.
				</p>
			)}
		</>
	);
}

function addDriveTimeLayers(map: WemapMap, data: DriveContours) {
	if (!map.getSource(driveSource)) {
		map.addSource(driveSource, { type: "geojson", data });
	}
	for (const minutes of [30, 20, 10] as const) {
		const color = driveColors[minutes];
		const fillId = `${driveSource}-fill-${minutes}`;
		const lineId = `${driveSource}-line-${minutes}`;
		if (!map.getLayer(fillId)) {
			map.addLayer({
				id: fillId,
				type: "fill",
				source: driveSource,
				filter: ["==", ["get", "minutes"], minutes],
				paint: { "fill-color": color, "fill-opacity": 0.16 },
			});
		}
		if (!map.getLayer(lineId)) {
			map.addLayer({
				id: lineId,
				type: "line",
				source: driveSource,
				filter: ["==", ["get", "minutes"], minutes],
				paint: { "line-color": color, "line-width": 2 },
			});
		}
	}
}

function addRoute(map: WemapMap, geometry: LineString) {
	const data: FeatureCollection<LineString> = {
		type: "FeatureCollection",
		features: [{ type: "Feature", properties: {}, geometry }],
	};
	const existing = map.getSource("site-visit-route");
	if (existing && "setData" in existing) {
		existing.setData(data);
		return;
	}
	map.addSource("site-visit-route", { type: "geojson", data });
	if (!map.getLayer("site-visit-route")) {
		map.addLayer({
			id: "site-visit-route",
			type: "line",
			source: "site-visit-route",
			paint: {
				"line-color": "#26406B",
				"line-width": 5,
				"line-opacity": 0.9,
			},
		});
	}
}

function addNetwork(
	map: WemapMap,
	network: LogisticsOverview,
	networkMarkers: React.MutableRefObject<WemapMarker[]>,
	networkRenderVersion: React.MutableRefObject<number>,
	mapRef: React.MutableRefObject<WemapMap | null>,
	selectedDestinationCode: string | null,
) {
	const renderVersion = ++networkRenderVersion.current;
	void loadWemapSdk().then(({ default: wemap }) => {
		if (
			renderVersion !== networkRenderVersion.current ||
			map !== mapRef.current
		)
			return;
		for (const marker of networkMarkers.current) marker.remove();
		networkMarkers.current = network.markers.features.map((feature) => {
			const [longitude, latitude] = feature.geometry.coordinates;
			const marker = new wemap.Marker({
				color: feature.properties.role === "origin" ? "#B5432F" : "#3E7C67",
			})
				.setLngLat([longitude, latitude])
				.addTo(map);
			return marker;
		});
	});
	const sourceId = "site-visit-network-routes";
	const layerId = "site-visit-network-routes";
	const source = map.getSource(sourceId);
	const data: FeatureCollection<
		LineString,
		{
			destinationCode: string;
			status: "live" | "baseline";
			selected: boolean;
		}
	> = {
		type: "FeatureCollection",
		features: network.routeFeatures.features.map((feature) => ({
			...feature,
			properties: {
				...feature.properties,
				selected:
					feature.properties.destinationCode === selectedDestinationCode,
			},
		})),
	};
	if (source && "setData" in source) {
		source.setData(data);
	} else {
		map.addSource(sourceId, { type: "geojson", data });
		if (!map.getLayer(layerId)) {
			map.addLayer({
				id: layerId,
				type: "line",
				source: sourceId,
				paint: {
					"line-color": [
						"case",
						["boolean", ["get", "selected"], false],
						"#B5432F",
						["match", ["get", "status"], "baseline", "#E0AE3A", "#26406B"],
					],
					"line-width": ["case", ["boolean", ["get", "selected"], false], 6, 3],
					"line-opacity": 0.7,
				},
			});
		}
	}
	const selectedFeature = data.features.find(
		(feature) => feature.properties.destinationCode === selectedDestinationCode,
	);
	if (selectedFeature) {
		fitLineCoordinates(map, selectedFeature.geometry.coordinates, 72, 12, 500);
	}
}
