import type { Metadata } from "next";
import { ProjectIndex } from "../../features/projects/ProjectIndex";
import { getI18n } from "../../lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
	const { t } = await getI18n();
	return {
		title: t("projects.title"),
		robots: { index: false, follow: false },
	};
}

export default function ProjectsPage() {
	return <ProjectIndex />;
}
