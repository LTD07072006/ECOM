import { criteriaFromSearchParams } from "../../../../../features/parcels/criteria";
import {
	parcelsToFeatureCollection,
	searchParcels,
} from "../../../../../features/parcels/repository";
import {
	handlePartnerOptions,
	withPartnerAuth,
} from "../../../../../features/partner-api/http";
import { boundedQuery } from "../../../../../lib/api-operations";
import { error, json } from "../../../../../lib/http";

export const dynamic = "force-dynamic";

export function OPTIONS(request: Request) {
	return handlePartnerOptions(request);
}

export function GET(request: Request) {
	return withPartnerAuth(request, "parcels:read", async ({ client }) => {
		const params = boundedQuery(
			request,
			"province",
			"kind",
			"minArea",
			"maxArea",
			"status",
			"handoverBefore",
		);
		if (!params) {
			return error("Invalid parcel query parameters.", 400);
		}
		const criteria = criteriaFromSearchParams(params);
		if (!criteria) {
			return error("Invalid parcel query parameters.", 400);
		}
		const parcels = await searchParcels(criteria);
		return json({
			data: parcelsToFeatureCollection(parcels),
			meta: {
				count: parcels.length,
				isDemo: parcels.length > 0 && parcels.every((parcel) => parcel.isDemo),
				partnerClientId: client.clientId,
			},
		});
	});
}
