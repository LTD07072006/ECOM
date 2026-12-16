import { type Industry, isIndustry } from "../competition";
import type { Data } from "../model";
import { coordinatesOf, type Coordinates } from "../points";
import {
	autoSurveyCenter,
	decodeShareState,
	defaultShareState,
	encodeShareState,
} from "../share-state";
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
