/**
 * Huế study — shareable workspace state in the URL (HUE-15).
 * Pure module: no React, no DOM, safe to unit test.
 *
 * A link carries only what differs from the defaults, so a plain visit stays
 * `/hue`. Every parameter is validated on its own: one bad value drops only
 * itself and the rest of the link still applies. The camera is written only
 * when the reader explicitly shares, so no location reaches the URL unasked.
 */

import type { Locale } from "../../lib/i18n/locale";
import { industries } from "./competition";
import { marketCategoryIds } from "./market-categories";
import type { Dataset, Layer } from "./model";
import {
	type CompanyEvidenceTier,
	type Coordinates,
	companyEvidenceTiers,
	type IndustrialFilter,
	initialPoints,
	type PointFilters,
	poiGroups,
	type Verification,
	verifications,
} from "./points";
import { initialRoads, type RoadFilters } from "./roads";
import {
	initialWards,
	type WardAdminType,
	type WardBinMode,
	type WardFilters,
	wardMetrics,
} from "./wards";

export type PoiMode = "points" | "clusters" | "heat";

/** `zoom: null` keeps whatever zoom the map already has. */
export type ShareCamera = { lon: number; lat: number; zoom: number | null };

export type ShareSelection = { dataset: Dataset; id: string };

export type ShareState = {
	visible: Record<Layer, boolean>;
	namedAlleyOnly: boolean;
	ward: WardFilters;
	compare: string[];
	points: PointFilters;
	roads: RoadFilters;
	selection: ShareSelection | null;
	camera: ShareCamera | null;
	/** Analysis centres from HUE-18, at most two. */
	surveyCenters: Coordinates[];
	/** Analysis radius in km, separate from the point-filter radius. */
	radiusKm: number | null;
	poiMode: PoiMode;
	/** OSM industry kind behind the point filters, so a link reopens the same view. */
	industryKind: string;
};

/** The hook owns the camera, so callers cannot put coordinates in the URL by accident. */
export type ShareViewState = Omit<ShareState, "camera">;

export const shareLayers: readonly Layer[] = [
	"city",
	"wards",
	"roads",
	"pois",
	"population",
	"companies",
];

export const shareDatasets: readonly Dataset[] = [
	"city",
	"wards",
	"roads",
	"pois",
	"companies",
];

export const poiModes: readonly PoiMode[] = ["points", "clusters", "heat"];

export const maxSurveyCenters = 2;

const adminTypes: readonly WardAdminType[] = ["all", "ward", "commune"];
const binModes: readonly WardBinMode[] = ["equal", "quantile"];
const industrialFilters: readonly IndustrialFilter[] = [
	"any",
	"inside",
	"outside",
	"unknown",
];
const metricKeys: readonly string[] = wardMetrics.map((metric) => metric.key);
const poiGroupIds: readonly string[] = poiGroups.map((group) => group.id);

const maxListLength = 60;
const maxTextLength = 120;
const maxIdLength = 200;
const zoomMin = 1;
const zoomMax = 22;
const radiusMin = 0.05;
const radiusMax = 50;

/**
 * A link may name a place and a radius without a centre: the place is then the
 * centre of its own circle. Only this band auto-centres, so a radius the reader
 * set by hand stays manual, and a centre stated in the link always wins.
 */
export const autoRadiusMinKm = 0.25;
export const autoRadiusMaxKm = 15;

export function defaultShareState(): ShareState {
	return {
		visible: {
			city: true,
			wards: true,
			roads: true,
			pois: true,
			population: false,
			companies: true,
		},
		namedAlleyOnly: false,
		ward: { ...initialWards, codes: [], bins: [] },
		compare: [],
		points: {
			...initialPoints,
			groups: [],
			kinds: [],
			verification: [],
			evidenceTiers: [],
			siteTypes: [],
			hiddenCategories: [],
			center: null,
			radiusKm: null,
		},
		roads: { ...initialRoads },
		selection: null,
		camera: null,
		surveyCenters: [],
		radiusKm: null,
		poiMode: "points",
		industryKind: "",
	};
}

export type ShareIssueReason = "invalid" | "unknown";

export type ShareIssue = {
	/** Parameter name, as it appears in the query string. */
	key: string;
	value: string;
	reason: ShareIssueReason;
};

export type ShareDecode = { state: ShareState; issues: ShareIssue[] };

/* --------------------------------------------------------------- primitives */

/** Trim, drop blanks and repeats, cap the item length and the list length. */
function splitList(
	value: string,
	maxLength = maxListLength,
	maxText = maxTextLength,
): string[] {
	const out: string[] = [];
	for (const raw of value.split(",")) {
		const entry = raw.trim();
		if (!entry || entry.length > maxText) continue;
		if (!out.includes(entry)) out.push(entry);
		if (out.length >= maxLength) break;
	}
	return out;
}

function inRange(value: number, min: number, max: number): boolean {
	return Number.isFinite(value) && value >= min && value <= max;
}

function sameList(a: readonly string[], b: readonly string[]): boolean {
	return a.length === b.length && a.every((entry, index) => entry === b[index]);
}

function parseCoordinates(value: string): Coordinates | null {
	const parts = value.split(",");
	if (parts.length !== 2 || parts.some((part) => !part.trim())) return null;
	const lon = Number(parts[0]);
	const lat = Number(parts[1]);
	if (!inRange(lon, -180, 180) || !inRange(lat, -90, 90)) return null;
	return { lon, lat };
}

function validCoordinates(center: Coordinates | null): center is Coordinates {
	return Boolean(
		center && inRange(center.lon, -180, 180) && inRange(center.lat, -90, 90),
	);
}

/** Values stay readable in a shared link; the parser accepts encoded ones too. */
function encodeValue(value: string): string {
	return encodeURIComponent(value)
		.replace(/%2C/gi, ",")
		.replace(/%3A/gi, ":")
		.replace(/%3B/gi, ";");
}

/* ------------------------------------------------- radius centre from a link */

export type AutoCenterInput = {
	/** Analysis radius the link carries; null when it names none. */
	radiusKm: number | null;
	/** Dataset of the linked selection, which has to be a place. */
	dataset: Dataset | null;
	/** Centres the link states outright; those always win. */
	explicitCenters: readonly Coordinates[];
	/** Coordinates of the selection once its file has loaded. */
	point: Coordinates | null;
};

/**
 * The centre a radius link implies, or null when it implies none. Deriving here
 * keeps the rule out of the hook and gives it one place to be tested.
 */
export function autoSurveyCenter({
	radiusKm,
	dataset,
	explicitCenters,
	point,
}: AutoCenterInput): Coordinates | null {
	if (explicitCenters.length) return null;
	if (!validCoordinates(point)) return null;
	if (dataset !== "pois" && dataset !== "companies") return null;
	if (radiusKm === null || !inRange(radiusKm, autoRadiusMinKm, autoRadiusMaxKm))
		return null;
	return { lon: point.lon, lat: point.lat };
}

/* ---------------------------------------------------------- centre consent */

/**
 * Canonical key for the two centres a share can carry. Two states with the same
 * key hold the same centres, so a comparison never depends on object identity.
 */
export function centersKey(
	surveyCenters: readonly Coordinates[],
	pointCenter: Coordinates | null,
): string {
	const circles = surveyCenters.map((center) => `${center.lon},${center.lat}`);
	const filter = pointCenter ? `${pointCenter.lon},${pointCenter.lat}` : "";
	return `${circles.join(";")}|${filter}`;
}

export type CenterConsent = {
	/** Centres the reader agreed to share by pressing share. */
	shared: string;
	/** Centres the link already carried when it opened. */
	link: string;
};

/**
 * A new link never emits the legacy `sel + radius` shape: a survey radius only
 * travels with the public centres it was drawn around. Old links still decode
 * through `autoSurveyCenter`.
 */
export function linkSafeShareState(state: ShareState): ShareState {
	const hasCenter = state.surveyCenters.some(validCoordinates);
	if (!hasCenter && state.radiusKm !== null)
		return { ...state, radiusKm: null };
	return state;
}

/**
 * The state a history entry may hold: centres reach the URL only after the
 * reader shares them, or when the link they opened already had them. A centre
 * derived from the link's own selection is never written back this way, and a
 * radius never travels without the public centre it belongs to.
 */
export function consentedShareState(
	state: ShareState,
	consent: CenterConsent,
): ShareState {
	const key = centersKey(state.surveyCenters, state.points.center);
	const allowed = key === consent.shared || key === consent.link;
	if (allowed) return linkSafeShareState(state);
	return linkSafeShareState({
		...state,
		surveyCenters: [],
		points: { ...state.points, center: null },
		radiusKm: null,
	});
}

/* ------------------------------------------------------------------- encode */

export function encodeShareState(state: ShareState): string {
	const base = defaultShareState();
	const pairs: string[] = [];
	const put = (key: string, value: string) => {
		pairs.push(`${key}=${encodeValue(value)}`);
	};
	const putText = (key: string, value: string) => {
		const text = value.trim().slice(0, maxTextLength);
		if (text) put(key, text);
	};
	const putEnum = (
		key: string,
		value: string,
		fallback: string,
		allowed: readonly string[],
	) => {
		if (value === fallback || !allowed.includes(value)) return;
		put(key, value);
	};
	const putNumber = (
		key: string,
		value: number | null,
		fallback: number | null,
		min: number,
		max: number,
	) => {
		if (value === null || value === fallback) return;
		if (inRange(value, min, max)) put(key, String(value));
	};
	const putList = (
		key: string,
		value: readonly string[],
		fallback: readonly string[],
	) => {
		const list = splitList(value.join(","));
		if (sameList(list, fallback)) return;
		put(key, list.join(","));
	};

	const shown = shareLayers.filter((layer) => state.visible[layer] === true);
	const baseShown = shareLayers.filter((layer) => base.visible[layer] === true);
	if (!sameList(shown, baseShown)) put("layers", shown.join(","));

	if (state.namedAlleyOnly) put("alley", "1");

	putList("ward", state.ward.codes, base.ward.codes);
	putList("compare", state.compare.slice(0, 5), base.compare);
	putEnum("metric", state.ward.metric, base.ward.metric, metricKeys);
	putNumber("classes", state.ward.binCount, base.ward.binCount, 5, 7);
	putEnum("binmode", state.ward.binMode, base.ward.binMode, binModes);
	putEnum("admin", state.ward.admin, base.ward.admin, adminTypes);
	if (state.ward.isolate) put("isolate", "1");
	putList(
		"bins",
		state.ward.bins.map((bin) => String(bin)),
		base.ward.bins.map((bin) => String(bin)),
	);
	putNumber("opacity", state.ward.opacity, base.ward.opacity, 0, 1);

	putList("groups", state.points.groups, base.points.groups);
	putList("kinds", state.points.kinds, base.points.kinds);
	putList("verify", state.points.verification, base.points.verification);
	putList(
		"evidence",
		state.points.evidenceTiers ?? [],
		base.points.evidenceTiers ?? [],
	);
	putList("sites", state.points.siteTypes, base.points.siteTypes);
	putList(
		"hidepoi",
		state.points.hiddenCategories,
		base.points.hiddenCategories,
	);
	putEnum(
		"industrial",
		state.points.industrial,
		base.points.industrial,
		industrialFilters,
	);
	if (state.points.includeReview) put("review", "1");
	if (state.points.establishmentsOnly) put("establish", "1");
	if (validCoordinates(state.points.center)) {
		put("poicenter", `${state.points.center.lon},${state.points.center.lat}`);
	}
	putNumber(
		"poiradius",
		state.points.radiusKm,
		base.points.radiusKm,
		radiusMin,
		radiusMax,
	);

	putText("road", state.roads.kind);
	putText("roadq", state.roads.query);
	putText("roadward", state.roads.ward);

	if (state.selection && shareDatasets.includes(state.selection.dataset)) {
		const id = state.selection.id.trim().slice(0, maxIdLength);
		if (id) put("sel", `${state.selection.dataset}:${id}`);
	}

	if (state.camera) {
		const { lon, lat, zoom } = state.camera;
		const placeable = inRange(lon, -180, 180) && inRange(lat, -90, 90);
		const zoomable = zoom === null || inRange(zoom, zoomMin, zoomMax);
		if (placeable && zoomable) {
			put("lon", String(lon));
			put("lat", String(lat));
			if (zoom !== null) put("zoom", String(zoom));
		}
	}

	const survey = state.surveyCenters
		.filter(validCoordinates)
		.slice(0, maxSurveyCenters);
	if (survey.length)
		put(
			"survey",
			survey.map((center) => `${center.lon},${center.lat}`).join(";"),
		);

	putNumber("radius", state.radiusKm, base.radiusKm, radiusMin, radiusMax);
	putEnum("poimode", state.poiMode, base.poiMode, poiModes);
	putText("industry", state.industryKind);

	return pairs.join("&");
}

/* ------------------------------------------------------------------- decode */

export function decodeShareState(search: string): ShareDecode {
	const params = new URLSearchParams(
		search.startsWith("?") ? search.slice(1) : search,
	);
	const state = defaultShareState();
	const issues: ShareIssue[] = [];

	const invalid = (key: string, value: string | null) => {
		issues.push({ key, value: value ?? "", reason: "invalid" });
	};
	const unknown = (key: string, value: string) => {
		issues.push({ key, value, reason: "unknown" });
	};

	const readFlag = (key: string): boolean | undefined => {
		if (!params.has(key)) return undefined;
		const value = params.get(key) ?? "";
		if (value === "1") return true;
		if (value === "0") return false;
		invalid(key, value);
		return undefined;
	};
	const readNumber = (
		key: string,
		min: number,
		max: number,
	): number | null | undefined => {
		if (!params.has(key)) return undefined;
		const value = params.get(key) ?? "";
		const parsed = Number(value);
		if (!value.trim() || !inRange(parsed, min, max)) {
			invalid(key, value);
			return null;
		}
		return parsed;
	};
	const readInteger = (
		key: string,
		min: number,
		max: number,
	): number | null | undefined => {
		const parsed = readNumber(key, min, max);
		if (parsed === undefined || parsed === null) return parsed;
		if (!Number.isInteger(parsed)) {
			invalid(key, params.get(key) ?? "");
			return null;
		}
		return parsed;
	};
	const readEnum = <T extends string>(
		key: string,
		allowed: readonly T[],
	): T | undefined => {
		if (!params.has(key)) return undefined;
		const value = params.get(key) ?? "";
		if ((allowed as readonly string[]).includes(value)) return value as T;
		unknown(key, value);
		return undefined;
	};
	const readList = (key: string, allowed?: readonly string[]): string[] => {
		const raw = params.get(key) ?? "";
		const list = splitList(raw);
		if (!allowed) return list;
		const kept: string[] = [];
		for (const entry of list) {
			if (allowed.includes(entry)) kept.push(entry);
			else unknown(key, entry);
		}
		return kept;
	};

	if (params.has("layers")) {
		const shown = new Set(readList("layers", shareLayers));
		if (shown.size || params.get("layers") === "")
			state.visible = {
				city: shown.has("city"),
				wards: shown.has("wards"),
				roads: shown.has("roads"),
				pois: shown.has("pois"),
				population: shown.has("population"),
				companies: shown.has("companies"),
			};
	}

	state.namedAlleyOnly = readFlag("alley") ?? state.namedAlleyOnly;

	state.ward.codes = readList("ward").filter((code) => {
		if (/^\d{5}$/.test(code)) return true;
		invalid("ward", code);
		return false;
	});
	for (const code of readList("compare")) {
		if (/^\d{5}$/.test(code) && state.compare.length < 5)
			state.compare.push(code);
		else invalid("compare", code);
	}
	state.ward.metric = readEnum("metric", metricKeys) ?? state.ward.metric;
	state.ward.binCount = readInteger("classes", 5, 7) ?? state.ward.binCount;
	state.ward.binMode = readEnum("binmode", binModes) ?? state.ward.binMode;
	state.ward.admin = readEnum("admin", adminTypes) ?? state.ward.admin;
	state.ward.isolate = readFlag("isolate") ?? state.ward.isolate;
	state.ward.bins = readList("bins")
		.map((bin) => Number(bin))
		.filter((bin) => {
			if (Number.isInteger(bin) && bin >= 0 && bin < state.ward.binCount)
				return true;
			invalid("bins", String(bin));
			return false;
		});
	state.ward.opacity = readNumber("opacity", 0, 1) ?? state.ward.opacity;

	state.points.groups = readList("groups", poiGroupIds);
	state.points.kinds = readList("kinds");
	state.points.verification = readList(
		"verify",
		verifications,
	) as Verification[];
	state.points.evidenceTiers = readList(
		"evidence",
		companyEvidenceTiers,
	) as CompanyEvidenceTier[];
	state.points.siteTypes = readList("sites");
	state.points.hiddenCategories = readList("hidepoi", marketCategoryIds);
	state.points.industrial =
		readEnum("industrial", industrialFilters) ?? state.points.industrial;
	state.points.includeReview = readFlag("review") ?? state.points.includeReview;
	state.points.establishmentsOnly =
		readFlag("establish") ?? state.points.establishmentsOnly;
	if (params.has("poicenter")) {
		const raw = params.get("poicenter") ?? "";
		const center = parseCoordinates(raw);
		if (center) state.points.center = center;
		else invalid("poicenter", raw);
	}
	state.points.radiusKm = readNumber("poiradius", radiusMin, radiusMax) ?? null;

	state.roads.kind = params.get("road")?.trim().slice(0, maxTextLength) ?? "";
	state.roads.query = params.get("roadq")?.trim().slice(0, maxTextLength) ?? "";
	state.roads.ward =
		params.get("roadward")?.trim().slice(0, maxTextLength) ?? "";

	if (params.has("sel")) {
		const raw = params.get("sel") ?? "";
		const separator = raw.indexOf(":");
		const dataset = raw.slice(0, separator);
		const id = raw
			.slice(separator + 1)
			.trim()
			.slice(0, maxIdLength);
		if (
			separator > 0 &&
			id &&
			(shareDatasets as readonly string[]).includes(dataset)
		)
			state.selection = { dataset: dataset as Dataset, id };
		else invalid("sel", raw);
	}

	const lon = readNumber("lon", -180, 180);
	const lat = readNumber("lat", -90, 90);
	const zoom = readNumber("zoom", zoomMin, zoomMax);
	if (typeof lon === "number" && typeof lat === "number") {
		state.camera = {
			lon,
			lat,
			zoom: typeof zoom === "number" ? zoom : null,
		};
	}

	if (params.has("survey")) {
		const raw = params.get("survey") ?? "";
		const centers: Coordinates[] = [];
		const parts = raw.split(";").filter((part) => part.trim());
		for (const part of parts) {
			const center = parseCoordinates(part.trim());
			if (!center) {
				invalid("survey", part.trim());
				continue;
			}
			if (
				centers.length < maxSurveyCenters &&
				!centers.some((c) => c.lon === center.lon && c.lat === center.lat)
			)
				centers.push(center);
			else invalid("survey", part.trim());
		}
		state.surveyCenters = centers;
	}

	state.radiusKm = readNumber("radius", radiusMin, radiusMax) ?? null;
	state.poiMode = readEnum("poimode", poiModes) ?? state.poiMode;
	state.industryKind = readEnum("industry", industries) ?? "";

	return { state, issues };
}

/* ---------------------------------------------------------------- link build */

/** A public scan is identified by the feature, never by private coordinates. */
export function publicScan(
	params: URLSearchParams,
	selection: ShareSelection | null,
) {
	const values = params.getAll("scanKm");
	if (
		!selection ||
		!["pois", "companies"].includes(selection.dataset) ||
		params.getAll("sel").length !== 1 ||
		params.has("survey") ||
		params.has("radius") ||
		values.length !== 1 ||
		!/^[125]$/.test(values[0])
	)
		return null;
	return Number(values[0]);
}

/** Only carry public navigation context, never arbitrary private query values. */
export function scanLink(
	href: string,
	selection: ShareSelection | null,
	km: number | null,
) {
	const source = new URL(href);
	const state = km
		? decodeShareState(source.search).state
		: defaultShareState();
	const url = new URL(
		shareUrl(href, {
			...state,
			selection,
			camera: null,
			radiusKm: null,
			surveyCenters: [],
			points: { ...state.points, center: null },
		}),
	);
	for (const key of ["lang", "locale", "extra"]) {
		const value = source.searchParams.get(key);
		if (value && /^[a-zA-Z0-9_-]{1,32}$/.test(value))
			url.searchParams.set(key, value);
	}
	if (km) url.searchParams.set("scanKm", String(km));
	if (/^#[\w-]+$/.test(source.hash)) url.hash = source.hash;
	return url.href;
}
/** Replace a location's query and hash with the state, keeping only its path. */
export function shareUrl(href: string, state: ShareState): string {
	const path = href.split(/[?#]/)[0] ?? "";
	const query = encodeShareState(state);
	return query ? `${path}?${query}` : path;
}

/* -------------------------------------------------------------------- copy */

export type ShareCopy = {
	button: string;
	hint: string;
	copied: string;
	manual: string;
	failed: string;
	invalidParams: string;
	missingSelection: string;
	historyPlaceOnly: string;
};

export const shareCopy: Record<Locale, ShareCopy> = {
	vi: {
		button: "Chia sẻ trạng thái bản đồ",
		hint: "Liên kết vùng phân tích ghi tâm công khai theo thứ tự A/B, bán kính, lựa chọn, lớp và bộ lọc ảnh hưởng kết quả. Không ghi vị trí GPS, ghi chú, ảnh, dữ liệu tài chính hay tâm riêng chưa được chia sẻ; tọa độ camera chỉ được thêm khi bạn bấm chia sẻ.",
		copied: "Đã sao chép liên kết vùng phân tích.",
		manual:
			"Trình duyệt không cho sao chép tự động. Hãy sao chép liên kết vùng phân tích ở ô bên dưới.",
		failed:
			"Không sao chép được liên kết. Bạn vẫn có thể chép tay liên kết vùng phân tích từ ô chia sẻ.",
		invalidParams:
			"Một số tham số trong liên kết không hợp lệ nên đã bị bỏ qua. Các phần còn lại vẫn được áp dụng.",
		missingSelection:
			"Đối tượng trong liên kết không có trong dữ liệu đang tải, nên lựa chọn đã được bỏ.",
		historyPlaceOnly:
			"Thanh địa chỉ hiện không ghi tâm phân tích chưa được chia sẻ; nếu có lựa chọn thì liên kết chỉ mở địa điểm an toàn. Bấm chia sẻ để sao chép liên kết vùng phân tích.",
	},
	en: {
		button: "Share the map state",
		hint: "The analysis area link records public centres in A/B order, radius, selection, layers and filters that affect results. It never records GPS, notes, photos, financial data or unshared private centres; camera coordinates are added only after you press share.",
		copied: "The analysis area link was copied.",
		manual:
			"The browser blocked the copy. Copy the analysis area link from the field below instead.",
		failed:
			"The link could not be copied. You can copy the analysis area link by hand from the share field.",
		invalidParams:
			"Some link parameters were invalid and were ignored. The rest of the state still applied.",
		missingSelection:
			"The selected feature is not in the data that loaded, so the selection was cleared.",
		historyPlaceOnly:
			"The address bar omits the unshared analysis centre; if a place is selected, the link opens only that safe place. Press share to copy the analysis area link.",
	},
};
