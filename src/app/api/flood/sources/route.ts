import { listFloodSources } from "../../../../features/flood/repository";
import { boundedQuery, observeApi } from "../../../../lib/api-operations";
import { error, json } from "../../../../lib/http";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
	return observeApi("search", request, async () => {
		if (!boundedQuery(request)) {
			return error("Invalid flood source query parameters.", 400);
		}
		try {
			const response = json({ data: await listFloodSources() });
			response.headers.set("Cache-Control", "public, max-age=300");
			return response;
		} catch {
			return error("Flood sources are temporarily unavailable.", 503);
		}
	});
}
