import { z } from "zod";
import {
	createDecisionScenarioSnapshot,
	getDecisionScenarioSnapshot,
} from "../../../../features/decision/decision-snapshot-repository";
import { boundedQuery, observeApi } from "../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../lib/http";

export const dynamic = "force-dynamic";

const idSchema = z.string().uuid();

export async function POST(request: Request) {
	return observeApi("profile", request, async () => {
		const body = await readBoundedJson(request, 256_000);
		if (!body.ok) return error(body.message, body.status);
		const parsed = z
			.object({
				snapshot: z.record(z.string(), z.unknown()),
				createdBy: z.string().min(1).max(160),
			})
			.safeParse(body.value);
		if (!parsed.success) return error("Invalid decision snapshot.", 400);
		try {
			const snapshot = await createDecisionScenarioSnapshot({
				snapshot: parsed.data.snapshot as never,
				createdBy: parsed.data.createdBy,
			});
			return json({ snapshot }, { status: 201 });
		} catch {
			return error("Invalid decision snapshot.", 400);
		}
	});
}

export async function GET(request: Request) {
	return observeApi("profile", request, async () => {
		const params = boundedQuery(request, "snapshotId");
		const snapshotId = params?.get("snapshotId");
		if (!params || !snapshotId || !idSchema.safeParse(snapshotId).success) {
			return error("A valid snapshotId is required.", 400);
		}
		const snapshot = await getDecisionScenarioSnapshot(snapshotId);
		return snapshot
			? json({ snapshot })
			: error("Decision snapshot not found.", 404);
	});
}
