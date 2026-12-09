import type { Profile } from "../geography/types";
import {
	minDistanceToMegaHubKm,
	type ProvinceSignalInput,
	retailPilotCountsByProvince,
	scoreProvinceEcommerceBatch,
	type SlaTier,
	type WhitespaceTier,
} from "../map/ecommerce-layers";

export type { SlaTier, WhitespaceTier };

export const WHITESPACE_TIER_META: Record<
	WhitespaceTier,
	{ vi: string; en: string; color: string; bg: string }
> = {
	blue_ocean: {
		vi: "Khoảng trống vàng (Cầu cao · Cạnh tranh thấp)",
		en: "Blue Ocean (High demand · Low rivalry)",
		color: "#0f5257",
		bg: "#d8efe8",
	},
	contested_core: {
		vi: "Thị trường lõi (Cầu cao · Cạnh tranh cao)",
		en: "Contested Core (High demand · High rivalry)",
		color: "#26406B",
		bg: "#e2e8f5",
	},
	emerging_gap: {
		vi: "Cơ hội mới nổi (Cạnh tranh thấp)",
		en: "Emerging Gap (Low rivalry)",
		color: "#92400e",
		bg: "#fef3c7",
	},
	monitor: {
		vi: "Theo dõi thêm",
		en: "Monitor",
		color: "#4a4a46",
		bg: "#ecece8",
	},
};

export interface ProvinceWhitespaceRow {
	id: string;
	code: string;
	name: string;
	demandScore: number;
	competitionDensity: number;
	whitespaceScore: number;
	tier: WhitespaceTier;
	onlinePenetrationPct: number;
	fulfillmentDensity: number;
	deliverySlaHours: number;
	slaTier: SlaTier;
	popDensity: number | null;
	retailPerCapita: number | null;
	grdpPc: number | null;
	grdpGrowth: number | null;
	retailPilotCount: number;
	verifiedActorCount: number;
	rationaleVi: string;
	rationaleEn: string;
}

const obsVal = (profile: Profile, indicator: string): number | null => {
	const found = profile.observations.find(
		(item) =>
			item.indicator === indicator &&
			typeof item.value === "number" &&
			Number.isFinite(item.value),
	);
	return found?.value ?? null;
};

export function computeMarketWhitespaceRows(
	provinces: readonly Profile[],
	marketActors: readonly {
		provinceCode?: string | null;
		geoId?: string | null;
	}[] = [],
): ProvinceWhitespaceRow[] {
	if (provinces.length === 0) return [];

	const pilotCounts = retailPilotCountsByProvince();
	const actorCountByGeo = new Map<string, number>();
	const actorCountByCode = new Map<string, number>();

	for (const actor of marketActors) {
		if (actor.geoId) {
			actorCountByGeo.set(
				actor.geoId,
				(actorCountByGeo.get(actor.geoId) ?? 0) + 1,
			);
		} else if (actor.provinceCode) {
			actorCountByCode.set(
				actor.provinceCode,
				(actorCountByCode.get(actor.provinceCode) ?? 0) + 1,
			);
		}
	}

	const inputs: ProvinceSignalInput[] = provinces.map((profile) => {
		const popAvg = obsVal(profile, "POP_AVG");
		const retailTotal = obsVal(profile, "RETAIL_TOTAL");
		const retailPerCapita =
			obsVal(profile, "RETAIL_PER_CAPITA") ??
			(retailTotal !== null && popAvg !== null && popAvg > 0
				? Number(((retailTotal * 1000) / popAvg).toFixed(1))
				: null);
		const actorCount =
			(actorCountByGeo.get(profile.id) ?? 0) +
			(actorCountByCode.get(profile.code) ?? 0);
		const hubDist = minDistanceToMegaHubKm(profile.latitude, profile.longitude);
		// Estimate baseline infrastructure POI support from mega-hub proximity & enterprise base
		const inferredInfra = hubDist <= 45 ? 6 : hubDist <= 140 ? 3 : 1;

		return {
			geoId: profile.id,
			code: profile.code,
			name: profile.displayName,
			latitude: profile.latitude,
			longitude: profile.longitude,
			popAvg,
			popDensity: obsVal(profile, "POP_DENSITY"),
			retailTotal,
			retailPerCapita,
			urbanizationRate: obsVal(profile, "URBANIZATION_RATE"),
			grdpPc: obsVal(profile, "GRDP_PC"),
			grdpGrowth: obsVal(profile, "GRDP_GROWTH"),
			enterprisesNew: obsVal(profile, "ENTERPRISES_NEW"),
			infraPoiCount: inferredInfra,
			retailPilotCount: pilotCounts.get(profile.code) ?? 0,
			verifiedActorCount: actorCount,
		};
	});

	const scored = scoreProvinceEcommerceBatch(inputs);
	const inputById = new Map(inputs.map((i) => [i.geoId, i]));

	return scored
		.map((metric): ProvinceWhitespaceRow => {
			const input = inputById.get(metric.geoId);
			const tierLabel = WHITESPACE_TIER_META[metric.whitespaceTier];

			return {
				id: metric.geoId,
				code: metric.code,
				name: metric.name,
				demandScore: metric.demandScore,
				competitionDensity: metric.competitionDensity,
				whitespaceScore: metric.whitespaceScore,
				tier: metric.whitespaceTier,
				onlinePenetrationPct: metric.onlinePenetrationPct,
				fulfillmentDensity: metric.fulfillmentDensity,
				deliverySlaHours: metric.deliverySlaHours,
				slaTier: metric.slaTier,
				popDensity: input?.popDensity ?? null,
				retailPerCapita: input?.retailPerCapita ?? null,
				grdpPc: input?.grdpPc ?? null,
				grdpGrowth: input?.grdpGrowth ?? null,
				retailPilotCount: input?.retailPilotCount ?? 0,
				verifiedActorCount: input?.verifiedActorCount ?? 0,
				rationaleVi: `${tierLabel.vi}: Cầu ${metric.demandScore}/100, Cạnh tranh ${metric.competitionDensity}/100, TMĐT ~${metric.onlinePenetrationPct}%, SLA ~${metric.deliverySlaHours}h.`,
				rationaleEn: `${tierLabel.en}: Demand ${metric.demandScore}/100, Rivalry ${metric.competitionDensity}/100, Online ~${metric.onlinePenetrationPct}%, SLA ~${metric.deliverySlaHours}h.`,
			};
		})
		.sort(
			(a, b) =>
				b.whitespaceScore - a.whitespaceScore || b.demandScore - a.demandScore,
		);
}

export function summarizeMarketWhitespace(
	rows: readonly ProvinceWhitespaceRow[],
): {
	blueOceanCount: number;
	sla24hCount: number;
	topOpportunity: ProvinceWhitespaceRow | null;
	avgWhitespaceScore: number;
} {
	if (rows.length === 0) {
		return {
			blueOceanCount: 0,
			sla24hCount: 0,
			topOpportunity: null,
			avgWhitespaceScore: 0,
		};
	}
	const blueOceanCount = rows.filter((r) => r.tier === "blue_ocean").length;
	const sla24hCount = rows.filter((r) => r.slaTier === "24h").length;
	const sorted = [...rows].sort(
		(a, b) =>
			b.whitespaceScore - a.whitespaceScore || b.demandScore - a.demandScore,
	);
	const avgWhitespaceScore = Math.round(
		rows.reduce((sum, r) => sum + r.whitespaceScore, 0) / rows.length,
	);
	return {
		blueOceanCount,
		sla24hCount,
		topOpportunity: sorted[0] ?? null,
		avgWhitespaceScore,
	};
}
