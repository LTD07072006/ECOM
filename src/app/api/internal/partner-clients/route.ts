import { z } from "zod";
import { PARTNER_API_SCOPES } from "../../../../features/partner-api/origins";
import {
	createPartnerApiClient,
	listPartnerApiClients,
	normalizeAllowedOriginsList,
} from "../../../../features/partner-api/repository";
import { verifyRequestOperatorSession } from "../../../../features/releases/authorization";
import { boundedQuery, observeApi } from "../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../lib/http";

export const dynamic = "force-dynamic";

const createClientSchema = z.strictObject({
	name: z.string().trim().min(2).max(160),
	orgId: z.string().uuid().nullable().optional(),
	scopes: z
		.array(z.enum(PARTNER_API_SCOPES))
		.min(1)
		.max(PARTNER_API_SCOPES.length),
	allowedOrigins: z
		.array(z.string().trim().min(1).max(512))
		.max(32)
		.default([]),
	rateLimitPerMin: z.number().int().min(10).max(2000).default(120),
	expiresAt: z.string().datetime().nullable().optional(),
});

export function GET(request: Request) {
	return observeApi(
		"internal",
		request,
		async () => {
			const identity = await verifyRequestOperatorSession(request);
			if (!identity || identity.role !== "steward") {
				return error("A valid steward access token is required.", 401);
			}
			if (!boundedQuery(request)) {
				return error("Unexpected query parameters.", 400);
			}
			return json({ data: await listPartnerApiClients() });
		},
		true,
	);
}

export function POST(request: Request) {
	return observeApi(
		"internal",
		request,
		async () => {
			const identity = await verifyRequestOperatorSession(request);
			if (!identity || identity.role !== "steward") {
				return error("A valid steward access token is required.", 401);
			}
			if (!boundedQuery(request)) {
				return error("Unexpected query parameters.", 400);
			}
			const body = await readBoundedJson(request, 8192);
			if (!body.ok) return error(body.message, body.status);
			const parsed = createClientSchema.safeParse(body.value);
			if (!parsed.success) {
				return error(
					parsed.error.issues[0]?.message ?? "Invalid partner client payload.",
					400,
				);
			}
			const originsResult = normalizeAllowedOriginsList(
				parsed.data.allowedOrigins,
			);
			if (!originsResult.ok) {
				return error(
					`Invalid allowed origin: ${originsResult.invalidOrigin}`,
					400,
				);
			}
			if (
				parsed.data.scopes.includes("widget:embed") &&
				originsResult.origins.length === 0
			) {
				return error(
					"At least one HTTPS origin in allowedOrigins is required for widget:embed.",
					400,
				);
			}
			const expiresAt = parsed.data.expiresAt
				? new Date(parsed.data.expiresAt)
				: null;
			if (expiresAt && expiresAt.valueOf() <= Date.now()) {
				return error("expiresAt must be in the future.", 400);
			}
			const created = await createPartnerApiClient({
				name: parsed.data.name,
				orgId: parsed.data.orgId ?? null,
				scopes: [...new Set(parsed.data.scopes)],
				allowedOrigins: originsResult.origins,
				rateLimitPerMin: parsed.data.rateLimitPerMin,
				expiresAt,
				createdBy: identity.actor,
			});
			return json(
				{
					data: created.client,
					apiKey: created.apiKey,
					embedToken: created.embedToken,
				},
				{ status: 201 },
			);
		},
		true,
	);
}
