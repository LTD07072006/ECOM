/**
 * Fieldwork plan — the local sheet a person carries to one bridge corridor: the
 * ordered stops, the access/parking/delivery checks, the draft summary and the
 * consent gate in front of a real route.
 *
 * Everything here is local. The plan is stored as published point references
 * plus the visitor's own ticks and notes; no coordinate and no note ever leaves
 * the device, and no note is turned into a submitted survey. A straight line is
 * never called a route: the only two answers are a provider line and an explicit
 * estimate.
 */

import type { Locale } from "../../../lib/i18n/locale";
import { type Industry, isIndustry } from "../competition";
import { parseCoordinates } from "../coordinates";
import {
	type HueRoute,
	type HueRouteBody,
	type HueRouteClientResult,
	hueRouteInsideCity,
	hueRoutePresets,
	hueRouteStraightLine,
	toHueRoute,
} from "../hue-routing";
import type { Data, Selection } from "../model";
import {
	type Coordinates,
	coordinatesOf,
	distanceKm,
	kindLabel,
	pointProperties,
} from "../points";
import { wardNames } from "../roads";

export const fieldPlanKey = "hue-fieldwork-plan-v1";
export const fieldworkHandoffKey = "hue-compare-fieldwork-handoff-v1";

/** More stops than this is a van day, not one survey sheet. */
export const fieldStopLimit = 6;

const maxIdLength = 64;
const maxNameLength = 120;
const deliveryLimit = 80;
const rentLimit = 80;
const notesLimit = 600;
const approachLimit = 120;
const surveyedAtLimit = 40;
const checklistItemLimit = 140;
const maxChecklistItems = 8;

/** A person cannot count more than this at one doorway in one part of a day. */
export const footfallLimit = 10_000;

/** Frontage beyond this is a compound, not a shop front. */
export const frontageLimitMetres = 1_000;

export const compareSiteSlots = ["A", "B", "C"] as const;
export type CompareSiteSlot = (typeof compareSiteSlots)[number];

export const floodStatuses = [
	"",
	"none",
	"localized",
	"frequent",
	"unknown",
] as const;
export type FloodStatus = (typeof floodStatuses)[number];

export const floodStatusLabels: Record<FloodStatus, Record<Locale, string>> = {
	"": { vi: "Chưa ghi nhận", en: "Not recorded" },
	none: { vi: "Chưa ghi nhận ngập", en: "No flooding observed" },
	localized: {
		vi: "Ngập cục bộ khi mưa lớn",
		en: "Localized heavy-rain flooding",
	},
	frequent: {
		vi: "Thường ngập mùa mưa / lũ",
		en: "Frequent seasonal flooding",
	},
	unknown: {
		vi: "Chưa rõ — cần hỏi thêm dân địa phương",
		en: "Unknown — verify with locals",
	},
};

/**
 * Map-derived attributes carried from Compare or the published layers.
 * Always tagged `source: "map"` so it is never confused with on-site readings.
 */
export type FieldMapAttributes = {
	source: "map";
	slot?: CompareSiteSlot;
	poiId: string | null;
	name: string;
	coordinates: Coordinates;
	ward?: string;
	wardName?: string;
	industry?: Industry;
	radiusKm?: number;
	checklist?: string[];
};

/**
 * Extended on-site observations entered by the visitor during fieldwork.
 * Always tagged `source: "field"` to distinguish from map attributes.
 */
export type FieldObservationMeta = {
	source: "field";
	/** Approach direction / street flow observed at the site. */
	approachDirection: string;
	/** Date and time of the on-site survey (local string or ISO timestamp). */
	surveyedAt: string;
	/** On-site flood / drainage status observed or reported locally. */
	floodStatus: FloodStatus;
};

/** The parts of the day a visitor can actually stand and count. */
export const footfallBuckets = ["morning", "midday", "evening"] as const;
export type FootfallBucket = (typeof footfallBuckets)[number];
export type FootfallCounts = Record<FootfallBucket, number | null>;

export const emptyFootfall = (): FootfallCounts => ({
	morning: null,
	midday: null,
	evening: null,
});

/**
 * One stop as stored: either a published POI id (`dataset: "pois"`) or a
 * custom/nudged Compare pin (`dataset: "custom"`), plus what the visitor writes
 * on site. `access` and `parking` mean somebody stood there and looked; the
 * rent, frontage, approach direction, survey timestamp, flood status and counts
 * are readings taken on site, not map estimates.
 */
export type FieldStop = {
	dataset: "pois" | "custom";
	id: string;
	access: boolean;
	parking: boolean;
	/** Delivery window as written on site, e.g. "7–9h" — never derived. */
	delivery: string;
	/** Rent as the site states it, e.g. "12 triệu/tháng"; blank when not known. */
	rent: string;
	/** Frontage in metres written on site; null until measured. */
	frontage: number | null;
	/** Visitors counted in each part of the day; null means not counted. */
	footfall: FootfallCounts;
	/** Local note. Stays on the device; it is never sent anywhere. */
	notes: string;
	/** Observed approach direction (user field observation, `source: "field"`). */
	approachDirection?: string;
	/** Survey date/time recorded on site (`source: "field"`). */
	surveyedAt?: string;
	/** Flood/drainage status recorded on site (`source: "field"`). */
	floodStatus?: FloodStatus;
	/** Map-derived metadata carried from Compare or custom pin (`source: "map"`). */
	mapAttributes?: FieldMapAttributes;
};

export type FieldPlanRow = FieldStop & {
	name: string;
	kind: string;
	ward: string;
	wardName: string;
	coordinates: Coordinates;
	/** True for custom/nudged pins without a published OSM POI ID. */
	isCustom: boolean;
	/** Explicit map-derived attributes (`source: "map"`). */
	mapSource: FieldMapAttributes;
	/** Explicit on-site observation metadata (`source: "field"`). */
	fieldSource: FieldObservationMeta;
};

export const fieldTasks = [
	"access",
	"parking",
	"delivery",
	"frontage",
	"footfall",
	"notes",
] as const;
export type FieldTaskKey = (typeof fieldTasks)[number];

/** Site-specific verification checklist for Compare → Fieldwork handoff (P1.4). */
export const siteVerificationTasks = [
	"frontage",
	"parking",
	"approachDirection",
	"access",
	"surveyedAt",
	"floodStatus",
] as const;
export type SiteVerificationTaskKey = (typeof siteVerificationTasks)[number];

/** Rent is written down only when the site states it, so it is never "missing". */
export type FieldLabelKey =
	| FieldTaskKey
	| "rent"
	| "approachDirection"
	| "surveyedAt"
	| "floodStatus";

const trimmed = (value: unknown, limit: number): string =>
	typeof value === "string" ? value.trim().slice(0, limit) : "";

/** A count typed on site: a whole number inside the observed range, or null. */
export function readFootfallCount(raw: string): number | null {
	const text = raw.trim();
	if (!/^\d{1,5}$/.test(text)) return null;
	const value = Number(text);
	return value > footfallLimit ? null : value;
}

/** A frontage typed on site: positive metres, one decimal, never a guess. */
export function readFrontageMetres(raw: string): number | null {
	const text = raw.trim();
	if (!/^\d{1,4}(?:[.,]\d)?$/.test(text)) return null;
	const value = Number(text.replace(",", "."));
	if (!Number.isFinite(value) || value <= 0 || value > frontageLimitMetres)
		return null;
	return Math.round(value * 10) / 10;
}

function storedCount(value: unknown): number | null {
	return typeof value === "number" &&
		Number.isInteger(value) &&
		value >= 0 &&
		value <= footfallLimit
		? value
		: null;
}

function storedFrontage(value: unknown): number | null {
	return typeof value === "number" &&
		Number.isFinite(value) &&
		value > 0 &&
		value <= frontageLimitMetres
		? Math.round(value * 10) / 10
		: null;
}

function storedFootfall(value: unknown): FootfallCounts {
	const counts = emptyFootfall();
	if (!value || typeof value !== "object") return counts;
	const row = value as Record<string, unknown>;
	for (const bucket of footfallBuckets)
		counts[bucket] = storedCount(row[bucket]);
	return counts;
}

/** Accepts the wrapped shape this module writes and a bare array. */
function storedRows(parsed: unknown): unknown[] {
	if (Array.isArray(parsed)) return parsed;
	const wrapped = (parsed as { stops?: unknown } | null)?.stops;
	return Array.isArray(wrapped) ? wrapped : [];
}

function validCoordinates(value: unknown): Coordinates | null {
	if (!value || typeof value !== "object") return null;
	const record = value as { lon?: unknown; lat?: unknown };
	if (
		typeof record.lon !== "number" ||
		typeof record.lat !== "number" ||
		!Number.isFinite(record.lon) ||
		!Number.isFinite(record.lat) ||
		Math.abs(record.lon) > 180 ||
		Math.abs(record.lat) > 90
	) {
		return null;
	}
	return { lon: record.lon, lat: record.lat };
}

function storedSlot(value: unknown): CompareSiteSlot | undefined {
	return typeof value === "string" &&
		(compareSiteSlots as readonly string[]).includes(value)
		? (value as CompareSiteSlot)
		: undefined;
}

function storedFloodStatus(value: unknown): FloodStatus {
	return typeof value === "string" &&
		(floodStatuses as readonly string[]).includes(value)
		? (value as FloodStatus)
		: "";
}

function storedChecklist(value: unknown): string[] | undefined {
	if (!Array.isArray(value)) return undefined;
	const items: string[] = [];
	for (const entry of value) {
		const text = trimmed(entry, checklistItemLimit);
		if (text && !items.includes(text)) items.push(text);
		if (items.length >= maxChecklistItems) break;
	}
	return items.length ? items : undefined;
}

function storedMapAttributes(value: unknown): FieldMapAttributes | undefined {
	if (!value || typeof value !== "object") return undefined;
	const raw = value as Record<string, unknown>;
	const coordinates = validCoordinates(raw.coordinates);
	if (!coordinates) return undefined;
	const poiIdRaw = trimmed(raw.poiId, maxIdLength);
	const slot = storedSlot(raw.slot);
	const name = trimmed(raw.name, maxNameLength);
	const ward = trimmed(raw.ward, 16);
	const wardName = trimmed(raw.wardName, maxNameLength);
	const industryRaw = trimmed(raw.industry, 32);
	const industry = isIndustry(industryRaw) ? industryRaw : undefined;
	const radiusKm =
		typeof raw.radiusKm === "number" &&
		Number.isFinite(raw.radiusKm) &&
		raw.radiusKm >= 0.05 &&
		raw.radiusKm <= 50
			? raw.radiusKm
			: undefined;
	const checklist = storedChecklist(raw.checklist);
	return {
		source: "map",
		...(slot ? { slot } : {}),
		poiId: poiIdRaw || null,
		name,
		coordinates,
		...(ward ? { ward } : {}),
		...(wardName ? { wardName } : {}),
		...(industry ? { industry } : {}),
		...(radiusKm !== undefined ? { radiusKm } : {}),
		...(checklist ? { checklist } : {}),
	};
}

/** Reads a stored plan without inventing an entry or a coordinate. */
export function readFieldPlan(raw: string | null): FieldStop[] {
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw ?? "[]");
	} catch {
		return [];
	}
	const rows = storedRows(parsed);
	const seen = new Set<string>();
	const stops: FieldStop[] = [];
	for (const row of rows) {
		if (!row || typeof row !== "object") continue;
		const value = row as Record<string, unknown>;
		if (value.dataset !== "pois" && value.dataset !== "custom") continue;
		const id = trimmed(value.id, maxIdLength + 1);
		if (!id || id.length > maxIdLength || seen.has(id)) continue;
		const mapAttributes = storedMapAttributes(value.mapAttributes);
		if (value.dataset === "custom" && !mapAttributes) continue;
		seen.add(id);
		const approachDirection = trimmed(value.approachDirection, approachLimit);
		const surveyedAt = trimmed(value.surveyedAt, surveyedAtLimit);
		const floodStatus = storedFloodStatus(value.floodStatus);
		const stop: FieldStop = {
			dataset: value.dataset,
			id,
			access: value.access === true,
			parking: value.parking === true,
			delivery: trimmed(value.delivery, deliveryLimit),
			rent: trimmed(value.rent, rentLimit),
			frontage: storedFrontage(value.frontage),
			footfall: storedFootfall(value.footfall),
			notes: trimmed(value.notes, notesLimit),
		};
		if (approachDirection) stop.approachDirection = approachDirection;
		if (surveyedAt) stop.surveyedAt = surveyedAt;
		if (floodStatus) stop.floodStatus = floodStatus;
		if (mapAttributes) stop.mapAttributes = mapAttributes;
		stops.push(stop);
		if (stops.length >= fieldStopLimit) break;
	}
	return stops;
}

export function writeFieldPlan(stops: readonly FieldStop[]): string {
	return JSON.stringify(stops.slice(0, fieldStopLimit));
}

/**
 * Names for the stored references. A published POI id the loaded POI layer does
 * not carry is reported rather than drawn from memory; custom/nudged Compare
 * pins resolve from their explicit `source: "map"` attributes.
 */
export function resolveFieldPlan(
	data: Data,
	stops: readonly FieldStop[],
): { rows: FieldPlanRow[]; missing: string[] } {
	const names = wardNames(data);
	const byId = new Map<string, GeoJSON.Feature>();
	for (const feature of data.pois?.features ?? []) {
		const props = pointProperties(feature);
		if (props.id && !byId.has(props.id)) byId.set(props.id, feature);
	}
	const rows: FieldPlanRow[] = [];
	const missing: string[] = [];
	for (const stop of stops) {
		const fieldSource: FieldObservationMeta = {
			source: "field",
			approachDirection: stop.approachDirection ?? "",
			surveyedAt: stop.surveyedAt ?? "",
			floodStatus: stop.floodStatus ?? "",
		};

		if (stop.dataset === "custom") {
			const attrs = stop.mapAttributes;
			if (!attrs || !validCoordinates(attrs.coordinates)) {
				missing.push(stop.id);
				continue;
			}
			const wardCode = attrs.ward ?? "";
			const resolvedWardName =
				(wardCode ? names.get(wardCode) : undefined) ??
				attrs.wardName ??
				wardCode;
			const displayName =
				attrs.name || (attrs.slot ? `Điểm ${attrs.slot}` : "Ghim tùy chỉnh");
			const mapSource: FieldMapAttributes = {
				...attrs,
				source: "map",
				poiId: null,
				name: displayName,
				...(wardCode ? { ward: wardCode } : {}),
				...(resolvedWardName ? { wardName: resolvedWardName } : {}),
			};
			rows.push({
				...stop,
				name: displayName,
				kind: attrs.industry ?? "custom",
				ward: wardCode,
				wardName: resolvedWardName,
				coordinates: attrs.coordinates,
				isCustom: true,
				mapSource,
				fieldSource,
			});
			continue;
		}

		const feature = byId.get(stop.id);
		const coordinates = feature ? coordinatesOf(feature) : null;
		const props = feature ? pointProperties(feature) : null;
		if (!feature || !coordinates || !props) {
			missing.push(stop.id);
			continue;
		}
		const resolvedWardName = names.get(props.ward) ?? props.ward;
		const mapSource: FieldMapAttributes = {
			...(stop.mapAttributes ?? {}),
			source: "map",
			poiId: stop.id,
			name: props.name,
			coordinates,
			ward: props.ward,
			wardName: resolvedWardName,
		};
		rows.push({
			...stop,
			name: props.name,
			kind: props.kind,
			ward: props.ward,
			wardName: resolvedWardName,
			coordinates,
			isCustom: false,
			mapSource,
			fieldSource,
		});
	}
	return { rows, missing };
}

/** A stop needs a name and a published id, so the route endpoint accepts it. */
export function canStop(selection: Selection | null): boolean {
	if (!selection || selection.dataset !== "pois") return false;
	const props = pointProperties(selection.feature);
	return Boolean(props.id && props.name);
}

export function addFieldStop(
	stops: readonly FieldStop[],
	selection: Selection | null,
): FieldStop[] {
	if (!canStop(selection) || !selection) return [...stops];
	const id = pointProperties(selection.feature).id;
	if (stops.some((stop) => stop.id === id) || stops.length >= fieldStopLimit)
		return [...stops];
	return [
		...stops,
		{
			dataset: "pois",
			id,
			access: false,
			parking: false,
			delivery: "",
			rent: "",
			frontage: null,
			footfall: emptyFootfall(),
			notes: "",
		},
	];
}

export function removeFieldStop(
	stops: readonly FieldStop[],
	id: string,
): FieldStop[] {
	return stops.filter((stop) => stop.id !== id);
}

/** Moves one stop by `delta` places; the ends stay put. */
export function moveFieldStop(
	stops: readonly FieldStop[],
	id: string,
	delta: number,
): FieldStop[] {
	const from = stops.findIndex((stop) => stop.id === id);
	if (from < 0) return [...stops];
	const to = Math.max(0, Math.min(stops.length - 1, from + delta));
	if (to === from) return [...stops];
	const next = [...stops];
	const [moved] = next.splice(from, 1);
	next.splice(to, 0, moved);
	return next;
}

export type FieldStopPatch = Partial<
	Pick<
		FieldStop,
		| "access"
		| "parking"
		| "delivery"
		| "rent"
		| "notes"
		| "approachDirection"
		| "surveyedAt"
		| "floodStatus"
	>
> & {
	frontage?: number | null;
	/** Only the buckets given change; the rest keep their reading. */
	footfall?: Partial<FootfallCounts>;
};

export function setFieldStop(
	stops: readonly FieldStop[],
	id: string,
	patch: FieldStopPatch,
): FieldStop[] {
	return stops.map((stop) => {
		if (stop.id !== id) return stop;
		const footfall = emptyFootfall();
		for (const bucket of footfallBuckets)
			footfall[bucket] =
				patch.footfall?.[bucket] === undefined
					? stop.footfall[bucket]
					: storedCount(patch.footfall[bucket]);
		const next: FieldStop = {
			...stop,
			access: patch.access ?? stop.access,
			parking: patch.parking ?? stop.parking,
			delivery:
				patch.delivery === undefined
					? stop.delivery
					: trimmed(patch.delivery, deliveryLimit),
			rent:
				patch.rent === undefined ? stop.rent : trimmed(patch.rent, rentLimit),
			frontage:
				patch.frontage === undefined
					? stop.frontage
					: storedFrontage(patch.frontage),
			footfall,
			notes:
				patch.notes === undefined
					? stop.notes
					: trimmed(patch.notes, notesLimit),
		};
		if (patch.approachDirection !== undefined) {
			const clean = trimmed(patch.approachDirection, approachLimit);
			if (clean) next.approachDirection = clean;
			else delete next.approachDirection;
		}
		if (patch.surveyedAt !== undefined) {
			const clean = trimmed(patch.surveyedAt, surveyedAtLimit);
			if (clean) next.surveyedAt = clean;
			else delete next.surveyedAt;
		}
		if (patch.floodStatus !== undefined) {
			const clean = storedFloodStatus(patch.floodStatus);
			if (clean) next.floodStatus = clean;
			else delete next.floodStatus;
		}
		return next;
	});
}

export const fieldTaskLabels: Record<FieldLabelKey, Record<Locale, string>> = {
	access: { vi: "Lối vào", en: "Entrance" },
	parking: { vi: "Chỗ dừng xe", en: "Parking" },
	delivery: { vi: "Khung giờ giao hàng", en: "Delivery window" },
	frontage: { vi: "Mặt tiền đo tại chỗ", en: "Frontage on site" },
	footfall: { vi: "Lưu lượng đếm tại chỗ", en: "Footfall counted" },
	rent: { vi: "Giá thuê ghi tại chỗ", en: "Rent as stated" },
	notes: { vi: "Ghi chú tại chỗ", en: "On-site note" },
	approachDirection: { vi: "Hướng tiếp cận", en: "Approach direction" },
	surveyedAt: { vi: "Ngày giờ khảo sát", en: "Survey date & time" },
	floodStatus: { vi: "Tình trạng ngập", en: "Flood status" },
};

export const footfallLabels: Record<FootfallBucket, Record<Locale, string>> = {
	morning: { vi: "sáng", en: "morning" },
	midday: { vi: "trưa", en: "midday" },
	evening: { vi: "chiều", en: "evening" },
};

/** The checks still empty on a sheet: what is left after the trip. */
export function missingFieldTasks(stop: FieldStop): FieldTaskKey[] {
	return fieldTasks.filter((task) => {
		if (task === "access" || task === "parking") return !stop[task];
		if (task === "frontage") return stop.frontage === null;
		if (task === "footfall")
			return footfallBuckets.every((bucket) => stop.footfall[bucket] === null);
		return !stop[task].length;
	});
}

/**
 * Site-specific verification checklist still open for Compare → Fieldwork stops:
 * frontage, parking, approach direction, entrance, survey timestamp, flood status.
 */
export function missingSiteVerificationTasks(
	stop: FieldStop,
): SiteVerificationTaskKey[] {
	return siteVerificationTasks.filter((task) => {
		if (task === "access" || task === "parking") return !stop[task];
		if (task === "frontage") return stop.frontage === null;
		if (task === "approachDirection") return !stop.approachDirection?.trim();
		if (task === "surveyedAt") return !stop.surveyedAt?.trim();
		return !stop.floodStatus;
	});
}

/* ------------------------------------------- Compare → Fieldwork handoff */

export type CompareHandoffSite = {
	slot: CompareSiteSlot;
	/** Published OSM POI id when available; null/omitted for custom/nudged pins. */
	poiId?: string | null;
	name?: string;
	coordinates: Coordinates;
	ward?: string;
	wardName?: string;
	/** Site-specific verification checklist items from Compare. */
	checklist?: string[];
};

export type CompareFieldworkHandoff = {
	version: 1;
	createdAt: string;
	industry: Industry;
	radiusKm: number;
	sites: CompareHandoffSite[];
	/** Non-private recommended first stop slot from Compare when a clear leader exists. */
	preferredSlot?: CompareSiteSlot;
	/** Validated site id (`poiId` or `customStopId`) matching `sites`. */
	preferredSiteId?: string;
};

export type FieldworkHandoffInput = {
	sites: readonly CompareHandoffSite[];
	industry?: Industry;
	radiusKm?: number;
	wards?: readonly string[];
	createdAt?: string;
	preferredSlot?: CompareSiteSlot;
	preferredSiteId?: string;
};

export type CompareUrlFallback = {
	industry: Industry;
	radiusKm: number;
	wards: string[];
	sites: CompareHandoffSite[];
	rejectedCount: number;
	preferredSlot?: CompareSiteSlot;
};

type StorageLike = {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem?(key: string): void;
};

export type HandoffStoragePair = {
	session?: StorageLike | null;
	local?: StorageLike | null;
};

/** Deterministic ID for a custom/nudged Compare site without a published OSM POI ID. */
export function customStopId(
	slot: CompareSiteSlot | undefined,
	coordinates: Coordinates,
): string {
	const prefix = slot ? `custom:${slot}` : "custom:pin";
	return `${prefix}:${coordinates.lat.toFixed(6)},${coordinates.lon.toFixed(6)}`.slice(
		0,
		maxIdLength,
	);
}

/** Standard site-verification checklist items for Compare → Fieldwork handoff. */
export function defaultSiteChecklist(locale: Locale): string[] {
	if (locale === "vi") {
		return [
			"Đo mặt tiền thực tế (m)",
			"Kiểm tra chỗ dừng / đỗ xe",
			"Ghi nhận hướng tiếp cận & chiều giao thông",
			"Kiểm tra lối vào & độ khuất tầm nhìn",
			"Ghi ngày giờ khảo sát thực tế",
			"Hỏi tình trạng ngập mưa lớn / lũ quanh khu vực",
		];
	}
	return [
		"Measure actual frontage (m)",
		"Check parking and turning space",
		"Note approach direction and traffic flow",
		"Verify entrance visibility and access",
		"Record survey date and time",
		"Check localized or seasonal flood history",
	];
}

/**
 * Sanitizes a Compare → Fieldwork handoff payload. Strictly allowlists spatial
 * and checklist fields so private financial numbers (`rent`, `fitOut`,
 * `payroll`, `orders`, etc.) can never leak through the handoff.
 */
export function sanitizeFieldworkHandoff(
	input: unknown,
): CompareFieldworkHandoff | null {
	if (!input || typeof input !== "object") return null;
	const raw = input as Record<string, unknown>;
	if (!Array.isArray(raw.sites)) return null;

	const sites: CompareHandoffSite[] = [];
	const seenSlots = new Set<CompareSiteSlot>();
	for (const entry of raw.sites) {
		if (!entry || typeof entry !== "object") continue;
		const item = entry as Record<string, unknown>;
		const coordinates = validCoordinates(item.coordinates);
		if (!coordinates) continue;
		const slot =
			storedSlot(item.slot) ?? compareSiteSlots[sites.length] ?? undefined;
		if (!slot || seenSlots.has(slot)) continue;
		seenSlots.add(slot);
		const poiId = trimmed(item.poiId, maxIdLength) || null;
		const name = trimmed(item.name, maxNameLength);
		const ward = trimmed(item.ward, 16);
		const wardName = trimmed(item.wardName, maxNameLength);
		const checklist = storedChecklist(item.checklist);
		sites.push({
			slot,
			poiId,
			...(name ? { name } : {}),
			coordinates,
			...(ward ? { ward } : {}),
			...(wardName ? { wardName } : {}),
			...(checklist ? { checklist } : {}),
		});
		if (sites.length >= compareSiteSlots.length) break;
	}
	if (!sites.length) return null;

	const industryRaw = trimmed(raw.industry, 32);
	const industry: Industry = isIndustry(industryRaw) ? industryRaw : "cafe";
	const radiusRaw =
		typeof raw.radiusKm === "number" &&
		Number.isFinite(raw.radiusKm) &&
		raw.radiusKm >= 0.05 &&
		raw.radiusKm <= 50
			? raw.radiusKm
			: 0.5;
	const createdAt = trimmed(raw.createdAt, 40) || new Date().toISOString();

	const candidateSlot = storedSlot(raw.preferredSlot);
	const preferredSlot =
		candidateSlot && sites.some((site) => site.slot === candidateSlot)
			? candidateSlot
			: undefined;

	const candidateSiteId = trimmed(raw.preferredSiteId, maxIdLength);
	const validSiteIds = new Set<string>();
	for (const site of sites) {
		if (site.poiId) validSiteIds.add(site.poiId);
		validSiteIds.add(customStopId(site.slot, site.coordinates));
	}
	const preferredSiteId =
		candidateSiteId && validSiteIds.has(candidateSiteId)
			? candidateSiteId
			: undefined;

	return {
		version: 1,
		createdAt,
		industry,
		radiusKm: radiusRaw,
		sites,
		...(preferredSlot ? { preferredSlot } : {}),
		...(preferredSiteId ? { preferredSiteId } : {}),
	};
}

const SAME_COORD_DEG = 1e-6;

function coordsWithinTolerance(
	a: Coordinates,
	b: Coordinates,
	deg = SAME_COORD_DEG,
): boolean {
	return Math.abs(a.lon - b.lon) <= deg && Math.abs(a.lat - b.lat) <= deg;
}

function findExactPoiMatch(
	data: Data | undefined,
	center: Coordinates,
): { id: string; name: string; ward: string; wardName: string } | null {
	if (!data?.pois?.features?.length) return null;
	const names = wardNames(data);
	let best: {
		id: string;
		name: string;
		ward: string;
		wardName: string;
		dist: number;
	} | null = null;
	for (const feature of data.pois.features) {
		const coords = coordinatesOf(feature);
		if (!coords) continue;
		const dist = distanceKm(center, coords);
		if (dist > 0.005) continue;
		const props = pointProperties(feature);
		if (!props.id) continue;
		if (!best || dist < best.dist) {
			best = {
				id: props.id,
				name: props.name || props.id,
				ward: props.ward,
				wardName: names.get(props.ward) ?? props.ward,
				dist,
			};
		}
	}
	return best
		? { id: best.id, name: best.name, ward: best.ward, wardName: best.wardName }
		: null;
}

const allowedCompareUrlParams = new Set([
	"from",
	"industry",
	"radius",
	"ward",
	"survey",
	"prefer",
]);

/**
 * Parses clean-session Compare URL parameters into a read-only recovery preview
 * when storage handoff is absent. Strictly allowlists public params (`from`,
 * `industry`, `radius`, `ward`, `survey`, `prefer`) so private financial values
 * can never enter via URL. Does NOT touch storage or auto-create stops.
 */
export function parseCompareUrlFallback(
	search: string,
	data?: Data,
): CompareUrlFallback | null {
	const rawParams = new URLSearchParams(
		search.startsWith("?") ? search.slice(1) : search,
	);
	const params = new URLSearchParams();
	for (const [key, value] of rawParams.entries()) {
		if (allowedCompareUrlParams.has(key) && !params.has(key)) {
			params.set(key, value);
		}
	}
	if (params.get("from") !== "compare") return null;

	const industryRaw = trimmed(params.get("industry"), 32);
	const industry: Industry = isIndustry(industryRaw) ? industryRaw : "cafe";

	const radiusStr = params.get("radius");
	const radiusParsed = radiusStr !== null ? Number(radiusStr) : Number.NaN;
	const radiusKm =
		Number.isFinite(radiusParsed) && radiusParsed >= 0.05 && radiusParsed <= 50
			? radiusParsed
			: 0.5;

	const wards = [
		...new Set(
			(params.get("ward") ?? "")
				.split(",")
				.map((code) => code.trim())
				.filter((code) => /^\d{5}$/.test(code)),
		),
	].slice(0, 3);

	const surveyRaw = params.get("survey") ?? "";
	const tokens = surveyRaw
		.split(";")
		.map((part) => part.trim())
		.filter(Boolean);

	const sites: CompareHandoffSite[] = [];
	let rejectedCount = 0;

	for (const token of tokens) {
		const parsed = parseCoordinates(token);
		if (!parsed) {
			rejectedCount += 1;
			continue;
		}
		const [lon, lat] = parsed;
		if (
			!Number.isFinite(lon) ||
			!Number.isFinite(lat) ||
			!hueRouteInsideCity([lon, lat])
		) {
			rejectedCount += 1;
			continue;
		}
		const coords: Coordinates = { lon, lat };
		if (
			sites.some((existing) =>
				coordsWithinTolerance(existing.coordinates, coords),
			)
		) {
			continue;
		}
		const slot = compareSiteSlots[sites.length];
		if (!slot) break;
		const exactPoi = findExactPoiMatch(data, coords);
		sites.push({
			slot,
			poiId: exactPoi?.id ?? null,
			...(exactPoi?.name ? { name: exactPoi.name } : {}),
			coordinates: coords,
			...(exactPoi?.ward ? { ward: exactPoi.ward } : {}),
			...(exactPoi?.wardName ? { wardName: exactPoi.wardName } : {}),
		});
	}

	if (!sites.length && rejectedCount === 0) return null;

	const preferRaw = params.get("prefer")?.trim() ?? "";
	const preferredSlot =
		/^[ABC]$/.test(preferRaw) && sites.some((site) => site.slot === preferRaw)
			? (preferRaw as CompareSiteSlot)
			: undefined;

	return {
		industry,
		radiusKm,
		wards,
		sites,
		rejectedCount,
		...(preferredSlot ? { preferredSlot } : {}),
	};
}

/** Converts a clean-session URL recovery preview into a sanitized handoff object. */
export function urlFallbackToHandoff(
	fallback: CompareUrlFallback,
	checklist?: string[],
): CompareFieldworkHandoff | null {
	if (!fallback.sites.length) return null;
	const sites = checklist?.length
		? fallback.sites.map((site) => ({ ...site, checklist }))
		: fallback.sites;
	return sanitizeFieldworkHandoff({
		industry: fallback.industry,
		radiusKm: fallback.radiusKm,
		sites,
		preferredSlot: fallback.preferredSlot,
	});
}

/** True when every valid site in a URL fallback already exists in the stop list (by ID or ≤ 1e-6 deg). */
export function areFallbackSitesInPlan(
	stops: readonly FieldStop[],
	rows: readonly FieldPlanRow[],
	fallback: CompareUrlFallback,
): boolean {
	if (!fallback.sites.length) return true;
	const existingIds = new Set(stops.map((stop) => stop.id));
	const existingCoords: Coordinates[] = [];
	for (const row of rows) existingCoords.push(row.coordinates);
	for (const stop of stops) {
		if (stop.mapAttributes?.coordinates) {
			existingCoords.push(stop.mapAttributes.coordinates);
		}
	}
	return fallback.sites.every((site) => {
		const idMatch =
			(site.poiId ? existingIds.has(site.poiId) : false) ||
			existingIds.has(customStopId(site.slot, site.coordinates));
		if (idMatch) return true;
		return existingCoords.some((coord) =>
			coordsWithinTolerance(coord, site.coordinates),
		);
	});
}

/**
 * Converts a Compare A/B/C site into a Fieldwork stop. Sites with a published
 * OSM POI ID stay `dataset: "pois"`; custom or nudged pins become
 * `dataset: "custom"` with explicit `source: "map"` metadata.
 */
export function handoffSiteToFieldStop(
	site: CompareHandoffSite,
	context?: { industry?: Industry; radiusKm?: number },
): FieldStop | null {
	const coordinates = validCoordinates(site.coordinates);
	if (!coordinates) return null;
	const poiId = trimmed(site.poiId, maxIdLength) || null;
	const slot = storedSlot(site.slot);
	const name =
		trimmed(site.name, maxNameLength) ||
		(slot ? `Điểm ${slot}` : "Ghim tùy chỉnh");
	const ward = trimmed(site.ward, 16);
	const wardName = trimmed(site.wardName, maxNameLength);
	const checklist = storedChecklist(site.checklist);
	const industry =
		context?.industry && isIndustry(context.industry)
			? context.industry
			: undefined;
	const radiusKm =
		typeof context?.radiusKm === "number" &&
		Number.isFinite(context.radiusKm) &&
		context.radiusKm >= 0.05 &&
		context.radiusKm <= 50
			? context.radiusKm
			: undefined;

	const mapAttributes: FieldMapAttributes = {
		source: "map",
		...(slot ? { slot } : {}),
		poiId,
		name,
		coordinates,
		...(ward ? { ward } : {}),
		...(wardName ? { wardName } : {}),
		...(industry ? { industry } : {}),
		...(radiusKm !== undefined ? { radiusKm } : {}),
		...(checklist ? { checklist } : {}),
	};

	if (poiId) {
		return {
			dataset: "pois",
			id: poiId,
			access: false,
			parking: false,
			delivery: "",
			rent: "",
			frontage: null,
			footfall: emptyFootfall(),
			notes: "",
			mapAttributes,
		};
	}

	return {
		dataset: "custom",
		id: customStopId(slot, coordinates),
		access: false,
		parking: false,
		delivery: "",
		rent: "",
		frontage: null,
		footfall: emptyFootfall(),
		notes: "",
		mapAttributes,
	};
}

/**
 * Adds a custom/nudged site (or Compare site) to the stop list, preserving
 * `source: "map"` attributes, deduplicating by ID, and respecting `fieldStopLimit`.
 */
export function addCustomFieldStop(
	stops: readonly FieldStop[],
	site: CompareHandoffSite,
	context?: { industry?: Industry; radiusKm?: number },
): FieldStop[] {
	const created = handoffSiteToFieldStop(site, context);
	if (!created) return [...stops];
	if (
		stops.some((stop) => stop.id === created.id) ||
		stops.length >= fieldStopLimit
	) {
		return [...stops];
	}
	return [...stops, created];
}

/**
 * Merges handed-off Compare A/B/C sites into existing Fieldwork stops without
 * duplicating IDs or overwriting existing field observations.
 */
export function mergeCompareHandoffStops(
	stops: readonly FieldStop[],
	handoff: CompareFieldworkHandoff,
): FieldStop[] {
	const next = [...stops];
	for (const site of handoff.sites) {
		const candidate = handoffSiteToFieldStop(site, {
			industry: handoff.industry,
			radiusKm: handoff.radiusKm,
		});
		if (!candidate) continue;
		const existingIndex = next.findIndex((stop) => stop.id === candidate.id);
		if (existingIndex >= 0) {
			// Preserve all existing field observations; refresh map metadata only.
			next[existingIndex] = {
				...next[existingIndex],
				mapAttributes: candidate.mapAttributes,
			};
			continue;
		}
		if (next.length >= fieldStopLimit) break;
		next.push(candidate);
	}
	return next;
}

/**
 * Builds the `/hue/fieldwork` handoff URL from Compare.
 *
 * STRICT PRIVACY: ONLY public spatial parameters (`from`, `industry`, `radius`,
 * `ward`, `survey`, optional `prefer` slot letter) are ever serialized to the
 * query string. Private financial numbers (`rent`, `fitOut`, `payroll`,
 * `utilities`, `operations`, `price`, `variableCost`, `days`, `orders`, etc.)
 * and scores are NEVER placed in the URL.
 */
export function buildFieldworkHandoffHref(
	input: FieldworkHandoffInput,
	basePath = "/hue/fieldwork",
): string {
	const path = basePath.split(/[?#]/)[0] || "/hue/fieldwork";
	const params = new URLSearchParams();
	params.set("from", "compare");

	const industry =
		input.industry && isIndustry(input.industry) ? input.industry : "cafe";
	params.set("industry", industry);

	if (
		typeof input.radiusKm === "number" &&
		Number.isFinite(input.radiusKm) &&
		input.radiusKm >= 0.05 &&
		input.radiusKm <= 50
	) {
		params.set("radius", String(input.radiusKm));
	}

	const validWards = [
		...new Set(
			(input.wards ?? []).filter(
				(code) => typeof code === "string" && /^\d{5}$/.test(code),
			),
		),
	].slice(0, 3);
	if (validWards.length) {
		params.set("ward", validWards.join(","));
	}

	// `decodeShareState` supports up to 2 survey centers in URL; full A/B/C
	// details (IDs, names, 3rd site, checklists) ride via `saveFieldworkHandoff`.
	const surveyPairs: string[] = [];
	for (const site of input.sites) {
		const coords = validCoordinates(site.coordinates);
		if (!coords) continue;
		const formatted = `${coords.lon},${coords.lat}`;
		if (!surveyPairs.includes(formatted)) surveyPairs.push(formatted);
		if (surveyPairs.length >= 2) break;
	}
	if (surveyPairs.length) {
		params.set("survey", surveyPairs.join(";"));
	}

	const preferredSlot = storedSlot(input.preferredSlot);
	if (
		preferredSlot &&
		/^[ABC]$/.test(preferredSlot) &&
		input.sites.some(
			(site) =>
				site.slot === preferredSlot && validCoordinates(site.coordinates),
		)
	) {
		params.set("prefer", preferredSlot);
	}

	return `${path}?${params.toString()}`;
}

function resolveHandoffStorages(storage?: StorageLike | HandoffStoragePair): {
	session: StorageLike | null;
	local: StorageLike | null;
} {
	if (storage) {
		if ("getItem" in storage && typeof storage.getItem === "function") {
			return { session: storage, local: null };
		}
		const pair = storage as HandoffStoragePair;
		return {
			session: pair.session ?? null,
			local: pair.local ?? null,
		};
	}
	if (typeof window === "undefined") {
		return { session: null, local: null };
	}
	let session: StorageLike | null = null;
	let local: StorageLike | null = null;
	try {
		session = window.sessionStorage;
	} catch {
		session = null;
	}
	try {
		local = window.localStorage;
	} catch {
		local = null;
	}
	return { session, local };
}

/**
 * Persists a sanitized Compare → Fieldwork handoff payload to `sessionStorage`
 * (and `localStorage` so opening in a new tab works too). Never writes private
 * financial figures.
 */
export function saveFieldworkHandoff(
	input: FieldworkHandoffInput,
	storage?: StorageLike | HandoffStoragePair,
): boolean {
	const sanitized = sanitizeFieldworkHandoff(input);
	if (!sanitized) return false;
	const serialized = JSON.stringify(sanitized);
	const { session, local } = resolveHandoffStorages(storage);
	let saved = false;
	for (const target of [session, local]) {
		if (!target) continue;
		try {
			target.setItem(fieldworkHandoffKey, serialized);
			saved = true;
		} catch {
			// Ignore quota / private-mode storage errors.
		}
	}
	return saved;
}

/** Reads and validates a pending Compare → Fieldwork handoff payload. */
export function readFieldworkHandoff(
	storage?: StorageLike | HandoffStoragePair,
): CompareFieldworkHandoff | null {
	const { session, local } = resolveHandoffStorages(storage);
	for (const target of [session, local]) {
		if (!target) continue;
		try {
			const raw = target.getItem(fieldworkHandoffKey);
			if (!raw) continue;
			const parsed: unknown = JSON.parse(raw);
			const clean = sanitizeFieldworkHandoff(parsed);
			if (clean) return clean;
		} catch {
			// Ignore malformed or blocked storage.
		}
	}
	return null;
}

/** Clears a consumed Compare → Fieldwork handoff payload from storage. */
export function clearFieldworkHandoff(
	storage?: StorageLike | HandoffStoragePair,
): void {
	const { session, local } = resolveHandoffStorages(storage);
	for (const target of [session, local]) {
		if (!target) continue;
		try {
			target.removeItem?.(fieldworkHandoffKey);
		} catch {
			// Ignore blocked storage.
		}
	}
}

export type FieldSummaryOptions = {
	bridge: string | null;
	spanKm: number | null;
	/** The route line already formatted, or null when none was asked for. */
	route: string | null;
	/** Local photos held this session, per stop id; never printed as data. */
	photos?: Readonly<Record<string, number>>;
};

function yesNo(done: boolean, locale: Locale): string {
	if (done) return locale === "vi" ? "đã xác minh" : "verified";
	return locale === "vi" ? "còn thiếu" : "missing";
}

function metresText(value: number, locale: Locale): string {
	const text = String(value);
	return `${locale === "vi" ? text.replace(".", ",") : text} m`;
}

function footfallText(counts: FootfallCounts, locale: Locale): string {
	const notCounted = locale === "vi" ? "chưa đếm" : "not counted";
	return footfallBuckets
		.map((bucket) => {
			const count = counts[bucket];
			return `${footfallLabels[bucket][locale]} ${
				count === null ? notCounted : String(count)
			}`;
		})
		.join(" · ");
}

/**
 * The draft a visitor can copy into a message. It states that it is local and
 * unsent, and it never claims a figure the sheet does not carry.
 */
export function fieldPlanSummary(
	rows: readonly FieldPlanRow[],
	options: FieldSummaryOptions,
	locale: Locale,
): string {
	if (!rows.length) return "";
	const vi = locale === "vi";
	const lines: string[] = [
		vi
			? "Phiếu thực địa — bản nháp trên thiết bị, chưa gửi"
			: "Fieldwork sheet — local draft, not sent",
	];
	if (options.bridge) {
		const span =
			options.spanKm === null
				? ""
				: vi
					? ` · khoảng cách thẳng ${options.spanKm.toFixed(2)} km`
					: ` · straight span ${options.spanKm.toFixed(2)} km`;
		lines.push(`${vi ? "Cầu" : "Bridge"}: ${options.bridge}${span}`);
	}
	lines.push("");
	for (const [index, row] of rows.entries()) {
		const kind = row.isCustom
			? vi
				? "Ghim tùy chỉnh từ So sánh"
				: "Custom pin from Compare"
			: kindLabel(row.kind, locale) || (vi ? "Chưa rõ loại" : "Unknown class");
		const slotTag = row.mapSource.slot ? `[${row.mapSource.slot}] ` : "";
		lines.push(
			`${index + 1}. ${slotTag}${row.name} — ${kind}${row.wardName ? `, ${vi ? "phường" : "ward"} ${row.wardName}` : ""}`,
		);
		if (row.isCustom || row.mapSource.slot) {
			const coordText = `${row.coordinates.lat.toFixed(6)}N, ${row.coordinates.lon.toFixed(6)}E`;
			const originLabel = row.mapSource.poiId
				? `OSM ${row.mapSource.poiId}`
				: vi
					? "ghim tọa độ tùy chỉnh (không có mã OSM)"
					: "custom pin (no OSM ID)";
			lines.push(
				`   ${vi ? "[Bản đồ]" : "[Map]"} ${coordText} · ${originLabel}`,
			);
		}
		lines.push(
			`   ${fieldTaskLabels.access[locale]}: ${yesNo(row.access, locale)}`,
		);
		lines.push(
			`   ${fieldTaskLabels.parking[locale]}: ${yesNo(row.parking, locale)}`,
		);
		lines.push(
			`   ${fieldTaskLabels.delivery[locale]}: ${
				row.delivery || (vi ? "chưa ghi" : "not recorded")
			}`,
		);
		const frontageText =
			row.frontage === null
				? vi
					? "chưa đo"
					: "not measured"
				: metresText(row.frontage, locale);
		lines.push(`   ${fieldTaskLabels.frontage[locale]}: ${frontageText}`);
		lines.push(
			`   ${fieldTaskLabels.footfall[locale]}: ${footfallText(row.footfall, locale)}`,
		);
		if (
			row.fieldSource.approachDirection ||
			row.isCustom ||
			row.mapSource.slot
		) {
			lines.push(
				`   ${fieldTaskLabels.approachDirection[locale]}: ${
					row.fieldSource.approachDirection ||
					(vi ? "chưa ghi" : "not recorded")
				}`,
			);
		}
		if (row.fieldSource.surveyedAt || row.isCustom || row.mapSource.slot) {
			lines.push(
				`   ${fieldTaskLabels.surveyedAt[locale]}: ${
					row.fieldSource.surveyedAt || (vi ? "chưa ghi" : "not recorded")
				}`,
			);
		}
		if (row.fieldSource.floodStatus || row.isCustom || row.mapSource.slot) {
			lines.push(
				`   ${fieldTaskLabels.floodStatus[locale]}: ${floodStatusLabels[row.fieldSource.floodStatus][locale]}`,
			);
		}
		lines.push(
			`   ${fieldTaskLabels.rent[locale]}: ${
				row.rent || (vi ? "chưa ghi" : "not recorded")
			}`,
		);
		lines.push(
			`   ${fieldTaskLabels.notes[locale]}: ${
				row.notes || (vi ? "chưa ghi" : "not recorded")
			}`,
		);
		const photos = options.photos?.[row.id] ?? 0;
		if (photos > 0)
			lines.push(
				`   ${
					vi
						? `Ảnh cục bộ: ${photos} ảnh (chỉ trong phiên này trên thiết bị, không in kèm)`
						: `Local photos: ${photos} (this session on this device only, not printed)`
				}`,
			);
	}
	if (options.route)
		lines.push("", `${vi ? "Tuyến" : "Route"}: ${options.route}`);
	const missing = rows.reduce(
		(total, row) => total + missingFieldTasks(row).length,
		0,
	);
	lines.push(
		"",
		vi
			? `Còn thiếu ${missing} mục trên ${rows.length} điểm. Bản nháp này chưa phải khảo sát đã gửi.`
			: `${missing} checks still open across ${rows.length} stops. This draft is not a submitted survey.`,
	);
	return lines.join("\n");
}

export type FieldOrigin =
	| { kind: "preset"; id: string }
	| { kind: "point"; coordinates: Coordinates };

export type FieldRouteInput = {
	destination: {
		id: string;
		coordinates: Coordinates;
		isCustom?: boolean;
	} | null;
	origin: FieldOrigin | null;
	/** Ticked by the visitor. Nothing is requested while this is false. */
	consent: boolean;
};

export type FieldRouteOutcome =
	| { status: "blocked"; reason: "consent" | "destination" | "origin" }
	| { status: "ready"; route: HueRoute }
	| { status: "error" }
	| { status: "aborted" };

/**
 * The request body, or the reason there is none. Consent is checked first, so a
 * starting point is not even prepared for a body the visitor has not agreed to
 * send. Custom pins without a published OSM POI id are blocked from the server
 * endpoint (offline straight-line & Google Maps links remain available).
 */
export function fieldRouteBody(
	input: FieldRouteInput,
): { body: HueRouteBody } | { blocked: "consent" | "destination" | "origin" } {
	if (!input.consent) return { blocked: "consent" };
	if (
		!input.destination?.id ||
		input.destination.isCustom ||
		input.destination.id.startsWith("custom:")
	) {
		return { blocked: "destination" };
	}
	if (!input.origin) return { blocked: "origin" };
	const body: HueRouteBody = { destinationId: input.destination.id };
	if (input.origin.kind === "preset") {
		body.originId = input.origin.id;
	} else {
		const pair: [number, number] = [
			input.origin.coordinates.lon,
			input.origin.coordinates.lat,
		];
		if (!hueRouteInsideCity(pair)) return { blocked: "origin" };
		body.origin = pair;
	}
	return { body };
}

export type FieldRouteClient = {
	run: (body: HueRouteBody) => Promise<HueRouteClientResult>;
};

/** Asks for a route only once the consent gate has passed. */
export async function requestFieldRoute(
	client: FieldRouteClient,
	input: FieldRouteInput,
): Promise<FieldRouteOutcome> {
	const built = fieldRouteBody(input);
	if ("blocked" in built) return { status: "blocked", reason: built.blocked };
	const result = await client.run(built.body);
	if (result.status === "ready")
		return { status: "ready", route: result.route };
	if (result.status === "aborted") return { status: "aborted" };
	return { status: "error" };
}

/**
 * The straight line this device can draw with no routing service at all. The
 * endpoint is skipped instead of called, so no coordinate is sent and the
 * consent gate does not apply: the button stays usable and the answer is still
 * labelled an estimate, never a street route.
 */
export function fieldRouteOffline(input: FieldRouteInput): FieldRouteOutcome {
	if (!input.destination?.id)
		return { status: "blocked", reason: "destination" };
	const rawOrigin = input.origin;
	if (!rawOrigin) return { status: "blocked", reason: "origin" };
	const preset =
		rawOrigin.kind === "preset"
			? hueRoutePresets.find((candidate) => candidate.id === rawOrigin.id)
			: undefined;
	const origin: [number, number] | null =
		rawOrigin.kind === "preset"
			? (preset?.coordinates ?? null)
			: [rawOrigin.coordinates.lon, rawOrigin.coordinates.lat];
	if (!origin || !hueRouteInsideCity(origin))
		return { status: "blocked", reason: "origin" };
	if (!input.destination) return { status: "blocked", reason: "destination" };
	const destination: [number, number] = [
		input.destination.coordinates.lon,
		input.destination.coordinates.lat,
	];
	if (!hueRouteInsideCity(destination))
		return { status: "blocked", reason: "destination" };
	const route: HueRoute = toHueRoute({
		assessment: {
			mode: "unavailable",
			distanceMeters: 0,
			durationSeconds: 0,
			geometry: hueRouteStraightLine(origin, destination),
			provider: "straight-line",
		},
		destinationId: input.destination.id,
		originId: rawOrigin.kind === "preset" ? rawOrigin.id : null,
		origin,
		destination,
	});
	return { status: "ready", route };
}
