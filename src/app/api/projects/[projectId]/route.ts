import { z } from "zod";
import {
	deleteProject,
	getProject,
	updateProject,
} from "../../../../features/projects/repository";
import { requireProjectAccess } from "../../../../features/projects/access";
import { boundedQuery, observeApi } from "../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../lib/http";

export const dynamic = "force-dynamic";

const idSchema = z.string().uuid();
const criteriaSchema = z.record(z.string(), z.unknown());
const patchSchema = z.object({
	name: z
		.string()
		.trim()
		.refine((name) => {
			const length = [...name].length;
			return length >= 2 && length <= 160;
		})
		.optional(),
	sector: z
		.enum([
			"retail",
			"manufacturing",
			"logistics",
			"enterprise",
			"data_center",
			"semiconductor",
			"agritech_coldchain",
		])
		.optional(),
	criteria: criteriaSchema.optional(),
});

function criteriaWithinLimit(criteria: Record<string, unknown>) {
	try {
		return (
			new TextEncoder().encode(JSON.stringify(criteria)).byteLength <= 8_192
		);
	} catch (cause) {
		// Nesting deep enough to overflow the serializer exceeds the byte limit.
		if (cause instanceof RangeError) return false;
		throw cause;
	}
}

function projectIdOrError(value: string) {
	const parsed = idSchema.safeParse(value);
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
			if (!boundedQuery(request))
				return error("Invalid query parameters.", 400);
			const projectId = projectIdOrError((await params).projectId);
			if (!projectId) return error("Invalid project id.", 400);
			const access = await requireProjectAccess(request, projectId, "view");
			if (!access.ok) return error(access.message, access.status);
			const project = await getProject(projectId, access.identity.actor);
			if (!project) return error("Project not found.", 404);
			return json({
				data: { ...project, operatorRole: access.identity.role },
			});
		},
		true,
	);
}

export async function PATCH(
	request: Request,
	{ params }: { params: Promise<{ projectId: string }> },
) {
	return observeApi(
		"internal",
		request,
		async () => {
			if (!boundedQuery(request))
				return error("Invalid query parameters.", 400);
			const projectId = projectIdOrError((await params).projectId);
			if (!projectId) return error("Invalid project id.", 400);
			const access = await requireProjectAccess(request, projectId, "edit");
			if (!access.ok) return error(access.message, access.status);
			const body = await readBoundedJson(request, 32 * 1024);
			if (!body.ok) return error(body.message, body.status);
			const parsed = patchSchema.safeParse(body.value);
			if (!parsed.success || Object.keys(parsed.data).length === 0) {
				return error("Invalid project update payload.", 400);
			}
			if (
				parsed.data.criteria !== undefined &&
				!criteriaWithinLimit(parsed.data.criteria)
			) {
				return error("Project criteria must be at most 8 KB.", 400);
			}
			const updated = await updateProject(projectId, parsed.data);
			if (!updated) return error("Project not found.", 404);
			return json({ data: true });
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
			if (!boundedQuery(request))
				return error("Invalid query parameters.", 400);
			const projectId = projectIdOrError((await params).projectId);
			if (!projectId) return error("Invalid project id.", 400);
			const access = await requireProjectAccess(request, projectId, "own");
			if (!access.ok) return error(access.message, access.status);
			const deleted = await deleteProject(projectId);
			if (!deleted) return error("Project not found.", 404);
			return json({ data: true });
		},
		true,
	);
}
