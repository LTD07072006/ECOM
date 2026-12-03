import { z } from "zod";
import {
	createMarketActorSchema,
	MARKET_ACTOR_STATUSES,
	reviewMarketActorSchema,
} from "../../../../features/decision/market-actors";
import {
	createMarketActorDraft,
	listInternalMarketActors,
	reviewMarketActor,
} from "../../../../features/decision/market-actors-repository";
import { SECTOR_IDS } from "../../../../features/decision/model";
import { verifyRequestOperatorSession } from "../../../../features/releases/authorization";
import { boundedQuery, observeApi } from "../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../lib/http";

export const dynamic = "force-dynamic";

const statusSchema = z.enum(MARKET_ACTOR_STATUSES);
const sectorSchema = z.enum(SECTOR_IDS);

export function GET(request: Request) {
	return observeApi(
		"internal",
		request,
		async () => {
			const identity = await verifyRequestOperatorSession(request);
			if (!identity) {
				return error("A valid review access token is required.", 401);
			}
			const params = boundedQuery(request, "status", "sector");
			if (!params) {
				return error("Unexpected market actor filter parameters.", 400);
			}
			const statusRaw = params.get("status")?.trim() || undefined;
			const parsedStatus = statusRaw ? statusSchema.safeParse(statusRaw) : null;
			if (parsedStatus && !parsedStatus.success) {
				return error("Invalid verification status filter.", 400);
			}
			const sectorRaw = params.get("sector")?.trim() || undefined;
			const parsedSector = sectorRaw ? sectorSchema.safeParse(sectorRaw) : null;
			if (parsedSector && !parsedSector.success) {
				return error("Invalid sector filter.", 400);
			}
			const data = await listInternalMarketActors({
				status: parsedStatus?.success ? parsedStatus.data : undefined,
				sector: parsedSector?.success ? parsedSector.data : undefined,
			});
			return json({
				data,
				actor: identity.actor,
				role: identity.role,
			});
		},
		true,
	);
}

export function POST(request: Request) {
	return observeApi(
		"internal",
		request,
		async () => {
			const identity = await verifyRequestOperatorSession(request);
			if (!identity || identity.role !== "steward") {
				return error("A valid steward access token is required.", 401);
			}
			const body = await readBoundedJson(request, 16_384);
			if (!body.ok) return error(body.message, body.status);
			const parsed = createMarketActorSchema.safeParse(body.value);
			if (!parsed.success) {
				return error("Invalid market actor payload.", 400);
			}
			const result = await createMarketActorDraft({
				...parsed.data,
				actor: identity.actor,
			});
			if (!result.ok) {
				return error(result.message, result.status);
			}
			return json({ data: result.data }, { status: 201 });
		},
		true,
	);
}

export function PATCH(request: Request) {
	return observeApi(
		"internal",
		request,
		async () => {
			const identity = await verifyRequestOperatorSession(request);
			if (!identity || identity.role !== "reviewer") {
				return error("A valid reviewer access token is required.", 401);
			}
			const body = await readBoundedJson(request, 8_192);
			if (!body.ok) return error(body.message, body.status);
			const parsed = reviewMarketActorSchema.safeParse(body.value);
			if (!parsed.success) {
				return error("Invalid market actor review payload.", 400);
			}
			const result = await reviewMarketActor({
				...parsed.data,
				actor: identity.actor,
			});
			if (!result.ok) {
				return error(result.message, result.status);
			}
			return json({ data: result.data });
		},
		true,
	);
}
