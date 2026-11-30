import { z } from "zod";
import { PARTNER_API_SCOPES } from "../../../../../features/partner-api/origins";
import {
	normalizeAllowedOriginsList,
	updatePartnerApiClient,
} from "../../../../../features/partner-api/repository";
import { verifyRequestOperatorSession } from "../../../../../features/releases/authorization";
import {
	boundedQuery,
	observeApi,
	uuidPattern,
} from "../../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../../lib/http";

export const dynamic = "force-dynamic";

const patchClientSchema = z.strictObject({
	name: z.string().trim().min(2).max(160).optional(),
	scopes: z
		.array(z.enum(PARTNER_API_SCOPES))
		.min(1)
		.max(PARTNER_API_SCOPES.length)
		.optional(),
	allowedOrigins: z.array(z.string().trim().min(1).max(512)).max(32).optional(),
	rateLimitPerMin: z.number().int().min(10).max(2000).optional(),
	status: z.enum(["active", "revoked"]).optional(),
	rotateKey: z.boolean().optional(),
});

export function PATCH(
	request: Request,
	context: { params: Promise<{ clientId: string }> },
) {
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
			const { clientId } = await context.params;
			if (!uuidPattern.test(clientId)) {
				return error("Partner client not found.", 404);
			}
			const body = await readBoundedJson(request, 8192);
			if (!body.ok) return error(body.message, body.status);
			const parsed = patchClientSchema.safeParse(body.value);
			if (!parsed.success) {
				return error(
					parsed.error.issues[0]?.message ?? "Invalid partner client update.",
					400,
				);
			}
			let normalizedOrigins: string[] | undefined;
			if (parsed.data.allowedOrigins !== undefined) {
				const originsResult = normalizeAllowedOriginsList(
					parsed.data.allowedOrigins,
				);
				if (!originsResult.ok) {
					return error(
						`Invalid allowed origin: ${originsResult.invalidOrigin}`,
						400,
					);
				}
				normalizedOrigins = originsResult.origins;
			}
			const updated = await updatePartnerApiClient(clientId, {
				name: parsed.data.name,
				scopes: parsed.data.scopes
					? [...new Set(parsed.data.scopes)]
					: undefined,
				allowedOrigins: normalizedOrigins,
				rateLimitPerMin: parsed.data.rateLimitPerMin,
				status: parsed.data.status,
				rotateKey: parsed.data.rotateKey,
			});
			if (!updated) return error("Partner client not found.", 404);
			return json({
				data: updated.client,
				...(updated.apiKey ? { apiKey: updated.apiKey } : {}),
				...(updated.embedToken ? { embedToken: updated.embedToken } : {}),
			});
		},
		true,
	);
}

export function DELETE(
	request: Request,
	context: { params: Promise<{ clientId: string }> },
) {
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
			const { clientId } = await context.params;
			if (!uuidPattern.test(clientId)) {
				return error("Partner client not found.", 404);
			}
			const updated = await updatePartnerApiClient(clientId, {
				status: "revoked",
			});
			if (!updated) return error("Partner client not found.", 404);
			return json({ data: updated.client });
		},
		true,
	);
}
