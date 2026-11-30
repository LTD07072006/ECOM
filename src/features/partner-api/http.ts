import { observeApi } from "../../lib/api-operations";
import { error } from "../../lib/http";
import type { PartnerApiScope } from "./origins";
import {
	authenticatePartnerApiKey,
	consumePartnerQuota,
	isAllowedPartnerCorsOrigin,
	type PartnerApiClientSummary,
} from "./repository";

function attachHeaders(
	response: Response,
	headers: Record<string, string>,
): Response {
	for (const [key, value] of Object.entries(headers)) {
		response.headers.set(key, value);
	}
	return response;
}

export async function handlePartnerOptions(
	request: Request,
): Promise<Response> {
	const allowed = await isAllowedPartnerCorsOrigin(
		request.headers.get("origin"),
	);
	if (!allowed) {
		return new Response(null, {
			status: 403,
			headers: { Vary: "Origin" },
		});
	}
	return new Response(null, {
		status: 204,
		headers: {
			Vary: "Origin",
			"Access-Control-Allow-Origin": allowed,
			"Access-Control-Allow-Methods": "GET, OPTIONS",
			"Access-Control-Allow-Headers": "Authorization, X-API-Key, Content-Type",
			"Access-Control-Max-Age": "600",
		},
	});
}

export function withPartnerAuth(
	request: Request,
	requiredScope: PartnerApiScope | undefined,
	handler: (ctx: {
		client: PartnerApiClientSummary;
		rateLimitHeaders: Record<string, string>;
	}) => Promise<Response>,
) {
	return observeApi("partner", request, async () => {
		const auth = await authenticatePartnerApiKey(request, requiredScope);
		if (!auth.ok) {
			return attachHeaders(error(auth.message, auth.status), auth.corsHeaders);
		}
		const quota = await consumePartnerQuota(
			auth.client.clientId,
			auth.client.rateLimitPerMin,
		);
		const rateLimitHeaders = {
			"X-RateLimit-Limit": String(quota.limit),
			"X-RateLimit-Remaining": String(quota.remaining),
			"X-RateLimit-Reset": quota.resetAt,
		};
		if (!quota.allowed) {
			return attachHeaders(error("Partner client rate limit exceeded.", 429), {
				...auth.corsHeaders,
				...rateLimitHeaders,
				"Retry-After": String(quota.retryAfterSeconds),
			});
		}
		const response = await handler({
			client: auth.client,
			rateLimitHeaders,
		});
		return attachHeaders(response, {
			...auth.corsHeaders,
			...rateLimitHeaders,
		});
	});
}
