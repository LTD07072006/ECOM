import type { FloodScreening } from "../flood/repository";
import { screenFloodForParcel, screenFloodForPoint } from "../flood/repository";
import { floodVerdict } from "../flood/summary";
import {
	bandBounds,
	countWithinBands,
	type IsochroneResult,
} from "../isochrone/model";
import {
	fetchIsochrones,
	fetchTravelTimes,
	type TravelTimesResult,
} from "../isochrone/provider";
import { loadInfrastructureNear } from "../isochrone/repository";
import { summarizeOverlap, type OverlapSummary } from "../overlap/model";
import { computeOverlapExact } from "../overlap/repository";
import { getParcel } from "../parcels/repository";
import type { Parcel } from "../parcels/types";
import {
	getProject,
	listCandidates,
	listReferencePoints,
} from "../projects/repository";
import type { ProjectCandidate, ReferencePoint } from "../projects/types";
import {
	blendedTariff,
	EVN_PRODUCTION_TARIFF,
	PILLAR_TWO,
	REGIONAL_MIN_WAGE,
} from "../decision/reference-costs";
import { estimateTco, incentiveSchedule, type TcoInput } from "../decision/tco";
import { getRfiComparison, listRfis } from "../rfi/repository";

export const MEMO_CANDIDATE_LIMIT = 8;

export type MemoCandidate = {
	id: string;
	name: string;
	address: string | null;
	lat: number;
	lng: number;
	parcel: Pick<
		Parcel,
		| "parkName"
		| "code"
		| "kind"
		| "areaM2"
		| "leaseStatus"
		| "expectedHandover"
		| "confirmedAt"
		| "isDemo"
	> | null;
	flood: {
		screening: FloodScreening;
		verdict: ReturnType<typeof floodVerdict>;
	} | null;
	isochrone: {
		mode: IsochroneResult["mode"];
		provider: string;
		bands: IsochroneResult["bands"];
		infrastructure: { minutes: number; count: number }[];
	};
	freight: TravelTimesResult;
	overlap: OverlapSummary[];
	tco: {
		npv: number;
		irr: number | null;
		payback: number | null;
		topUp: number;
		freightKm: number;
	} | null;
	sensitivity: { capexShock: number; elecShock: number; npv: number }[];
};

export type MemoPayload = {
	version: 1;
	generatedAt: string;
	project: { name: string; sector: string; criteria: Record<string, unknown> };
	candidates: MemoCandidate[];
	omittedCandidates: number;
	referencePoints: ReferencePoint[];
	rfi: Awaited<ReturnType<typeof getRfiComparison>>;
	tcoAssumptions: Omit<TcoInput, "freightKmOneWay" | "citRates"> & {
		incentive: string;
	};
	sources: string[];
};

function simplify<T>(ring: T[], max = 120): T[] {
	if (ring.length <= max) return ring;
	const step = Math.ceil(ring.length / max);
	const out = ring.filter((_, i) => i % step === 0);
	out.push(ring[ring.length - 1]);
	return out;
}

async function mapLimit<T, R>(
	items: T[],
	limit: number,
	fn: (item: T) => Promise<R>,
): Promise<R[]> {
	const out: R[] = new Array(items.length);
	let next = 0;
	await Promise.all(
		Array.from({ length: Math.min(limit, items.length) }, async () => {
			for (let i = next++; i < items.length; i = next++)
				out[i] = await fn(items[i]);
		}),
	);
	return out;
}

const DEFAULT_TCO: Omit<TcoInput, "freightKmOneWay" | "citRates"> = {
	horizonYears: 15,
	startYear: new Date().getFullYear() + 1,
	discountRate: 0.1,
	upfront: 100e9,
	depreciationYears: 10,
	areaM2: 20_000,
	rentPerM2Year: 1_500_000,
	rentEscalation: 0.03,
	workers: 300,
	monthlyWage: REGIONAL_MIN_WAGE.values.I * 1.6,
	wageGrowth: 0.06,
	annualMWh: 4_000,
	tariffPerKWh: blendedTariff("1-35kV") ?? 1882,
	tariffGrowth: 0.03,
	revenueYear1: 400e9,
	revenueGrowth: 0.05,
	variableCostShare: 0.6,
	containersPerYear: 800,
	freightCostPerKm: 30_000,
	landExemptYears: 0,
	pillarTwoInScope: false,
};

/** Freeze everything an investment committee needs into one JSON payload. */
export async function buildMemoPayload(
	projectId: string,
	actor: string,
): Promise<MemoPayload | null> {
	const project = await getProject(projectId, actor);
	if (!project) return null;
	const [allCandidates, referencePoints, rfis] = await Promise.all([
		listCandidates(projectId),
		listReferencePoints(projectId),
		listRfis(projectId),
	]);
	const candidates = allCandidates.slice(0, MEMO_CANDIDATE_LIMIT);
	const schedule = incentiveSchedule(DEFAULT_TCO.horizonYears, {
		preferentialRate: 0.1,
		preferentialYears: 15,
		exemptYears: 4,
		halfYears: 9,
	});
	const referenceIsos = await mapLimit(
		referencePoints.slice(0, 30),
		4,
		async (point) => ({ point, iso: await fetchIsochrones(point) }),
	);

	const built = await mapLimit(
		candidates,
		3,
		async (c: ProjectCandidate): Promise<MemoCandidate> => {
			const [parcel, iso, freightPois] = await Promise.all([
				c.parcelId ? getParcel(c.parcelId) : Promise.resolve(null),
				fetchIsochrones(c),
				loadInfrastructureNear([
					[c.lng - 4, c.lat - 4],
					[c.lng + 4, c.lat + 4],
				]),
			]);
			const floodScreening = await (c.parcelId
				? screenFloodForParcel(c.parcelId)
				: screenFloodForPoint(c)
			).catch(() => null);
			const infraNear = await loadInfrastructureNear(bandBounds(iso.bands));
			const targets = ["seaport", "icd", "airport"].flatMap((kind) =>
				freightPois
					.filter((p) => p.kind === kind)
					.map((p) => ({
						...p,
						d: (p.lat - c.lat) ** 2 + (p.lng - c.lng) ** 2,
					}))
					.sort((a, b) => a.d - b.d)
					.slice(0, 2)
					.map(({ d: _d, ...p }) => p),
			);
			const freight = await fetchTravelTimes(c, targets, "truck");
			const port = freight.rows.find(
				(r) => (r.kind === "seaport" || r.kind === "icd") && r.km !== null,
			);
			const freightKm = port?.km ?? 60;
			const tcoInput: TcoInput = {
				...DEFAULT_TCO,
				freightKmOneWay: freightKm,
				citRates: schedule,
			};
			const tco = estimateTco(tcoInput);
			const sensitivity = [-20, 0, 20].flatMap((capexShock) =>
				[-20, 0, 20].map((elecShock) => ({
					capexShock,
					elecShock,
					npv:
						estimateTco({
							...tcoInput,
							upfront: tcoInput.upfront * (1 + capexShock / 100),
							tariffPerKWh: tcoInput.tariffPerKWh * (1 + elecShock / 100),
						})?.npv ?? Number.NaN,
				})),
			);
			const overlap = await computeOverlapExact(iso, referenceIsos);
			return {
				id: c.id,
				name: c.name,
				address: c.address,
				lat: c.lat,
				lng: c.lng,
				parcel: parcel && {
					parkName: parcel.parkName,
					code: parcel.code,
					kind: parcel.kind,
					areaM2: parcel.areaM2,
					leaseStatus: parcel.leaseStatus,
					expectedHandover: parcel.expectedHandover,
					confirmedAt: parcel.confirmedAt,
					isDemo: parcel.isDemo,
				},
				flood: floodScreening && {
					screening: floodScreening,
					verdict: floodVerdict(floodScreening),
				},
				isochrone: {
					mode: iso.mode,
					provider: iso.provider,
					bands: iso.bands.map((b) => ({ ...b, polygon: simplify(b.polygon) })),
					infrastructure: countWithinBands(iso.bands, infraNear).map(
						({ minutes, count }) => ({ minutes, count }),
					),
				},
				freight,
				overlap: summarizeOverlap(overlap.rows),
				tco: tco && {
					npv: tco.npv,
					irr: tco.irr,
					payback: tco.payback,
					topUp: tco.totals.topUp,
					freightKm,
				},
				sensitivity,
			};
		},
	);

	const latestRfi = rfis[0]
		? await getRfiComparison(projectId, rfis[0].id)
		: null;
	const floodSources = built.flatMap((c) =>
		c.flood?.screening.source
			? [
					`${c.flood.screening.source.name} — ${c.flood.screening.source.provider} (${c.flood.screening.source.url})`,
				]
			: [],
	);
	return {
		version: 1,
		generatedAt: new Date().toISOString(),
		project: {
			name: project.name,
			sector: project.sector,
			criteria: project.criteria,
		},
		candidates: built,
		omittedCandidates: Math.max(0, allCandidates.length - candidates.length),
		referencePoints,
		rfi: latestRfi,
		tcoAssumptions: {
			...DEFAULT_TCO,
			incentive: "10% / 15 năm, miễn 4 năm, giảm 50% 9 năm",
		},
		sources: [
			...new Set([
				`${REGIONAL_MIN_WAGE.sourceVi} (hiệu lực ${REGIONAL_MIN_WAGE.effectiveFrom})`,
				`${EVN_PRODUCTION_TARIFF.sourceVi} (hiệu lực ${EVN_PRODUCTION_TARIFF.effectiveFrom})`,
				PILLAR_TWO.sourceVi,
				"Mạng đường: OpenStreetMap contributors (ODbL), định tuyến Valhalla",
				"Điểm hạ tầng: bản phát hành dữ liệu công khai hiện hành của ECOM",
				...floodSources,
			]),
		],
	};
}
