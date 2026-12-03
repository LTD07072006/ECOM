import { z } from "zod";
import { summarizeMarketActors } from "../../../../features/decision/market-actors";
import { loadVerifiedMarketActors } from "../../../../features/decision/market-actors-repository";
import { SECTOR_IDS } from "../../../../features/decision/model";
import {
	boundedQuery,
	observeApi,
	uuidPattern,
} from "../../../../lib/api-operations";
import { error, json } from "../../../../lib/http";

export const dynamic = "force-dynamic";

const sectorSchema = z.enum(SECTOR_IDS);

export function GET(request: Request) {
	return observeApi("profile", request, async () => {
		const params = boundedQuery(request, "sector", "geoIds");
		if (!params) return error("Invalid market-actors query parameters.", 400);

		const sectorRaw = params.get("sector")?.trim() || undefined;
		const parsedSector = sectorRaw ? sectorSchema.safeParse(sectorRaw) : null;
		if (parsedSector && !parsedSector.success) {
			return error("Invalid sector parameter.", 400);
		}

		const geoIdsRaw = params.get("geoIds")?.trim();
		const geoIds = geoIdsRaw
			? geoIdsRaw
					.split(",")
					.map((id) => id.trim().toLowerCase())
					.filter(Boolean)
			: undefined;
		if (
			geoIds &&
			(geoIds.length > 10 || geoIds.some((id) => !uuidPattern.test(id)))
		) {
			return error("Invalid geography IDs.", 400);
		}

		const sector = parsedSector?.success ? parsedSector.data : undefined;
		const actors = await loadVerifiedMarketActors({
			sector,
			geoIds,
			limit: 100,
		});
		const summary = summarizeMarketActors(actors, {
			sector,
			selectedGeoIds: geoIds,
		});

		return json({
			data: {
				status: summary.status,
				actors,
				summary,
				governanceNotice:
					"Only four-eyes verified, license-cleared non-demo market actors are returned (M03/R4).",
			},
			meta: {
				sector: sector ?? null,
				geoIds: geoIds ?? [],
			},
		});
	});
}
