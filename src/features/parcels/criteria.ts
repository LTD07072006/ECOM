import { z } from "zod";
import type {
	LeaseStatus,
	Parcel,
	ParcelKind,
	ParcelSearchCriteria,
} from "./types";

const parcelKinds: ParcelKind[] = ["land", "factory", "warehouse"];
const leaseStatuses: LeaseStatus[] = [
	"available",
	"reserved",
	"leased",
	"unknown",
];

function isValidIsoDate(value: string): boolean {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
	const [year, month, day] = value.split("-").map(Number);
	const date = new Date(Date.UTC(year, month - 1, day));
	return (
		date.getUTCFullYear() === year &&
		date.getUTCMonth() === month - 1 &&
		date.getUTCDate() === day
	);
}

const isoDate = z.string().refine(isValidIsoDate, {
	message: "Expected a valid ISO date (YYYY-MM-DD)",
});

const parcelSearchCriteriaSchema = z
	.strictObject({
		provinceCodes: z
			.array(z.string().regex(/^\d{2}$/))
			.max(20)
			.optional(),
		kinds: z
			.array(z.enum(parcelKinds as [ParcelKind, ...ParcelKind[]]))
			.optional(),
		minAreaM2: z.number().finite().min(0).max(10_000_000).optional(),
		maxAreaM2: z.number().finite().min(0).max(10_000_000).optional(),
		leaseStatuses: z
			.array(z.enum(leaseStatuses as [LeaseStatus, ...LeaseStatus[]]))
			.optional(),
		handoverBefore: isoDate.optional(),
	})
	.superRefine((criteria, context) => {
		if (
			criteria.minAreaM2 !== undefined &&
			criteria.maxAreaM2 !== undefined &&
			criteria.minAreaM2 > criteria.maxAreaM2
		) {
			context.addIssue({
				code: "custom",
				path: ["minAreaM2"],
				message: "minAreaM2 must not exceed maxAreaM2",
			});
		}
	});

function hasValue<T>(values: T[] | undefined): values is T[] {
	return values !== undefined && values.length > 0;
}

export function matchesCriteria(
	p: Pick<
		Parcel,
		"provinceCode" | "kind" | "areaM2" | "leaseStatus" | "expectedHandover"
	>,
	c: ParcelSearchCriteria,
): boolean {
	if (hasValue(c.provinceCodes) && !c.provinceCodes.includes(p.provinceCode)) {
		return false;
	}
	if (hasValue(c.kinds) && !c.kinds.includes(p.kind)) return false;
	if (c.minAreaM2 !== undefined && p.areaM2 < c.minAreaM2) return false;
	if (c.maxAreaM2 !== undefined && p.areaM2 > c.maxAreaM2) return false;
	if (hasValue(c.leaseStatuses) && !c.leaseStatuses.includes(p.leaseStatus)) {
		return false;
	}
	if (c.handoverBefore !== undefined && c.handoverBefore !== "") {
		if (p.expectedHandover === null) return p.leaseStatus === "available";
		if (p.expectedHandover > c.handoverBefore) return false;
	}
	return true;
}

export function parseCriteria(input: unknown): ParcelSearchCriteria | null {
	const result = parcelSearchCriteriaSchema.safeParse(input);
	return result.success ? result.data : null;
}

function commaList(value: string | null): string[] | undefined {
	if (value === null || value.trim() === "") return undefined;
	return value.split(",").map((item) => item.trim());
}

function optionalNumber(value: string | null): number | undefined {
	if (value === null || value.trim() === "") return undefined;
	return Number(value);
}

export function criteriaFromSearchParams(
	sp: URLSearchParams,
): ParcelSearchCriteria | null {
	return parseCriteria({
		provinceCodes: commaList(sp.get("province")),
		kinds: commaList(sp.get("kind")),
		leaseStatuses: commaList(sp.get("status")),
		minAreaM2: optionalNumber(sp.get("minArea")),
		maxAreaM2: optionalNumber(sp.get("maxArea")),
		handoverBefore:
			sp.get("handoverBefore")?.trim() === ""
				? undefined
				: (sp.get("handoverBefore") ?? undefined),
	});
}
