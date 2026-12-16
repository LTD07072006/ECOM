import { type Industry, isIndustry } from "../competition";
import type { Data, Dataset } from "../model";
import { coordinatesOf, type Coordinates } from "../points";
import {
	autoSurveyCenter,
	decodeShareState,
	defaultShareState,
	encodeShareState,
} from "../share-state";

/**
 * The five study routes, in the order the header's "next" link walks them.
 * One list so a route, its document title, its heading and that link can never
 * disagree about which pages exist.
 */
export const studyRoutes = [
	"atlas",
	"customers",
	"compare",
	"fieldwork",
	"heritage",
] as const;
export type StudyPage = (typeof studyRoutes)[number];
/** Short name for the tab title and the cross-page link. */
export const studyTitles: Record<StudyPage, readonly [string, string]> = {
	atlas: ["Địa bàn", "Areas"],
	customers: ["Khách hàng", "Customers"],
	compare: ["Mặt bằng", "Sites"],
	fieldwork: ["Thực địa", "Fieldwork"],
	heritage: ["Bản sắc Huế", "Huế heritage"],
};
/** The heading each page prints above its own screen. */
export const studyHeadings: Record<StudyPage, readonly [string, string]> = {
	atlas: ["Chọn địa bàn", "Choose an area"],
	customers: ["Khách hàng và cạnh tranh", "Customers and competition"],
	compare: ["So sánh mặt bằng", "Compare sites"],
	fieldwork: ["Đường tiếp cận và thực địa", "Access and fieldwork"],
	heritage: [
		"Bản sắc Huế, mùa vụ và thủ tục",
		"Huế heritage, seasons and permits",
	],
};
export const demoCenters: Coordinates[] = [
	{ lon: 107.5616013, lat: 16.4539007 },
	{ lon: 107.5983449, lat: 16.4695754 },
];
export type StudyScope = {
	wards: string[];
	centers: Coordinates[];
	industry: Industry;
	radiusKm: number;
	finance?: {
		rent: number;
		fitOut: number;
		payroll: number;
		utilities: number;
		operations: number;
		price: number;
		variableCost: number;
		days: number;
		orders: number;
	}[];
};
export type StudyProps = {
	locale: "vi" | "en";
	onlineBasemap: boolean;
	data: Data;
	scope: StudyScope;
	update: (patch: Partial<StudyScope>) => void;
	loadRoads: () => void;
};
export const studyKey = "hue.study.v1";

/**
 * Retry counters live beside the loader's own published map, not in a
 * component, so a layer that needed a fresh URL keeps it after the reader
 * moves to another study route: the retried body is reused instead of being
 * asked for again at the URL that failed.
 */
let studyAttemptCounts: Partial<Record<Dataset, number>> = {};
export function studyAttempts(): Partial<Record<Dataset, number>> {
	return studyAttemptCounts;
}
/** Bumps only the layers that failed; healthy URLs stay byte-identical. */
export function retryStudyLayers(
	failed: readonly Dataset[],
): Partial<Record<Dataset, number>> {
	if (failed.length === 0) return studyAttemptCounts;
	const next = { ...studyAttemptCounts };
	for (const key of failed) next[key] = (next[key] ?? 0) + 1;
	studyAttemptCounts = next;
	return next;
}
export function resetStudyAttempts() {
	studyAttemptCounts = {};
}

type StudyStorage = {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
};

/** Reads the in-tab handoff; a disabled or corrupt store simply reads empty. */
export function readStoredStudy(
	storage: () => StudyStorage | undefined,
): Partial<StudyScope> | null {
	try {
		const value: unknown = JSON.parse(storage()?.getItem(studyKey) ?? "null");
		return value && typeof value === "object" && !Array.isArray(value)
			? (value as Partial<StudyScope>)
			: null;
	} catch {
		return null;
	}
}
/** Money typed into the site comparison never leaves this tab as text. */
export function storeStudyScope(
	storage: () => StudyStorage | undefined,
	scope: StudyScope,
): void {
	try {
		storage()?.setItem(
			studyKey,
			JSON.stringify({ ...scope, finance: undefined }),
		);
	} catch {
		/* A disabled store is optional, not an error. */
	}
}
export function studyScope(
	query: string,
	stored: unknown = null,
	data?: Data,
): StudyScope {
	const { state } = decodeShareState(query);
	const saved =
		stored && typeof stored === "object" ? (stored as Partial<StudyScope>) : {};
	const explicit = !!(
		state.selection ||
		state.ward.codes.length ||
		state.compare.length ||
		state.surveyCenters.length ||
		state.radiusKm ||
		state.industryKind
	);
	const selected = state.selection;
	const place =
		selected &&
		data?.[selected.dataset]?.features.find(
			(f) => f.properties?.id === selected.id,
		);
	const center = autoSurveyCenter({
		radiusKm: state.radiusKm,
		dataset: selected?.dataset ?? null,
		explicitCenters: state.surveyCenters,
		point: place ? coordinatesOf(place) : null,
	});
	const wards = explicit
		? [
				...(selected?.dataset === "wards" ? [selected.id] : []),
				...state.compare,
				...state.ward.codes,
			]
		: saved.wards;
	const centers = explicit
		? center
			? [center]
			: state.surveyCenters
		: saved.centers;
	const industry = explicit ? state.industryKind : saved.industry;
	const radius = explicit ? state.radiusKm : saved.radiusKm;
	return {
		wards: Array.isArray(wards)
			? [
					...new Set(
						wards.filter(
							(w) =>
								typeof w === "string" &&
								/^\d{5}$/.test(w) &&
								(!data?.wards ||
									data.wards.features.some((f) => f.properties?.id === w)),
						),
					),
				].slice(0, 3)
			: [],
		centers: Array.isArray(centers)
			? centers
					.filter(
						(p) =>
							p &&
							Number.isFinite(p.lon) &&
							Number.isFinite(p.lat) &&
							Math.abs(p.lon) <= 180 &&
							Math.abs(p.lat) <= 90,
					)
					.slice(0, 3)
			: [],
		industry: industry && isIndustry(industry) ? industry : "cafe",
		radiusKm:
			radius && Number.isFinite(radius) && radius >= 0.05 && radius <= 50
				? radius
				: 0.5,
	};
}
export function studyMapHref(scope: StudyScope, includeCenters: boolean) {
	return (
		"/hue?" +
		encodeShareState({
			...defaultShareState(),
			selection: scope.wards.length
				? { dataset: "wards", id: scope.wards[0] }
				: null,
			compare: scope.wards,
			industryKind: scope.industry,
			radiusKm: scope.radiusKm,
			surveyCenters: includeCenters ? scope.centers.slice(0, 2) : [],
		})
	);
}
