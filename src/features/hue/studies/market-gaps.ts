/**
 * Market gap analysis (F06) — ward-level demand proxy vs recorded same-industry
 * competition across Huế.
 *
 * Every ward with missing POI data, 0 recorded competitors, fewer than
 * `thinThreshold` recorded competitors, or missing profile demographics is
 * classified strictly as `"needs-verification"` with explicit reasons. A zero
 * count in OSM is NEVER classified as an opportunity.
 *
 * Pure module: no React, no DOM, no network, safe to unit test.
 */
import {
	dedupeFeaturesById,
	type Industry,
	industryLabel,
	matchesIndustry,
} from "../competition";
import type { Data } from "../model";
import { pointProperties } from "../points";
import { wardRecords } from "../wards";

export type Locale = "vi" | "en";

export const marketGapGroups = [
	"high-demand-low-competition",
	"high-demand-high-competition",
	"low-demand-high-competition",
	"low-demand-low-competition",
	"needs-verification",
] as const;

export type MarketGapGroup = (typeof marketGapGroups)[number];

export type MarketGapVerificationReason =
	| "missing-poi-layer"
	| "zero-recorded-competitors"
	| "thin-competitor-sample"
	| "missing-demographics";

export type MarketGapWardRow = {
	code: string;
	name: string;
	admin: "ward" | "commune";
	population: number | null;
	areaKm2: number | null;
	density: number | null;
	competitorCount: number | null;
	namedCompetitorCount: number | null;
	competitorsPer10k: number | null;
	companiesCount: number | null;
	group: MarketGapGroup;
	verificationReasons: MarketGapVerificationReason[];
};

export type MarketGapThresholds = {
	medianDensity: number | null;
	medianPer10k: number | null;
	thinThreshold: number;
};

export type MarketGapAnalysis = {
	industry: Industry;
	cohortLabel: Record<Locale, string>;
	thresholds: MarketGapThresholds;
	countsByGroup: Record<MarketGapGroup, number>;
	wards: MarketGapWardRow[];
};

export type MarketGapInput = {
	data: Data;
	industry: Industry;
	wardCodes?: readonly string[];
	thinThreshold?: number;
};

const groupLabels: Record<MarketGapGroup, Record<Locale, string>> = {
	"high-demand-low-competition": {
		vi: "Mật độ cao · Ít đối thủ ghi nhận",
		en: "High density · Fewer recorded competitors",
	},
	"high-demand-high-competition": {
		vi: "Mật độ cao · Nhiều đối thủ",
		en: "High density · More competitors",
	},
	"low-demand-high-competition": {
		vi: "Mật độ thấp · Nhiều đối thủ",
		en: "Low density · More competitors",
	},
	"low-demand-low-competition": {
		vi: "Mật độ thấp · Ít đối thủ",
		en: "Low density · Fewer competitors",
	},
	"needs-verification": {
		vi: "Cần xác minh",
		en: "Needs verification",
	},
};

export function marketGapGroupLabel(
	group: MarketGapGroup,
	locale: Locale,
): string {
	return groupLabels[group][locale];
}

export function marketGapReasonLabel(
	reason: MarketGapVerificationReason,
	locale: Locale,
	thinThreshold = 3,
): string {
	switch (reason) {
		case "missing-poi-layer":
			return locale === "vi" ? "Thiếu lớp POI" : "POI layer missing";
		case "zero-recorded-competitors":
			return locale === "vi"
				? "Chưa ghi nhận đối thủ"
				: "No recorded competitors";
		case "thin-competitor-sample":
			return locale === "vi"
				? `Ít dữ liệu (< ${thinThreshold} điểm)`
				: `Limited data (< ${thinThreshold} points)`;
		case "missing-demographics":
			return locale === "vi"
				? "Thiếu dân số hoặc diện tích hồ sơ"
				: "Missing profile population or area";
	}
}

function medianOf(values: readonly number[]): number | null {
	if (values.length === 0) return null;
	const sorted = [...values].sort((a, b) => a - b);
	const mid = Math.floor(sorted.length / 2);
	return sorted.length % 2 === 1
		? sorted[mid]
		: (sorted[mid - 1] + sorted[mid]) / 2;
}

function normalizedThreshold(raw: number | undefined): number {
	if (raw === undefined || !Number.isFinite(raw)) return 3;
	return Math.max(1, Math.floor(raw));
}

function emptyCountsByGroup(): Record<MarketGapGroup, number> {
	return {
		"high-demand-low-competition": 0,
		"high-demand-high-competition": 0,
		"low-demand-high-competition": 0,
		"low-demand-low-competition": 0,
		"needs-verification": 0,
	};
}

const groupOrder: Record<MarketGapGroup, number> = {
	"high-demand-low-competition": 0,
	"high-demand-high-competition": 1,
	"low-demand-high-competition": 2,
	"low-demand-low-competition": 3,
	"needs-verification": 4,
};

/**
 * Classifies wards by profile population density and recorded same-industry
 * competitors per 10,000 residents. Wards with missing layers, missing
 * demographics, 0 recorded competitors, or fewer than `thinThreshold`
 * competitors are always placed in `"needs-verification"`.
 */
export function buildMarketGapAnalysis(
	input: MarketGapInput,
): MarketGapAnalysis {
	const { data, industry } = input;
	const thinThreshold = normalizedThreshold(input.thinThreshold);
	const hasPois = Boolean(data.pois);
	const hasCompanies = Boolean(data.companies);

	const cleaned = input.wardCodes?.map((c) => c.trim()).filter(Boolean) ?? [];
	const scopeSet = cleaned.length > 0 ? new Set(cleaned) : null;

	const competitorCounts = new Map<string, number>();
	const namedCompetitorCounts = new Map<string, number>();
	if (data.pois) {
		for (const feature of dedupeFeaturesById(data.pois.features)) {
			if (!matchesIndustry(feature, industry)) continue;
			const props = pointProperties(feature);
			if (!props.ward) continue;
			competitorCounts.set(
				props.ward,
				(competitorCounts.get(props.ward) ?? 0) + 1,
			);
			if (props.name !== "") {
				namedCompetitorCounts.set(
					props.ward,
					(namedCompetitorCounts.get(props.ward) ?? 0) + 1,
				);
			}
		}
	}

	const sampleCompanyCounts = new Map<string, number>();
	if (data.companies) {
		for (const feature of dedupeFeaturesById(data.companies.features)) {
			const props = pointProperties(feature);
			if (!props.sample || !props.ward) continue;
			sampleCompanyCounts.set(
				props.ward,
				(sampleCompanyCounts.get(props.ward) ?? 0) + 1,
			);
		}
	}

	const records = wardRecords(data).filter((record) =>
		scopeSet ? scopeSet.has(record.code) : true,
	);

	type DraftRow = Omit<MarketGapWardRow, "group">;
	const drafts: DraftRow[] = records.map((record) => {
		const validPop =
			record.population !== null &&
			Number.isFinite(record.population) &&
			record.population > 0;
		const validArea =
			record.areaKm2 !== null &&
			Number.isFinite(record.areaKm2) &&
			record.areaKm2 > 0;
		const density =
			validPop && validArea
				? (record.population as number) / (record.areaKm2 as number)
				: null;

		const competitorCount = hasPois
			? (competitorCounts.get(record.code) ?? 0)
			: null;
		const namedCompetitorCount = hasPois
			? (namedCompetitorCounts.get(record.code) ?? 0)
			: null;
		const competitorsPer10k =
			competitorCount !== null && validPop
				? (competitorCount * 10000) / (record.population as number)
				: null;
		const companiesCount = hasCompanies
			? (sampleCompanyCounts.get(record.code) ?? 0)
			: null;

		const verificationReasons: MarketGapVerificationReason[] = [];
		if (!hasPois) {
			verificationReasons.push("missing-poi-layer");
		} else if (competitorCount === 0) {
			verificationReasons.push("zero-recorded-competitors");
		} else if (competitorCount !== null && competitorCount < thinThreshold) {
			verificationReasons.push("thin-competitor-sample");
		}
		if (!validPop || !validArea) {
			verificationReasons.push("missing-demographics");
		}

		return {
			code: record.code,
			name: record.name,
			admin: record.admin,
			population: record.population,
			areaKm2: record.areaKm2,
			density,
			competitorCount,
			namedCompetitorCount,
			competitorsPer10k,
			companiesCount,
			verificationReasons,
		};
	});

	const verified = drafts.filter(
		(row) =>
			row.verificationReasons.length === 0 &&
			row.density !== null &&
			row.competitorsPer10k !== null,
	);

	const medianDensity = medianOf(verified.map((row) => row.density as number));
	const medianPer10k = medianOf(
		verified.map((row) => row.competitorsPer10k as number),
	);

	const countsByGroup = emptyCountsByGroup();
	const wards: MarketGapWardRow[] = drafts.map((row) => {
		let group: MarketGapGroup;
		if (
			row.verificationReasons.length > 0 ||
			row.density === null ||
			row.competitorsPer10k === null ||
			medianDensity === null ||
			medianPer10k === null
		) {
			group = "needs-verification";
		} else {
			const highDemand = row.density >= medianDensity;
			const highCompetition = row.competitorsPer10k >= medianPer10k;
			if (highDemand && !highCompetition) {
				group = "high-demand-low-competition";
			} else if (highDemand && highCompetition) {
				group = "high-demand-high-competition";
			} else if (!highDemand && highCompetition) {
				group = "low-demand-high-competition";
			} else {
				group = "low-demand-low-competition";
			}
		}
		countsByGroup[group] += 1;
		return { ...row, group };
	});

	wards.sort((a, b) => {
		const byGroup = groupOrder[a.group] - groupOrder[b.group];
		if (byGroup !== 0) return byGroup;
		const aDensity = a.density ?? -1;
		const bDensity = b.density ?? -1;
		if (bDensity !== aDensity) return bDensity - aDensity;
		return a.code.localeCompare(b.code);
	});

	return {
		industry,
		cohortLabel: {
			vi: industryLabel(industry, "vi"),
			en: industryLabel(industry, "en"),
		},
		thresholds: {
			medianDensity,
			medianPer10k,
			thinThreshold,
		},
		countsByGroup,
		wards,
	};
}
