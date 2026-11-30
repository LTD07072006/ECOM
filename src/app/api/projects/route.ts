import { z } from "zod";
import { canCreateProjects } from "../../../features/projects/access";
import { projectIdentity } from "../../../features/portal/identity";
import {
	createProject,
	listProjects,
} from "../../../features/projects/repository";
import { boundedQuery, observeApi } from "../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../lib/http";

export const dynamic = "force-dynamic";

const criteriaSchema = z.record(z.string(), z.unknown());
const projectInputSchema = z.object({
	name: z
		.string()
		.trim()
		.refine((name) => {
			const length = [...name].length;
			return length >= 2 && length <= 160;
		}),
	sector: z.enum([
		"retail",
		"manufacturing",
		"logistics",
		"enterprise",
		"data_center",
		"semiconductor",
		"agritech_coldchain",
	]),
	criteria: criteriaSchema,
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

export function GET(request: Request) {
	return observeApi(
		"internal",
		request,
		async () => {
			if (!boundedQuery(request))
				return error("Invalid query parameters.", 400);
			const identity = await projectIdentity(request);
			if (!identity) return error("Sign in to continue.", 401);
			const projects = await listProjects(identity.actor);
			return json({ data: projects, meta: { count: projects.length } });
		},
		true,
	);
}

export function POST(request: Request) {
	return observeApi(
		"internal",
		request,
		async () => {
			if (!boundedQuery(request))
				return error("Invalid query parameters.", 400);
			const identity = await projectIdentity(request);
			if (!identity) return error("Sign in to continue.", 401);
			const body = await readBoundedJson(request, 32 * 1024);
			if (!body.ok) return error(body.message, body.status);
			const parsed = projectInputSchema.safeParse(body.value);
			if (!parsed.success) return error("Invalid project payload.", 400);
			if (!criteriaWithinLimit(parsed.data.criteria)) {
				return error("Project criteria must be at most 8 KB.", 400);
			}
			if (!canCreateProjects(identity))
				return error("Partner accounts cannot create site projects.", 403);
			const project = await createProject(identity.actor, parsed.data);
			return json({ data: project }, { status: 201 });
		},
		true,
	);
}
