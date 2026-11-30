import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProjectWorkspace } from "../../../features/projects/ProjectWorkspace";
import { projectId as projectIdSchema } from "../../../features/projects/contract";
import { wemapBrowserToken } from "../../../features/site-visit/wemap-config";
import { getI18n } from "../../../lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
	const { t } = await getI18n();
	return {
		title: t("projects.title"),
		robots: { index: false, follow: false },
	};
}

export default async function ProjectPage({
	params,
}: {
	params: Promise<{ projectId: string }>;
}) {
	const id = projectIdSchema.safeParse((await params).projectId);
	if (!id.success) notFound();
	return (
		<ProjectWorkspace
			key={id.data}
			projectId={id.data}
			wemapToken={wemapBrowserToken()}
		/>
	);
}
