/**
 * Standardized circular SVG map icons for Huế (§4.2).
 *
 * Pure module (no React required) producing crisp, self-contained SVG strings
 * and data URLs loadable via HTMLImageElement for MapLibre `map.addImage()`.
 * Categories are distinguishable by BOTH colour and white inner glyph.
 */
import { poiGroup } from "./points";

export type HueCategoryIconKey =
	| "coffee"
	| "utensils"
	| "bed-double"
	| "landmark"
	| "building-2"
	| "graduation-cap"
	| "hospital";

export type HueIconKey = HueCategoryIconKey | "map-pin";

export type HueMapIconSpec = {
	key: HueIconKey;
	id: string;
	color: string;
	label: { vi: string; en: string };
	size: number;
	strokeWidth: number;
	anchor: "center" | "bottom";
};

/** Exact §4.2 standardized category palette and geometry specification. */
export const HUE_ICON_SPECS: Record<HueIconKey, HueMapIconSpec> = {
	coffee: {
		key: "coffee",
		id: "hue-icon-coffee",
		color: "#A16207",
		label: { vi: "Cà phê", en: "Coffee" },
		size: 24,
		strokeWidth: 1.75,
		anchor: "center",
	},
	utensils: {
		key: "utensils",
		id: "hue-icon-utensils",
		color: "#EA580C",
		label: { vi: "Nhà hàng", en: "Restaurant" },
		size: 24,
		strokeWidth: 1.75,
		anchor: "center",
	},
	"bed-double": {
		key: "bed-double",
		id: "hue-icon-bed-double",
		color: "#7C3AED",
		label: { vi: "Khách sạn", en: "Hotel" },
		size: 24,
		strokeWidth: 1.75,
		anchor: "center",
	},
	landmark: {
		key: "landmark",
		id: "hue-icon-landmark",
		color: "#BE123C",
		label: { vi: "Di tích", en: "Heritage" },
		size: 24,
		strokeWidth: 1.75,
		anchor: "center",
	},
	"building-2": {
		key: "building-2",
		id: "hue-icon-building-2",
		color: "#2563EB",
		label: { vi: "Doanh nghiệp", en: "Business" },
		size: 24,
		strokeWidth: 1.75,
		anchor: "center",
	},
	"graduation-cap": {
		key: "graduation-cap",
		id: "hue-icon-graduation-cap",
		color: "#0891B2",
		label: { vi: "Giáo dục", en: "Education" },
		size: 24,
		strokeWidth: 1.75,
		anchor: "center",
	},
	hospital: {
		key: "hospital",
		id: "hue-icon-hospital",
		color: "#DC2626",
		label: { vi: "Y tế", en: "Health" },
		size: 24,
		strokeWidth: 1.75,
		anchor: "center",
	},
	"map-pin": {
		key: "map-pin",
		id: "hue-icon-map-pin",
		color: "#0F766E",
		label: { vi: "Đang chọn", en: "Selected" },
		size: 38,
		strokeWidth: 2,
		anchor: "bottom",
	},
};

export const HUE_CATEGORY_ICON_KEYS: readonly HueCategoryIconKey[] = [
	"coffee",
	"utensils",
	"bed-double",
	"landmark",
	"building-2",
	"graduation-cap",
	"hospital",
];

export const HUE_ALL_ICON_KEYS: readonly HueIconKey[] = [
	...HUE_CATEGORY_ICON_KEYS,
	"map-pin",
];

const CATEGORY_GLYPH_SVG: Record<HueCategoryIconKey, string> = {
	coffee: [
		'<path d="M7.5 10.5h6.5v3.5a3 3 0 0 1-3 3h-.5a3 3 0 0 1-3-3v-3.5Z" fill="#FFFFFF"/>',
		'<path d="M14 11.2h1.2a1.4 1.4 0 0 1 0 2.8H14" fill="none" stroke="#FFFFFF" stroke-width="1.35" stroke-linecap="round"/>',
		'<path d="M6.8 18h8.4" stroke="#FFFFFF" stroke-width="1.35" stroke-linecap="round"/>',
		'<path d="M9.5 8.5c0-.9.7-1.1.7-2M12 8.5c0-.9.7-1.1.7-2" fill="none" stroke="#FFFFFF" stroke-width="1.15" stroke-linecap="round"/>',
	].join(""),
	utensils: [
		'<path d="M8.5 6.8v3.3a1.5 1.5 0 0 0 3 0V6.8M10 6.8v10.4" fill="none" stroke="#FFFFFF" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>',
		'<path d="M14.8 6.8c1.2.6 1.5 2.4 1.5 4.2h-1.5v6.2" fill="none" stroke="#FFFFFF" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>',
	].join(""),
	"bed-double": [
		'<path d="M6.5 16.5v-5.8M17.5 16.5v-3.2a1.3 1.3 0 0 0-1.3-1.3H6.5M6.5 14.5h11" fill="none" stroke="#FFFFFF" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>',
		'<rect x="7.8" y="9.4" width="3.2" height="2" rx="0.8" fill="#FFFFFF"/>',
		'<rect x="12" y="9.4" width="3.2" height="2" rx="0.8" fill="#FFFFFF"/>',
	].join(""),
	landmark: [
		'<path d="M6.5 10.2 12 6.8l5.5 3.4Z" fill="#FFFFFF"/>',
		'<path d="M8.2 11.2v4.6M12 11.2v4.6M15.8 11.2v4.6" stroke="#FFFFFF" stroke-width="1.5" stroke-linecap="round"/>',
		'<path d="M6.5 17h11" stroke="#FFFFFF" stroke-width="1.5" stroke-linecap="round"/>',
	].join(""),
	"building-2": [
		'<path d="M7.2 17.2V7.8c0-.5.4-.9.9-.9h4.6c.5 0 .9.4.9.9v9.4M13.6 10.6h2.3c.5 0 .9.4.9.9v5.7M6.3 17.2h11.4" fill="none" stroke="#FFFFFF" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>',
		'<path d="M9.6 9.5h1.6M9.6 12h1.6M9.6 14.5h1.6" stroke="#FFFFFF" stroke-width="1.3" stroke-linecap="round"/>',
	].join(""),
	"graduation-cap": [
		'<path d="M5.8 11.2 12 8.2l6.2 3-6.2 3-6.2-3Z" fill="#FFFFFF"/>',
		'<path d="M8.6 12.8v2.6c0 .9 1.5 1.7 3.4 1.7s3.4-.8 3.4-1.7v-2.6" fill="none" stroke="#FFFFFF" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>',
		'<path d="M17.2 11.6v3.6" stroke="#FFFFFF" stroke-width="1.25" stroke-linecap="round"/>',
	].join(""),
	hospital:
		'<path d="M10.4 7.4h3.2v3h3v3.2h-3v3h-3.2v-3h-3v-3.2h3v-3Z" fill="#FFFFFF"/>',
};

/**
 * Generates a crisp standalone SVG string for a standardized §4.2 map icon.
 * Standard circular icons default to 24×24 with 1.75px white outer stroke;
 * `map-pin` defaults to 38×38 with 2px white stroke and bottom-center anchor.
 */
export function generateHueIconSvg(key: HueIconKey, size?: number): string {
	const spec = HUE_ICON_SPECS[key];
	const px = size ?? spec.size;

	if (key === "map-pin") {
		return [
			`<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 38 38" fill="none">`,
			`<path d="M19 3C12.373 3 7 8.373 7 15C7 23.5 19 36 19 36C19 36 31 23.5 31 15C31 8.373 25.627 3 19 3Z" fill="${spec.color}" stroke="#FFFFFF" stroke-width="${spec.strokeWidth}" stroke-linejoin="round"/>`,
			'<circle cx="19" cy="15" r="4.5" fill="#FFFFFF"/>',
			"</svg>",
		].join("");
	}

	const glyph = CATEGORY_GLYPH_SVG[key];
	return [
		`<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 24 24" fill="none">`,
		`<circle cx="12" cy="12" r="10.5" fill="${spec.color}" stroke="#FFFFFF" stroke-width="${spec.strokeWidth}"/>`,
		glyph,
		"</svg>",
	].join("");
}

/**
 * Generates an SVG data URL loadable by `HTMLImageElement` (`img.src = ...`)
 * for MapLibre `map.addImage()`.
 */
export function hueIconDataUrl(key: HueIconKey, size?: number): string {
	const svg = generateHueIconSvg(key, size);
	return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** Loads a standardized icon as an `HTMLImageElement` ready for `map.addImage()`. */
export function loadHueMapIconImage(
	key: HueIconKey,
	size?: number,
): Promise<HTMLImageElement> {
	return new Promise((resolve, reject) => {
		if (typeof Image === "undefined") {
			reject(new Error("Image constructor unavailable outside browser"));
			return;
		}
		const img = new Image();
		img.onload = () => resolve(img);
		img.onerror = () =>
			reject(new Error(`Failed to decode SVG map icon: ${key}`));
		img.src = hueIconDataUrl(key, size);
	});
}

export type HueSvgImageTarget = {
	hasImage?(id: string): boolean;
	addImage(
		id: string,
		image: HTMLImageElement,
		options?: { pixelRatio?: number },
	): void;
};

/** Registers every §4.2 standardized SVG icon on a MapLibre/WeMap instance. */
export async function registerHueMapIcons(
	map: HueSvgImageTarget,
): Promise<number> {
	let added = 0;
	for (const key of HUE_ALL_ICON_KEYS) {
		const spec = HUE_ICON_SPECS[key];
		if (map.hasImage?.(spec.id)) continue;
		try {
			const image = await loadHueMapIconImage(key);
			map.addImage(spec.id, image, { pixelRatio: 1 });
			added += 1;
		} catch {
			// Skip individual image failures so the rest of the map stays usable.
		}
	}
	return added;
}

const DIRECT_CATEGORY_MAP: Record<string, HueCategoryIconKey> = {
	// Coffee
	coffee: "coffee",
	cafe: "coffee",
	tea: "coffee",
	coffee_shop: "coffee",
	bubble_tea: "coffee",
	ca_phe: "coffee",
	quan_ca_phe: "coffee",

	// Restaurant / Food
	restaurant: "utensils",
	utensils: "utensils",
	food: "utensils",
	fast_food: "utensils",
	food_court: "utensils",
	bar: "utensils",
	pub: "utensils",
	biergarten: "utensils",
	bakery: "utensils",
	beverages: "utensils",
	confectionery: "utensils",
	pastry: "utensils",
	ice_cream: "utensils",
	chocolate: "utensils",
	nha_hang: "utensils",
	an_uong: "utensils",
	dining: "utensils",
	eatery: "utensils",

	// Hotel / Lodging
	hotel: "bed-double",
	bed_double: "bed-double",
	lodging: "bed-double",
	guest_house: "bed-double",
	hostel: "bed-double",
	motel: "bed-double",
	resort: "bed-double",
	apartment: "bed-double",
	chalet: "bed-double",
	homestay: "bed-double",
	khach_san: "bed-double",
	luu_tru: "bed-double",

	// Heritage / Tourism / Culture
	heritage: "landmark",
	landmark: "landmark",
	tourism: "landmark",
	culture: "landmark",
	attraction: "landmark",
	viewpoint: "landmark",
	view: "landmark",
	information: "landmark",
	ticket: "landmark",
	artwork: "landmark",
	travel_agency: "landmark",
	lighthouse: "landmark",
	museum: "landmark",
	gallery: "landmark",
	theatre: "landmark",
	arts_centre: "landmark",
	memorial: "landmark",
	monument: "landmark",
	ceremonial_gate: "landmark",
	obelisk: "landmark",
	stupa: "landmark",
	place_of_worship: "landmark",
	monastery: "landmark",
	grave_yard: "landmark",
	shrine: "landmark",
	temple: "landmark",
	pagoda: "landmark",
	palace: "landmark",
	citadel: "landmark",
	tomb: "landmark",
	historic: "landmark",
	di_tich: "landmark",
	du_lich: "landmark",
	van_hoa: "landmark",

	// Education
	education: "graduation-cap",
	graduation_cap: "graduation-cap",
	school: "graduation-cap",
	university: "graduation-cap",
	college: "graduation-cap",
	kindergarten: "graduation-cap",
	library: "graduation-cap",
	language_school: "graduation-cap",
	driver_training: "graduation-cap",
	research_institute: "graduation-cap",
	academy: "graduation-cap",
	giao_duc: "graduation-cap",

	// Health
	health: "hospital",
	hospital: "hospital",
	pharmacy: "hospital",
	clinic: "hospital",
	doctors: "hospital",
	dentist: "hospital",
	veterinary: "hospital",
	herbalist: "hospital",
	medical: "hospital",
	y_te: "hospital",

	// Business
	business: "building-2",
	building_2: "building-2",
	company: "building-2",
	companies: "building-2",
	enterprise: "building-2",
	office: "building-2",
	commercial: "building-2",
	finance: "building-2",
	bank: "building-2",
	atm: "building-2",
	shopping: "building-2",
	retail: "building-2",
	shop: "building-2",
	supermarket: "building-2",
	mall: "building-2",
	industrial: "building-2",
	doanh_nghiep: "building-2",
	cong_ty: "building-2",
};

const POI_GROUP_TO_ICON: Record<string, HueCategoryIconKey> = {
	food: "utensils",
	lodging: "bed-double",
	tourism: "landmark",
	culture: "landmark",
	education: "graduation-cap",
	health: "hospital",
	shopping: "building-2",
	finance: "building-2",
	industrial: "building-2",
	civic: "building-2",
	transport: "building-2",
	leisure: "landmark",
	other: "building-2",
};

function normalizeCategoryInput(raw: string): string {
	return raw
		.trim()
		.toLowerCase()
		.normalize("NFD")
		.replace(/\p{Diacritic}/gu, "")
		.replace(/đ/g, "d")
		.replace(/[\s-]+/g, "_");
}

/**
 * Maps a repo POI group, OSM kind, or company kind to one of the 7
 * standardized §4.2 category icon keys.
 */
export function mapCategoryToIconKey(
	categoryOrKind: string | null | undefined,
	dataset?: "pois" | "companies",
): HueIconKey {
	const raw = (categoryOrKind ?? "").trim();
	if (!raw) {
		return "building-2";
	}
	const normalized = normalizeCategoryInput(raw);
	const direct = DIRECT_CATEGORY_MAP[normalized];
	if (direct) return direct;

	const group = poiGroup(raw.toLowerCase());
	if (group !== "other") {
		return POI_GROUP_TO_ICON[group] ?? "building-2";
	}

	if (dataset === "companies") return "building-2";
	return "building-2";
}
