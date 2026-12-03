import type { Metadata } from "next";
import { ReviewWorkflowDashboard } from "../../../features/decision/ReviewWorkflowDashboard";
import { loadPublicCatalog } from "../../../features/geography/catalog";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
	title: "Evidence and legal review",
	robots: { index: false, follow: false },
};

export default async function ReviewWorkflowPage() {
	const catalog = await loadPublicCatalog(undefined, false, "province").catch(
		() => null,
	);
	const provinces = (catalog?.geographies ?? [])
		.filter((geo) => geo.level === "province")
		.map((geo) => ({
			id: geo.id,
			code: geo.code,
			displayName: geo.displayName,
		}));
	return <ReviewWorkflowDashboard provinces={provinces} />;
}
