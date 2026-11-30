import { z } from "zod";
import { requireProjectAccess } from "../../../../../features/projects/access";
import {
	addReferencePoint,
	deleteReferencePoint,
	listReferencePoints,
} from "../../../../../features/projects/repository";
import { boundedQuery, observeApi } from "../../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../../lib/http";

export const dynamic = "force-dynamic";
const uuidSchema = z.string().uuid();
const pointSchema = z.object({
	kind: z.enum(["own_store", "competitor", "point_of_sale"]),
	name: z.string().trim().min(1).max(200),
	lat: z.number().min(8).max(24),
	lng: z.number().min(102).max(110),
});

async function projectId(params: Promise<{ projectId: string }>) {
	const parsed = uuidSchema.safeParse((await params).projectId);
	return parsed.success ? parsed.data : null;
}

export async function GET(
	request: Request,
	{ params }: { params: Promise<{ projectId: string }> },
) {
	return observeApi(
		"internal",
		request,
		async () => {
			const id = await projectId(params);
			if (!id) return error("Invalid project id.", 400);
			const access = await requireProjectAccess(request, id, "view");
			if (!access.ok) return error(access.message, access.status);
			const points = await listReferencePoints(id);
			return json({ data: points, meta: { count: points.length } });
		},
		true,
	);
}

export async function POST(
	request: Request,
	{ params }: { params: Promise<{ projectId: string }> },
) {
	return observeApi(
		"internal",
		request,
		async () => {
			const id = await projectId(params);
			if (!id) return error("Invalid project id.", 400);
			const access = await requireProjectAccess(request, id, "edit");
			if (!access.ok) return error(access.message, access.status);
			const body = await readBoundedJson(request, 32 * 1024);
			if (!body.ok) return error(body.message, body.status);
			const parsed = pointSchema.safeParse(body.value);
			if (!parsed.success)
				return error("Invalid reference point payload.", 400);
			const point = await addReferencePoint(
				id,
				access.identity.actor,
				parsed.data,
			);
			return json({ data: point }, { status: 201 });
		},
		true,
	);
}

export async function DELETE(
	request: Request,
	{ params }: { params: Promise<{ projectId: string }> },
) {
	return observeApi(
		"internal",
		request,
		async () => {
			const id = await projectId(params);
			if (!id) return error("Invalid project id.", 400);
			const query = boundedQuery(request, "pointId");
			if (!query) return error("Invalid reference point query.", 400);
			const pointId = query.get("pointId");
			if (!pointId || !uuidSchema.safeParse(pointId).success)
				return error("Invalid point id.", 400);
			const access = await requireProjectAccess(request, id, "edit");
			if (!access.ok) return error(access.message, access.status);
			const deleted = await deleteReferencePoint(id, pointId);
			if (!deleted) return error("Reference point not found.", 404);
			return json({ data: true });
		},
		true,
	);
}
