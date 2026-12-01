import { z } from "zod";
import { requireProjectAccess } from "../../../../../features/projects/access";
import { parseCriteria } from "../../../../../features/parcels/criteria";
import {
	createSavedSearch,
	deleteSavedSearch,
	listSavedSearches,
} from "../../../../../features/monitoring/repository";
import { observeApi, boundedQuery } from "../../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../../lib/http";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();
const labelSchema = z.string().trim().min(1).max(120);

async function validProjectId(params: Promise<{ projectId: string }>) {
	const value = (await params).projectId;
	const parsed = uuidSchema.safeParse(value);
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
			const projectId = await validProjectId(params);
			if (!projectId) return error("Invalid project id.", 400);
			const access = await requireProjectAccess(request, projectId, "view");
			if (!access.ok) return error(access.message, access.status);
			if (!boundedQuery(request))
				return error("Invalid saved search query.", 400);
			const data = await listSavedSearches(projectId);
			return json({ data, meta: { count: data.length } });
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
			const projectId = await validProjectId(params);
			if (!projectId) return error("Invalid project id.", 400);
			const access = await requireProjectAccess(request, projectId, "edit");
			if (!access.ok) return error(access.message, access.status);
			const body = await readBoundedJson(request, 32 * 1024);
			if (!body.ok) return error(body.message, body.status);
			if (
				!body.value ||
				typeof body.value !== "object" ||
				Array.isArray(body.value)
			) {
				return error("Invalid saved search payload.", 400);
			}
			const input = body.value as { label?: unknown; criteria?: unknown };
			const label = labelSchema.safeParse(input.label);
			if (!label.success) return error("Invalid saved search label.", 400);
			const criteria = parseCriteria(input.criteria);
			if (!criteria) return error("Invalid saved search criteria.", 400);
			const savedSearches = await listSavedSearches(projectId);
			if (savedSearches.length >= 20) {
				return error("A project can have at most 20 saved searches.", 409);
			}
			const id = await createSavedSearch(
				projectId,
				access.identity.actor,
				label.data,
				criteria,
			);
			return json({ data: { id } }, { status: 201 });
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
			const projectId = await validProjectId(params);
			if (!projectId) return error("Invalid project id.", 400);
			const access = await requireProjectAccess(request, projectId, "edit");
			if (!access.ok) return error(access.message, access.status);
			const query = boundedQuery(request, "searchId");
			if (!query) return error("Invalid saved search query.", 400);
			const searchId = query.get("searchId");
			if (!searchId || !uuidSchema.safeParse(searchId).success) {
				return error("Invalid saved search id.", 400);
			}
			const deleted = await deleteSavedSearch(projectId, searchId);
			if (!deleted) return error("Saved search not found.", 404);
			return json({ data: true });
		},
		true,
	);
}
