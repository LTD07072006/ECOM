import { z } from "zod";
import { databasePool } from "../../../../../../../db/pool";
import {
	createDraft,
	summarizeRfi,
} from "../../../../../../../features/ai/extraction";
import { requireProjectAccess } from "../../../../../../../features/projects/access";
import { getRfiComparison } from "../../../../../../../features/rfi/repository";
import {
	boundedQuery,
	observeApi,
} from "../../../../../../../lib/api-operations";
import { error, json } from "../../../../../../../lib/http";

export const dynamic = "force-dynamic";
export const maxDuration = 90;

type Params = { params: Promise<{ projectId: string; rfiId: string }> };
const ids = z.object({
	projectId: z.string().uuid(),
	rfiId: z.string().uuid(),
});

export async function GET(request: Request, { params }: Params) {
	return observeApi(
		"projects",
		request,
		async () => {
			if (!boundedQuery(request)) return error("Invalid query.", 400);
			const p = ids.safeParse(await params);
			if (!p.success) return error("Invalid id.", 400);
			const access = await requireProjectAccess(
				request,
				p.data.projectId,
				"view",
			);
			if (!access.ok) return error(access.message, access.status);
			const [row] = await databasePool()<
				{
					draft_id: string;
					payload: unknown;
					model: string;
					status: string;
					created_at: Date;
				}[]
			>`
				select draft_id, payload, model, status, created_at from market_entry.ai_drafts
				where kind = 'rfi_comparison' and subject = ${`${p.data.projectId}:${p.data.rfiId}`} and status <> 'discarded'
				order by created_at desc limit 1`;
			return json({ data: row ?? null });
		},
		true,
	);
}

/** Draft summary of differences between RFI answers; every quoted value is checked against the answers. */
export async function POST(request: Request, { params }: Params) {
	return observeApi(
		"ai_rfi_summary",
		request,
		async () => {
			if (!boundedQuery(request)) return error("Invalid query.", 400);
			const p = ids.safeParse(await params);
			if (!p.success) return error("Invalid id.", 400);
			const access = await requireProjectAccess(
				request,
				p.data.projectId,
				"edit",
			);
			if (!access.ok) return error(access.message, access.status);
			const comparison = await getRfiComparison(p.data.projectId, p.data.rfiId);
			if (!comparison) return error("RFI not found.", 404);
			const result = await summarizeRfi(
				comparison.rfi.questions,
				comparison.recipients,
			);
			const draftId = await createDraft({
				kind: "rfi_comparison",
				subject: `${p.data.projectId}:${p.data.rfiId}`,
				sourceName: comparison.rfi.title,
				payload: {
					...result.summary,
					rejectedClaims: result.rejected,
					warnings: result.warnings,
				},
				model: result.model,
				actor: access.identity.actor,
			});
			return json({ data: { draftId, ...result } }, { status: 201 });
		},
		true,
	);
}
