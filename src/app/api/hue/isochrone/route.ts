import {
	fetchHueIsochrones,
	HUE_DEFAULT_CONTOURS,
	HUE_ISOCHRONE_COSTINGS,
	parseHueIsochroneParams,
	resolveValhallaConfig,
} from "../../../../features/hue/engines/valhalla-hue";
import { boundedQuery, observeApi } from "../../../../lib/api-operations";
import { cacheHeaders } from "../../../../lib/cache-policy";
import { error, json } from "../../../../lib/http";

export const dynamic = "force-dynamic";

/**
 * Huế-scoped Valhalla isochrone endpoint.
 *
 * - Default mode (used by `/hue/customers`): queries Valhalla when configured
 *   and falls back to deterministic geodesic catchments otherwise.
 * - Strict mode (`strict=1`, used by `/hue/compare`): ONLY returns real
 *   routing polygons from Valhalla. Never falls back to geodesic circles;
 *   returns HTTP 503 with `{ configured, error, source: "none" }` when
 *   unconfigured or unreachable.
 * - Capability check (`check=1`): reports `{ configured }` without calling
 *   upstream routing or leaking credentials/URLs.
 *
 * GET /api/hue/isochrone?check=1
 * GET /api/hue/isochrone?lon=107.5909&lat=16.4637&costing=auto|bicycle|pedestrian&contours=5,10,15[&strict=1]
 */
function isCheckOnlyRequest(request: Request): boolean {
	try {
		const params = new URL(request.url).searchParams;
		if (params.get("check") !== "1") return false;
		for (const key of params.keys()) {
			if (key !== "check") return false;
		}
		return true;
	} catch {
		return false;
	}
}

export async function GET(request: Request) {
	const isCheckOnly = isCheckOnlyRequest(request);
	return observeApi(
		"hue_isochrone",
		request,
		async () => {
			const params = boundedQuery(
				request,
				"lon",
				"lat",
				"costing",
				"contours",
				"strict",
				"check",
			);
			if (!params) {
				return error("Invalid or unsupported query parameters.", 400);
			}

			const checkRaw = params.get("check");
			if (checkRaw !== null) {
				if (checkRaw !== "1" && checkRaw !== "0") {
					return error(
						"Invalid check parameter; allowed values are 0 or 1.",
						400,
					);
				}
				if (checkRaw === "1") {
					const configured = resolveValhallaConfig() !== null;
					const response = json(
						{
							configured,
							provider: configured ? "valhalla" : "none",
							source: configured ? "valhalla" : "none",
							costings: [...HUE_ISOCHRONE_COSTINGS],
							contours: [...HUE_DEFAULT_CONTOURS],
						},
						{
							headers: { "Cache-Control": "no-store" },
						},
					);
					response.headers.set(
						"X-Api-Provider",
						configured ? "valhalla" : "none",
					);
					response.headers.set("X-Api-Fallback", "false");
					return response;
				}
			}

			const strictRaw = params.get("strict");
			if (strictRaw !== null && strictRaw !== "1" && strictRaw !== "0") {
				return error(
					"Invalid strict parameter; allowed values are 0 or 1.",
					400,
				);
			}
			const strict = strictRaw === "1";

			const parsed = parseHueIsochroneParams(params);
			if (!parsed.ok) {
				return error(parsed.error, 400);
			}

			if (strict) {
				const config = resolveValhallaConfig();
				if (!config) {
					const response = json(
						{
							configured: false,
							error: "routing_unconfigured",
							source: "none",
						},
						{
							status: 503,
							headers: { "Cache-Control": "no-store" },
						},
					);
					response.headers.set("X-Api-Provider", "none");
					response.headers.set("X-Api-Fallback", "false");
					return response;
				}

				const result = await fetchHueIsochrones(parsed.value, {
					signal: request.signal,
				});
				if (result.provider !== "valhalla") {
					const response = json(
						{
							configured: true,
							error: "routing_unavailable",
							source: "none",
						},
						{
							status: 503,
							headers: { "Cache-Control": "no-store" },
						},
					);
					response.headers.set("X-Api-Provider", "valhalla");
					response.headers.set("X-Api-Fallback", "false");
					return response;
				}

				const response = json(
					{
						...result,
						configured: true,
						source: "valhalla" as const,
					},
					{
						headers: cacheHeaders("live-route"),
					},
				);
				response.headers.set("X-Api-Provider", "valhalla");
				response.headers.set("X-Api-Fallback", "false");
				return response;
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
		},
		{ allowLocalQuotaFallback: isCheckOnly },
	);
}
