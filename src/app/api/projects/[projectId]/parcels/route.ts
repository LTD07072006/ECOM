import { z } from "zod";
import { getParcel } from "../../../../../features/parcels/repository";
import { requireProjectAccess } from "../../../../../features/projects/access";
import { addCandidates } from "../../../../../features/projects/repository";
import { observeApi } from "../../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../../lib/http";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();
const bodySchema = z.object({ parcelId: uuidSchema });

export async function POST(
	request: Request,
	{ params }: { params: Promise<{ projectId: string }> },
) {
	return observeApi(
		"internal",
		request,
		async () => {
			const projectId = (await params).projectId;
			if (!uuidSchema.safeParse(projectId).success) {
				return error("Invalid project id.", 400);
			}
			const access = await requireProjectAccess(request, projectId, "edit");
			if (!access.ok) return error(access.message, access.status);
			const body = await readBoundedJson(request, 4 * 1024);
			if (!body.ok) return error(body.message, body.status);
			const parsed = bodySchema.safeParse(body.value);
			if (!parsed.success) return error("Invalid parcel payload.", 400);
			const parcel = await getParcel(parsed.data.parcelId);
			if (!parcel) return error("Parcel not found.", 404);
			const candidates = await addCandidates(projectId, access.identity.actor, [
				{
					name: `${parcel.parkName} · ${parcel.code}`,
					address: null,
					lat: parcel.centroid.lat,
					lng: parcel.centroid.lng,
					source: "parcel",
					parcelId: parcel.id,
				},
			]);
			if (candidates.length === 0)
				return error("Lô đã có trong shortlist", 409);
			return json({ data: candidates[0] }, { status: 201 });
		},
		true,
	);
}
