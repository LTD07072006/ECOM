import { z } from "zod";
import { requireProjectAccess } from "../../../../../features/projects/access";
import {
	addCandidates,
	deleteCandidate,
	listCandidates,
} from "../../../../../features/projects/repository";
import { observeApi, boundedQuery } from "../../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../../lib/http";

export const dynamic = "force-dynamic";
const uuidSchema = z.string().uuid();
const candidateSchema = z.object({
	name: z.string().trim().min(1).max(200),
	address: z.string().trim().max(500).optional(),
	lat: z.number().min(8).max(24),
	lng: z.number().min(102).max(110),
	note: z.string().trim().max(2000).optional(),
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
			const candidates = await listCandidates(id);
			return json({ data: candidates, meta: { count: candidates.length } });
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
			const parsed = candidateSchema.safeParse(body.value);
			if (!parsed.success) return error("Invalid candidate payload.", 400);
			const rows = await addCandidates(id, access.identity.actor, [
				{
					...parsed.data,
					address: parsed.data.address ?? null,
					note: parsed.data.note ?? null,
					source: "manual",
				},
			]);
			const candidate = rows[0];
			if (!candidate) throw new Error("candidate_create_failed");
			return json({ data: candidate }, { status: 201 });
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
			const query = boundedQuery(request, "candidateId");
			if (!query) return error("Invalid candidate query.", 400);
			const candidateId = query.get("candidateId");
			if (!candidateId || !uuidSchema.safeParse(candidateId).success)
				return error("Invalid candidate id.", 400);
			const access = await requireProjectAccess(request, id, "edit");
			if (!access.ok) return error(access.message, access.status);
			const deleted = await deleteCandidate(id, candidateId);
			if (!deleted) return error("Candidate not found.", 404);
			return json({ data: true });
		},
		true,
	);
}
