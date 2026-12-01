import { requirePartner } from "../../../../features/portal/identity";
import {
	listSubmissions,
	parcelsFromFeatureCollection,
	partnerUpdateSchema,
	submitPartnerUpdate,
} from "../../../../features/portal/partner";
import { observeApi } from "../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../lib/http";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
	return observeApi(
		"internal",
		request,
		async () => {
			const partner = await requirePartner(request);
			if (!partner?.orgId) return error("Partner sign-in required.", 401);
			const rows = await listSubmissions({ orgId: partner.orgId });
			return json({
				data: rows.map(({ payload, ...r }) => ({
					...r,
					parcels: payload.parcels?.length ?? 0,
					hasSpecs: Boolean(payload.specs),
					hasBoundary: Boolean(payload.boundary),
				})),
			});
		},
		true,
	);
}

// Body: a PartnerUpdate, or { parkCode, specs?, note?, parcelsGeoJson: FeatureCollection }.
export function POST(request: Request) {
	return observeApi(
		"internal",
		request,
		async () => {
			const partner = await requirePartner(request);
			if (!partner) return error("Partner sign-in required.", 401);
			const body = await readBoundedJson(request, 5 * 1024 * 1024);
			if (!body.ok) return error(body.message, body.status);
			const raw = (body.value ?? {}) as Record<string, unknown>;
			const candidate = raw.parcelsGeoJson
				? {
						...raw,
						parcelsGeoJson: undefined,
						parcels: parcelsFromFeatureCollection(raw.parcelsGeoJson),
					}
				: raw;
			const parsed = partnerUpdateSchema.safeParse(candidate);
			if (!parsed.success)
				return json(
					{
						error: "Dữ liệu không hợp lệ.",
						issues: parsed.error.issues
							.slice(0, 20)
							.map((i) => `${i.path.join(".")}: ${i.message}`),
					},
					{ status: 400 },
				);
			const result = await submitPartnerUpdate(partner, parsed.data);
			if (!result.ok) return error(result.message, result.status);
			return json(
				{ data: { submissionId: result.submissionId, status: "pending" } },
				{ status: 201 },
			);
		},
		true,
	);
}
