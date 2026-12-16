/**
 * The one WeMap Routing call behind both directions endpoints. Profile,
 * language and provider version are fixed here, and the credential is read at
 * request time, so no caller can name a provider, a profile or a key. A caller
 * only supplies the two points it already published or validated.
 */

import type { WemapRouteLike } from "./route-assessment";
import { wemapRoutingToken } from "./wemap-config";

const ROUTING_TIMEOUT_MS = 12_000;
const PROFILE = "driving";
const LANGUAGE = "vi";

let wemapSdkPromise: Promise<typeof import("wemap-gl-js")> | null = null;

function loadWemapSdk() {
	wemapSdkPromise ??= import("wemap-gl-js");
	return wemapSdkPromise;
}

export async function requestWemapRoute(
	origin: [number, number],
	target: [number, number],
): Promise<WemapRouteLike> {
	const token = wemapRoutingToken();
	if (!token) throw new Error("WeMap routing is unavailable");
	const { default: wemap } = await loadWemapSdk();
	const provider = wemap.weRoutingProvider({
		version: 2,
		apiKey: token,
	});
	let timeoutId: ReturnType<typeof setTimeout> | undefined;
	try {
		const routes = await Promise.race([
			provider.getRoute([origin, target], {
				profile: PROFILE,
				language: LANGUAGE,
				apiKey: token,
			}),
			new Promise<never>((_, reject) => {
				timeoutId = setTimeout(
					() => reject(new Error("Routing request timed out")),
					ROUTING_TIMEOUT_MS,
				);
			}),
		]);
		const result = Array.isArray(routes)
			? (routes[0] as WemapRouteLike | undefined)
			: undefined;
		if (!result) throw new Error("No route");
		return result;
	} finally {
		if (timeoutId) clearTimeout(timeoutId);
	}
}
