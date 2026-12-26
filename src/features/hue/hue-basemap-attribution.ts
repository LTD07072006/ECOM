import type { Locale } from "../../lib/i18n/locale";
import {
	creditsPath,
	openFreeMapUrl,
	openMapTilesUrl,
	osmCopyrightUrl,
	wemapUrl,
} from "../map/map-attribution";

export type HueAttributionProvider =
	| "osm"
	| "satellite"
	| "wemap"
	| "vietmap"
	| "openfreemap"
	| "local";

export type HueAttributionSegment = {
	label: string;
	href: string;
};

export type HueCompactAttribution = {
	provider: HueAttributionProvider;
	ariaLabel: string;
	segments: HueAttributionSegment[];
};

export const esriWorldImageryAttributionUrl =
	"https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer";
export const vietmapAttributionUrl = "https://maps.vietmap.vn/";

function hasOpenFreeMapCredit(
	extraCredits: readonly HueAttributionSegment[] | undefined,
): boolean {
	if (!extraCredits?.length) return false;
	return extraCredits.some((credit) => {
		const href = credit.href.toLowerCase();
		const label = credit.label.toLowerCase();
		return href.includes("openfreemap.org") || label.includes("openfreemap");
	});
}

function appendUniqueExtraCredits(
	base: HueAttributionSegment[],
	extraCredits: readonly HueAttributionSegment[] | undefined,
	skipOpenFreeMap: boolean,
): HueAttributionSegment[] {
	if (!extraCredits?.length) return base;
	const seen = new Set(base.map((item) => item.href.replace(/\/$/, "")));
	const merged = [...base];
	for (const credit of extraCredits) {
		const normalized = credit.href.replace(/\/$/, "");
		if (skipOpenFreeMap && normalized.includes("openfreemap.org")) continue;
		if (seen.has(normalized)) continue;
		seen.add(normalized);
		merged.push(credit);
	}
	return merged;
}

/**
 * Resolves the compact, always-visible legal attribution segments for the
 * active basemap. Returns `null` while Google Dynamic Map draws its own canvas
 * attribution so it remains unobstructed.
 */
export function hueCompactBasemapAttribution({
	provider,
	locale,
	googleActive = false,
	extraCredits,
}: {
	provider: HueAttributionProvider;
	locale: Locale;
	googleActive?: boolean;
	extraCredits?: readonly HueAttributionSegment[];
}): HueCompactAttribution | null {
	if (googleActive) return null;

	const effectiveProvider: HueAttributionProvider =
		provider === "openfreemap" || hasOpenFreeMapCredit(extraCredits)
			? "openfreemap"
			: provider;

	const ariaLabel =
		locale === "vi" ? "Ghi công nền bản đồ" : "Basemap attribution";

	// Every basemap also carries our boundaries, roads and points from
	// OpenStreetMap, so each credit names it even over satellite tiles.
	let segments: HueAttributionSegment[];
	switch (effectiveProvider) {
		case "osm":
			segments = [
				{
					label: "© OpenStreetMap contributors",
					href: osmCopyrightUrl,
				},
			];
			break;
		case "satellite":
			segments = [
				{
					label: "Tiles © Esri · Maxar, Earthstar Geographics",
					href: esriWorldImageryAttributionUrl,
				},
				{
					label: "© OpenStreetMap contributors",
					href: osmCopyrightUrl,
				},
			];
			break;
		case "wemap":
			segments = [
				{ label: "WeMap", href: wemapUrl },
				{
					label: "© OpenStreetMap contributors",
					href: osmCopyrightUrl,
				},
			];
			break;
		case "vietmap":
			segments = [
				{ label: "© VIETMAP", href: vietmapAttributionUrl },
				{
					label: "© OpenStreetMap contributors",
					href: osmCopyrightUrl,
				},
			];
			break;
		case "openfreemap":
			segments = [
				{ label: "OpenFreeMap", href: openFreeMapUrl },
				{ label: "© OpenMapTiles", href: openMapTilesUrl },
				{
					label: "Data from OpenStreetMap",
					href: osmCopyrightUrl,
				},
			];
			break;
		case "local":
			segments = [
				{
					label: "© OpenStreetMap contributors",
					href: osmCopyrightUrl,
				},
				{
					label: locale === "vi" ? "Nguồn" : "Credits",
					href: creditsPath,
				},
			];
			break;
	}

	return {
		provider: effectiveProvider,
		ariaLabel,
		segments: appendUniqueExtraCredits(
			segments,
			extraCredits,
			effectiveProvider === "openfreemap",
		),
	};
}
