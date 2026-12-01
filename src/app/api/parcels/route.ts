import { criteriaFromSearchParams } from "../../../features/parcels/criteria";
import {
	parcelsToFeatureCollection,
	searchParcels,
} from "../../../features/parcels/repository";
import { boundedQuery, observeApi } from "../../../lib/api-operations";
import { error, json } from "../../../lib/http";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
	return observeApi("layers", request, async () => {
		const params = boundedQuery(
			request,
			"province",
			"kind",
			"minArea",
			"maxArea",
			"status",
			"handoverBefore",
		);
		if (!params) return error("Invalid parcel query parameters.", 400);
		const criteria = criteriaFromSearchParams(params);
		if (!criteria) return error("Invalid parcel query parameters.", 400);
		const parcels = await searchParcels(criteria);
		return json({
			data: parcelsToFeatureCollection(parcels),
			meta: {
				count: parcels.length,
				isDemo: parcels.length > 0 && parcels.every((parcel) => parcel.isDemo),
			},
		});
	});
}
