import { ProjectList } from "../../features/projects/ProjectList";
import { getI18n } from "../../lib/i18n/server";

export const dynamic = "force-dynamic";

export default async function ProjectsPage() {
	await getI18n();
	return (
		<main className="decision-page">
			<ProjectList />
		</main>
	);
}
