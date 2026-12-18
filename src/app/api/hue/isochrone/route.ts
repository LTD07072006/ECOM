import {
	fetchHueIsochrones,
	parseHueIsochroneParams,
} from "../../../../features/hue/engines/valhalla-hue";
import { cacheHeaders } from "../../../../lib/cache-policy";
import { error, json } from "../../../../lib/http";

export const dynamic = "force-dynamic";

/**
 * Huế-scoped Valhalla isochrone endpoint with automatic key-free geodesic
 * fallback. Zero database dependency.
 *
 * GET /api/hue/isochrone?lon=107.5909&lat=16.4637&costing=auto|bicycle|pedestrian&contours=5,10,15
 */
export async function GET(request: Request) {
	let url: URL;
	try {
		url = new URL(request.url);
	} catch {
		return error("Invalid request URL.", 400);
	}

	const parsed = parseHueIsochroneParams(url.searchParams);
	if (!parsed.ok) {
		return error(parsed.error, 400);
	}

	const result = await fetchHueIsochrones(parsed.value);
	const response = json(result, {
		headers: cacheHeaders("live-route"),
	});
	response.headers.set("X-Api-Provider", result.provider);
	response.headers.set(
		"X-Api-Fallback",
		String(result.provider === "fallback"),
	);
	return response;
}
