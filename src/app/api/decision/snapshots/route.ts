import { z } from "zod";
import { parseDecisionScenarioSnapshot } from "../../../../features/decision/decision-snapshot";
import {
	createDecisionScenarioSnapshot,
	getDecisionScenarioSnapshot,
} from "../../../../features/decision/decision-snapshot-repository";
import {
	boundedQuery,
	errorCode,
	observeApi,
} from "../../../../lib/api-operations";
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
		const input = parseDecisionScenarioSnapshot(
			JSON.stringify(parsed.data.snapshot),
		);
		if (!input || !idSchema.safeParse(input.snapshotId).success)
			return error("Invalid decision snapshot.", 400);
		try {
			const snapshot = await createDecisionScenarioSnapshot({
				snapshot: input,
				createdBy: parsed.data.createdBy,
			});
			return json({ snapshot }, { status: 201 });
		} catch (cause) {
			// SQLSTATE classes 22 and 23: the caller's data (bad value, duplicate id), not an outage.
			if (/^2[23]/.test(errorCode(cause)))
				return error("Invalid decision snapshot.", 400);
			throw cause;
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
