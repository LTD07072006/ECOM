import { readSiteCoordinates } from "./site-visit-state";

type WemapModule = typeof import("wemap-gl-js");
type SearchFn = (
	query: string,
	signal: AbortSignal,
) => Promise<Array<{ label: string; longitude: number; latitude: number }>>;

let wemapSdkPromise: Promise<WemapModule> | null = null;
const searchClients = new Map<string, Promise<SearchFn>>();

function loadWemapSdk() {
	wemapSdkPromise ??= import("wemap-gl-js");
	return wemapSdkPromise;
}

export function createWemapSearch(token: string): Promise<SearchFn> {
	const existing = searchClients.get(token);
	if (existing) return existing;
	if (searchClients.size >= 8) searchClients.clear();

	const client = loadWemapSdk().then(({ default: wemap }) => {
		const provider = wemap.weGeoCoderProvider({ version: 1, apiKey: token });
		return async (query: string, signal: AbortSignal) => {
			const results = await provider.search(
				query,
				{ apiKey: token, language: "vi", countries: "vn", limit: 5 },
				signal,
			);
			if (!Array.isArray(results)) return [];
			return results.flatMap((result) => {
				const point = readSiteCoordinates(
					result.center?.[0],
					result.center?.[1],
				);
				return point ? [{ label: result.place_name || query, ...point }] : [];
			});
		};
	});

	searchClients.set(token, client);
	client.catch(() => {
		if (searchClients.get(token) === client) searchClients.delete(token);
	});
	return client;
}
