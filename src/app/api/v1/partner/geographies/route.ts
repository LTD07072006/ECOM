import { z } from "zod";
import {
	loadPublicCatalog,
	searchPublicGeographies,
} from "../../../../../features/geography/catalog";
import {
	handlePartnerOptions,
	withPartnerAuth,
} from "../../../../../features/partner-api/http";
import { boundedQuery } from "../../../../../lib/api-operations";
import { error, json } from "../../../../../lib/http";

export const dynamic = "force-dynamic";

const optionalFiniteNumber = z
	.string()
	.trim()
	.refine(
		(value) => value === "" || Number.isFinite(Number(value)),
		"Numeric filter must be a valid number.",
	)
	.transform((value) => (value === "" ? undefined : Number(value)));

const querySchema = z
	.object({
		q: z.string().trim().max(120).optional(),
		level: z.enum(["country", "province", "commune"]).optional(),
		indicator: z
			.string()
			.trim()
			.regex(/^[A-Z][A-Z0-9_]{1,40}$/, "Invalid indicator code.")
			.optional(),
		period: z.string().trim().min(1).max(32).optional(),
		quality: z.enum(["verified", "supported"]).optional(),
		min: optionalFiniteNumber.optional(),
		max: optionalFiniteNumber.optional(),
	})
	.superRefine((value, ctx) => {
		const hasNumericBound =
			value.min !== undefined ||
			value.max !== undefined ||
			value.period !== undefined ||
			value.quality !== undefined;
		if (value.q !== undefined && value.q.length > 0 && value.q.length < 2) {
			ctx.addIssue({
				code: "custom",
				message: "Search query must be at least 2 characters.",
			});
			return;
		}
		if (hasNumericBound && !value.indicator) {
			ctx.addIssue({
				code: "custom",
				message: "An indicator code is required for numeric filters.",
			});
			return;
		}
		if (
			value.min !== undefined &&
			value.max !== undefined &&
			value.min > value.max
		) {
			ctx.addIssue({
				code: "custom",
				message: "Minimum filter value cannot exceed maximum filter value.",
			});
		}
	});

export function OPTIONS(request: Request) {
	return handlePartnerOptions(request);
}

export function GET(request: Request) {
	return withPartnerAuth(request, "geographies:read", async ({ client }) => {
		const params = boundedQuery(
			request,
			"q",
			"level",
			"indicator",
			"period",
			"quality",
			"min",
			"max",
		);
		if (!params) return error("Invalid search parameters.", 400);
		const parsed = querySchema.safeParse({
			q: params.get("q") ?? undefined,
			level: params.get("level") ?? undefined,
			indicator: params.get("indicator") ?? undefined,
			period: params.get("period") ?? undefined,
			quality: params.get("quality") ?? undefined,
			min: params.get("min") ?? undefined,
			max: params.get("max") ?? undefined,
		});
		if (!parsed.success) {
			return error(
				parsed.error.issues[0]?.message ?? "Invalid search query.",
				400,
			);
		}

		const { q, level, indicator, period, quality, min, max } = parsed.data;
		if (!q && !indicator) {
			const catalog = await loadPublicCatalog(
				undefined,
				false,
				level ?? "province",
			);
			if (catalog.mode === "unavailable") {
				return error("The geography catalog is temporarily unavailable.", 503);
			}
			return json({
				data: catalog.geographies,
				meta: {
					level: level ?? "province",
					dataStatus: catalog.mode,
					partnerClientId: client.clientId,
				},
			});
		}

		const result = await searchPublicGeographies({
			query: q,
			level,
			indicator,
			period,
			quality,
			min,
			max,
		});
		if (result.mode === "unavailable") {
			return error("The geography catalog is temporarily unavailable.", 503);
		}
		return json({
			data: result.geographies,
			meta: {
				query: (q ?? "").toLowerCase(),
				level: level ?? null,
				indicator: indicator ?? null,
				dataStatus: result.mode,
				dataset: result.dataset ?? null,
				partnerClientId: client.clientId,
			},
		});
	});
}
