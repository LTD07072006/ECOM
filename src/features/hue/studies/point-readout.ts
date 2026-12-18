/**
 * The point a study screen is working on, written out: the published ward that
 * holds it, the bank proxy that ward belongs to, its area and population, and
 * the coordinate in both decimal degrees and degrees–minutes–seconds.
 *
 * Pure module: no React, no DOM. Nothing here builds a URL, a request or a log
 * line from a point, so a coordinate chosen on a study page stays on the page.
 *
 * The ward is a point-in-polygon test over the published boundaries, so a point
 * outside all 40 units says so instead of borrowing the nearest name. The bank
 * is the four-ward research proxy `river.ts` already states, never a per-point
 * claim about which side of the Hương a coordinate sits on.
 */

import { formatNumber } from "../../../lib/i18n";
import type { Locale } from "../../../lib/i18n/locale";
import {
	formatDdHemisphere,
	formatDecimal,
	formatDms,
	formatGeoJson,
	formatLatLngDot,
	formatUtm,
	formatUtm48N,
	formatWgs84,
} from "../coordinates";
import type { Data } from "../model";
import type { Coordinates } from "../points";
import { wardCodesAt } from "../radius-focus";
import { type Bank, bankWardCodes } from "../river";
import { featureBounds } from "../scope-stats";

export type PointGeography = {
	/** Published ward code, or "" when no boundary holds the point. */
	code: string;
	/** The ward's published name, which already carries Phường/Xã. */
	name: string;
	/** The four-ward bank proxy, or null when this ward is outside it. */
	bank: Bank | null;
	areaKm2: number | null;
	population: number | null;
};

const bankLabels: Record<Bank, Record<Locale, string>> = {
	north: { vi: "Bờ Bắc", en: "North bank" },
	south: { vi: "Bờ Nam", en: "South bank" },
};

const outsideText = {
	vi: "Ngoài 40 đơn vị hành chính đã công bố",
	en: "Outside the 40 published administrative units",
} satisfies Record<Locale, string>;

function bankOf(code: string): Bank | null {
	for (const bank of Object.keys(bankWardCodes) as Bank[])
		if (bankWardCodes[bank].includes(code)) return bank;
	return null;
}

/** Decimal degrees, latitude first, with the hemisphere written out. */
export function formatPointDD(point: Coordinates, digits = 6): string {
	// The point's own digits, padded to `digits`: a seven-digit published company
	// point still reads seven digits on a study tab.
	const lat = formatDecimal(Math.abs(point.lat), digits);
	const lon = formatDecimal(Math.abs(point.lon), digits);
	return `${lat}° ${point.lat >= 0 ? "N" : "S"}, ${lon}° ${point.lon >= 0 ? "E" : "W"}`;
}

/**
 * Clean single-line DD with hemisphere letters and middle-dot separator
 * (`16.45390° N · 107.56160° E`), avoiding commas as both decimal and pair
 * separators. Display-only: never overwrites raw unrounded WGS84 values.
 */
export function formatPointDDCompact(point: Coordinates, digits = 5): string {
	return formatDdHemisphere(point.lon, point.lat, digits);
}

/** Dot-decimal `lat, lon` pair preserving full published precision. */
export function formatPointLatLngDot(point: Coordinates, minimum = 0): string {
	return formatLatLngDot(point.lon, point.lat, minimum);
}

export function formatPointDMS(point: Coordinates): string {
	return formatDms(point.lon, point.lat).replace(", ", " ");
}

/** Projected UTM Zone 48N (EPSG:32648) metres, or `—` when outside zone bounds. */
export function formatPointUTM(point: Coordinates): string {
	return formatUtm(point.lon, point.lat);
}

/** Projected UTM Zone 48N with explicit `UTM 48N` zone label. */
export function formatPointUTM48N(point: Coordinates, decimals = 0): string {
	return formatUtm48N(point.lon, point.lat, decimals);
}

/** GeoJSON `[lon, lat]` pair preserving published source precision. */
export function formatPointGeoJson(point: Coordinates, minimum = 0): string {
	return formatGeoJson(point.lon, point.lat, minimum);
}

/** Explicit WGS84 decimal degrees with hemisphere letters, preserving source precision. */
export function formatPointWGS84(point: Coordinates, digits = 6): string {
	return formatWgs84(point.lon, point.lat, digits);
}

/** The published ward holding the point, with its own figures. */
export function pointGeography(
	data: Data,
	point: Coordinates,
): PointGeography | null {
	const code = wardCodesAt(data, [point])[0] ?? "";
	if (!code) return null;
	const feature = data.wards?.features.find((candidate) => {
		const props = (candidate.properties ?? {}) as Record<string, unknown>;
		return (props.code ?? props.id) === code;
	});
	const props = (feature?.properties ?? {}) as Record<string, unknown>;
	const name = typeof props.name === "string" ? props.name : code;
	const area = props.areaKm2;
	const population = props.population;
	return {
		code,
		name,
		bank: bankOf(code),
		areaKm2: typeof area === "number" && Number.isFinite(area) ? area : null,
		population:
			typeof population === "number" && Number.isFinite(population)
				? population
				: null,
	};
}

/**
 * The ward and the bank proxy, without the figures: what a map's own label
 * needs, so the frame says where it is without reading as a data row.
 */
export function wardText(
	locale: Locale,
	geography: PointGeography | null,
): string {
	if (!geography) return outsideText[locale];
	const parts = [`${geography.name} (${geography.code})`];
	if (geography.bank) parts.push(bankLabels[geography.bank][locale]);
	return parts.join(" · ");
}

/**
 * The ward, its bank proxy, its published area and population, on one line.
 * A missing figure stays out of the line rather than becoming a zero.
 */
export function pointGeographyText(
	locale: Locale,
	geography: PointGeography | null,
): string {
	if (!geography) return outsideText[locale];
	const parts = [wardText(locale, geography)];
	if (geography.areaKm2 !== null)
		parts.push(
			`${formatNumber(locale, geography.areaKm2, { maximumFractionDigits: 2 })} km²`,
		);
	if (geography.population !== null)
		parts.push(
			`${formatNumber(locale, geography.population, { maximumFractionDigits: 0 })} ${
				locale === "vi" ? "người" : "people"
			}`,
		);
	return parts.join(" · ");
}

/**
 * One label for a map on a study page: the place the frame is about, then the
 * geography and the point it is centred on. Used for the frame's accessible
 * name, so a screen reader hears which ward and which coordinate is on screen.
 */
export function placeDetail(
	locale: Locale,
	place: string | null,
	point: Coordinates | null,
	data: Data,
): string {
	const parts: string[] = [];
	if (place) parts.push(place);
	if (point) {
		parts.push(wardText(locale, pointGeography(data, point)));
		parts.push(formatPointDD(point));
	}
	return parts.join(" · ");
}

/** The centre of a feature's bounding box, the point a selection frame shows. */
export function boundsCenter(feature: GeoJSON.Feature): Coordinates | null {
	const bounds = featureBounds(feature);
	if (!bounds) return null;
	return { lon: (bounds[0] + bounds[2]) / 2, lat: (bounds[1] + bounds[3]) / 2 };
}
