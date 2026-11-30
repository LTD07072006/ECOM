"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import type { MessageKey } from "../../lib/i18n/index";
import { useI18n } from "../../lib/i18n/provider";
import { ProjectFields } from "./ProjectFields";
import { projectErrorKey, projectRequest } from "./client";
import type { ProjectSummary } from "./contract";
import styles from "./projects.module.css";

export function ProjectIndex() {
	const { t, formatDate } = useI18n();
	const router = useRouter();
	const [projects, setProjects] = useState<ProjectSummary[]>();
	const [listError, setListError] = useState<MessageKey | null>(null);
	const [formError, setFormError] = useState<MessageKey | null>(null);
	const [busy, setBusy] = useState(false);

	const load = useCallback(async (signal?: AbortSignal) => {
		setListError(null);
		try {
			const data = await projectRequest<{ projects: ProjectSummary[] }>("", {
				signal,
			});
			setProjects(data.projects);
		} catch (cause) {
			if (!signal?.aborted) setListError(projectErrorKey(cause));
		}
	}, []);

	useEffect(() => {
		const controller = new AbortController();
		void load(controller.signal);
		return () => controller.abort();
	}, [load]);

	async function create(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (busy) return;
		setBusy(true);
		setFormError(null);
		try {
			const data = new FormData(event.currentTarget);
			const { project } = await projectRequest<{ project: ProjectSummary }>(
				"",
				{
					method: "POST",
					body: Object.fromEntries(data),
				},
			);
			router.push(`/projects/${project.id}`);
		} catch (cause) {
			setFormError(projectErrorKey(cause));
			setBusy(false);
		}
	}

	return (
		<main id="main-content" tabIndex={-1} className={styles.page}>
			<header className={`${styles.heading} ${styles.indexHeading}`}>
				<div>
					<h1>{t("projects.title")}</h1>
					<p>{t("projects.intro")}</p>
				</div>
				<a href="#create-project-heading" className="btn btn-primary">
					{t("projects.create")}
				</a>
			</header>
			<div className={styles.columns}>
				<section
					className={styles.section}
					aria-labelledby="my-projects-heading"
				>
					<h2 id="my-projects-heading" className={styles.listHeading}>
						{t("projects.yourProjects")}
						{projects && !listError && (
							<span className="tabular-nums">{projects.length}</span>
						)}
					</h2>
					{listError ? (
						<>
							<p role="alert" className="field-error">
								{t(listError)}
							</p>
							<button
								type="button"
								className="btn btn-secondary"
								onClick={() => load()}
							>
								{t("projects.reloadList")}
							</button>
						</>
					) : projects ? (
						projects.length ? (
							<ul className={styles.list}>
								{projects.map((project) => (
									<li key={project.id}>
										<Link
											href={`/projects/${project.id}`}
											className={styles.projectLink}
										>
											{project.name}
										</Link>
										<span>
											{t(`retail.${project.sector}`)} ·{" "}
											{t(`projects.${project.role}`)} ·{" "}
											{formatDate(project.updatedAt)}
										</span>
									</li>
								))}
							</ul>
						) : (
							<p className={styles.emptyState}>{t("projects.noProjects")}</p>
						)
					) : (
						<p role="status">{t("projects.loading")}</p>
					)}
				</section>
				<section
					className={styles.section}
					aria-labelledby="create-project-heading"
				>
					<h2 id="create-project-heading">{t("projects.create")}</h2>
					<form className={styles.form} onSubmit={create}>
						<ProjectFields />
						{formError && (
							<p role="alert" className="field-error">
								{t(formError)}
							</p>
						)}
						<button type="submit" className="btn btn-primary" disabled={busy}>
							{t(busy ? "projects.busy" : "projects.create")}
						</button>
					</form>
					<p className="muted">{t("projects.ownerBrowser")}</p>
				</section>
			</div>
		</main>
	);
}
