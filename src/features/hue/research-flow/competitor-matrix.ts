/**
 * Hue Market Research — Phase 1 (P1): Competitor matrix & positioning data.
 *
 * Pure module: no React, no DOM, no network calls.
 * Deduplicates competitor profiles by POI ID (or normalized shop name) keeping
 * the latest valid observation.
 */

import { compareObservationOrder, isValidHueObservedAt } from "./date-time";
import {
	COMPETITOR_PRICE_TIERS,
	type CompetitorOperatingStatus,
	type CompetitorPriceTier,
	type CompetitorProfileRecord,
	type PriceObservationRecord,
} from "./surveys";

/* ------------------------------------------------------------------- types */

export type GeoCoords = {
	lat: number;
	lng: number;
};

export type CompetitorTierSummary = {
	tier: CompetitorPriceTier;
	count: number;
	openCount: number;
	medianPriceVnd: number | null;
	medianRatingScore: number | null;
	avgPeakOccupancyPct: number | null;
};

export type CompetitorMatrixSummary = {
	totalUniqueCompetitors: number;
	openCount: number;
	temporarilyClosedCount: number;
	permanentlyClosedCount: number;
	tierCounts: Record<CompetitorPriceTier, number>;
	statusCounts: Record<CompetitorOperatingStatus, number>;
	medianPriceVnd: number | null;
	medianRatingScore: number | null;
	totalSeatingCapacity: number | null;
	avgPeakOccupancyPct: number | null;
	tierGaps: readonly CompetitorPriceTier[];
	byTier: readonly CompetitorTierSummary[];
	priceObservationCount: number;
};

export type PositioningScatterPoint = {
	id: string;
	shopName: string;
	matchedPoiId: string | null;
	x: number;
	y: number;
	priceTier: CompetitorPriceTier;
	operatingStatus: CompetitorOperatingStatus;
	reviewCount: number | null;
	seatingCapacity: number | null;
	peakOccupancyPct: number | null;
};

export type PositioningScatterOptions = {
	xAxis: "distanceM" | "ratingScore";
	targetPriceVnd?: number | null;
};

export type PositioningScatterData = {
	xAxis: "distanceM" | "ratingScore";
	targetPriceVnd: number | null;
	points: readonly PositioningScatterPoint[];
	excludedCount: number;
	xMin: number | null;
	xMax: number | null;
	yMin: number | null;
	yMax: number | null;
};

/* ----------------------------------------------------------------- helpers */

function normalizeToken(value: string): string {
	return value.trim().toLocaleLowerCase("vi-VN").replace(/\s+/g, " ");
}

function competitorDedupKey(record: CompetitorProfileRecord): string {
	if (
		typeof record.matchedPoiId === "string" &&
		record.matchedPoiId.trim().length > 0
	) {
		return `poi::${normalizeToken(record.matchedPoiId)}`;
	}
	return `shop::${normalizeToken(record.shopName)}`;
}

function computeMedian(values: readonly number[]): number | null {
	const finite = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
	if (finite.length === 0) return null;
	const mid = Math.floor(finite.length / 2);
	if (finite.length % 2 === 1) return finite[mid] ?? null;
	const left = finite[mid - 1];
	const right = finite[mid];
	return left !== undefined && right !== undefined ? (left + right) / 2 : null;
}

function computeMean(values: readonly number[]): number | null {
	const finite = values.filter((v) => Number.isFinite(v));
	if (finite.length === 0) return null;
	return finite.reduce((sum, v) => sum + v, 0) / finite.length;
}

function haversineDistanceM(a: GeoCoords, b: GeoCoords): number {
	const toRad = (deg: number) => (deg * Math.PI) / 180;
	const earthRadiusM = 6_371_000;
	const dLat = toRad(b.lat - a.lat);
	const dLng = toRad(b.lng - a.lng);
	const lat1 = toRad(a.lat);
	const lat2 = toRad(b.lat);
	const sinLat = Math.sin(dLat / 2);
	const sinLng = Math.sin(dLng / 2);
	const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
	return 2 * earthRadiusM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/* ----------------------------------------------------------- public API */

/**
 * Deduplicate competitor profile records by matchedPoiId (preferred) or
 * normalized shopName, keeping the latest valid observation.
 */
export function latestCompetitorProfiles(
	rows: readonly CompetitorProfileRecord[],
): CompetitorProfileRecord[] {
	const latest = new Map<string, CompetitorProfileRecord>();
	for (const row of rows) {
		if (!isValidHueObservedAt(row.observedAt)) continue;
		const key = competitorDedupKey(row);
		const prev = latest.get(key);
		if (!prev || compareObservationOrder(row, prev) > 0) {
			latest.set(key, row);
		}
	}
	return [...latest.values()];
}

export function summarizeCompetitorMatrix(
	profiles: readonly CompetitorProfileRecord[],
	priceRows: readonly PriceObservationRecord[] = [],
	mapCoordsByPoiId?: Readonly<Record<string, GeoCoords>>,
	siteCoords?: GeoCoords | null,
): CompetitorMatrixSummary {
	const latest = latestCompetitorProfiles(profiles).map((row) => {
		if (
			row.distanceM == null &&
			row.matchedPoiId &&
			mapCoordsByPoiId &&
			siteCoords
		) {
			const poiCoords = mapCoordsByPoiId[row.matchedPoiId];
			if (poiCoords) {
				return {
					...row,
					distanceM: Math.round(haversineDistanceM(siteCoords, poiCoords)),
				};
			}
		}
		return row;
	});

	const tierCounts: Record<CompetitorPriceTier, number> = {
		budget: 0,
		mid: 0,
		specialty: 0,
		premium: 0,
	};
	const statusCounts: Record<CompetitorOperatingStatus, number> = {
		open: 0,
		temporarily_closed: 0,
		permanently_closed: 0,
	};

	const openProfiles: CompetitorProfileRecord[] = [];
	const allRatings: number[] = [];

	for (const row of latest) {
		tierCounts[row.priceTier] += 1;
		statusCounts[row.operatingStatus] += 1;
		if (row.operatingStatus === "open") {
			openProfiles.push(row);
		}
		if (
			typeof row.ratingScore === "number" &&
			Number.isFinite(row.ratingScore)
		) {
			allRatings.push(row.ratingScore);
		}
	}

	const openPrices = openProfiles
		.map((r) => r.typicalPriceVnd)
		.filter((v) => Number.isFinite(v) && v > 0);
	const seatingValues = openProfiles
		.map((r) => r.seatingCapacity)
		.filter(
			(v): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0,
		);
	const occupancyValues = openProfiles
		.map((r) => r.peakOccupancyPct)
		.filter(
			(v): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0,
		);

	const byTier: CompetitorTierSummary[] = COMPETITOR_PRICE_TIERS.map((tier) => {
		const tierRows = latest.filter((r) => r.priceTier === tier);
		const tierOpen = tierRows.filter((r) => r.operatingStatus === "open");
		return {
			tier,
			count: tierRows.length,
			openCount: tierOpen.length,
			medianPriceVnd: computeMedian(
				tierOpen
					.map((r) => r.typicalPriceVnd)
					.filter((v) => Number.isFinite(v) && v > 0),
			),
			medianRatingScore: computeMedian(
				tierRows
					.map((r) => r.ratingScore)
					.filter(
						(v): v is number => typeof v === "number" && Number.isFinite(v),
					),
			),
			avgPeakOccupancyPct: computeMean(
				tierOpen
					.map((r) => r.peakOccupancyPct)
					.filter(
						(v): v is number =>
							typeof v === "number" && Number.isFinite(v) && v >= 0,
					),
			),
		};
	});

	const tierGaps = COMPETITOR_PRICE_TIERS.filter(
		(tier) => tierCounts[tier] === 0,
	);

	return {
		totalUniqueCompetitors: latest.length,
		openCount: statusCounts.open,
		temporarilyClosedCount: statusCounts.temporarily_closed,
		permanentlyClosedCount: statusCounts.permanently_closed,
		tierCounts,
		statusCounts,
		medianPriceVnd: computeMedian(openPrices),
		medianRatingScore: computeMedian(allRatings),
		totalSeatingCapacity:
			seatingValues.length > 0
				? seatingValues.reduce((sum, v) => sum + v, 0)
				: null,
		avgPeakOccupancyPct: computeMean(occupancyValues),
		tierGaps,
		byTier,
		priceObservationCount: priceRows.filter((r) =>
			isValidHueObservedAt(r.observedAt),
		).length,
	};
}

export function buildPositioningScatterData(
	rows: readonly CompetitorProfileRecord[],
	options: PositioningScatterOptions,
): PositioningScatterData {
	const latest = latestCompetitorProfiles(rows);
	const points: PositioningScatterPoint[] = [];
	let excludedCount = 0;

	for (const row of latest) {
		if (row.operatingStatus === "permanently_closed") {
			excludedCount += 1;
			continue;
		}
		const xVal =
			options.xAxis === "distanceM" ? row.distanceM : row.ratingScore;
		const yVal = row.typicalPriceVnd;
		if (
			typeof xVal !== "number" ||
			!Number.isFinite(xVal) ||
			!Number.isFinite(yVal) ||
			yVal <= 0
		) {
			excludedCount += 1;
			continue;
		}
		points.push({
			id: row.id,
			shopName: row.shopName.trim(),
			matchedPoiId: row.matchedPoiId ?? null,
			x: xVal,
			y: yVal,
			priceTier: row.priceTier,
			operatingStatus: row.operatingStatus,
			reviewCount: row.reviewCount ?? null,
			seatingCapacity: row.seatingCapacity ?? null,
			peakOccupancyPct: row.peakOccupancyPct ?? null,
		});
	}

	const xs = points.map((p) => p.x);
	const ys = points.map((p) => p.y);
	const targetPriceVnd =
		typeof options.targetPriceVnd === "number" &&
		Number.isFinite(options.targetPriceVnd) &&
		options.targetPriceVnd > 0
			? options.targetPriceVnd
			: null;

	return {
		xAxis: options.xAxis,
		targetPriceVnd,
		points,
		excludedCount,
		xMin: xs.length > 0 ? Math.min(...xs) : null,
		xMax: xs.length > 0 ? Math.max(...xs) : null,
		yMin: ys.length > 0 ? Math.min(...ys) : null,
		yMax: ys.length > 0 ? Math.max(...ys) : null,
	};
}
