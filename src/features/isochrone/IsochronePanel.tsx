"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { Map as MapLibreMap, StyleSpecification } from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale } from "../../lib/i18n/provider";
import {
	loadBasemap,
	osmAttribution,
	recoverWemapBasemap,
} from "../map/wemap-basemap";
import { bandBounds, type IsochroneResult, toGeoJson } from "./model";
import {
	countsTable,
	type InfrastructureCountRow,
	ISOCHRONE_MINUTES,
	type IsochroneCounts,
} from "./panel-helpers";

export type IsochronePanelProps = {
	origin: { lat: number; lng: number };
	projectId?: string;
	label?: string;
};

type PanelData = IsochroneResult & { counts: IsochroneCounts; notice?: string };
type Copy = Record<string, string>;

const copy: Record<"vi" | "en", Copy> = {
	vi: {
		title: "Vùng tiếp cận theo thời gian di chuyển",
		loading: "Đang tải vùng tiếp cận…",
		error: "Không thể tải dữ liệu vùng tiếp cận.",
		retry: "Thử lại",
		simulated: "Vùng mô phỏng",
		network: "Theo mạng đường",
		minutes: "Thời gian",
		infrastructure: "Hạ tầng",
		competitors: "Đối thủ",
		ownStores: "Cửa hàng hiện hữu",
		pointsOfSale: "Điểm bán",
		legend: "Chú giải vùng thời gian",
		caption:
			"Số liệu là số điểm nằm trong vùng tích lũy tính từ địa điểm đã chọn.",
		origin: "Địa điểm gốc",
		noData: "Chưa có dữ liệu",
		simulatedNotice:
			"Vùng mô phỏng theo tốc độ trung bình, chưa theo mạng đường thực tế",
		breakdownTitle: "Phân loại hạ tầng",
	},
	en: {
		title: "Travel-time catchment",
		loading: "Loading catchment…",
		error: "Unable to load the travel-time catchment.",
		retry: "Try again",
		simulated: "Simulated area",
		network: "Road-network travel time",
		minutes: "Travel time",
		infrastructure: "Infrastructure",
		competitors: "Competitors",
		ownStores: "Existing stores",
		pointsOfSale: "Points of sale",
		legend: "Travel-time legend",
		caption:
			"Counts are points within each cumulative area from the selected location.",
		origin: "Origin location",
		noData: "No data",
		simulatedNotice:
			"Simulated using average speeds; not calculated on the actual road network",
		breakdownTitle: "Infrastructure breakdown",
	},
};

const fillColors: Record<(typeof ISOCHRONE_MINUTES)[number], string> = {
	10: "#145f68",
	20: "#58a9a4",
	30: "#b7ded5",
};

const mapStyle: StyleSpecification = {
	version: 8,
	sources: {
		"osm-tiles": {
			type: "raster",
			tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
			tileSize: 256,
			maxzoom: 19,
			attribution: osmAttribution,
		},
	},
	layers: [
		{
			id: "background",
			type: "background",
			paint: { "background-color": "#edf2ef" },
		},
		{
			id: "osm-tiles",
			type: "raster",
			source: "osm-tiles",
			paint: { "raster-opacity": 0.72 },
		},
	],
};

function formatKind(kind: string): string {
	return kind.replaceAll("_", " ");
}

function infrastructureRow(
	rows: InfrastructureCountRow[] | null | undefined,
	minutes: number,
) {
	return rows?.find((row) => row.minutes === minutes);
}

export function IsochronePanel({
	origin,
	projectId,
	label,
}: IsochronePanelProps) {
	const locale = useLocale();
	const text = copy[locale];
	const [data, setData] = useState<PanelData | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState(false);
	const [retry, setRetry] = useState(0);
	const mapContainer = useRef<HTMLDivElement>(null);

	useEffect(() => {
		const controller = new AbortController();
		setLoading(true);
		setError(false);
		setData(null);
		const params = new URLSearchParams({
			lat: String(origin.lat),
			lng: String(origin.lng),
		});
		if (projectId) params.set("projectId", projectId);
		if (retry > 0) params.set("_retry", String(retry));
		void fetch(`/api/map/isochrone?${params.toString()}`, {
			signal: controller.signal,
		})
			.then(async (response) => {
				if (!response.ok) throw new Error("Isochrone request failed");
				const payload = (await response.json()) as { data?: PanelData };
				if (!payload.data) throw new Error("Isochrone response is empty");
				if (!controller.signal.aborted) setData(payload.data);
			})
			.catch(() => {
				if (!controller.signal.aborted) setError(true);
			})
			.finally(() => {
				if (!controller.signal.aborted) setLoading(false);
			});
		return () => controller.abort();
	}, [origin.lat, origin.lng, projectId, retry]);

	const table = useMemo(() => (data ? countsTable(data) : []), [data]);
	const infrastructure = data?.counts.infrastructure;

	useEffect(() => {
		if (!data || !mapContainer.current) return;
		const controller = new AbortController();
		let map: MapLibreMap | null = null;
		void Promise.all([
			import("maplibre-gl"),
			loadBasemap(controller.signal, () => mapStyle),
		])
			.then(([{ Map: MapView, setWorkerUrl }, basemap]) => {
				if (controller.signal.aborted || !mapContainer.current) return;
				setWorkerUrl(
					new URL(
						"maplibre-gl/dist/maplibre-gl-worker.mjs",
						import.meta.url,
					).toString(),
				);
				map = new MapView({
					container: mapContainer.current,
					style: basemap.style,
					center: [data.origin.lng, data.origin.lat],
					zoom: 11,
					attributionControl: false,
					dragRotate: false,
					renderWorldCopies: false,
				});
				const view = map;
				recoverWemapBasemap(view, basemap, () => structuredClone(mapStyle));
				const addLayers = () => {
					if (controller.signal.aborted || !view.isStyleLoaded()) return;
					view.addSource("isochrone-bands", {
						type: "geojson",
						data: toGeoJson(data) as never,
					});
					for (const minutes of [30, 20, 10] as const) {
						view.addLayer({
							id: `isochrone-fill-${minutes}`,
							type: "fill",
							source: "isochrone-bands",
							filter: ["==", ["get", "minutes"], minutes] as never,
							paint: {
								"fill-color": fillColors[minutes],
								"fill-opacity": minutes === 10 ? 0.78 : 0.62,
							},
						});
					}
					view.addLayer({
						id: "isochrone-outline",
						type: "line",
						source: "isochrone-bands",
						paint: {
							"line-color": "#174c4d",
							"line-width": 1.2,
							"line-opacity": 0.8,
						},
					});
					view.addSource("isochrone-origin", {
						type: "geojson",
						data: {
							type: "FeatureCollection",
							features: [
								{
									type: "Feature",
									properties: {},
									geometry: {
										type: "Point",
										coordinates: [data.origin.lng, data.origin.lat],
									},
								},
							],
						} as never,
					});
					view.addLayer({
						id: "isochrone-origin",
						type: "circle",
						source: "isochrone-origin",
						paint: {
							"circle-radius": 6,
							"circle-color": "#f05d23",
							"circle-stroke-color": "#fffaf0",
							"circle-stroke-width": 2,
						},
					});
					view.fitBounds(bandBounds(data.bands), {
						padding: 28,
						duration: 0,
						maxZoom: 14,
					});
				};
				view.once("load", addLayers);
				if (view.isStyleLoaded()) addLayers();
			})
			.catch(() => {});
		return () => {
			controller.abort();
			map?.remove();
		};
	}, [data]);

	const notice =
		data?.notice ?? (data?.mode === "simulated" ? text.simulatedNotice : "");
	return (
		<section
			className="panel isochrone-panel"
			aria-labelledby="isochrone-title"
		>
			<div className="isochrone-panel-heading">
				<h2 id="isochrone-title">
					{label ? `${text.title} · ${label}` : text.title}
				</h2>
				{data && (
					<div className="isochrone-mode-row">
						<span
							className={`badge ${data.mode === "simulated" ? "badge--warning" : "badge--success"}`}
						>
							{data.mode === "simulated" ? text.simulated : text.network}
						</span>
						{notice && <span className="isochrone-notice">{notice}</span>}
					</div>
				)}
			</div>
			{loading && (
				<p className="banner banner--info" role="status">
					{text.loading}
				</p>
			)}
			{error && (
				<div className="banner banner--error" role="alert">
					<span>{text.error}</span>{" "}
					<button
						type="button"
						className="btn btn-secondary btn-sm"
						onClick={() => setRetry((value) => value + 1)}
					>
						{text.retry}
					</button>
				</div>
			)}
			{data && (
				<>
					<div
						ref={mapContainer}
						className="isochrone-map"
						style={{ height: 320, width: "100%" }}
						role="img"
						aria-label={`${text.title}${label ? `: ${label}` : ""}`}
					/>
					<table className="isochrone-table">
						<caption>{text.caption}</caption>
						<thead>
							<tr>
								<th scope="col">{text.minutes}</th>
								<th scope="col">{text.infrastructure}</th>
								<th scope="col">{text.competitors}</th>
								<th scope="col">{text.ownStores}</th>
								<th scope="col">{text.pointsOfSale}</th>
							</tr>
						</thead>
						<tbody>
							{table.map((row) => {
								const breakdown = infrastructureRow(
									infrastructure,
									row.minutes,
								)?.byKind;
								const title = breakdown
									? Object.entries(breakdown)
											.map(([kind, count]) => `${formatKind(kind)}: ${count}`)
											.join(", ")
									: text.noData;
								return (
									<tr key={row.minutes}>
										<th scope="row">{row.minutes}′</th>
										<td title={`${text.breakdownTitle}: ${title}`}>
											{row.infrastructure}
										</td>
										<td>{row.competitors ?? "—"}</td>
										<td>{row.ownStores ?? "—"}</td>
										<td>{row.pointsOfSale ?? "—"}</td>
									</tr>
								);
							})}
						</tbody>
					</table>
					<div
						className="isochrone-legend"
						role="group"
						aria-label={text.legend}
					>
						<strong>{text.legend}</strong>
						{ISOCHRONE_MINUTES.map((minutes) => (
							<span key={minutes}>
								<i
									aria-hidden="true"
									style={{ backgroundColor: fillColors[minutes] }}
								/>
								{minutes}′
							</span>
						))}
						<span>
							<i aria-hidden="true" className="isochrone-origin-dot" />
							{text.origin}
						</span>
					</div>
				</>
			)}
		</section>
	);
}
