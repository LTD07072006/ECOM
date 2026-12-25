import type { Metadata } from "next";
import "../../styles/read.css";
import { HueGuide } from "../../../features/hue/guide/HueGuide";
import { getI18n } from "../../../lib/i18n/server";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
	const { locale } = await getI18n();
	if (locale === "vi")
		return {
			title: "Hướng dẫn sử dụng · Bản đồ Huế",
			description:
				"Hướng dẫn từng bước sáu trang Bản đồ Huế: bản đồ, địa bàn, khách hàng, mặt bằng A/B/C, Tìm Top 5, PDF nâng cao, thực địa và bản sắc Huế; phạm vi, điểm số, dữ liệu, quyền riêng tư và xử lý sự cố.",
		};
	return {
		title: "Huế Map User Guide",
		description:
			"Step-by-step guide to the six Huế Map pages: map, areas, customers, A/B/C sites, Find Top 5, advanced PDF, fieldwork and heritage; scope, scores, data, privacy and troubleshooting.",
	};
}

export default async function HueGuidePage() {
	const { locale } = await getI18n();
	return <HueGuide locale={locale} />;
}
