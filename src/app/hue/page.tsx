import type { Metadata } from "next";
import { headers } from "next/headers";
import "../styles/hue-workspace.css";
import { datasetPreloadUrls } from "@/features/hue/dataset-loading";
import { layerVersion } from "@/features/hue/dataset-version";
import { googleMapsConfig } from "@/features/hue/google-maps";
import { vietmapClientAvailability } from "@/features/hue/vietmap";
import { wemapStyleUrl } from "@/features/map/wemap-basemap";
import { wemapMapToken } from "@/features/site-visit/wemap-config";
import { HueWorkspace } from "../../features/hue/HueWorkspace";
import { getLocale } from "../../lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
	if ((await getLocale()) === "en")
		return {
			title: "Huế · Ward and commune map",
			description:
				"Explore 40 wards and communes in Huế, with administrative population profiles, OpenStreetMap roads, services and sample company locations.",
		};
	return {
		title: "Huế · Bản đồ địa bàn phường, xã",
		description:
			"Bản đồ tra cứu 40 phường, xã của thành phố Huế: dân số theo hồ sơ sắp xếp đơn vị hành chính, đường và kiệt OpenStreetMap, điểm dịch vụ và mẫu điểm công ty.",
	};
}

export default async function HuePage() {
	const [version, request] = await Promise.all([layerVersion(), headers()]);
	const onlineBasemap = Boolean(wemapMapToken());
	const google = googleMapsConfig();
	const vietmap = vietmapClientAvailability();
	// Client transitions already have a shared layer cache; hints would bypass it.
	const preload =
		request.get("sec-fetch-dest") === "document"
			? datasetPreloadUrls(version)
			: [];
	return (
		<>
			{/* Start the configured default style alongside SDK startup. */}
			{onlineBasemap && preload.length > 0 && (
				<link
					rel="preload"
					as="fetch"
					crossOrigin="anonymous"
					href={wemapStyleUrl}
				/>
			)}
			{preload.map((href) => (
				<link
					key={href}
					fetchPriority={href.includes("roads.geojson") ? "low" : "auto"}
					rel="preload"
					as="fetch"
					crossOrigin="anonymous"
					href={href}
				/>
			))}
			<HueWorkspace
				version={version}
				onlineBasemap={onlineBasemap}
				vietmapAvailable={vietmap.tilemapAvailable}
				// Off by default: the reader still opts in before any Google request.
				googleMaps={
					google.available
						? { available: true, apiKey: google.apiKey }
						: undefined
				}
			/>
		</>
	);
}
