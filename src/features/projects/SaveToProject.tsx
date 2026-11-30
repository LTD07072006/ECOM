"use client";

import Link from "next/link";
import { type FormEvent, useId, useState } from "react";
import type { MessageKey } from "../../lib/i18n/index";
import { useI18n } from "../../lib/i18n/provider";
import {
	patchProject,
	projectErrorKey,
	projectRequest,
	ProjectRequestError,
} from "./client";
import type { ProjectChange, ProjectSummary } from "./contract";
import styles from "./projects.module.css";

export function SaveToProject({
	label,
	makeChange,
	appendOnly = false,
}: {
	label: MessageKey;
	makeChange: () => ProjectChange | null | Promise<ProjectChange | null>;
	appendOnly?: boolean;
}) {
	const { t } = useI18n();
	const selectId = useId();
	const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
	const [opened, setOpened] = useState(false);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<MessageKey | null>(null);
	const [saved, setSaved] = useState<ProjectSummary | null>(null);

	async function load() {
		setBusy(true);
		setError(null);
		try {
			const response = await fetch("/api/projects", {
				cache: "no-store",
				credentials: "same-origin",
			});
			const payload = (await response.json().catch(() => null)) as
				| { data?: ProjectSummary[] }
				| null;
			if (!response.ok || !Array.isArray(payload?.data)) {
				throw new ProjectRequestError("projects.errors");
			}
			const projects = payload.data;
			setProjects(projects.filter((project) => project.role !== "viewer"));
		} catch (cause) {
			setError(projectErrorKey(cause));
		} finally {
			setBusy(false);
		}
	}

	async function save(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const selected = new FormData(event.currentTarget).get("project");
		const project = projects?.find((item) => item.id === selected);
		if (!project || busy) return;
		setBusy(true);
		setError(null);
		try {
			const change = await makeChange();
			if (!change) throw new ProjectRequestError("projects.invalid_snapshot");
			await patchProject(project.id, project.revision, change);
			setSaved(project);
			setOpened(false);
		} catch (cause) {
			setError(projectErrorKey(cause));
		} finally {
			setBusy(false);
		}
	}

	return (
		<div className={styles.attach}>
			<button
				className="btn btn-secondary btn-sm"
				type="button"
				aria-expanded={opened}
				aria-controls={`${selectId}-panel`}
				disabled={busy}
				onClick={() => {
					setOpened(!opened);
					if (!opened) {
						setSaved(null);
						void load();
					}
				}}
			>
				{t(label)}
			</button>
			{opened && (
				<div className={styles.attachPanel} id={`${selectId}-panel`}>
					{error && (
						<p role="alert" className="field-error">
							{t(error)}
						</p>
					)}
					{busy && (
						<p role="status">
							{t(projects ? "projects.busy" : "projects.loading")}
						</p>
					)}
					{projects?.length ? (
						<form onSubmit={save}>
							<label htmlFor={selectId}>{t("projects.choose")}</label>
							<select id={selectId} name="project" required disabled={busy}>
								<option value="">{t("projects.choose")}</option>
								{projects.map((project) => (
									<option key={project.id} value={project.id}>
										{project.name}
									</option>
								))}
							</select>
							{!appendOnly && (
								<p className="muted">{t("projects.replaceNote")}</p>
							)}
							{error === "projects.stale" ? (
								<button
									type="button"
									className="btn btn-primary btn-sm"
									onClick={load}
									disabled={busy}
								>
									{t("projects.reloadList")}
								</button>
							) : (
								<button
									type="submit"
									className="btn btn-primary btn-sm"
									disabled={busy}
								>
									{t("projects.saveAttachment")}
								</button>
							)}
						</form>
					) : (
						projects &&
						!busy && (
							<p>
								{t("projects.noEditable")}{" "}
								<Link href="/projects">{t("projects.title")}</Link>
							</p>
						)
					)}
				</div>
			)}
			{saved && (
				<p role="status">
					<Link href={`/projects/${saved.id}`}>
						{t("projects.saved", { name: saved.name })}
					</Link>
				</p>
			)}
		</div>
	);
}
