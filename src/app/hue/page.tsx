import type { Metadata } from "next";
import "../styles/hue-workspace.css";
import { datasetPreloadUrls } from "@/features/hue/dataset-loading";
import { layerVersion } from "@/features/hue/dataset-version";
import { wemapMapToken } from "@/features/site-visit/wemap-config";
import { HueWorkspace } from "../../features/hue/HueWorkspace";
import { getLocale } from "../../lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
	if ((await getLocale()) === "en")
		return {
			title: "Huế · Ward and commune map",
			description:
				"Explore 40 wards and communes in Huế, with 2025 population profiles, OpenStreetMap roads, services and sample company locations.",
		};
	return {
		title: "Huế · Bản đồ địa bàn phường, xã",
		description:
			"Bản đồ tra cứu 40 phường, xã của thành phố Huế: dân số theo hồ sơ sắp xếp 2025, đường và kiệt OpenStreetMap, điểm dịch vụ và mẫu điểm công ty.",
	};
}

export default async function HuePage() {
	const version = await layerVersion();
	return (
		<>
			{/*
			 * The boundary files start with the HTML, not after hydration. The road
			 * file waits on both, so moving their discovery to the document moves the
			 * whole chain. `crossOrigin="anonymous"` is the credentials mode the
			 * client's `fetch` uses, so the hint is reused instead of downloaded twice.
			 * Drawn from `datasetPreloadOrder`: gated files and the two layers that
			 * already start on mount are deliberately absent.
			 */}
			{datasetPreloadUrls(version).map((href) => (
				<link
					key={href}
					rel="preload"
					as="fetch"
					crossOrigin="anonymous"
					href={href}
				/>
			))}
			<HueWorkspace
				version={version}
				onlineBasemap={Boolean(wemapMapToken())}
			/>
		</>
	);
}
