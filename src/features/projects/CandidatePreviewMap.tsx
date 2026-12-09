"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { StyleSpecification } from "maplibre-gl";
import {
	LngLatBounds,
	Map as MapView,
	Marker,
	NavigationControl,
	Popup,
	setWorkerUrl,
} from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "../../lib/i18n/provider";
import {
	loadBasemap,
	osmAttribution,
	recoverWemapBasemap,
} from "../map/wemap-basemap";
import styles from "./candidate-import.module.css";
import type { CandidateDraft } from "./candidates";

function rasterStyle(): StyleSpecification {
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
		layers: [
			{
				id: "background",
				type: "background",
				paint: { "background-color": "#e7ecf4" },
			},
			{ id: "osm", type: "raster", source: "osm" },
		],
	};
}

export default function CandidatePreviewMap({
	points,
}: {
	points: readonly (CandidateDraft & { line: number })[];
}) {
	const { t } = useI18n();
	const container = useRef<HTMLDivElement>(null);
	const view = useRef<MapView | null>(null);
	const [failed, setFailed] = useState(false);

	useEffect(() => {
		const request = new AbortController();
		let map: MapView | undefined;
		async function mount() {
			if (!container.current) return;
			const basemap = await loadBasemap(request.signal, rasterStyle, 5_000);
			if (request.signal.aborted || !container.current) return;
			try {
				setWorkerUrl(
					new URL(
						"maplibre-gl/dist/maplibre-gl-worker.mjs",
						import.meta.url,
					).toString(),
				);
				map = new MapView({
					container: container.current,
					center: [108, 16],
					zoom: 5,
					scrollZoom: false,
					attributionControl: { compact: true },
					style: basemap.style,
				});
				recoverWemapBasemap(map, basemap, rasterStyle);
				map.addControl(
					new NavigationControl({ showCompass: false }),
					"top-right",
				);
				map.on("error", () => {
					// Tile, glyph and sprite errors arrive here after the style loads; only
					// a style that never loads means the map is unavailable.
					if (!map?.isStyleLoaded()) setFailed(true);
				});
				view.current = map;
			} catch {
				setFailed(true);
			}
		}
		void mount();
		return () => {
			request.abort();
			view.current = null;
			map?.remove();
		};
	}, []);

	useEffect(() => {
		const map = view.current;
		if (!map || !points.length) return;
		const bounds = new LngLatBounds();
		const markers = points.map(({ line, name, longitude, latitude }) => {
			const point: [number, number] = [
				longitude,
				Math.max(-85, Math.min(85, latitude)),
			];
			const button = document.createElement("button");
			button.type = "button";
			button.textContent = String(line);
			button.setAttribute("aria-label", `${line} · ${name}`);
			button.className = styles.marker;
			bounds.extend(point);
			return new Marker({ element: button })
				.setLngLat(point)
				.setPopup(new Popup({ offset: 14 }).setText(name))
				.addTo(map);
		});
		map.fitBounds(bounds, { padding: 36, maxZoom: 15, duration: 0 });
		return () => {
			for (const marker of markers) marker.remove();
		};
	}, [points]);

	return (
		<div>
			<div
				className={styles.map}
				ref={container}
				role="region"
				aria-label={t("candidateImport.map")}
			/>
			{failed && (
				<p role="status" className="muted">
					{t("candidateImport.mapUnavailable")}
				</p>
			)}
		</div>
	);
}
