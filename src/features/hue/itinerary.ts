/**
 * BS-11 / BS-12 — a saved itinerary, a rainy-day preference and voluntary
 * feedback for the people who do the work. Pure module except the two storage
 * helpers, which take the raw string so nothing here touches the DOM.
 *
 * What this module refuses to do: pick a route, guess opening hours, estimate a
 * cost, rank a maker on a handful of answers, or read anything before consent.
 * Saved place ids belong to the parent; only the answers are stored here.
 */
import type { Data, Selection } from "./model";
import { type Coordinates, coordinatesOf, distanceKm } from "./points";

/* ---------------------------------------------------------------- itinerary */

/**
 * Public POIs named in docs/research/hue-site-scoring.md, offered as a one-click
 * starting itinerary. A click resolves the real feature by its original OSM id;
 * an absent id is reported, never replaced by a stand-in.
 */
export const presetIds: readonly string[] = [
	"node/9852477504", // Mọt (café, Thuận Hóa)
	"node/13408519702", // Highlands Coffee (café, An Cựu)
	"node/6328612948", // Mr. Rado (café, Vỹ Dạ)
	"node/7223176485", // Cơm hến Hoa Đông (restaurant, Vỹ Dạ)
	"node/12632050596", // Hương Cơm Hến (restaurant, Vỹ Dạ)
	"node/9960123517", // Làng cổ Phước Tích (attraction, Phong Dinh)
	"node/9960049118", // Làng mây tre đan Bao La (attraction, Đan Điền)
];

/** Storage key for answers only; the parent keeps saved place ids. */
export const feedbackStorageKey = "hue-passport-feedback";

export function featureId(feature: GeoJSON.Feature): string {
	const id = (feature.properties as Record<string, unknown> | null)?.id;
	if (typeof id === "string" && id.trim()) return id.trim();
	return typeof feature.id === "string" ? feature.id : "";
}

function inLayer(data: Data, id: string): Selection | null {
	for (const dataset of ["pois", "companies"] as const) {
		for (const feature of data[dataset]?.features ?? []) {
			if (featureId(feature) === id) return { dataset, feature };
		}
	}
	return null;
}

/** The real feature behind an id, from whichever layer carries it. */
export function findSelection(data: Data, id: string): Selection | null {
	return inLayer(data, id.trim());
}

/** Preset places the loaded layers actually carry, in preset order. */
export function presetSelections(data: Data): Selection[] {
	const found: Selection[] = [];
	for (const id of presetIds) {
		const selection = inLayer(data, id);
		if (selection) found.push(selection);
	}
	return found;
}

export function missingPresetIds(data: Data): string[] {
	return presetIds.filter((id) => inLayer(data, id) === null);
}

export function savedIds(saved: readonly Selection[]): string[] {
	return saved.map((entry) => featureId(entry.feature)).filter(Boolean);
}

/** Adds a place once; the saved list never carries the same feature twice. */
export function addPlace(
	saved: readonly Selection[],
	next: Selection,
): Selection[] {
	const id = featureId(next.feature);
	if (!id) return [...saved];
	if (saved.some((entry) => featureId(entry.feature) === id)) return [...saved];
	return [...saved, next];
}

export function removePlace(
	saved: readonly Selection[],
	id: string,
): Selection[] {
	return saved.filter((entry) => featureId(entry.feature) !== id);
}

/** Moves one place by `delta` positions, clamped; order is the itinerary order. */
export function movePlace(
	saved: readonly Selection[],
	id: string,
	delta: number,
): Selection[] {
	const index = saved.findIndex((entry) => featureId(entry.feature) === id);
	if (index < 0) return [...saved];
	const target = Math.min(
		saved.length - 1,
		Math.max(0, index + Math.trunc(delta)),
	);
	if (target === index) return [...saved];
	const next = [...saved];
	const [entry] = next.splice(index, 1);
	next.splice(target, 0, entry);
	return next;
}

/* ------------------------------------------------------------- rainy day */

/**
 * Kinds the OSM tag itself places outdoors or indoors. This is a tag reading, not
 * a site check: the screen says so, and nothing claims a place stays dry.
 */
export const outdoorKinds: readonly string[] = [
	"attraction",
	"viewpoint",
	"view",
	"artwork",
	"park",
	"garden",
	"playground",
	"picnic_table",
	"marketplace",
	"monument",
	"memorial",
];

export const indoorKinds: readonly string[] = [
	"museum",
	"library",
	"gallery",
	"arts_centre",
	"theatre",
	"cinema",
	"cafe",
	"restaurant",
	"mall",
	"department_store",
	"shopping_centre",
];

/** How far an indoor substitute may sit from the outdoor stop it replaces. */
export const rainReachKm = 2;
export const rainAlternatives = 3;

export type RainReason = "outdoor" | "indoor" | "unknown";

export type RainAlternative = {
	selection: Selection;
	name: string;
	kind: string;
	ward: string;
	km: number;
	sameWard: boolean;
};

export type RainStop = {
	id: string;
	name: string;
	kind: string;
	ward: string;
	reason: RainReason;
	/** The user marked this stop as required, so no substitute is offered. */
	kept: boolean;
	alternatives: RainAlternative[];
};

type PointRow = {
	id: string;
	name: string;
	kind: string;
	ward: string;
	coordinates: Coordinates;
	feature: GeoJSON.Feature;
};

function textOf(feature: GeoJSON.Feature, key: string): string {
	const value = (feature.properties as Record<string, unknown> | null)?.[key];
	return typeof value === "string" ? value : "";
}

function pointRows(data: Data): PointRow[] {
	const rows: PointRow[] = [];
	for (const feature of data.pois?.features ?? []) {
		const coordinates = coordinatesOf(feature);
		if (!coordinates) continue;
		rows.push({
			id: featureId(feature),
			name: textOf(feature, "name"),
			kind: textOf(feature, "kind"),
			ward: textOf(feature, "ward"),
			coordinates,
			feature,
		});
	}
	return rows;
}

function reasonOf(kind: string): RainReason {
	if (outdoorKinds.includes(kind)) return "outdoor";
	if (indoorKinds.includes(kind)) return "indoor";
	return "unknown";
}

/**
 * The rainy-day preference, applied to the saved itinerary: which stops the tag
 * reads as outdoors, which indoor substitutes exist within reach, and which stops
 * the user keeps anyway. Hours, prices and travel time stay unknown.
 */
export function rainPlan(
	data: Data,
	saved: readonly Selection[],
	kept: readonly string[] = [],
	reachKm: number = rainReachKm,
): RainStop[] {
	const rows = pointRows(data);
	const savedIds = new Set(saved.map((entry) => featureId(entry.feature)));
	return saved.map((entry) => {
		const id = featureId(entry.feature);
		const kind = textOf(entry.feature, "kind");
		const ward = textOf(entry.feature, "ward");
		const here = coordinatesOf(entry.feature);
		const reason = reasonOf(kind);
		const isKept = kept.includes(id);
		const alternatives: RainAlternative[] = [];
		if (reason === "outdoor" && !isKept && here) {
			for (const row of rows) {
				if (savedIds.has(row.id)) continue;
				if (!indoorKinds.includes(row.kind)) continue;
				const km = distanceKm(here, row.coordinates);
				if (km > reachKm) continue;
				alternatives.push({
					selection: { dataset: "pois", feature: row.feature },
					name: row.name,
					kind: row.kind,
					ward: row.ward,
					km,
					sameWard: ward !== "" && row.ward === ward,
				});
			}
			alternatives.sort(
				(left, right) =>
					Number(right.sameWard) - Number(left.sameWard) ||
					left.km - right.km ||
					left.name.localeCompare(right.name, "vi") ||
					left.kind.localeCompare(right.kind),
			);
		}
		return {
			id,
			name: textOf(entry.feature, "name"),
			kind,
			ward,
			reason,
			kept: isKept,
			alternatives: alternatives.slice(0, rainAlternatives),
		};
	});
}

/* -------------------------------------------------------------- feedback */

export type FeedbackQuestion = {
	id: string;
	label: { vi: string; en: string };
};

/** One short, voluntary question per stop; no score of the maker is derived. */
export const feedbackQuestions: readonly FeedbackQuestion[] = [
	{
		id: "heard",
		label: {
			vi: "Bạn biết nơi này qua đâu?",
			en: "How did you hear about this place?",
		},
	},
	{
		id: "visit",
		label: {
			vi: "Bạn đã ghé chưa? (tự báo, không xác nhận tại điểm)",
			en: "Have you visited? (self-report, not verified on site)",
		},
	},
	{
		id: "no-buy",
		label: {
			vi: "Điều gì khiến bạn chưa mua sản phẩm?",
			en: "What stopped you from buying?",
		},
	},
];

export type FeedbackEntry = {
	placeId: string;
	questionId: string;
	answer: string;
	/** ISO timestamp of the answer, set by the caller. */
	at: string;
};

export type Feedback = {
	/** Explicit consent to aggregate answers; false means nothing is read. */
	consent: boolean;
	entries: FeedbackEntry[];
};

export const emptyFeedback: Feedback = { consent: false, entries: [] };

function asEntry(value: unknown): FeedbackEntry | null {
	if (!value || typeof value !== "object") return null;
	const raw = value as Record<string, unknown>;
	if (typeof raw.placeId !== "string" || typeof raw.questionId !== "string")
		return null;
	if (typeof raw.answer !== "string") return null;
	if (!raw.answer.trim()) return null;
	if (!raw.placeId.trim()) return null;
	if (!feedbackQuestions.some((question) => question.id === raw.questionId))
		return null;
	return {
		placeId: raw.placeId.trim(),
		questionId: raw.questionId,
		answer: raw.answer.trim(),
		at: typeof raw.at === "string" ? raw.at : "",
	};
}

/** Anything unreadable or unrecognised is dropped, never repaired. */
export function parseFeedback(raw: string | null): Feedback {
	if (!raw) return emptyFeedback;
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		return emptyFeedback;
	}
	if (!parsed || typeof parsed !== "object") return emptyFeedback;
	const source = parsed as Record<string, unknown>;
	const entries = Array.isArray(source.entries)
		? source.entries
				.map(asEntry)
				.filter((entry): entry is FeedbackEntry => entry !== null)
		: [];
	return { consent: source.consent === true, entries };
}

export function serializeFeedback(feedback: Feedback): string {
	return JSON.stringify({
		consent: feedback.consent,
		entries: feedback.entries,
	});
}

/** One answer per place and question; a later answer replaces the earlier one. */
export function putAnswer(feedback: Feedback, entry: FeedbackEntry): Feedback {
	const cleaned = asEntry(entry);
	if (!cleaned) return feedback;
	const entries = feedback.entries.filter(
		(current) =>
			!(
				current.placeId === cleaned.placeId &&
				current.questionId === cleaned.questionId
			),
	);
	return { ...feedback, entries: [...entries, cleaned] };
}

export function dropAnswer(
	feedback: Feedback,
	placeId: string,
	questionId: string,
): Feedback {
	return {
		...feedback,
		entries: feedback.entries.filter(
			(entry) =>
				!(entry.placeId === placeId && entry.questionId === questionId),
		),
	};
}

export function answerFor(
	feedback: Feedback,
	placeId: string,
	questionId: string,
): string {
	return (
		feedback.entries.find(
			(entry) => entry.placeId === placeId && entry.questionId === questionId,
		)?.answer ?? ""
	);
}

export type FeedbackTally = {
	questionId: string;
	answers: number;
	/** Answer texts as given, counted; the panel does not classify them. */
	texts: { text: string; count: number }[];
};

export type FeedbackAggregate = {
	/** Answers the aggregate is computed from; the panel prints this as n. */
	sampleSize: number;
	places: number;
	tallies: FeedbackTally[];
};

/**
 * The aggregate exists only behind explicit consent, and reports its own sample
 * size. With no consent it returns null instead of an empty "result", so nothing
 * downstream can print a figure the reader never agreed to.
 */
export function aggregateFeedback(
	feedback: Feedback,
): FeedbackAggregate | null {
	if (!feedback.consent) return null;
	if (!feedback.entries.length) return null;
	const places = new Set(feedback.entries.map((entry) => entry.placeId));
	const tallies: FeedbackTally[] = [];
	for (const question of feedbackQuestions) {
		const own = feedback.entries.filter(
			(entry) => entry.questionId === question.id,
		);
		if (!own.length) continue;
		const counts = new Map<string, number>();
		for (const entry of own) {
			const text = entry.answer.trim();
			if (!text) continue;
			counts.set(text, (counts.get(text) ?? 0) + 1);
		}
		tallies.push({
			questionId: question.id,
			answers: own.length,
			texts: [...counts.entries()]
				.map(([text, count]) => ({ text, count }))
				.sort(
					(left, right) =>
						right.count - left.count ||
						left.text.localeCompare(right.text, "vi"),
				),
		});
	}
	return { sampleSize: feedback.entries.length, places: places.size, tallies };
}

/** Erase means erase: consent and every answer, so nothing is left to re-read. */
export function eraseFeedback(): Feedback {
	return { consent: false, entries: [] };
}
