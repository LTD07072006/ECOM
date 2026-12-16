import "../../styles/hue-workspace.css";
import { notFound } from "next/navigation";
import { layerVersion } from "@/features/hue/dataset-version";
import { wemapMapToken } from "@/features/site-visit/wemap-config";
import { Study } from "@/features/hue/studies/StudyWorkspace";
import { getLocale } from "@/lib/i18n/server";
const titles = {
	atlas: ["Địa bàn", "Areas"],
	customers: ["Khách hàng", "Customers"],
	compare: ["Mặt bằng", "Sites"],
	fieldwork: ["Thực địa", "Fieldwork"],
	heritage: ["Bản sắc Huế", "Huế heritage"],
};
type Props = { params: Promise<{ study: string }> };
async function studyId({ params }: Props) {
	const { study } = await params;
	if (!Object.hasOwn(titles, study)) notFound();
	return study as keyof typeof titles;
}
export async function generateMetadata(props: Props) {
	return {
		title: `${titles[await studyId(props)][(await getLocale()) === "vi" ? 0 : 1]} · Huế`,
	};
}
export default async function StudyPage(props: Props) {
	const page = await studyId(props);
	return (
		<Study
			key={page}
			page={page}
			version={await layerVersion()}
			onlineBasemap={Boolean(wemapMapToken())}
		/>
	);
}
