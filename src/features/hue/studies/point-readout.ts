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
	const lat = Math.abs(point.lat).toFixed(digits);
	const lon = Math.abs(point.lon).toFixed(digits);
	return `${lat}° ${point.lat >= 0 ? "N" : "S"}, ${lon}° ${point.lon >= 0 ? "E" : "W"}`;
}

/**
 * Degrees, minutes and seconds, rounded to a tenth of a second. The seconds are
 * counted in tenths first, so 59.96″ becomes 60.0″ on the next whole second
 * instead of printing an impossible 60″ field.
 */
export function formatPointDMS(point: Coordinates): string {
	const text = (value: number, positive: string, negative: string) => {
		const tenths = Math.round(Math.abs(value) * 36_000);
		const degrees = Math.floor(tenths / 36_000);
		const minutes = Math.floor((tenths % 36_000) / 600);
		const seconds = (tenths % 600) / 10;
		return `${degrees}°${minutes}'${seconds.toFixed(1)}"${value >= 0 ? positive : negative}`;
	};
	return `${text(point.lat, "N", "S")} ${text(point.lon, "E", "W")}`;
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
