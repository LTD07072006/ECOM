import {
	pointInPolygon,
	polygonAreaKm2,
	type IsochroneBand,
	type IsochroneResult,
} from "../isochrone/model";
import type { ReferencePoint } from "../projects/types";

/** Number of samples taken along each side of a candidate-band bounding box. */
export const GRID = 80;

const EARTH_RADIUS_KM = 6371.0088;
const DEGREES_TO_RADIANS = Math.PI / 180;

export type OverlapRow = {
	pointId: string;
	name: string;
	kind: ReferencePoint["kind"];
	minutes: number;
	overlapKm2: number;
	overlapShare: number;
};

export type OverlapSummary = {
	minutes: number;
	competitorMaxShare: number;
	competitorCount: number;
	ownStoreMaxShare: number;
	ownStoreCount: number;
};

export const OVERLAP_NOTICE_VI = {
	simulated:
		"Độ chồng lấn tính trên vùng mô phỏng (tốc độ trung bình), chỉ mang tính tham khảo.",
	customer:
		"Đây là chồng lấn địa lý. Để đo trùng khách thực tế cần dữ liệu lượt ghé tổng hợp đã được cấp quyền — hiện chưa có.",
} as const;

export const OVERLAP_NOTICE_EN = {
	simulated:
		"Overlap is calculated from a simulated area (average speed) and is for reference only.",
	customer:
		"This is geographic overlap. Measuring actual customer overlap requires authorized aggregated visit data — it is not currently available.",
} as const;

type Bounds = {
	minLng: number;
	minLat: number;
	maxLng: number;
	maxLat: number;
};

function boundsOf(ring: IsochroneBand["polygon"]): Bounds | null {
	if (ring.length === 0) return null;

	const [firstLng, firstLat] = ring[0];
	if (!Number.isFinite(firstLng) || !Number.isFinite(firstLat)) return null;

	const bounds: Bounds = {
		minLng: firstLng,
		minLat: firstLat,
		maxLng: firstLng,
		maxLat: firstLat,
	};

	for (const [lng, lat] of ring.slice(1)) {
		if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
		bounds.minLng = Math.min(bounds.minLng, lng);
		bounds.minLat = Math.min(bounds.minLat, lat);
		bounds.maxLng = Math.max(bounds.maxLng, lng);
		bounds.maxLat = Math.max(bounds.maxLat, lat);
	}
	return bounds;
}

function boundsIntersect(left: Bounds, right: Bounds): boolean {
	return (
		left.minLng <= right.maxLng &&
		left.maxLng >= right.minLng &&
		left.minLat <= right.maxLat &&
		left.maxLat >= right.minLat
	);
}

/** Estimate intersection area by sampling a regular lattice over the candidate bbox. */
function sampledIntersectionArea(
	candidateRing: IsochroneBand["polygon"],
	otherRing: IsochroneBand["polygon"],
	candidateBounds: Bounds,
	otherBounds: Bounds,
): number {
	if (!boundsIntersect(candidateBounds, otherBounds)) return 0;

	const longitudeStep =
		(candidateBounds.maxLng - candidateBounds.minLng) / GRID;
	const latitudeStep = (candidateBounds.maxLat - candidateBounds.minLat) / GRID;
	if (longitudeStep <= 0 || latitudeStep <= 0) return 0;

	const latitudeCellHeightKm =
		latitudeStep * DEGREES_TO_RADIANS * EARTH_RADIUS_KM;
	let overlapKm2 = 0;

	for (let row = 0; row < GRID; row += 1) {
		const latitude = candidateBounds.minLat + (row + 0.5) * latitudeStep;
		const longitudeCellWidthKm =
			longitudeStep *
			DEGREES_TO_RADIANS *
			EARTH_RADIUS_KM *
			Math.abs(Math.cos(latitude * DEGREES_TO_RADIANS));
		const cellAreaKm2 = longitudeCellWidthKm * latitudeCellHeightKm;

		for (let column = 0; column < GRID; column += 1) {
			const longitude = candidateBounds.minLng + (column + 0.5) * longitudeStep;
			const point: [number, number] = [longitude, latitude];
			if (
				pointInPolygon(point, candidateRing) &&
				pointInPolygon(point, otherRing)
			) {
				overlapKm2 += cellAreaKm2;
			}
		}
	}

	return overlapKm2;
}

/** Return simulated when either the candidate or a reference result is simulated. */
export function overlapMode(
	candidate: IsochroneResult,
	others: { point: ReferencePoint; iso: IsochroneResult }[],
): IsochroneResult["mode"] {
	return candidate.mode === "simulated" ||
		others.some(({ iso }) => iso.mode === "simulated")
		? "simulated"
		: "network";
}

/** Calculate geographic overlap for every matching travel-time band. */
export function computeOverlap(
	candidate: IsochroneResult,
	others: { point: ReferencePoint; iso: IsochroneResult }[],
): OverlapRow[] {
	const rows: OverlapRow[] = [];
	const candidateBands = new Map<number, IsochroneBand>();
	for (const band of candidate.bands) {
		if (!candidateBands.has(band.minutes))
			candidateBands.set(band.minutes, band);
	}

	for (const { point, iso } of others) {
		const otherBands = new Map<number, IsochroneBand>();
		for (const band of iso.bands) {
			if (!otherBands.has(band.minutes)) otherBands.set(band.minutes, band);
		}

		for (const [minutes, candidateBand] of candidateBands) {
			const otherBand = otherBands.get(minutes);
			if (!otherBand) continue;

			const candidateBounds = boundsOf(candidateBand.polygon);
			const otherBounds = boundsOf(otherBand.polygon);
			const candidateAreaKm2 = polygonAreaKm2(candidateBand.polygon);
			let overlapKm2 = 0;

			if (candidateBounds && otherBounds && candidateAreaKm2 > 0) {
				overlapKm2 = sampledIntersectionArea(
					candidateBand.polygon,
					otherBand.polygon,
					candidateBounds,
					otherBounds,
				);
			}

			const overlapShare =
				candidateAreaKm2 > 0
					? Math.max(0, Math.min(1, overlapKm2 / candidateAreaKm2))
					: 0;
			rows.push({
				pointId: point.id,
				name: point.name,
				kind: point.kind,
				minutes,
				overlapKm2,
				overlapShare,
			});
		}
	}

	return rows.sort(
		(left, right) =>
			left.minutes - right.minutes || right.overlapShare - left.overlapShare,
	);
}

/** Summarize competitor and own-store overlap for each travel-time band. */
export function summarizeOverlap(rows: OverlapRow[]): OverlapSummary[] {
	const summaries = new Map<number, OverlapSummary>();

	for (const row of rows) {
		let summary = summaries.get(row.minutes);
		if (!summary) {
			summary = {
				minutes: row.minutes,
				competitorMaxShare: 0,
				competitorCount: 0,
				ownStoreMaxShare: 0,
				ownStoreCount: 0,
			};
			summaries.set(row.minutes, summary);
		}

		if (row.kind === "competitor") {
			summary.competitorMaxShare = Math.max(
				summary.competitorMaxShare,
				row.overlapShare,
			);
			if (row.overlapShare > 0) summary.competitorCount += 1;
		} else if (row.kind === "own_store") {
			summary.ownStoreMaxShare = Math.max(
				summary.ownStoreMaxShare,
				row.overlapShare,
			);
			if (row.overlapShare > 0) summary.ownStoreCount += 1;
		}
	}

	return [...summaries.values()].sort(
		(left, right) => left.minutes - right.minutes,
	);
}
