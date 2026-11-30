import {
	handlePartnerOptions,
	withPartnerAuth,
} from "../../../../../features/partner-api/http";
import { getPartnerUsageSummary } from "../../../../../features/partner-api/repository";
import { boundedQuery } from "../../../../../lib/api-operations";
import { error, json } from "../../../../../lib/http";

export const dynamic = "force-dynamic";

export function OPTIONS(request: Request) {
	return handlePartnerOptions(request);
}

export function GET(request: Request) {
	return withPartnerAuth(request, undefined, async ({ client }) => {
		if (!boundedQuery(request)) {
			return error("Unexpected query parameters.", 400);
		}
		const usage = await getPartnerUsageSummary(client.clientId);
		return json({
			data: {
				clientId: client.clientId,
				name: client.name,
				keyPrefix: client.keyPrefix,
				scopes: client.scopes,
				allowedOrigins: client.allowedOrigins,
				rateLimitPerMin: client.rateLimitPerMin,
				status: client.status,
				expiresAt: client.expiresAt,
				lastUsedAt: client.lastUsedAt,
				usage,
			},
		});
	});
}
