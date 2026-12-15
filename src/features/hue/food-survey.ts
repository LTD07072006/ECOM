/**
 * HUE-31 – HUE-35 and BS-01 — Huế food survey: the dish catalogue, venue
 * candidates matched on OSM names, serving hours kept apart from opening hours,
 * and verified price observations with comparable statistics per ward.
 * Pure module: no React, no DOM, no network, safe to unit test.
 *
 * A candidate exists because a venue's OSM name contains a dish token. That is a
 * name match, never a confirmed menu, and no dish is attached to a venue from its
 * OSM kind. A price appears only when someone recorded an observation with
 * evidence, a comparable portion, a unit and a date; an observation with a
 * serving window nobody confirmed stays in its own "unknown" bucket.
 *
 * Dish names are the specification's HUE-31 catalogue. Nothing here converts
 * solar to lunar dates, so the vegetarian layer never claims a rằm or mùng một.
 */
import type { Data, Selection } from "./model";
import { pointProperties } from "./points";
import { normalizeText } from "./workspace-search";

/* --------------------------------------------------------------- dishes */

export const dishGroups = [
	{ id: "bun", vi: "Bún", en: "Noodle soups" },
	{ id: "com", vi: "Cơm", en: "Rice" },
	{ id: "banh", vi: "Bánh", en: "Cakes and pancakes" },
	{ id: "nuong", vi: "Món nướng", en: "Grilled" },
	{ id: "che", vi: "Chè", en: "Sweet soups" },
	{ id: "uong", vi: "Đồ uống", en: "Drinks" },
	{ id: "dac-san", vi: "Đặc sản", en: "Specialities" },
	{ id: "hai-san", vi: "Hải sản", en: "Seafood" },
	{ id: "chay", vi: "Ẩm thực chay", en: "Vegetarian" },
	{ id: "cung-dinh", vi: "Cung đình", en: "Court cuisine" },
] as const;

export type DishGroupId = (typeof dishGroups)[number]["id"];

export type Dish = {
	id: string;
	group: DishGroupId;
	vi: string;
	en: string;
	/**
	 * Name tokens matched against an OSM venue name after diacritics are dropped.
	 * Matched per whole word, so "chè" never matches "Cherry".
	 */
	tokens: readonly string[];
};

/**
 * The HUE-31 catalogue, transcribed. The anchor dish of BS-01 is `com-hen`, the
 * one the tourism portal ties to Cồn Hến.
 */
export const dishes: readonly Dish[] = [
	{
		id: "bun-bo",
		group: "bun",
		vi: "Bún bò Huế",
		en: "Bún bò Huế",
		tokens: ["bun bo"],
	},
	{
		id: "bun-hen",
		group: "bun",
		vi: "Bún hến",
		en: "Clam noodle soup",
		tokens: ["bun hen"],
	},
	{
		id: "bun-thit-nuong",
		group: "bun",
		vi: "Bún thịt nướng",
		en: "Grilled pork noodles",
		tokens: ["bun thit nuong"],
	},
	{
		id: "com-hen",
		group: "com",
		vi: "Cơm hến",
		en: "Clam rice",
		tokens: ["com hen"],
	},
	{
		id: "com-am-phu",
		group: "com",
		vi: "Cơm âm phủ",
		en: "Cơm âm phủ",
		tokens: ["com am phu"],
	},
	{
		id: "com-cung-dinh",
		group: "cung-dinh",
		vi: "Cơm cung đình",
		en: "Court rice",
		tokens: ["com cung dinh"],
	},
	{
		id: "banh-beo",
		group: "banh",
		vi: "Bánh bèo",
		en: "Bánh bèo",
		tokens: ["banh beo"],
	},
	{
		id: "banh-nam",
		group: "banh",
		vi: "Bánh nậm",
		en: "Bánh nậm",
		tokens: ["banh nam"],
	},
	{
		id: "banh-loc",
		group: "banh",
		vi: "Bánh lọc",
		en: "Bánh lọc",
		tokens: ["banh loc"],
	},
	{
		id: "banh-khoai",
		group: "banh",
		vi: "Bánh khoái",
		en: "Bánh khoái",
		tokens: ["banh khoai"],
	},
	{
		id: "banh-ram-it",
		group: "banh",
		vi: "Bánh ram ít",
		en: "Bánh ram ít",
		tokens: ["banh ram it"],
	},
	{
		id: "nem-lui",
		group: "nuong",
		vi: "Nem lụi",
		en: "Nem lụi",
		tokens: ["nem lui"],
	},
	{
		id: "thit-nuong",
		group: "nuong",
		vi: "Thịt nướng",
		en: "Grilled pork",
		tokens: ["thit nuong"],
	},
	{
		id: "che-bot-loc",
		group: "che",
		vi: "Chè bột lọc heo quay",
		en: "Tapioca and roast pork sweet soup",
		tokens: ["che bot loc"],
	},
	{
		id: "che-hat-sen",
		group: "che",
		vi: "Chè hạt sen",
		en: "Lotus seed sweet soup",
		tokens: ["che hat sen"],
	},
	{
		id: "che-dau-ngu",
		group: "che",
		vi: "Chè đậu ngự",
		en: "Chè đậu ngự",
		tokens: ["che dau ngu"],
	},
	{
		id: "ca-phe-muoi",
		group: "uong",
		vi: "Cà phê muối",
		en: "Salted coffee",
		tokens: ["ca phe muoi"],
	},
	{
		id: "tra-cung-dinh",
		group: "uong",
		vi: "Trà cung đình",
		en: "Court tea",
		tokens: ["tra cung dinh"],
	},
	{
		id: "tra-sen",
		group: "uong",
		vi: "Trà sen",
		en: "Lotus tea",
		tokens: ["tra sen"],
	},
	{
		id: "me-xung",
		group: "dac-san",
		vi: "Mè xửng",
		en: "Mè xửng",
		tokens: ["me xung"],
	},
	{
		id: "tom-chua",
		group: "dac-san",
		vi: "Tôm chua",
		en: "Pickled shrimp",
		tokens: ["tom chua"],
	},
	{
		id: "tre-hue",
		group: "dac-san",
		vi: "Tré Huế",
		en: "Tré Huế",
		tokens: ["tre hue"],
	},
	{
		id: "nem-hue",
		group: "dac-san",
		vi: "Nem Huế",
		en: "Nem Huế",
		tokens: ["nem hue"],
	},
	{
		id: "hai-san-dam-pha",
		group: "hai-san",
		vi: "Món hải sản đầm phá",
		en: "Lagoon seafood",
		tokens: ["hai san"],
	},
	{
		id: "com-chay",
		group: "chay",
		vi: "Cơm chay",
		en: "Vegetarian rice",
		tokens: ["com chay"],
	},
	{
		id: "bun-chay",
		group: "chay",
		vi: "Bún chay",
		en: "Vegetarian noodles",
		tokens: ["bun chay"],
	},
	{
		id: "banh-chay",
		group: "chay",
		vi: "Bánh chay",
		en: "Vegetarian bánh",
		tokens: ["banh chay"],
	},
];

export function dish(id: string): Dish | null {
	return dishes.find((entry) => entry.id === id) ?? null;
}

export function dishGroup(id: DishGroupId): (typeof dishGroups)[number] {
	return dishGroups.find((entry) => entry.id === id) ?? dishGroups[0];
}

/** Venue kinds that can serve a dish; other kinds are never a food candidate. */
export const foodKinds: readonly string[] = [
	"restaurant",
	"cafe",
	"fast_food",
	"bar",
	"pub",
	"ice_cream",
	"bakery",
	"food_court",
];

/* ----------------------------------------------------------- candidates */

export type Candidate = {
	selection: Selection;
	id: string;
	name: string;
	kind: string;
	ward: string;
	/** OSM opening hours of the venue — never the hours the dish is served. */
	openingHours: string | null;
	/** Dishes whose name token this venue name contains. */
	dishIds: readonly string[];
};

const candidateLimit = 400;

/** Whole-word containment on the diacritic-free name. */
function namesDish(normalized: string, token: string): boolean {
	return ` ${normalized} `.includes(` ${token} `);
}

/**
 * Real POIs whose OSM name contains a dish token. `dishIds` empty means every
 * catalogue dish; the result is a candidate list for the map, not a menu.
 */
export function candidates(
	data: Data,
	dishIds: readonly string[] = [],
): Candidate[] {
	const wanted =
		dishIds.length > 0
			? dishes.filter((entry) => dishIds.includes(entry.id))
			: dishes;
	const found: Candidate[] = [];
	for (const feature of data.pois?.features ?? []) {
		if (found.length >= candidateLimit) break;
		const properties = pointProperties(feature);
		if (!properties.id || !properties.name) continue;
		if (!foodKinds.includes(properties.kind)) continue;
		const normalized = normalizeText(properties.name);
		const matched = wanted
			.filter((entry) =>
				entry.tokens.some((token) => namesDish(normalized, token)),
			)
			.map((entry) => entry.id);
		if (matched.length === 0) continue;
		found.push({
			selection: { dataset: "pois", feature },
			id: properties.id,
			name: properties.name,
			kind: properties.kind,
			ward: properties.ward,
			openingHours: properties.openingHours,
			dishIds: matched,
		});
	}
	return found;
}

/** The feature a stored observation points at, so details open on the real POI. */
export function locateFeature(data: Data, placeId: string): Selection | null {
	const features: GeoJSON.Feature[] = data.pois?.features ?? [];
	const feature = features.find(
		(entry) => pointProperties(entry).id === placeId,
	);
	return feature ? { dataset: "pois", feature } : null;
}

/* ------------------------------------------------- serving versus opening */

export const mealWindows = [
	{ id: "morning", vi: "Buổi sáng", en: "Morning", from: 5, to: 11 },
	{ id: "lunch", vi: "Buổi trưa", en: "Midday", from: 11, to: 14 },
	{ id: "afternoon", vi: "Buổi chiều", en: "Afternoon", from: 14, to: 18 },
	{ id: "evening", vi: "Buổi tối", en: "Evening", from: 18, to: 23 },
] as const;

export type MealWindowId = (typeof mealWindows)[number]["id"];

/** Hours of the day the dish is still served, 0–24; distinct from opening hours. */
export type ServingWindow = { from: number; to: number };

function hourIn(hour: number, from: number, to: number): boolean {
	return from <= to ? hour >= from && hour < to : hour >= from || hour < to;
}

/** An unknown serving window never satisfies a time filter. */
export function servingMatches(
	serving: ServingWindow | null,
	windowIds: readonly MealWindowId[],
): boolean {
	if (windowIds.length === 0) return true;
	if (serving === null) return false;
	return mealWindows
		.filter((entry) => windowIds.includes(entry.id))
		.some((entry) => {
			for (let hour = entry.from; hour < entry.to; hour += 1) {
				if (hourIn(hour, serving.from, serving.to)) return true;
			}
			return false;
		});
}

export type ServingBuckets<T> = {
	matched: T[];
	/** Serving hours nobody confirmed: reported apart, never as a match. */
	unknown: T[];
	outside: T[];
};

export function servingBuckets<T>(
	items: readonly T[],
	servingOf: (item: T) => ServingWindow | null,
	windowIds: readonly MealWindowId[],
): ServingBuckets<T> {
	const buckets: ServingBuckets<T> = { matched: [], unknown: [], outside: [] };
	for (const item of items) {
		const serving = servingOf(item);
		if (serving === null) {
			buckets.unknown.push(item);
		} else if (servingMatches(serving, windowIds)) {
			buckets.matched.push(item);
		} else {
			buckets.outside.push(item);
		}
	}
	return buckets;
}

export function servingLabel(serving: ServingWindow): string {
	const two = (hour: number) => `${String(hour).padStart(2, "0")}:00`;
	return `${two(serving.from)}–${two(serving.to)}`;
}

/* ---------------------------------------------------------- observations */

export const portions = [
	{ id: "nho", vi: "Nhỏ", en: "Small" },
	{ id: "vua", vi: "Vừa", en: "Regular" },
	{ id: "lon", vi: "Lớn", en: "Large" },
	{ id: "chia-se", vi: "Phần chia sẻ", en: "Shared" },
	{ id: "khong-ro", vi: "Không rõ", en: "Unknown" },
] as const;

export type PortionId = (typeof portions)[number]["id"];

export const priceUnits = [
	{ id: "to", vi: "tô", en: "bowl" },
	{ id: "dia", vi: "đĩa", en: "plate" },
	{ id: "suat", vi: "suất", en: "serving" },
	{ id: "ly", vi: "ly", en: "cup" },
	{ id: "cai", vi: "cái", en: "piece" },
	{ id: "phan", vi: "phần", en: "portion" },
] as const;

export type PriceUnitId = (typeof priceUnits)[number]["id"];

export const evidenceKinds = [
	{ id: "thuc-dia", vi: "Quan sát tại chỗ", en: "On site" },
	{ id: "thuc-don", vi: "Thực đơn được phép chụp", en: "Permitted menu photo" },
	{ id: "co-so", vi: "Cơ sở xác nhận", en: "Confirmed by the venue" },
	{ id: "nguon-khac", vi: "Nguồn công khai khác", en: "Other public source" },
] as const;

export type EvidenceKind = (typeof evidenceKinds)[number]["id"];

export type Evidence = {
	kind: EvidenceKind;
	/** Where the figure came from, in the surveyor's own words. */
	note: string;
	/** When it was checked, yyyy-mm-dd. */
	at: string;
};

export const chayKinds = [
	{ id: "thuan-chay", vi: "Thuần chay", en: "Fully vegetarian" },
	{ id: "co-mon-chay", vi: "Có món chay", en: "Has vegetarian dishes" },
] as const;

export type ChayKind = (typeof chayKinds)[number]["id"];

/** HUE-34: a vegetarian-only day is not the same venue as an every-day one. */
export const chayDays = [
	{ id: "hang-ngay", vi: "Mở hàng ngày", en: "Open every day" },
	{ id: "chi-ngay-chay", vi: "Chỉ mở ngày chay", en: "Vegetarian days only" },
	{ id: "khong-ro", vi: "Chưa rõ", en: "Not confirmed" },
] as const;

export type ChayDaysId = (typeof chayDays)[number]["id"];

/** HUE-35: a self-declared founding year is not an independently documented one. */
export const brandSources = [
	{ id: "tu-cong-bo", vi: "Cơ sở tự công bố", en: "Venue's own claim" },
	{
		id: "tai-lieu-doc-lap",
		vi: "Tài liệu độc lập",
		en: "Independent document",
	},
] as const;

export type BrandSource = (typeof brandSources)[number]["id"];

export type FoodObservation = {
	id: string;
	placeId: string;
	placeName: string;
	ward: string;
	dishId: string;
	priceVnd: number;
	portion: PortionId;
	unit: PriceUnitId;
	/** Day the price was observed, yyyy-mm-dd. */
	observedOn: string;
	/** Serving hours for this dish, null when nobody confirmed them. */
	serving: ServingWindow | null;
	/** Null means the figure is unverified and stays out of every statistic. */
	evidence: Evidence | null;
	chay: { kind: ChayKind; days: ChayDaysId } | null;
	brand: { foundedYear: number; source: BrandSource } | null;
	note: string;
};

export type ObservationDraft = {
	placeId: string;
	dishId: string;
	price: string;
	portion: PortionId;
	unit: PriceUnitId;
	observedOn: string;
	servingFrom: string;
	servingTo: string;
	evidenceKind: EvidenceKind;
	evidenceNote: string;
	chayKind: ChayKind | "";
	chayDays: ChayDaysId | "";
	brandYear: string;
	brandSource: BrandSource | "";
	note: string;
};

export const initialDraft = (observedOn: string): ObservationDraft => ({
	placeId: "",
	dishId: "",
	price: "",
	portion: "vua",
	unit: "to",
	observedOn,
	servingFrom: "",
	servingTo: "",
	evidenceKind: "thuc-dia",
	evidenceNote: "",
	chayKind: "",
	chayDays: "",
	brandYear: "",
	brandSource: "",
	note: "",
});

export type DraftProblem =
	| "place"
	| "dish"
	| "price"
	| "observedOn"
	| "serving"
	| "evidence"
	| "consent";

const isoDate = /^\d{4}-\d{2}-\d{2}$/;

function hourValue(raw: string): number | null {
	if (raw.trim() === "") return null;
	const hour = Number(raw);
	if (!Number.isInteger(hour) || hour < 0 || hour > 24) return null;
	return hour;
}

/**
 * Validates a draft against a real candidate. Every refusal is a reason code, so
 * the component owns both languages and nothing is saved half-filled.
 */
export function draftProblem(
	draft: ObservationDraft,
	consent: boolean,
): DraftProblem | null {
	if (draft.placeId.trim() === "") return "place";
	if (draft.dishId.trim() === "") return "dish";
	const price = Number(draft.price.replace(/[^\d]/g, ""));
	if (!Number.isFinite(price) || price <= 0) return "price";
	if (!isoDate.test(draft.observedOn)) return "observedOn";
	const from = hourValue(draft.servingFrom);
	const to = hourValue(draft.servingTo);
	if (draft.servingFrom.trim() !== "" || draft.servingTo.trim() !== "") {
		if (from === null || to === null || from === to) return "serving";
	}
	if (draft.evidenceNote.trim().length < 3) return "evidence";
	if (!consent) return "consent";
	return null;
}

/** `null` serving means unknown; an unset evidence note keeps the row unverified. */
export function observationFrom(
	draft: ObservationDraft,
	place: { placeId: string; placeName: string; ward: string },
): FoodObservation {
	const price = Number(draft.price.replace(/[^\d]/g, ""));
	const from = hourValue(draft.servingFrom);
	const to = hourValue(draft.servingTo);
	const brandYear = Number(draft.brandYear);
	return {
		id: `${place.placeId}|${draft.dishId}|${draft.observedOn}|${price}`,
		placeId: place.placeId,
		placeName: place.placeName,
		ward: place.ward,
		dishId: draft.dishId,
		priceVnd: price,
		portion: draft.portion,
		unit: draft.unit,
		observedOn: draft.observedOn,
		serving: from === null || to === null ? null : { from, to },
		evidence: {
			kind: draft.evidenceKind,
			note: draft.evidenceNote.trim(),
			at: draft.observedOn,
		},
		chay:
			draft.chayKind === ""
				? null
				: {
						kind: draft.chayKind,
						days: draft.chayDays === "" ? "khong-ro" : draft.chayDays,
					},
		brand:
			Number.isInteger(brandYear) &&
			brandYear > 1800 &&
			draft.brandSource !== ""
				? { foundedYear: brandYear, source: draft.brandSource }
				: null,
		note: draft.note.trim(),
	};
}

/* ------------------------------------------------------------- the store */

export const foodSurveyStorageKey = "hue-food-survey";
/** The specification's own target range; the local store refuses to grow past it. */
export const maxObservations = 500;

export type FoodSurveyStore = {
	/** Consent to keep observations on this device only. */
	consent: boolean;
	observations: FoodObservation[];
};

export const emptyStore = (): FoodSurveyStore => ({
	consent: false,
	observations: [],
});

const idSet = new Set<string>(dishes.map((entry) => entry.id));
const portionSet = new Set<string>(portions.map((entry) => entry.id));
const unitSet = new Set<string>(priceUnits.map((entry) => entry.id));
const evidenceSet = new Set<string>(evidenceKinds.map((entry) => entry.id));
const chayKindSet = new Set<string>(chayKinds.map((entry) => entry.id));
const chayDaysSet = new Set<string>(chayDays.map((entry) => entry.id));
const brandSet = new Set<string>(brandSources.map((entry) => entry.id));

function text(value: unknown): string {
	return typeof value === "string" ? value : "";
}

function enumOf<T extends string>(set: Set<string>, value: unknown): T | null {
	return typeof value === "string" && set.has(value) ? (value as T) : null;
}

function servingOf(value: unknown): ServingWindow | null {
	if (!value || typeof value !== "object") return null;
	const raw = value as Record<string, unknown>;
	const from = raw.from;
	const to = raw.to;
	if (typeof from !== "number" || typeof to !== "number") return null;
	if (!Number.isInteger(from) || !Number.isInteger(to)) return null;
	if (from < 0 || from > 24 || to < 0 || to > 24 || from === to) return null;
	return { from, to };
}

function evidenceOf(value: unknown): Evidence | null {
	if (!value || typeof value !== "object") return null;
	const raw = value as Record<string, unknown>;
	const kind = enumOf<EvidenceKind>(evidenceSet, raw.kind);
	const note = text(raw.note).trim();
	if (kind === null || note === "") return null;
	return { kind, note, at: text(raw.at) };
}

function observationOf(value: unknown): FoodObservation | null {
	if (!value || typeof value !== "object") return null;
	const raw = value as Record<string, unknown>;
	const dishId = enumOf<string>(idSet, raw.dishId);
	const portion = enumOf<PortionId>(portionSet, raw.portion);
	const unit = enumOf<PriceUnitId>(unitSet, raw.unit);
	const placeId = text(raw.placeId);
	const observedOn = text(raw.observedOn);
	const priceVnd = raw.priceVnd;
	if (dishId === null || portion === null || unit === null) return null;
	if (placeId === "" || !isoDate.test(observedOn)) return null;
	if (
		typeof priceVnd !== "number" ||
		!Number.isFinite(priceVnd) ||
		priceVnd <= 0
	)
		return null;
	const chayRaw = raw.chay;
	const chay =
		chayRaw && typeof chayRaw === "object"
			? (() => {
					const entry = chayRaw as Record<string, unknown>;
					const kind = enumOf<ChayKind>(chayKindSet, entry.kind);
					return kind === null
						? null
						: {
								kind,
								days: enumOf<ChayDaysId>(chayDaysSet, entry.days) ?? "khong-ro",
							};
				})()
			: null;
	const brandRaw = raw.brand;
	const brand =
		brandRaw && typeof brandRaw === "object"
			? (() => {
					const entry = brandRaw as Record<string, unknown>;
					const source = enumOf<BrandSource>(brandSet, entry.source);
					const year = entry.foundedYear;
					if (source === null || typeof year !== "number") return null;
					if (!Number.isInteger(year) || year < 1800) return null;
					return { foundedYear: year, source };
				})()
			: null;
	return {
		id: text(raw.id),
		placeId,
		placeName: text(raw.placeName),
		ward: text(raw.ward),
		dishId,
		priceVnd,
		portion,
		unit,
		observedOn,
		serving: servingOf(raw.serving),
		evidence: evidenceOf(raw.evidence),
		chay,
		brand,
		note: text(raw.note),
	};
}

/** Tolerates an absent, corrupt or older stored value; never throws. */
export function parseFoodSurvey(raw: string | null): FoodSurveyStore {
	if (!raw) return emptyStore();
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		return emptyStore();
	}
	if (!parsed || typeof parsed !== "object") return emptyStore();
	const record = parsed as Record<string, unknown>;
	const observations = Array.isArray(record.observations)
		? record.observations
				.map(observationOf)
				.filter((entry): entry is FoodObservation => entry !== null)
				.slice(0, maxObservations)
		: [];
	return { consent: record.consent === true, observations };
}

/** Adds or replaces one observation by id, keeping earlier order. */
export function saveObservation(
	store: FoodSurveyStore,
	observation: FoodObservation,
): FoodSurveyStore {
	const index = store.observations.findIndex(
		(entry) => entry.id === observation.id,
	);
	const observations =
		index < 0
			? [...store.observations, observation].slice(0, maxObservations)
			: store.observations.map((entry, at) =>
					at === index ? observation : entry,
				);
	return { consent: true, observations };
}

export function removeObservation(
	store: FoodSurveyStore,
	id: string,
): FoodSurveyStore {
	return {
		...store,
		observations: store.observations.filter((entry) => entry.id !== id),
	};
}

/* ------------------------------------------------------------ statistics */

export type ComparableKey = string;

/** Dish and portion and unit together; unequal portions are never pooled. */
export function comparableKey(observation: {
	dishId: string;
	portion: PortionId;
	unit: PriceUnitId;
}): ComparableKey {
	return `${observation.dishId}|${observation.portion}|${observation.unit}`;
}

function quantile(sorted: readonly number[], fraction: number): number {
	if (sorted.length === 1) return sorted[0];
	const position = (sorted.length - 1) * fraction;
	const lower = Math.floor(position);
	const upper = Math.ceil(position);
	if (lower === upper) return sorted[lower];
	return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
}

export type WardPrice = {
	ward: string;
	n: number;
	medianVnd: number;
	minVnd: number;
	maxVnd: number;
};

export type PriceStats = {
	key: ComparableKey;
	dishId: string;
	portion: PortionId;
	unit: PriceUnitId;
	/** Sample size: every figure below comes from these rows only. */
	n: number;
	meanVnd: number;
	medianVnd: number;
	minVnd: number;
	maxVnd: number;
	p25Vnd: number;
	p75Vnd: number;
	firstObservedOn: string;
	lastObservedOn: string;
	wards: readonly WardPrice[];
};

function wardPrices(rows: readonly FoodObservation[]): WardPrice[] {
	const byWard = new Map<string, number[]>();
	for (const row of rows) {
		const ward = row.ward === "" ? "—" : row.ward;
		byWard.set(ward, [...(byWard.get(ward) ?? []), row.priceVnd]);
	}
	return [...byWard.entries()]
		.map(([ward, prices]) => {
			const sorted = [...prices].sort((a, b) => a - b);
			return {
				ward,
				n: sorted.length,
				medianVnd: quantile(sorted, 0.5),
				minVnd: sorted[0],
				maxVnd: sorted[sorted.length - 1],
			};
		})
		.sort((a, b) => b.n - a.n || a.ward.localeCompare(b.ward));
}

/**
 * Unverified rows and rows that cannot be pooled are dropped. `since` keeps only
 * observations from that day onwards, so a fresh campaign does not mix old prices.
 */
export function priceStatistics(
	observations: readonly FoodObservation[],
	options: { since?: string | null } = {},
): PriceStats[] {
	const since = options.since ?? null;
	const groups = new Map<ComparableKey, FoodObservation[]>();
	for (const observation of observations) {
		if (observation.evidence === null) continue;
		if (!Number.isFinite(observation.priceVnd) || observation.priceVnd <= 0)
			continue;
		if (since !== null && observation.observedOn < since) continue;
		const key = comparableKey(observation);
		groups.set(key, [...(groups.get(key) ?? []), observation]);
	}
	return [...groups.entries()]
		.map(([key, rows]) => {
			const sorted = rows.map((row) => row.priceVnd).sort((a, b) => a - b);
			const dates = rows.map((row) => row.observedOn).sort();
			const first = rows[0];
			return {
				key,
				dishId: first.dishId,
				portion: first.portion,
				unit: first.unit,
				n: sorted.length,
				meanVnd: Math.round(
					sorted.reduce((sum, value) => sum + value, 0) / sorted.length,
				),
				medianVnd: quantile(sorted, 0.5),
				minVnd: sorted[0],
				maxVnd: sorted[sorted.length - 1],
				p25Vnd: quantile(sorted, 0.25),
				p75Vnd: quantile(sorted, 0.75),
				firstObservedOn: dates[0],
				lastObservedOn: dates[dates.length - 1],
				wards: wardPrices(rows),
			};
		})
		.sort((a, b) => b.n - a.n || a.key.localeCompare(b.key));
}

export type ChayRow = {
	kind: ChayKind;
	days: ChayDaysId;
	n: number;
	places: readonly string[];
};

/** HUE-34: vegetarian-only venues stay separate from every-day ones. */
export function chaySummary(
	observations: readonly FoodObservation[],
): ChayRow[] {
	const rows = new Map<string, { row: ChayRow; places: Set<string> }>();
	for (const observation of observations) {
		if (observation.evidence === null || observation.chay === null) continue;
		const key = `${observation.chay.kind}|${observation.chay.days}`;
		const existing = rows.get(key);
		const places = existing?.places ?? new Set<string>();
		places.add(observation.placeId);
		rows.set(key, {
			row: {
				kind: observation.chay.kind,
				days: observation.chay.days,
				n: (existing?.row.n ?? 0) + 1,
				places: [],
			},
			places,
		});
	}
	return [...rows.values()]
		.map(({ row, places }) => ({
			...row,
			places: [...places].sort((a, b) => a.localeCompare(b)),
		}))
		.sort((a, b) => b.n - a.n || a.kind.localeCompare(b.kind));
}

export type BrandRow = {
	placeId: string;
	placeName: string;
	ward: string;
	foundedYear: number;
	source: BrandSource;
	checkedOn: string;
	evidenceNote: string;
};

/**
 * HUE-35: one row per place, and an independently documented year wins over the
 * venue's own claim for the same place.
 */
export function brandRows(
	observations: readonly FoodObservation[],
): BrandRow[] {
	const rows = new Map<string, BrandRow>();
	for (const observation of observations) {
		if (observation.evidence === null || observation.brand === null) continue;
		const previous = rows.get(observation.placeId);
		if (previous?.source === "tai-lieu-doc-lap") continue;
		rows.set(observation.placeId, {
			placeId: observation.placeId,
			placeName: observation.placeName,
			ward: observation.ward,
			foundedYear: observation.brand.foundedYear,
			source: observation.brand.source,
			checkedOn: observation.evidence.at,
			evidenceNote: observation.evidence.note,
		});
	}
	return [...rows.values()].sort(
		(a, b) =>
			a.foundedYear - b.foundedYear || a.placeName.localeCompare(b.placeName),
	);
}

/* --------------------------------------------------------------- filters */

export const priceBands = [
	{
		id: "duoi-30",
		vi: "Dưới 30.000đ",
		en: "Under 30,000đ",
		min: 0,
		max: 30000,
	},
	{
		id: "30-70",
		vi: "30.000–70.000đ",
		en: "30,000–70,000đ",
		min: 30000,
		max: 70000,
	},
	{
		id: "70-150",
		vi: "70.000–150.000đ",
		en: "70,000–150,000đ",
		min: 70000,
		max: 150000,
	},
	{
		id: "tren-150",
		vi: "Trên 150.000đ",
		en: "Above 150,000đ",
		min: 150000,
		max: null,
	},
] as const;

export type PriceBandId = (typeof priceBands)[number]["id"];

export type FoodFilters = {
	dishIds: readonly string[];
	priceBandId: PriceBandId | null;
	windows: readonly MealWindowId[];
	verifiedOnly: boolean;
	chayOnly: boolean;
};

export const initialFilters: FoodFilters = {
	dishIds: [],
	priceBandId: null,
	windows: [],
	verifiedOnly: true,
	chayOnly: false,
};

export function inBand(priceVnd: number, bandId: PriceBandId | null): boolean {
	if (bandId === null) return true;
	const band = priceBands.find((entry) => entry.id === bandId);
	if (!band) return true;
	return priceVnd >= band.min && (band.max === null || priceVnd < band.max);
}

/** Dish, price band, verification and vegetarian scope. Time is applied apart. */
export function matchesFilters(
	observation: FoodObservation,
	filters: FoodFilters,
): boolean {
	if (filters.verifiedOnly && observation.evidence === null) return false;
	if (filters.chayOnly && observation.chay === null) return false;
	if (
		filters.dishIds.length > 0 &&
		!filters.dishIds.includes(observation.dishId)
	) {
		return false;
	}
	return inBand(observation.priceVnd, filters.priceBandId);
}

export type FilteredObservations = {
	rows: readonly FoodObservation[];
	buckets: ServingBuckets<FoodObservation>;
};

export function filterObservations(
	observations: readonly FoodObservation[],
	filters: FoodFilters,
): FilteredObservations {
	const rows = observations.filter((entry) => matchesFilters(entry, filters));
	return {
		rows,
		buckets: servingBuckets(rows, (entry) => entry.serving, filters.windows),
	};
}
