import {
	fetchHueIsochrones,
	parseHueIsochroneParams,
} from "../../../../features/hue/engines/valhalla-hue";
import { boundedQuery, observeApi } from "../../../../lib/api-operations";
import { cacheHeaders } from "../../../../lib/cache-policy";
import { error, json } from "../../../../lib/http";

export const dynamic = "force-dynamic";

/**
 * Huế-scoped Valhalla isochrone endpoint with automatic key-free geodesic
 * fallback. Zero database dependency; guarded by `observeApi()` rate limits,
 * trusted-ingress policy, `boundedQuery()`, and `X-Content-Type-Options`.
 *
 * GET /api/hue/isochrone?lon=107.5909&lat=16.4637&costing=auto|bicycle|pedestrian&contours=5,10,15
 */
export async function GET(request: Request) {
	return observeApi("hue_isochrone", request, async () => {
		const params = boundedQuery(request, "lon", "lat", "costing", "contours");
		if (!params) {
			return error("Invalid or unsupported query parameters.", 400);
		}

		const parsed = parseHueIsochroneParams(params);
		if (!parsed.ok) {
			return error(parsed.error, 400);
		}

		const result = await fetchHueIsochrones(parsed.value, {
			signal: request.signal,
		});
		const response = json(result, {
			headers: cacheHeaders("live-route"),
		});
		response.headers.set("X-Api-Provider", result.provider);
		response.headers.set(
			"X-Api-Fallback",
			String(result.provider === "fallback"),
		);
		return response;
	});
}
