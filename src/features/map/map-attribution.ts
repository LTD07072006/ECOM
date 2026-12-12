import boundaryManifest from "../../../data/sprint1/manifest.json";
import type { UiLocale } from "../../lib/i18n/locale";

export type MapBasemapProvider = "wemap" | "openfreemap" | "openstreetmap";

export type AttributionLink = { label: string; href: string };

export const creditsPath = "/credits";
export const wemapUrl = "https://wemap.vn";
export const openFreeMapUrl = "https://openfreemap.org";
export const openMapTilesUrl = "https://www.openmaptiles.org";
export const osmCopyrightUrl = "https://www.openstreetmap.org/copyright";
export const odblUrl = "https://opendatacommons.org/licenses/odbl/";
export const ccByIgoUrl = "https://creativecommons.org/licenses/by/3.0/igo/";

const creditsLabel: Record<UiLocale, string> = {
	en: "Credits",
	vi: "Ghi nguồn",
	ja: "出典",
	ko: "출처",
	"zh-Hans": "版权",
	"zh-Hant": "版權",
};

/**
 * The credit the active basemap's terms require. A provider that is not drawing
 * the map is never named.
 */
export function attributionLinks(
	provider: MapBasemapProvider | null,
): AttributionLink[] {
	const links: AttributionLink[] = [];
	if (provider === "wemap") {
		links.push({ label: "Powered by WeMap", href: wemapUrl });
		// WeMap styles render OpenStreetMap data, so the ODbL credit stays.
		links.push({ label: "© OpenStreetMap", href: osmCopyrightUrl });
	}
	if (provider === "openfreemap") {
		// OpenFreeMap's required text, verbatim, one link per named project.
		links.push({ label: "OpenFreeMap", href: openFreeMapUrl });
		links.push({ label: "© OpenMapTiles", href: openMapTilesUrl });
		links.push({ label: "Data from OpenStreetMap", href: osmCopyrightUrl });
	}
	if (provider === "openstreetmap")
		links.push({
			label: "© OpenStreetMap contributors",
			href: osmCopyrightUrl,
		});
	return links;
}

/** The licence page sits at the end of the map credit. */
export function creditsLink(uiLocale: UiLocale): AttributionLink {
	return { label: creditsLabel[uiLocale], href: creditsPath };
}

export type BoundaryProvenance = {
	publisher: string;
	title: string;
	version: string;
	dataAsOf: string;
	citation: string;
	license: string;
	licenseUrl: string;
	sourceUrl: string;
};

/** The published boundary release the map draws, read from its manifest. */
export function boundaryProvenance(): BoundaryProvenance {
	const { boundaries } = boundaryManifest;
	return {
		publisher: boundaries.source.publisher,
		title: boundaries.source.title,
		version: boundaries.version,
		dataAsOf: boundaries.dataAsOf,
		citation: boundaries.source.citation,
		license: boundaries.source.license,
		licenseUrl: boundaries.source.license.includes("CC BY")
			? ccByIgoUrl
			: boundaries.source.url,
		sourceUrl: boundaries.source.url,
	};
}

export type CreditsStrings = {
	title: string;
	intro: string;
	basemapHeading: string;
	basemapIntro: string;
	wemapBody: string;
	openFreeMapBody: string;
	openStreetMapBody: string;
	osmLicenseBody: string;
	boundaryHeading: string;
	boundaryIntro: string;
	sourceLabel: string;
	datasetLabel: string;
	versionLabel: string;
	dataAsOfLabel: string;
	licenseLabel: string;
	citationLabel: string;
	simplifiedBody: string;
};

const en: CreditsStrings = {
	title: "Map credits and licences",
	intro:
		"The map draws a street basemap under a published boundary release. This page records the source and licence of each part. The source, period and licence of an indicator stay with the figures, in the province profile and the layer controls.",
	basemapHeading: "Street basemap",
	basemapIntro:
		"The map asks one provider at a time, in this order. Only the provider drawing the map is named on the map.",
	wemapBody:
		"Preferred. WeMap supplies the street basemap and its labels, and the map shows “Powered by WeMap”. Its style renders OpenStreetMap data, so OpenStreetMap is credited too.",
	openFreeMapBody:
		"Fallback. OpenFreeMap renders OpenStreetMap data with the OpenMapTiles schema. The map shows OpenFreeMap © OpenMapTiles Data from OpenStreetMap.",
	openStreetMapBody:
		"Last fallback. Raster tiles from openstreetmap.org, credited © OpenStreetMap.",
	osmLicenseBody:
		"OpenStreetMap data, whichever basemap draws it, is available under the Open Database License",
	boundaryHeading: "Provincial boundaries",
	boundaryIntro:
		"The provincial shapes are the release published for this map:",
	sourceLabel: "Source",
	datasetLabel: "Dataset",
	versionLabel: "Version",
	dataAsOfLabel: "Data as of",
	licenseLabel: "Licence",
	citationLabel: "Citation",
	simplifiedBody:
		"The geometry shown here is simplified for the browser map and does not cover communes, wards or their equivalents.",
};

const vi: CreditsStrings = {
	title: "Nguồn và giấy phép của bản đồ",
	intro:
		"Bản đồ gồm bản đồ nền đường phố và bản ranh giới tỉnh, thành phố đã công bố. Trang này ghi nguồn và giấy phép của từng phần. Nguồn, kỳ số liệu và giấy phép của mỗi chỉ tiêu nằm ngay cạnh số liệu, trong hồ sơ tỉnh và bảng lớp bản đồ.",
	basemapHeading: "Bản đồ nền đường phố",
	basemapIntro:
		"Bản đồ gọi lần lượt từng nguồn theo thứ tự dưới đây. Trên bản đồ chỉ hiện tên nguồn đang vẽ.",
	wemapBody:
		"Ưu tiên. WeMap cấp bản đồ nền đường phố và nhãn địa danh; trên bản đồ hiện “Powered by WeMap”. Kiểu bản đồ này dùng dữ liệu OpenStreetMap nên bản đồ ghi nguồn OpenStreetMap.",
	openFreeMapBody:
		"Dự phòng. OpenFreeMap hiển thị dữ liệu OpenStreetMap theo lược đồ OpenMapTiles. Trên bản đồ hiện OpenFreeMap © OpenMapTiles Data from OpenStreetMap.",
	openStreetMapBody:
		"Dự phòng cuối. Ô bản đồ (raster) từ openstreetmap.org, ghi © OpenStreetMap.",
	osmLicenseBody:
		"Dữ liệu OpenStreetMap, dù nguồn nào vẽ, đều theo Giấy phép Cơ sở dữ liệu mở",
	boundaryHeading: "Ranh giới tỉnh, thành phố",
	boundaryIntro: "Hình ranh giới lấy từ bản dữ liệu đã công bố cho bản đồ này:",
	sourceLabel: "Nguồn",
	datasetLabel: "Bộ dữ liệu",
	versionLabel: "Phiên bản",
	dataAsOfLabel: "Số liệu đến ngày",
	licenseLabel: "Giấy phép",
	citationLabel: "Trích dẫn",
	simplifiedBody:
		"Hình học hiển thị trên bản đồ đã được đơn giản hóa và không bao gồm cấp xã, phường hoặc tương đương.",
};

const copy: Partial<Record<UiLocale, CreditsStrings>> = { vi };

/** Page copy lives beside the page; draft locales read English. */
export function creditsStrings(uiLocale: UiLocale): CreditsStrings {
	return copy[uiLocale] ?? en;
}
