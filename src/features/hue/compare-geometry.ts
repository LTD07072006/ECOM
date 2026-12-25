/**
 * Hai vòng khảo sát cùng bán kính: phần giao và số điểm chung.
 *
 * Pure geometry on the centres the user placed. A circle is a counting frame,
 * never a travel time, a catchment or a legal boundary. The lens area is the
 * standard two-circle formula; at `d = 0` the whole circle is shared and at
 * `d ≥ 2r` the answer is zero, so neither edge rounds into a negative area.
 */

import { type Coordinates, distanceKm } from "./points";

export type CircleOverlap = {
	distanceKm: number;
	overlapKm2: number;
	/** Share of one full circle, so the two equal circles share one scale. */
	shareOfSmaller: number;
};

function usableRadius(radiusKm: number): number {
	return Number.isFinite(radiusKm) && radiusKm > 0 ? radiusKm : 0;
}

/** Lens area of two circles of the same radius, or 0 when they do not meet. */
export function circleOverlap(
	a: Coordinates,
	b: Coordinates,
	radiusKm: number,
): CircleOverlap {
	const radius = usableRadius(radiusKm);
	if (!radius) return { distanceKm: 0, overlapKm2: 0, shareOfSmaller: 0 };
	const distance = distanceKm(a, b);
	const area = Math.PI * radius * radius;
	if (distance === 0)
		return { distanceKm: 0, overlapKm2: area, shareOfSmaller: 1 };
	if (distance >= 2 * radius)
		return { distanceKm: distance, overlapKm2: 0, shareOfSmaller: 0 };
	const lens =
		2 * radius * radius * Math.acos(distance / (2 * radius)) -
		(distance / 2) * Math.sqrt(4 * radius * radius - distance * distance);
	const overlapKm2 = Math.max(0, lens);
	return {
		distanceKm: distance,
		overlapKm2,
		shareOfSmaller: overlapKm2 / area,
	};
}

/** How many of the recorded points sit inside both circles; each point once. */
export function sharedPoints(
	a: Coordinates,
	b: Coordinates,
	radiusKm: number,
	points: readonly Coordinates[],
): number {
	const radius = usableRadius(radiusKm);
	if (!radius) return 0;
	let shared = 0;
	for (const point of points) {
		if (distanceKm(a, point) <= radius && distanceKm(b, point) <= radius)
			shared += 1;
	}
	return shared;
}

/* ------------------------------------------- P1: illustrative cannibalization */

export const CANNIBALIZATION_DISCLAIMER = {
	vi: "Ước tính trùng khách theo giả định tỷ lệ chồng lấn hình học và hệ số dịch chuyển do người dùng nhập — không phải dữ liệu hành vi khách hàng thực tế.",
	en: "Illustrative cannibalization estimate from geometric circle overlap and user-entered transfer factor — not observed customer switching data.",
} as const;

export type CannibalizationProblem =
	| "invalid_overlap"
	| "invalid_orders"
	| "invalid_ticket"
	| "invalid_days"
	| "invalid_transfer";

export type CannibalizationEstimate = {
	usable: boolean;
	reason: CannibalizationProblem | null;
	overlapRatio: number;
	transferFactor: number;
	displacedOrdersPerDay: number | null;
	displacedOrdersPerMonth: number | null;
	displacedRevenuePerMonthVnd: number | null;
	disclaimer: { vi: string; en: string };
};

function normalizeZero(value: number): number {
	return value === 0 ? 0 : value;
}

/**
 * Computes an illustrative order/revenue cannibalization estimate from a circle
 * overlap ratio (`0..1`), daily orders, average ticket, open days per month,
 * and transfer factor (`0..1`).
 */
export function estimateCannibalization(
	overlapRatio: number,
	dailyOrders: number,
	avgTicketVnd: number,
	openDaysPerMonth: number,
	transferFactor = 0.25,
): CannibalizationEstimate {
	const invalid = (
		reason: CannibalizationProblem,
	): CannibalizationEstimate => ({
		usable: false,
		reason,
		overlapRatio,
		transferFactor,
		displacedOrdersPerDay: null,
		displacedOrdersPerMonth: null,
		displacedRevenuePerMonthVnd: null,
		disclaimer: { ...CANNIBALIZATION_DISCLAIMER },
	});

	if (!Number.isFinite(overlapRatio) || overlapRatio < 0 || overlapRatio > 1) {
		return invalid("invalid_overlap");
	}
	if (!Number.isFinite(dailyOrders) || dailyOrders < 0) {
		return invalid("invalid_orders");
	}
	if (!Number.isFinite(avgTicketVnd) || avgTicketVnd < 0) {
		return invalid("invalid_ticket");
	}
	if (
		!Number.isInteger(openDaysPerMonth) ||
		openDaysPerMonth < 1 ||
		openDaysPerMonth > 31
	) {
		return invalid("invalid_days");
	}
	if (
		!Number.isFinite(transferFactor) ||
		transferFactor < 0 ||
		transferFactor > 1
	) {
		return invalid("invalid_transfer");
	}

	const displacedOrdersPerDay = normalizeZero(
		dailyOrders * overlapRatio * transferFactor,
	);
	const displacedOrdersPerMonth = normalizeZero(
		displacedOrdersPerDay * openDaysPerMonth,
	);
	const displacedRevenuePerMonthVnd = normalizeZero(
		displacedOrdersPerMonth * avgTicketVnd,
	);

	return {
		usable: true,
		reason: null,
		overlapRatio,
		transferFactor,
		displacedOrdersPerDay,
		displacedOrdersPerMonth,
		displacedRevenuePerMonthVnd,
		disclaimer: { ...CANNIBALIZATION_DISCLAIMER },
	};
}
