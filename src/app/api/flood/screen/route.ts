import { z } from "zod";
import {
	screenFloodForParcel,
	screenFloodForPoint,
	screenFloodForRoute,
} from "../../../../features/flood/repository";
import { floodVerdict } from "../../../../features/flood/summary";
import { parseScreenQuery } from "../../../../features/flood/ui-helpers";
import { boundedQuery, observeApi } from "../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../lib/http";

export const dynamic = "force-dynamic";

function screeningResponse(
	screening: Awaited<ReturnType<typeof screenFloodForPoint>>,
) {
	return json({ data: { screening, verdict: floodVerdict(screening) } });
}

function repositoryError(cause: unknown): Response | null {
	if (!(cause instanceof Error)) return null;
	if (cause.message === "invalid_input")
		return error("Invalid flood screening input.", 400);
	if (cause.message === "not_found") return error("Parcel not found.", 404);
	return null;
}

export function GET(request: Request) {
	return observeApi("search", request, async () => {
		const params = boundedQuery(request, "parcelId", "lat", "lng", "bufferM");
		const query = params && parseScreenQuery(params);
		if (!query) return error("Invalid flood screening query.", 400);
		try {
			const screening =
				query.kind === "parcel"
					? await screenFloodForParcel(query.parcelId)
					: await screenFloodForPoint(
							{ lat: query.lat, lng: query.lng },
							query.bufferM,
						);
			return screeningResponse(screening);
		} catch (cause) {
			const response = repositoryError(cause);
			if (response) return response;
			throw cause;
		}
	});
}

const coordinate = z.number().finite();
const lineSchema = z.strictObject({
	line: z
		.array(z.tuple([coordinate, coordinate]))
		.min(2)
		.max(200)
		.refine(
			(line) =>
				line.every(
					([lng, lat]) => lng >= 102 && lng <= 110 && lat >= 8 && lat <= 24,
				),
			"Coordinates must be within Vietnam.",
		),
	bufferM: z.number().finite().min(1).max(2000).optional(),
});

export async function POST(request: Request) {
	return observeApi("search", request, async () => {
		if (!boundedQuery(request)) {
			return error("Invalid flood screening query parameters.", 400);
		}
		const body = await readBoundedJson(request, 32 * 1024);
		if (!body.ok) return error(body.message, body.status);
		const parsed = lineSchema.safeParse(body.value);
		if (!parsed.success) {
			return error(
				parsed.error.issues[0]?.message ?? "Invalid flood screening input.",
				400,
			);
		}
		try {
			const screening = await screenFloodForRoute(
				parsed.data.line,
				parsed.data.bufferM,
			);
			return screeningResponse(screening);
		} catch (cause) {
			const response = repositoryError(cause);
			if (response) return response;
			throw cause;
		}
	});
}
