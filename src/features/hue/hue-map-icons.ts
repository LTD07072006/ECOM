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
	/** V5 silhouette; selected pins and featured seals retain their dedicated form. */
	shape: "circle" | "square" | "rounded" | "diamond" | "company" | "pin";
};

/** Exact §4.2 standardized category palette and geometry specification. */
export const HUE_ICON_SPECS: Record<HueIconKey, HueMapIconSpec> = {
	coffee: {
		key: "coffee",
		id: "hue-icon-coffee",
		color: "#B0511B",
		label: { vi: "Cà phê", en: "Coffee" },
		size: 12,
		strokeWidth: 1.5,
		anchor: "center",
		shape: "circle",
	},
	utensils: {
		key: "utensils",
		id: "hue-icon-utensils",
		color: "#9A4A2E",
		label: { vi: "Nhà hàng", en: "Restaurant" },
		size: 12,
		strokeWidth: 1.5,
		anchor: "center",
		shape: "square",
	},
	"bed-double": {
		key: "bed-double",
		id: "hue-icon-bed-double",
		color: "#086B60",
		label: { vi: "Khách sạn", en: "Hotel" },
		size: 12,
		strokeWidth: 1.5,
		anchor: "center",
		shape: "rounded",
	},
	landmark: {
		key: "landmark",
		id: "hue-icon-landmark",
		color: "#7D2419",
		label: { vi: "Di tích", en: "Heritage" },
		size: 12,
		strokeWidth: 1.5,
		anchor: "center",
		shape: "diamond",
	},
	"building-2": {
		key: "building-2",
		id: "hue-icon-building-2",
		color: "#174B68",
		label: { vi: "Doanh nghiệp", en: "Business" },
		size: 16,
		strokeWidth: 2,
		anchor: "center",
		shape: "company",
	},
	"graduation-cap": {
		key: "graduation-cap",
		id: "hue-icon-graduation-cap",
		color: "#0891B2",
		label: { vi: "Giáo dục", en: "Education" },
		size: 12,
		strokeWidth: 1.5,
		anchor: "center",
		shape: "square",
	},
	hospital: {
		key: "hospital",
		id: "hue-icon-hospital",
		color: "#C62828",
		label: { vi: "Y tế", en: "Health" },
		size: 12,
		strokeWidth: 1.5,
		anchor: "center",
		shape: "square",
	},
	"map-pin": {
		key: "map-pin",
		id: "hue-icon-map-pin",
		color: "#0F766E",
		label: { vi: "Đang chọn", en: "Selected" },
		size: 38,
		strokeWidth: 2,
		anchor: "bottom",
		shape: "pin",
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

	const cx = px / 2;
	const inset = px * 0.12;
	const body =
		spec.shape === "circle"
			? `<circle cx="${cx}" cy="${cx}" r="${cx - inset}" fill="${spec.color}" stroke="#FFFFFF" stroke-width="${spec.strokeWidth}"/>`
			: spec.shape === "diamond"
				? `<path d="M${cx} ${inset} ${px - inset} ${cx} ${cx} ${px - inset} ${inset} ${cx}Z" fill="${spec.color}" stroke="#FFFFFF" stroke-width="${spec.strokeWidth}" stroke-linejoin="round"/>`
				: spec.shape === "company"
					? `<circle cx="${cx}" cy="${cx}" r="${cx - inset}" fill="#FFFFFF" stroke="${spec.color}" stroke-width="${px * 0.16}"/><circle cx="${cx}" cy="${cx}" r="${px * 0.18}" fill="${spec.color}"/>`
					: `<rect x="${inset}" y="${inset}" width="${px - inset * 2}" height="${px - inset * 2}" rx="${spec.shape === "rounded" ? px * 0.28 : px * 0.12}" fill="${spec.color}" stroke="#FFFFFF" stroke-width="${spec.strokeWidth}"/>`;
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${px} ${px}" fill="none">${body}</svg>`;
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
