import { loadProvinceMap } from "../../../../../../features/geography/database-repository";
import {
	handlePartnerOptions,
	withPartnerAuth,
} from "../../../../../../features/partner-api/http";
import {
	boundedQuery,
	reportUnavailable,
} from "../../../../../../lib/api-operations";
import { error, json } from "../../../../../../lib/http";

export const dynamic = "force-dynamic";

export function OPTIONS(request: Request) {
	return handlePartnerOptions(request);
}

export function GET(request: Request) {
	return withPartnerAuth(request, "map:read", async ({ client }) => {
		if (!boundedQuery(request)) {
			return error("Invalid map parameters.", 400);
		}
		const { dataset, ...features } = await loadProvinceMap();
		if (!dataset || !features.features.length) {
			reportUnavailable("boundaries");
			return json({
				data: features,
				meta: { dataset, partnerClientId: client.clientId },
			});
		}
		return json(
			{
				data: features,
				meta: { dataset, partnerClientId: client.clientId },
			},
			{
				headers: {
					"Cache-Control": "private, max-age=300",
				},
			},
		);
	});
}
