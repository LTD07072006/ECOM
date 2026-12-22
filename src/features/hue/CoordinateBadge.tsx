"use client";

import { useId, useState } from "react";
import "../../app/styles/hue-coordinates.css";
import type { Locale } from "../../lib/i18n/locale";
import { useLocale } from "../../lib/i18n/provider";
import {
	formatDms,
	formatGeoJson,
	formatLatLng,
	formatUtm,
	formatWgs84,
} from "./coordinates";
import { formatDistance, geojsonOrderNote } from "./map-tools";
import {
	type Coordinates,
	coordinatesOf,
	distanceKm,
	pointProperties,
} from "./points";
import { sightById } from "./sights-data";

/**
 * HUE §4.2 — the coordinate block of a place card.
 *
 * A point's location is stated three ways, because three readers need three
 * forms: latitude/longitude as the data file published it, the same angle in
 * degrees–minutes–seconds, and the GeoJSON pair whose axis order is written out
 * so it can never be read backwards. Each form is one copy button, and the
 * block names where the digits came from and where they sit: the ward, and the
 * distance to the one published landmark that centres this city.
 */

/** The published bridge that is the historic centre of Huế. */
const landmark = sightById("truong-tien");

type BadgeCopy = {
	heading: string;
	coordinates: string;
	copy: string;
	dms: string;
	copyDms: string;
	utm: string;
	copyUtm: string;
	wgs84: string;
	copyWgs84: string;
	geojson: string;
	copyGeojson: string;
	where: (ward: string | null, code: string) => string;
	bridge: (place: string, distance: string) => string;
	source: (source: string) => string;
	copied: (label?: string) => string;
	copyFailed: string;
};

const badgeCopy: Record<Locale, BadgeCopy> = {
	vi: {
		heading: "Tọa độ & định vị chi tiết",
		coordinates: "Tọa độ WGS84 (vĩ độ, kinh độ)",
		copy: "Sao chép tọa độ Lat, Lng",
		dms: "Độ–phút–giây (DMS)",
		copyDms: "Sao chép DMS",
		utm: "UTM (Múi 48N · EPSG:32648)",
		copyUtm: "Sao chép UTM",
		wgs84: "WGS84 (EPSG:4326)",
		copyWgs84: "Sao chép WGS84",
		geojson: "GeoJSON [Lng, Lat]",
		copyGeojson: "Sao chép [Lng, Lat]",
		where: (ward, code) =>
			ward ? `${ward} (mã ${code})` : `Mã phường, xã ${code}`,
		bridge: (place, distance) => `Cách ${place}: ${distance}`,
		source: (value) => `Nguồn tọa độ: ${value}`,
		copied: (label) =>
			label ? `Đã sao chép tọa độ (${label}).` : "Đã sao chép tọa độ.",
		copyFailed: "Trình duyệt không cho sao chép. Chọn và sao chép tay.",
	},
	en: {
		heading: "Coordinates & precise location",
		coordinates: "WGS84 coordinates (latitude, longitude)",
		copy: "Copy coordinates Lat, Lng",
		dms: "Degrees–minutes–seconds (DMS)",
		copyDms: "Copy DMS",
		utm: "UTM (Zone 48N · EPSG:32648)",
		copyUtm: "Copy UTM",
		wgs84: "WGS84 (EPSG:4326)",
		copyWgs84: "Copy WGS84",
		geojson: "GeoJSON [Lng, Lat]",
		copyGeojson: "Copy [Lng, Lat]",
		where: (ward, code) =>
			ward ? `${ward} (code ${code})` : `Ward code ${code}`,
		bridge: (place, distance) => `${distance} from ${place}`,
		source: (value) => `Coordinate source: ${value}`,
		copied: (label) =>
			label ? `Coordinates copied (${label}).` : "Coordinates copied.",
		copyFailed: "The browser blocked copying. Select the values manually.",
	},
};

/** `18/11/2026`, the one date format both locales read the same way. */
function sourceDate(value: string | null | undefined): string | null {
	if (!value) return null;
	const [year, month, day] = value.split("-");
	return year && month && day ? `${day}/${month}/${year}` : value;
}

/**
 * Where the digits came from: the Overture place with its confidence, or the
 * OpenStreetMap record by its own id. Never a confidence OSM does not publish.
 */
function coordinateSource(feature: GeoJSON.Feature): string | null {
	const props = pointProperties(feature);
	const overture =
		props.source === "overture" || props.id.startsWith("overture/");
	const date = sourceDate(props.sourceDate);
	const parts: string[] = [];
	if (overture) {
		parts.push("Overture Maps Places");
		if (props.confidence !== null)
			parts.push(`${Math.round(props.confidence * 100)}%`);
	} else {
		parts.push("OpenStreetMap");
		if (props.id) parts.push(props.id);
	}
	if (date) parts.push(date);
	return parts.join(" · ");
}

/**
 * The distance to the city's published centre, in metres below a kilometre.
 * Null when either point is unknown, so the line is absent rather than wrong.
 */
function bridgeDistance(at: Coordinates, locale: Locale): string | null {
	if (!landmark) return null;
	const km = distanceKm(at, { lon: landmark.lon, lat: landmark.lat });
	if (!Number.isFinite(km)) return null;
	return formatDistance(km, locale);
}

export function CoordinateBadge({
	feature,
	wardName = null,
	compact = false,
}: {
	feature: GeoJSON.Feature;
	/** The selected ward's own name, when the page has the ward layer loaded. */
	wardName?: string | null;
	compact?: boolean;
}) {
	const locale = useLocale();
	const text = badgeCopy[locale];
	const uid = useId();
	const [status, setStatus] = useState<{
		kind: "copied" | "failed";
		label?: string;
	} | null>(null);

	const at = coordinatesOf(feature);
	if (!at) return null;
	const props = pointProperties(feature);
	const latLng = formatLatLng(at.lon, at.lat, 6);
	const dms = formatDms(at.lon, at.lat);
	const utm = formatUtm(at.lon, at.lat);
	const wgs84 = formatWgs84(at.lon, at.lat, 6);
	const geojson = formatGeoJson(at.lon, at.lat, 6);
	const where = props.ward ? text.where(wardName, props.ward) : null;
	const bridge = bridgeDistance(at, locale);
	const source = coordinateSource(feature);

	// A refused or missing clipboard leaves the pair selectable, not emptied.
	async function copy(value: string, label: string) {
		const clipboard = navigator.clipboard;
		if (!clipboard?.writeText) {
			setStatus({ kind: "failed" });
			return;
		}
		try {
			await clipboard.writeText(value);
			setStatus({ kind: "copied", label });
		} catch {
			setStatus({ kind: "failed" });
		}
	}

	return (
		<section className="hue-coord" aria-labelledby={`${uid}-heading`}>
			<h3 className="hue-coord-heading" id={`${uid}-heading`}>
				{text.heading}
			</h3>
			<dl className="hue-coord-rows">
				<div className="hue-coord-row">
					<dt>{text.coordinates}</dt>
					<dd>
						<code className="hue-coord-value">{latLng}</code>
						<button
							type="button"
							className="hue-coord-copy"
							onClick={() => void copy(latLng, "DD")}
						>
							{text.copy}
						</button>
					</dd>
				</div>
			</dl>
			<details open={!compact} className="hue-coord-formats">
				<summary>DMS · UTM · WGS84 · GeoJSON</summary>
				<dl className="hue-coord-rows">
					<div className="hue-coord-row">
						<dt>{text.dms}</dt>
						<dd>
							<code className="hue-coord-value">{dms}</code>
							<button
								type="button"
								className="hue-coord-copy"
								onClick={() => void copy(dms, "DMS")}
							>
								{text.copyDms}
							</button>
						</dd>
					</div>
					<div className="hue-coord-row">
						<dt>{text.utm}</dt>
						<dd>
							<code className="hue-coord-value">{utm}</code>
							<button
								type="button"
								className="hue-coord-copy"
								disabled={utm === "—"}
								onClick={() => void copy(utm, "UTM")}
							>
								{text.copyUtm}
							</button>
						</dd>
					</div>
					<div className="hue-coord-row">
						<dt>{text.wgs84}</dt>
						<dd>
							<code className="hue-coord-value">{wgs84}</code>
							<button
								type="button"
								className="hue-coord-copy"
								onClick={() => void copy(wgs84, "WGS84")}
							>
								{text.copyWgs84}
							</button>
						</dd>
					</div>
					<div className="hue-coord-row">
						<dt>{text.geojson}</dt>
						<dd>
							<code className="hue-coord-value">{geojson}</code>
							<button
								type="button"
								className="hue-coord-copy"
								onClick={() => void copy(geojson, "GeoJSON")}
							>
								{text.copyGeojson}
							</button>
						</dd>
					</div>
				</dl>
				<p className="hue-coord-note">{geojsonOrderNote[locale]}</p>
				{where || bridge ? (
					<p className="hue-coord-where">
						{where}
						{where && bridge ? " · " : null}
						{bridge && landmark
							? text.bridge(landmark.name[locale], bridge)
							: null}
					</p>
				) : null}
				{source ? (
					<p className="hue-coord-source">{text.source(source)}</p>
				) : null}
			</details>
			<p className="hue-coord-status" role="status">
				{status?.kind === "copied"
					? text.copied(status.label)
					: status?.kind === "failed"
						? text.copyFailed
						: ""}
			</p>
		</section>
	);
}
