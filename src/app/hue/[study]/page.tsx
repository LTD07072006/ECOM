import "../../styles/hue-workspace.css";
import { notFound } from "next/navigation";
import { layerVersion } from "@/features/hue/dataset-version";
import {
	studyTitles,
	type StudyPage as StudyId,
} from "@/features/hue/studies/study";
import { Study } from "@/features/hue/studies/StudyWorkspace";
import { resolveValhallaConfig } from "@/features/hue/engines/valhalla-hue";
import { googleMapsConfig } from "@/features/hue/google-maps";
import { vietmapRoutingConfig } from "@/features/hue/vietmap";
import {
	wemapMapToken,
	wemapRoutingToken,
} from "@/features/site-visit/wemap-config";
import { getLocale } from "@/lib/i18n/server";
type Props = { params: Promise<{ study: string }> };
async function studyId({ params }: Props) {
	const { study } = await params;
	// `studyTitles` is keyed by `StudyPage`, so it cannot drift from `studyRoutes`.
	if (!Object.hasOwn(studyTitles, study)) notFound();
	return study as StudyId;
}
export async function generateMetadata(props: Props) {
	return {
		title: `${studyTitles[await studyId(props)][(await getLocale()) === "vi" ? 0 : 1]} · Huế`,
	};
}
export default async function StudyPage(props: Props) {
	const page = await studyId(props);
	const google = googleMapsConfig();
	const onlineBasemap = Boolean(wemapMapToken());
	const onlineRouting = Boolean(
		wemapRoutingToken() || vietmapRoutingConfig().available,
	);
	const onlineWalking = resolveValhallaConfig() !== null;
	return (
		<Study
			key={page}
			page={page}
			version={await layerVersion()}
			onlineBasemap={onlineBasemap}
			onlineRouting={onlineRouting}
			onlineWalking={onlineWalking}
			// The provider exists on the compare map only, and never without consent.
			googleMaps={
				page === "compare" && google.available
					? { available: true, apiKey: google.apiKey }
					: undefined
			}
		/>
	);
}
