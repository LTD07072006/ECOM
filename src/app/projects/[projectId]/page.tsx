import { ProjectWorkspace } from "../../../features/projects/ProjectWorkspace";
import { getI18n } from "../../../lib/i18n/server";
export const dynamic = "force-dynamic";
export default async function ProjectPage({
	params,
}: {
	params: Promise<{ projectId: string }>;
}) {
	await getI18n();
	const { projectId } = await params;
	return (
		<main className="decision-page">
			<ProjectWorkspace projectId={projectId} />
		</main>
	);
}
