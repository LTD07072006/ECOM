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
	kindLabel,
	pointProperties,
} from "../points";
import { wardNames } from "../roads";

export const fieldPlanKey = "hue-fieldwork-plan-v1";

/** More stops than this is a van day, not one survey sheet. */
export const fieldStopLimit = 6;

const maxIdLength = 64;
const deliveryLimit = 80;
const rentLimit = 80;
const notesLimit = 600;

/** A person cannot count more than this at one doorway in one part of a day. */
export const footfallLimit = 10_000;

/** Frontage beyond this is a compound, not a shop front. */
export const frontageLimitMetres = 1_000;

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
 * One stop as stored: a published POI id, and only what the visitor writes on
 * site. `access` and `parking` mean somebody stood there and looked; the rent,
 * the frontage and the counts are readings taken there, not estimates.
 */
export type FieldStop = {
	dataset: "pois";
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
};

export type FieldPlanRow = FieldStop & {
	name: string;
	kind: string;
	ward: string;
	wardName: string;
	coordinates: Coordinates;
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
/** Rent is written down only when the site states it, so it is never "missing". */
export type FieldLabelKey = FieldTaskKey | "rent";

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
		if (value.dataset !== "pois") continue;
		const id = trimmed(value.id, maxIdLength + 1);
		if (!id || id.length > maxIdLength || seen.has(id)) continue;
		seen.add(id);
		stops.push({
			dataset: "pois",
			id,
			access: value.access === true,
			parking: value.parking === true,
			delivery: trimmed(value.delivery, deliveryLimit),
			rent: trimmed(value.rent, rentLimit),
			frontage: storedFrontage(value.frontage),
			footfall: storedFootfall(value.footfall),
			notes: trimmed(value.notes, notesLimit),
		});
		if (stops.length >= fieldStopLimit) break;
	}
	return stops;
}

export function writeFieldPlan(stops: readonly FieldStop[]): string {
	return JSON.stringify(stops.slice(0, fieldStopLimit));
}

/**
 * Names for the stored references. An id the loaded POI layer does not carry is
 * reported rather than drawn from memory.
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
		const feature = byId.get(stop.id);
		const coordinates = feature ? coordinatesOf(feature) : null;
		const props = feature ? pointProperties(feature) : null;
		if (!feature || !coordinates || !props) {
			missing.push(stop.id);
			continue;
		}
		rows.push({
			...stop,
			name: props.name,
			kind: props.kind,
			ward: props.ward,
			wardName: names.get(props.ward) ?? props.ward,
			coordinates,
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
	Pick<FieldStop, "access" | "parking" | "delivery" | "rent" | "notes">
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
		return {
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
		const kind =
			kindLabel(row.kind, locale) || (vi ? "Chưa rõ loại" : "Unknown class");
		lines.push(
			`${index + 1}. ${row.name} — ${kind}${row.wardName ? `, ${vi ? "phường" : "ward"} ${row.wardName}` : ""}`,
		);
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
	destination: { id: string; coordinates: Coordinates } | null;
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
 * send. An origin the published city bounds refuse is dropped, not clamped.
 */
export function fieldRouteBody(
	input: FieldRouteInput,
): { body: HueRouteBody } | { blocked: "consent" | "destination" | "origin" } {
	if (!input.consent) return { blocked: "consent" };
	if (!input.destination?.id) return { blocked: "destination" };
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
