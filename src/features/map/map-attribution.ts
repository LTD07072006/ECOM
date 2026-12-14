import type { UiLocale } from "../../lib/i18n/locale";

export type MapBasemapProvider =
	| "wemap"
	| "openfreemap"
	| "openstreetmap"
	| "local";

export type AttributionLink = { label: string; href: string };

export const creditsPath = "/credits";
export const wemapUrl = "https://wemap.vn";
export const openFreeMapUrl = "https://openfreemap.org";
export const openMapTilesUrl = "https://www.openmaptiles.org";
export const osmCopyrightUrl = "https://www.openstreetmap.org/copyright";
export const odblUrl = "https://opendatacommons.org/licenses/odbl/";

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
	bundledBoundaryIntro: string;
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
		"Sources and licences for the street basemap and provincial boundaries. Each indicator lists its own source, period and licence beside the figures.",
	basemapHeading: "Street basemap",
	basemapIntro:
		"Both maps prefer WeMap. If the style is unavailable, they try OpenFreeMap and then OpenStreetMap.",
	wemapBody:
		"Preferred. WeMap supplies the street basemap and its labels, and the map shows “Powered by WeMap”. Its style renders OpenStreetMap data, so OpenStreetMap is credited too.",
	openFreeMapBody:
		"Fallback. OpenFreeMap renders OpenStreetMap data with the OpenMapTiles schema. The map shows OpenFreeMap © OpenMapTiles Data from OpenStreetMap.",
	openStreetMapBody:
		"Raster tiles from openstreetmap.org, credited © OpenStreetMap. If street maps are unavailable, the maps use published provincial boundaries when available.",
	osmLicenseBody:
		"OpenStreetMap data, whichever basemap draws it, is available under the Open Database License",
	boundaryHeading: "Provincial boundaries",
	boundaryIntro: "Current published provincial boundaries:",
	bundledBoundaryIntro:
		"Bundled boundary reference. The current release could not be confirmed.",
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
		"Nguồn và giấy phép của bản đồ nền và ranh giới tỉnh, thành phố. Mỗi chỉ tiêu ghi nguồn, kỳ số liệu và giấy phép ngay cạnh số liệu.",
	basemapHeading: "Bản đồ nền đường phố",
	basemapIntro:
		"Cả hai bản đồ ưu tiên WeMap. Nếu không tải được cấu hình, ứng dụng thử OpenFreeMap rồi đến OpenStreetMap.",
	wemapBody:
		"Ưu tiên. WeMap cấp bản đồ nền đường phố và nhãn địa danh; trên bản đồ hiện “Powered by WeMap”. Kiểu bản đồ này dùng dữ liệu OpenStreetMap nên bản đồ ghi nguồn OpenStreetMap.",
	openFreeMapBody:
		"Dự phòng. OpenFreeMap hiển thị dữ liệu OpenStreetMap theo lược đồ OpenMapTiles. Trên bản đồ hiện OpenFreeMap © OpenMapTiles Data from OpenStreetMap.",
	openStreetMapBody:
		"Ô bản đồ (raster) từ openstreetmap.org, ghi © OpenStreetMap. Khi không tải được bản đồ đường phố, hai bản đồ dùng ranh giới tỉnh đã công bố nếu có.",
	osmLicenseBody:
		"Dữ liệu OpenStreetMap, dù nguồn nào vẽ, đều theo Giấy phép Cơ sở dữ liệu mở",
	boundaryHeading: "Ranh giới tỉnh, thành phố",
	boundaryIntro: "Ranh giới tỉnh đang công bố:",
	bundledBoundaryIntro:
		"Nguồn ranh giới đi kèm. Chưa xác nhận được bản đang công bố.",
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
