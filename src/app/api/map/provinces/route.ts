import {
	buildProvinceMapEtag,
	loadProvinceMapSnapshot,
	PROVINCE_MAP_DISPLAY_DECIMALS,
	type ProvinceMapTag,
} from "../../../../features/geography/database-repository";
import {
	isLocalDemoCatalogEnabled,
	loadLocalBundleProvinceMap,
} from "../../../../features/geography/local-bundle";
import { error, json } from "../../../../lib/http";
import {
	boundedQuery,
	observeApi,
	reportUnavailable,
} from "../../../../lib/api-operations";

export const dynamic = "force-dynamic";

const MAP_CACHE_CONTROL = "public, max-age=300, stale-while-revalidate=3600";
const LOCAL_DEMO_PROVINCES_ETAG = 'W/"local-demo-provinces-v1"';
let cachedLocalDemoProvincesBody: string | null = null;

function matchesEtag(header: string | null, etag: string): boolean {
	if (!header) return false;
	return header
		.split(",")
		.map((part) => part.trim())
		.some(
			(candidate) =>
				candidate === "*" ||
				candidate === etag ||
				candidate === etag.replace(/^W\//, ""),
		);
}

export function GET(request: Request) {
	return observeApi("boundaries", request, () => provinces(request));
}

function demoOrUnavailable(request: Request, failed = false) {
	if (isLocalDemoCatalogEnabled()) {
		if (
			matchesEtag(
				request.headers.get("if-none-match"),
				LOCAL_DEMO_PROVINCES_ETAG,
			)
		) {
			return new Response(null, {
				status: 304,
				headers: {
					ETag: LOCAL_DEMO_PROVINCES_ETAG,
					"Cache-Control": MAP_CACHE_CONTROL,
				},
			});
		}
		if (!cachedLocalDemoProvincesBody) {
			const { dataset: localDataset, ...localFeatures } =
				loadLocalBundleProvinceMap();
			cachedLocalDemoProvincesBody = JSON.stringify({
				data: localFeatures,
				meta: { dataset: localDataset },
			});
		}
		return new Response(cachedLocalDemoProvincesBody, {
			status: 200,
			headers: {
				"Content-Type": "application/json; charset=utf-8",
				ETag: LOCAL_DEMO_PROVINCES_ETAG,
				"Cache-Control": MAP_CACHE_CONTROL,
			},
		});
	}
	reportUnavailable("boundaries");
	if (failed)
		return error("Province boundaries are temporarily unavailable.", 503);
	return json({
		data: { type: "FeatureCollection", features: [] },
		meta: { dataset: null },
	});
}

async function provinces(request: Request) {
	if (!boundedQuery(request)) return error("Invalid map parameters.", 400);
	try {
		const ifNoneMatch = request.headers.get("if-none-match");
		const snapshot = await loadProvinceMapSnapshot((tag: ProvinceMapTag) => {
			const candidate = buildProvinceMapEtag(tag);
			return candidate !== null && matchesEtag(ifNoneMatch, candidate);
		});
		if (!snapshot) return demoOrUnavailable(request);
		const etag = buildProvinceMapEtag(snapshot.tag) ?? "";
		if (!snapshot.data) {
			return new Response(null, {
				status: 304,
				headers: { ETag: etag, "Cache-Control": MAP_CACHE_CONTROL },
			});
		}
		if (!snapshot.dataset || !snapshot.data.features.length) {
			return demoOrUnavailable(request);
		}
		return json(
			{
				data: snapshot.data,
				meta: {
					dataset: snapshot.dataset,
					// Record the display seam so a cached payload can be audited.
					geometry: { decimals: PROVINCE_MAP_DISPLAY_DECIMALS },
				},
			},
			{
				headers: {
					ETag: etag,
					"Cache-Control": MAP_CACHE_CONTROL,
				},
			},
		);
	} catch {
		return demoOrUnavailable(request, true);
	}
}
