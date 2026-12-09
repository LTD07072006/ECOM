import { SiteVisitWorkspace } from "../../features/site-visit/SiteVisitWorkspace";
import { parseSiteVisitState } from "../../features/site-visit/site-visit-state";
import { valhallaConfig } from "../../features/site-visit/valhalla";
import {
	wemapBrowserToken,
	wemapMapToken,
} from "../../features/site-visit/wemap-config";

export const dynamic = "force-dynamic";

export default async function SiteVisitPage({
	searchParams,
}: {
	searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
	const params = await searchParams;
	const wemapToken = wemapBrowserToken();
	const wemapEnabled = Boolean(wemapMapToken());
	const driveTimeEnabled = Boolean(valhallaConfig());
	const query = new URLSearchParams();
	for (const [key, value] of Object.entries(params)) {
		const first = Array.isArray(value) ? value[0] : value;
		if (first !== undefined) query.set(key, first);
	}
	return (
		<SiteVisitWorkspace
			initialState={parseSiteVisitState(query)}
			wemapToken={wemapToken}
			wemapEnabled={wemapEnabled}
			driveTimeEnabled={driveTimeEnabled}
		/>
	);
}
