import {
	resolveVietmapAsset,
	rewriteVietmapStyle,
	vietmapTilemapConfig,
	vietmapUpstreamUrl,
} from "../../../../../features/hue/vietmap";

export const dynamic = "force-dynamic";

const UPSTREAM_TIMEOUT_MS = 10_000;

function unavailableResponse() {
	return Response.json(
		{ error: "vietmap-unavailable" },
		{
			status: 503,
			headers: {
				"Cache-Control": "no-store",
				"X-Content-Type-Options": "nosniff",
			},
		},
	);
}

/**
 * Same-origin proxy for VIETMAP tilemap assets (`style.json`, vector tiles,
 * raster tiles). Keys stay strictly server-side; unknown paths or user query
 * strings are rejected; unconfigured or failed upstreams return clean 503 JSON
 * so the browser falls back to WeMap/MapLibre without uncaught errors.
 */
export async function GET(
	request: Request,
	{ params }: { params: Promise<{ asset: string[] }> },
) {
	const { asset } = await params;
	if (new URL(request.url).search !== "") {
		return Response.json(
			{ error: "invalid-vietmap-asset" },
			{
				status: 404,
				headers: {
					"Cache-Control": "no-store",
					"X-Content-Type-Options": "nosniff",
				},
			},
		);
	}

	const resolved = resolveVietmapAsset(asset);
	if (!resolved) {
		return Response.json(
			{ error: "invalid-vietmap-asset" },
			{
				status: 404,
				headers: {
					"Cache-Control": "no-store",
					"X-Content-Type-Options": "nosniff",
				},
			},
		);
	}

	const config = vietmapTilemapConfig();
	if (!config.available) {
		return unavailableResponse();
	}

	let upstreamUrl: URL;
	try {
		upstreamUrl = vietmapUpstreamUrl(resolved, config.apiKey);
	} catch {
		return unavailableResponse();
	}

	try {
		const upstream = await fetch(upstreamUrl, {
			cache: "no-store",
			redirect: "error",
			signal: AbortSignal.any([
				request.signal,
				AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
			]),
		});

		if (upstream.status === 204 && resolved.kind !== "style") {
			return new Response(null, {
				status: 204,
				headers: {
					"Cache-Control": "public, max-age=3600",
					"X-Content-Type-Options": "nosniff",
				},
			});
		}

		if (!upstream.ok) {
			return unavailableResponse();
		}

		if (resolved.kind === "style") {
			const payload = (await upstream.json()) as Record<string, unknown>;
			const rewritten = rewriteVietmapStyle(payload);
			return Response.json(rewritten, {
				status: 200,
				headers: {
					"Cache-Control": "public, max-age=300",
					"X-Content-Type-Options": "nosniff",
				},
			});
		}

		const bytes = new Uint8Array(await upstream.arrayBuffer());
		return new Response(bytes, {
			status: 200,
			headers: {
				"Content-Type": resolved.contentType,
				"Cache-Control": "public, max-age=3600",
				"X-Content-Type-Options": "nosniff",
			},
		});
	} catch {
		return unavailableResponse();
	}
}
