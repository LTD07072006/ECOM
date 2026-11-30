"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { MessageKey } from "../../lib/i18n/index";
import { useI18n } from "../../lib/i18n/provider";
import { SiteVisitWorkspace } from "../site-visit/SiteVisitWorkspace";
import { projectErrorKey, projectRequest } from "./client";
import type { ProjectDetails } from "./contract";
import styles from "./projects.module.css";

export function ProjectSiteVisit({
	id,
	candidateId,
	wemapToken,
	wemapEnabled,
	driveTimeEnabled,
}: {
	id: string;
	candidateId?: string;
	wemapToken?: string;
	wemapEnabled: boolean;
	driveTimeEnabled: boolean;
}) {
	const { t } = useI18n();
	const [project, setProject] = useState<ProjectDetails>();
	const [error, setError] = useState<MessageKey | null>(null);

	useEffect(() => {
		const controller = new AbortController();
		void projectRequest<{ project: ProjectDetails }>(`/${id}`, {
			signal: controller.signal,
		})
			.then(({ project }) => setProject(project))
			.catch((cause) => {
				if (!controller.signal.aborted) setError(projectErrorKey(cause));
			});
		return () => controller.abort();
	}, [id]);

	const imported = candidateId
		? project?.candidates.find((candidate) => candidate.id === candidateId)
		: undefined;
	if (project && (candidateId ? imported : project.visitRoute))
		return (
			<SiteVisitWorkspace
				initialState={{
					...project.visitRoute,
					candidate: imported
						? {
								label: imported.name,
								longitude: imported.longitude,
								latitude: imported.latitude,
							}
						: (project.visitRoute?.candidate ?? null),
					destination: project.visitRoute?.destination ?? null,
				}}
				wemapToken={wemapToken}
				wemapEnabled={wemapEnabled}
				driveTimeEnabled={driveTimeEnabled}
				projectAccess={project.role}
			/>
		);
	return (
		<main id="main-content" className={styles.page} tabIndex={-1}>
			<header className={styles.heading}>
				<h1>{t("projects.itinerary")}</h1>
			</header>
			<p role={error || (project && candidateId) ? "alert" : "status"}>
				{t(
					error ??
						(project
							? candidateId
								? "driveTime.candidateMissing"
								: "projects.emptyVisit"
							: "projects.loading"),
				)}
			</p>
			<Link
				className="btn btn-secondary"
				href={project ? `/projects/${project.id}` : "/projects"}
			>
				{t(project ? "projects.details" : "projects.back")}
			</Link>
		</main>
	);
}
