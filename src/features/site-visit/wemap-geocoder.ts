import { readSiteCoordinates } from "./site-visit-state";

export async function createWemapSearch(token: string) {
	const { default: wemap } = await import("wemap-gl-js");
	const provider = wemap.weGeoCoderProvider({ version: 1, apiKey: token });
	return async (query: string, signal: AbortSignal) => {
		const results = await provider.search(
			query,
			{ apiKey: token, language: "vi", countries: "vn", limit: 5 },
			signal,
		);
		return results.flatMap((result) => {
			const point = readSiteCoordinates(result.center?.[0], result.center?.[1]);
			return point ? [{ label: result.place_name || query, ...point }] : [];
		});
	};
}
