import { loadPublicCatalog } from "../../../../../../features/geography/catalog";
import { getProfile } from "../../../../../../features/geography/domain";
import {
	handlePartnerOptions,
	withPartnerAuth,
} from "../../../../../../features/partner-api/http";
import {
	boundedQuery,
	uuidPattern,
} from "../../../../../../lib/api-operations";
import { error, json } from "../../../../../../lib/http";

export const dynamic = "force-dynamic";

export function OPTIONS(request: Request) {
	return handlePartnerOptions(request);
}

export function GET(
	request: Request,
	context: { params: Promise<{ geoId: string }> },
) {
	return withPartnerAuth(request, "geographies:read", async ({ client }) => {
		if (!boundedQuery(request)) {
			return error("Invalid profile parameters.", 400);
		}
		const geoId = (await context.params).geoId;
		if (!uuidPattern.test(geoId)) {
			return error("Geography unit not found.", 404);
		}
		const catalog = await loadPublicCatalog([geoId.toLowerCase()]);
		if (catalog.mode === "unavailable") {
			return error("The geography catalog is temporarily unavailable.", 503);
		}
		const found = getProfile(catalog, geoId.toLowerCase());
		if (!found) {
			return error("Geography unit not found.", 404);
		}
		return json({
			data: found,
			meta: {
				dataStatus: catalog.mode,
				partnerClientId: client.clientId,
			},
		});
	});
}
