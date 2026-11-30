import type { Metadata } from "next";
import { JoinProject } from "../../../features/projects/JoinProject";
import { getI18n } from "../../../lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
	const { t } = await getI18n();
	return {
		title: t("projects.joinTitle"),
		robots: { index: false, follow: false },
		referrer: "no-referrer",
	};
}

export default function JoinProjectPage() {
	return <JoinProject />;
}
