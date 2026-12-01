import { z } from "zod";
import { requireProjectAccess } from "../../../../../features/projects/access";
import {
	createSnapshot,
	getSnapshot,
	listSnapshots,
} from "../../../../../features/projects/repository";
import { boundedQuery, observeApi } from "../../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../../lib/http";

export const dynamic = "force-dynamic";
const uuidSchema = z.string().uuid();
const snapshotSchema = z.object({
	label: z
		.string()
		.trim()
		.min(1)
		.refine((label) => [...label].length <= 160),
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
			const query = boundedQuery(request, "snapshotId");
			if (!query) return error("Invalid snapshot query.", 400);
			const snapshotId = query.get("snapshotId");
			if (snapshotId !== null && !uuidSchema.safeParse(snapshotId).success)
				return error("Invalid snapshot id.", 400);
			const access = await requireProjectAccess(request, id, "view");
			if (!access.ok) return error(access.message, access.status);
			if (snapshotId !== null) {
				const snapshot = await getSnapshot(id, snapshotId);
				if (!snapshot) return error("Snapshot not found.", 404);
				return json({ data: snapshot });
			}
			const snapshots = await listSnapshots(id);
			return json({ data: snapshots, meta: { count: snapshots.length } });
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
			const parsed = snapshotSchema.safeParse(body.value);
			if (!parsed.success) return error("Invalid snapshot payload.", 400);
			try {
				const snapshot = await createSnapshot(
					id,
					access.identity.actor,
					parsed.data.label,
				);
				return json({ data: snapshot }, { status: 201 });
			} catch (cause) {
				if (cause instanceof Error && cause.message === "project_not_found") {
					return error("Project not found.", 404);
				}
				throw cause;
			}
		},
		true,
	);
}
