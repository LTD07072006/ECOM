import { type Industry, isIndustry } from "../competition";
import type { Data, Dataset, MapProps } from "../model";
import { type Coordinates, coordinatesOf } from "../points";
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
	/** True when server-side WeMap or VIETMAP routing credentials are active. */
	onlineRouting?: boolean;
	/** True when a server-side Valhalla walking isochrone service is configured. */
	onlineWalking?: boolean;
	/** Present on /hue/compare only, and only when an operator configured it. */
	googleMaps?: MapProps["googleMaps"];
	data: Data;
	scope: StudyScope;
	update: (patch: Partial<StudyScope>) => void;
	loadRoads: () => void;
	roadState?: "idle" | "loading" | "error";
	/**
	 * The header's next button normally links to the next plain route. A page
	 * that owns a richer handoff (Compare → Fieldwork) reports it here instead,
	 * so the header and its own in-page buttons share one link. Never creates
	 * anything: `onClick` only prepares the handoff for Fieldwork's preview.
	 */
	reportNextAction?: (
		action: { href: string; onClick?: () => void } | null,
	) => void;
};
export const studyKey = "hue.study.v1";

/**
 * Where the header's next button goes. A page may report a richer handoff for
 * its next route (Compare → Fieldwork); every other move is the plain route.
 */
export function studyNextHref(
	page: StudyPage,
	handoff?: { href: string } | null,
): string {
	if (handoff) return handoff.href;
	const next =
		studyRoutes[(studyRoutes.indexOf(page) + 1) % studyRoutes.length];
	return `/hue/${next}`;
}

export function retryStudyLayers(
	attempts: Partial<Record<Dataset, number>>,
	failed: readonly Dataset[],
): Partial<Record<Dataset, number>> {
	if (!failed.length) return attempts;
	const next = { ...attempts };
	for (const key of failed) next[key] = (next[key] ?? 0) + 1;
	return next;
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
/** Keep private pins in the tab. Only echo coordinates already present
 * in the inbound handoff, so a shared A/B link also works without storage. */
export function fieldworkReturnHref(scope: StudyScope, inbound: string | null) {
	const linked = new URLSearchParams(inbound ?? "").get("survey");
	const current = scope.centers
		.map(({ lon, lat }) => `${lon},${lat}`)
		.join(";");
	if (!linked || current !== linked || scope.centers.length > 2) {
		return "/hue/compare?returned=fieldwork";
	}
	const params = new URLSearchParams({
		returned: "fieldwork",
		industry: scope.industry,
		radius: String(scope.radiusKm),
		survey: current,
	});
	if (scope.wards.length) params.set("ward", scope.wards.join(","));
	return `/hue/compare?${params.toString()}`;
}

/**
 * Builds the Atlas → Customers handoff URL from the active map scope (up to 3
 * wards), radius and industry without leaking private centre coordinates.
 * Returns null when no ward is selected so callers fall back to `/hue/customers`.
 */
export function atlasCustomersHref(
	scope: Pick<StudyScope, "wards" | "industry" | "radiusKm">,
): string | null {
	const wards = [
		...new Set(scope.wards.map((ward) => ward.trim()).filter(Boolean)),
	].slice(0, 3);
	if (!wards.length) return null;
	const params = new URLSearchParams({
		from: "atlas",
		ward: wards.join(","),
		radius: String(scope.radiusKm),
		industry: scope.industry,
	});
	return `/hue/customers?${params.toString()}`;
}

export function studyScope(
	query: string,
	stored: unknown = null,
	data?: Data,
): StudyScope {
	const { state } = decodeShareState(query);
	const params = new URLSearchParams(
		query.startsWith("?") ? query.slice(1) : query,
	);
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
	const fromAtlas =
		params.get("from") === "atlas" &&
		!state.selection &&
		state.surveyCenters.length === 0;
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
			: fromAtlas
				? saved.centers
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
