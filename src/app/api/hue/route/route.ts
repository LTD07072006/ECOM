import {
	resolveHueRoute,
	resolveHueRouteRequest,
} from "../../../../features/hue/hue-route-server";
import { observeApi } from "../../../../lib/api-operations";
import { cacheHeaders } from "../../../../lib/cache-policy";
import {
	error,
	json,
	readBoundedJson,
	verifySameOriginMutation,
} from "../../../../lib/http";

export const dynamic = "force-dynamic";

/**
 * Directions for one Huế destination. POST only, same-origin, bounded body and
 * a destination id the current published records carry; uses WeMap Routing
 * first when configured, optional server-only VIETMAP Routing when enabled, and
 * falls back cleanly to a straight-line estimate. The quota is the shared
 * routing scope the site-visit itinerary endpoint already pays from, so both
 * consume one province-wide routing budget.
 */
export function POST(request: Request) {
	return observeApi("site_visit_routes", request, () => directions(request));
}

async function directions(request: Request) {
	const crossOrigin = verifySameOriginMutation(request);
	if (crossOrigin) return crossOrigin;
	const body = await readBoundedJson(request, 2_048);
	if (!body.ok) return error("Invalid route request.", body.status);
	const parsed = await resolveHueRouteRequest(body.value);
	if ("error" in parsed) return error("Invalid route request.", 400);
	const route = await resolveHueRoute(parsed);
	const response = json(
		{ data: route },
		{ headers: cacheHeaders("live-route") },
	);
	response.headers.set("X-Api-Provider", route.provider);
	response.headers.set("X-Api-Fallback", String(route.estimate));
	return response;
}
