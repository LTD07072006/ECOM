import { requirePartner } from "../../../../features/portal/identity";
import { partnerParks } from "../../../../features/portal/partner";
import { observeApi } from "../../../../lib/api-operations";
import { error, json } from "../../../../lib/http";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
	return observeApi(
		"internal",
		request,
		async () => {
			const partner = await requirePartner(request);
			if (!partner) return error("Partner sign-in required.", 401);
			const parks = await partnerParks(partner);
			return json({
				data: parks.map((p) => ({
					id: p.park_id,
					code: p.code,
					name: p.name,
					provinceCode: p.province_code,
				})),
			});
		},
		true,
	);
}
