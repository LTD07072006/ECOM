"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { FeatureCollection, LineString, Point } from "geojson";
import type {
	GeoJSONSource,
	MapLayerMouseEvent,
	Map as MapLibreMap,
	Marker as MapLibreMarker,
	StyleSpecification,
} from "maplibre-gl";
import type React from "react";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "../../lib/i18n/provider";
import type { ProvinceMapData } from "../geography/types";
import { disposeMap } from "../map/dispose-map";
import type { LogisticsOverview } from "../map/logistics-overview";
import { MapAttribution } from "../map/MapAttribution";
import type { MapBasemapProvider } from "../map/map-attribution";
import {
	loadBasemap,
	manageBasemap,
	osmAttribution,
} from "../map/wemap-basemap";
import { type DriveContours, driveColors } from "./drive-time";
import type { RouteAssessment } from "./route-assessment";
import type { SiteContextProperties } from "./site-context";
import {
	createPinnedCandidate,
	defaultPinnedLabel,
	isDefaultPinnedLabel,
	type SiteVisitCandidate,
} from "./site-visit-state";

const driveSource = "site-drive-time";
const contextSource = "site-visit-context";
const networkSource = "site-visit-network-routes";
const emptyDriveContours: DriveContours = {
	type: "FeatureCollection",
	features: [],
};
// Same renderer as the public province map, so one SDK chunk serves both paths.
const maplibrePromise =
	typeof window !== "undefined" ? import("maplibre-gl") : null;

function fallbackStyle(): StyleSpecification {
	return {
		version: 8,
		sources: {
			osm: {
				type: "raster",
				tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
				tileSize: 256,
				maxzoom: 19,
				attribution: osmAttribution,
			},
		},
		layers: [{ id: "osm", type: "raster", source: "osm" }],
	};
}

export function SiteVisitMap({
	candidate,
	context,
	driveContours,
	route,
	network,
	selectedDestinationCode,
	onCandidateChange,
	onDestinationSelect,
	onContextSelect,
}: {
	candidate: SiteVisitCandidate | null;
	context: FeatureCollection<Point, SiteContextProperties>;
	driveContours: DriveContours | null;
	route: RouteAssessment | null;
	network: LogisticsOverview | null;
	selectedDestinationCode: string | null;
	onCandidateChange: (candidate: SiteVisitCandidate) => void;
	onDestinationSelect: (destinationCode: string) => void;
	onContextSelect: (properties: SiteContextProperties) => void;
}) {
	const { t, locale } = useI18n();
	const [status, setStatus] = useState<"loading" | "ready" | "unavailable">(
		"loading",
	);
	const retryStreets = useRef<(() => void) | null>(null);
	const [localSource, setLocalSource] = useState<{
		label: string;
		href: string | null;
	} | null>(null);
	const [provider, setProvider] = useState<MapBasemapProvider>("openstreetmap");
	const container = useRef<HTMLDivElement>(null);
	const mapRef = useRef<MapLibreMap>(null);
	const candidateMarker = useRef<MapLibreMarker>(null);
	const networkMarkers = useRef<MapLibreMarker[]>([]);
	const networkRenderVersion = useRef(0);
	const contextRef = useRef(context);
	const driveContoursRef = useRef(driveContours);
	const candidateRef = useRef(candidate);
	const localeRef = useRef(locale);
	const onCandidateChangeRef = useRef(onCandidateChange);
	const onDestinationSelectRef = useRef(onDestinationSelect);
	const onContextSelectRef = useRef(onContextSelect);
	contextRef.current = context;
	driveContoursRef.current = driveContours;
	candidateRef.current = candidate;
	localeRef.current = locale;
	onCandidateChangeRef.current = onCandidateChange;
	onDestinationSelectRef.current = onDestinationSelect;
	onContextSelectRef.current = onContextSelect;
	useEffect(() => {
		const request = new AbortController();
		let unavailableTimer: ReturnType<typeof setTimeout> | undefined;
		let initialized = false;
		setStatus("loading");
		const styleRequest = loadBasemap(request.signal, fallbackStyle);
		void Promise.all([maplibrePromise ?? import("maplibre-gl"), styleRequest])
			.then(([{ Map: MapView, NavigationControl, setWorkerUrl }, basemap]) => {
				if (request.signal.aborted || !container.current) return;
				setWorkerUrl(
					new URL(
						"maplibre-gl/dist/maplibre-gl-worker.mjs",
						import.meta.url,
					).toString(),
				);
				setProvider(basemap.provider);
				const initialSite = candidateRef.current;
				const map = new MapView({
					container: container.current,
					style: basemap.style as StyleSpecification,
					center: initialSite
						? [initialSite.longitude, initialSite.latitude]
						: [105.8542, 21.0285],
					zoom: initialSite ? 11 : 6,
					// The bar credit below the canvas names the provider, always visible.
					attributionControl: false,
				});
				mapRef.current = map;
				map.addControl(
					new NavigationControl({ showCompass: false }),
					"top-right",
				);
				// A failed WeMap tile or style keeps the application layers and markers.
				retryStreets.current = manageBasemap(
					map,
					basemap,
					fallbackStyle,
					setProvider,
				);
				unavailableTimer = setTimeout(() => setStatus("unavailable"), 12_000);
				// The constructor applies an object style synchronously, firing style.load
				// before this listener exists, so run once directly as well.
				const initialize = () => {
					if (initialized || request.signal.aborted || mapRef.current !== map)
						return;
					try {
						if (!map.getStyle()) return;
						initialized = true;
						if (!map.getSource(driveSource))
							addDriveTimeLayers(
								map,
								driveContoursRef.current ?? emptyDriveContours,
							);
						if (!map.getSource(contextSource))
							map.addSource(contextSource, {
								type: "geojson",
								data: contextRef.current,
							});
						if (!map.getLayer(contextSource)) {
							map.addLayer({
								id: contextSource,
								type: "circle",
								source: contextSource,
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
							map.on("click", contextSource, (event: MapLayerMouseEvent) => {
								const properties = event.features?.[0]?.properties;
								if (properties)
									onContextSelectRef.current(
										properties as SiteContextProperties,
									);
							});
						}
						clearTimeout(unavailableTimer);
						setStatus("ready");
					} catch {
						// A style swap mid-add retries on the next style.load.
						initialized = false;
					}
				};
				map.on("style.load", initialize);
				map.on("load", initialize);
				initialize();
				map.on("click", (event) => {
					const layers = [contextSource, networkSource].filter((id) =>
						map.getLayer(id),
					);
					const features = layers.length
						? map.queryRenderedFeatures(event.point, { layers })
						: [];
					const routeFeature = features.find(
						(feature) => feature.layer?.id === networkSource,
					);
					const destinationCode = routeFeature?.properties?.destinationCode;
					if (typeof destinationCode === "string") {
						onDestinationSelectRef.current(destinationCode);
						return;
					}
					if (features.length > 0) return;
					onCandidateChangeRef.current(
						createPinnedCandidate(
							event.lngLat.lng,
							event.lngLat.lat,
							localeRef.current,
						),
					);
				});
				map.on("remove", () => clearTimeout(unavailableTimer));
			})
			.catch(() => {
				if (!request.signal.aborted) setStatus("unavailable");
			});
		return () => {
			request.abort();
			clearTimeout(unavailableTimer);
			networkRenderVersion.current += 1;
			for (const marker of networkMarkers.current) marker.remove();
			networkMarkers.current = [];
			candidateMarker.current?.remove();
			disposeMap(mapRef.current);
			mapRef.current = null;
		};
	}, []);
	useEffect(() => {
		const map = mapRef.current;
		if (!map || provider !== "local") return;
		const request = new AbortController();
		const id = "local-provinces";
		let onRender: (() => void) | undefined;
		const draw = async () => {
			const response = await fetch("/api/map/provinces", {
				signal: request.signal,
			}).catch(() => null);
			if (!response?.ok) return;
			const {
				data,
				meta,
			}: {
				data: Omit<ProvinceMapData, "dataset">;
				meta: Pick<ProvinceMapData, "dataset">;
			} = await response.json();
			if (request.signal.aborted || !data.features.length || !meta.dataset)
				return;
			const before = map
				.getStyle()
				.layers.find((layer) => layer.type !== "background")?.id;
			map.addSource(id, { type: "geojson", data });
			map.addLayer(
				{
					id,
					type: "fill",
					source: id,
					paint: { "fill-color": "#f5f2e8", "fill-outline-color": "#547871" },
				},
				before,
			);
			const source = meta.dataset.source;
			const creditWhenLoaded = () => {
				if (request.signal.aborted || !map.isSourceLoaded(id)) return;
				map.off("render", creditWhenLoaded);
				setLocalSource({
					label: source.publisher,
					href: source.url,
				});
			};
			onRender = creditWhenLoaded;
			map.on("render", creditWhenLoaded);
		};
		void draw().catch((error) => {
			if (!request.signal.aborted) console.error(error);
		});
		return () => {
			request.abort();
			setLocalSource(null);
			if (mapRef.current !== map) return;
			if (onRender) map.off("render", onRender);
			if (map.getLayer(id)) map.removeLayer(id);
			if (map.getSource(id)) map.removeSource(id);
		};
	}, [provider]);
	useEffect(() => {
		const source = mapRef.current?.getSource(contextSource) as
			| GeoJSONSource
			| undefined;
		source?.setData(context);
	}, [context]);
	useEffect(() => {
		if (status !== "ready") return;
		let cancelled = false;
		void import("maplibre-gl").then(({ Marker }) => {
			const map = mapRef.current;
			if (cancelled || !map) return;
			candidateMarker.current?.remove();
			if (!candidate) return;
			candidateMarker.current = new Marker({
				color: "#B5432F",
				draggable: true,
				className: "site-visit-candidate-marker",
			})
				.setLngLat([candidate.longitude, candidate.latitude])
				.addTo(map);
			candidateMarker.current.on("dragend", () => {
				const position = candidateMarker.current?.getLngLat();
				if (!position) return;
				const currentLabel = candidateRef.current?.label;
				onCandidateChangeRef.current({
					label:
						!currentLabel || isDefaultPinnedLabel(currentLabel)
							? defaultPinnedLabel(localeRef.current)
							: currentLabel,
					longitude: position.lng,
					latitude: position.lat,
				});
			});
			if (!driveContoursRef.current)
				map.flyTo({
					center: [candidate.longitude, candidate.latitude],
					zoom: 11,
				});
		});
		return () => {
			cancelled = true;
		};
	}, [candidate, status]);
	useEffect(() => {
		const map = mapRef.current;
		if (!map || status !== "ready") return;
		const source = map.getSource(driveSource) as GeoJSONSource | undefined;
		if (!source) return;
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
		let west = Infinity;
		let east = -Infinity;
		let south = Infinity;
		let north = -Infinity;
		for (const ring of rings) {
			for (const [longitude, latitude] of ring) {
				west = Math.min(west, longitude);
				east = Math.max(east, longitude);
				south = Math.min(south, latitude);
				north = Math.max(north, latitude);
			}
		}
		if (west < east && south < north)
			map.fitBounds(
				[
					[west, south],
					[east, north],
				],
				{ padding: 42, maxZoom: 13 },
			);
	}, [driveContours, status]);
	useEffect(() => {
		const map = mapRef.current;
		if (!map || status !== "ready") return;
		if (route) addRoute(map, route.geometry);
		else {
			(map.getSource("site-visit-route") as GeoJSONSource | undefined)?.setData(
				{
					type: "FeatureCollection",
					features: [],
				},
			);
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
		(map.getSource(networkSource) as GeoJSONSource | undefined)?.setData({
			type: "FeatureCollection",
			features: [],
		});
	}, [network, selectedDestinationCode, status]);
	return (
		<>
			<div
				ref={container}
				className="site-visit-map"
				role="region"
				aria-label={t("siteVisit.mapAria")}
				aria-describedby={
					status === "ready" ? "site-visit-pin-hint" : undefined
				}
				data-map-status={status}
				data-map-provider={provider}
				data-selected-destination={selectedDestinationCode ?? undefined}
				data-drive-contours={driveContours?.features.length ?? 0}
			/>
			{status === "loading" && (
				<div className="map-stage-skeleton skeleton" aria-hidden="true" />
			)}
			{/* Basemap state and pin controls sit below the canvas, never over it. */}
			<div className="site-visit-map-bar">
				{status === "ready" && provider === "local" && (
					<p className="site-visit-map-status" role="status">
						{locale === "vi"
							? localSource
								? "Đang dùng ranh giới tỉnh. Không tải được bản đồ đường phố."
								: "Không tải được bản đồ đường phố. Kiểm tra tọa độ trước khi đặt ghim."
							: localSource
								? "Using provincial boundaries. Street map unavailable."
								: "Street map unavailable. Check coordinates before placing a pin."}{" "}
						<button
							type="button"
							className="site-visit-inline-action"
							onClick={() => retryStreets.current?.()}
						>
							{locale === "vi" ? "Thử lại" : "Retry"}
						</button>
					</p>
				)}
				{status !== "ready" || provider === "openstreetmap" ? (
					<p className="site-visit-map-status" role="status">
						{t(
							status === "loading"
								? "siteVisit.mapLoading"
								: status === "unavailable"
									? "siteVisit.mapUnavailable"
									: "siteVisit.mapFallback",
						)}
					</p>
				) : null}
				{status === "ready" && (
					<>
						<p className="site-visit-map-hint" id="site-visit-pin-hint">
							{t("siteVisit.mapHint")}
						</p>
						<button
							type="button"
							className="site-visit-inline-action site-visit-pin-center"
							onClick={() => {
								const center = mapRef.current?.getCenter();
								if (center)
									onCandidateChange(
										createPinnedCandidate(
											center.wrap().lng,
											center.lat,
											locale,
										),
									);
							}}
						>
							{t("siteVisit.pinCenter")}
						</button>
					</>
				)}
				{status === "ready" && (
					<MapAttribution provider={provider} boundarySource={localSource} />
				)}
			</div>
		</>
	);
}

function addDriveTimeLayers(map: MapLibreMap, data: DriveContours) {
	map.addSource(driveSource, { type: "geojson", data });
	for (const minutes of [30, 20, 10] as const) {
		const color = driveColors[minutes];
		map.addLayer({
			id: `${driveSource}-fill-${minutes}`,
			type: "fill",
			source: driveSource,
			filter: ["==", ["get", "minutes"], minutes],
			paint: { "fill-color": color, "fill-opacity": 0.16 },
		});
		map.addLayer({
			id: `${driveSource}-line-${minutes}`,
			type: "line",
			source: driveSource,
			filter: ["==", ["get", "minutes"], minutes],
			paint: { "line-color": color, "line-width": 2 },
		});
	}
}

function addRoute(map: MapLibreMap, geometry: LineString) {
	const data: FeatureCollection<LineString> = {
		type: "FeatureCollection",
		features: [{ type: "Feature", properties: {}, geometry }],
	};
	if (map.getLayer("site-visit-route")) map.removeLayer("site-visit-route");
	if (map.getSource("site-visit-route")) map.removeSource("site-visit-route");
	map.addSource("site-visit-route", { type: "geojson", data });
	map.addLayer({
		id: "site-visit-route",
		type: "line",
		source: "site-visit-route",
		paint: { "line-color": "#26406B", "line-width": 5, "line-opacity": 0.9 },
	});
}

function addNetwork(
	map: MapLibreMap,
	network: LogisticsOverview,
	networkMarkers: React.MutableRefObject<MapLibreMarker[]>,
	networkRenderVersion: React.MutableRefObject<number>,
	mapRef: React.MutableRefObject<MapLibreMap | null>,
	selectedDestinationCode: string | null,
) {
	const renderVersion = ++networkRenderVersion.current;
	void import("maplibre-gl").then(({ Marker }) => {
		if (
			renderVersion !== networkRenderVersion.current ||
			map !== mapRef.current
		)
			return;
		for (const marker of networkMarkers.current) marker.remove();
		networkMarkers.current = network.markers.features.map((feature) => {
			const [longitude, latitude] = feature.geometry.coordinates;
			return new Marker({
				color: feature.properties.role === "origin" ? "#B5432F" : "#3E7C67",
			})
				.setLngLat([longitude, latitude])
				.addTo(map);
		});
	});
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
	const source = map.getSource(networkSource) as GeoJSONSource | undefined;
	if (source) {
		source.setData(data);
	} else {
		map.addSource(networkSource, { type: "geojson", data });
		map.addLayer({
			id: networkSource,
			type: "line",
			source: networkSource,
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
	const selectedFeature = data.features.find(
		(feature) => feature.properties.destinationCode === selectedDestinationCode,
	);
	if (selectedFeature) {
		const coordinates = selectedFeature.geometry.coordinates;
		const longitudes = coordinates.map(([longitude]) => longitude);
		const latitudes = coordinates.map(([, latitude]) => latitude);
		const minLongitude = Math.min(...longitudes);
		const maxLongitude = Math.max(...longitudes);
		const minLatitude = Math.min(...latitudes);
		const maxLatitude = Math.max(...latitudes);
		map.fitBounds(
			[
				[minLongitude, minLatitude],
				[maxLongitude, maxLatitude],
			],
			{ padding: 72, maxZoom: 12, duration: 500 },
		);
	}
}
