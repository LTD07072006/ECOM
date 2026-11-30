"use client";

import Link from "next/link";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import type { MessageKey } from "../../lib/i18n/index";
import { useI18n } from "../../lib/i18n/provider";
import { inventoryListing } from "../inventory/catalog";
import { ProjectAccessPanel } from "./ProjectAccessPanel";
import { ProjectCandidates } from "./ProjectCandidates";
import { ProjectFields } from "./ProjectFields";
import { patchProject, projectErrorKey, projectRequest } from "./client";
import {
	newProjectInput,
	type ProjectChange,
	type ProjectDetails,
} from "./contract";
import styles from "./projects.module.css";

export function ProjectWorkspace({
	projectId,
	wemapToken,
}: {
	projectId: string;
	wemapToken?: string;
}) {
	const { t, locale, formatDate } = useI18n();
	const [project, setProject] = useState<ProjectDetails | null>(null);
	const [loadError, setLoadError] = useState<MessageKey | null>(null);
	const [saveError, setSaveError] = useState<MessageKey | null>(null);
	const [busy, setBusy] = useState(false);
	const [saved, setSaved] = useState(false);
	const [editing, setEditing] = useState(false);

	const refresh = useCallback(
		async (signal?: AbortSignal) => {
			setLoadError(null);
			try {
				const data = await projectRequest<{ project: ProjectDetails }>(
					`/${projectId}`,
					{ signal },
				);
				setProject(data.project);
			} catch (cause) {
				if (signal?.aborted) return;
				setProject(null);
				setLoadError(projectErrorKey(cause));
			}
		},
		[projectId],
	);

	useEffect(() => {
		const controller = new AbortController();
		void refresh(controller.signal);
		return () => controller.abort();
	}, [refresh]);

	async function save(change: ProjectChange) {
		if (!project || busy) return;
		setBusy(true);
		setSaved(false);
		setSaveError(null);
		try {
			await patchProject(projectId, project.revision, change);
			await refresh();
			if (change.kind === "details") setEditing(false);
			setSaved(true);
		} catch (cause) {
			setSaveError(projectErrorKey(cause));
		} finally {
			setBusy(false);
		}
	}

	function saveDetails(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const parsed = newProjectInput.safeParse(
			Object.fromEntries(new FormData(event.currentTarget)),
		);
		if (!parsed.success) {
			setSaveError("projects.invalid_request");
			return;
		}
		void save({ kind: "details", ...parsed.data });
	}

	const canEdit = project && project.role !== "viewer";
	const disableSave = busy || saveError === "projects.stale";
	const route = project?.visitRoute;
	return (
		<main id="main-content" className={styles.page} tabIndex={-1}>
			<header className={styles.heading}>
				<Link href="/projects" className="btn btn-quiet btn-sm">
					{t("projects.back")}
				</Link>
				<h1>{project?.name ?? t("projects.title")}</h1>
				{project && (
					<p>
						{t(`retail.${project.sector}`)} · {t(`projects.${project.role}`)}
					</p>
				)}
			</header>
			{loadError ? (
				<>
					<p role="alert" className="field-error">
						{t(loadError)}
					</p>
					<button
						type="button"
						className="btn btn-secondary"
						onClick={() => refresh()}
					>
						{t("projects.retry")}
					</button>
				</>
			) : project ? (
				<>
					{saveError && (
						<p role="alert" className="field-error">
							{t(saveError)}
						</p>
					)}
					{saveError === "projects.stale" && (
						<button
							type="button"
							className="btn btn-secondary"
							onClick={async () => {
								await refresh();
								setSaveError(null);
							}}
						>
							{t("projects.retry")}
						</button>
					)}
					{saved && <p role="status">{t("projects.updateSuccess")}</p>}
					<div className={styles.columns}>
						<div className={styles.stack}>
							<section
								className={styles.section}
								aria-labelledby="project-details-heading"
							>
								<h2 id="project-details-heading">{t("projects.details")}</h2>
								{canEdit && editing ? (
									<form className={styles.form} onSubmit={saveDetails}>
										<ProjectFields project={project} />
										<div className={styles.actions}>
											<button
												type="submit"
												className="btn btn-primary"
												disabled={disableSave}
											>
												{t("projects.save")}
											</button>
											<button
												type="button"
												className="btn btn-quiet"
												onClick={() => setEditing(false)}
												disabled={busy}
											>
												{t("projects.cancel")}
											</button>
										</div>
									</form>
								) : (
									<>
										{project.criteria && (
											<p className={styles.criteria}>{project.criteria}</p>
										)}
										{canEdit && (
											<button
												type="button"
												className="btn btn-secondary"
												onClick={() => setEditing(true)}
											>
												{t("projects.edit")}
											</button>
										)}
									</>
								)}
							</section>
							<section
								className={styles.section}
								aria-labelledby="project-shortlist-heading"
							>
								<h2 id="project-shortlist-heading">
									{t("projects.shortlist")}
								</h2>
								{project.shortlist.length ? (
									<ul className={styles.list}>
										{project.shortlist.map((place) => (
											<li key={place.id}>
												{place.name ? (
													<Link href={`/?province=${place.id}`}>
														{place.name}
													</Link>
												) : (
													<span>{t("projects.placeUnavailable")}</span>
												)}
												{canEdit && (
													<button
														type="button"
														className="btn btn-quiet btn-sm"
														disabled={disableSave}
														aria-label={`${t("projects.remove")} ${place.name ?? place.id}`}
														onClick={() =>
															save({
																kind: "shortlist",
																ids: project.shortlist
																	.filter((entry) => entry.id !== place.id)
																	.map((entry) => entry.id),
															})
														}
													>
														{t("projects.remove")}
													</button>
												)}
											</li>
										))}
									</ul>
								) : (
									<p>{t("projects.emptyShortlist")}</p>
								)}
								{canEdit && (
									<Link className="btn btn-secondary" href="/">
										{t("nav.map")}
									</Link>
								)}
							</section>
							<ProjectCandidates
								project={project}
								wemapToken={wemapToken}
								refresh={refresh}
							/>
							<section
								className={styles.section}
								aria-labelledby="project-inventory-heading"
							>
								<h2 id="project-inventory-heading">
									{t("inventory.savedTitle")}
								</h2>
								{project.inventoryIds?.length ? (
									<ul className={styles.list}>
										{project.inventoryIds.map((listingId) => {
											const listing = inventoryListing(listingId);
											const name =
												listing?.name[locale] ?? t("inventory.unlisted");
											return (
												<li key={listingId}>
													{listing ? (
														<Link href={`/inventory/${listing.id}`}>
															{name}
														</Link>
													) : (
														<span>{name}</span>
													)}
													{canEdit && (
														<button
															type="button"
															className="btn btn-quiet btn-sm"
															disabled={disableSave}
															aria-label={`${t("projects.remove")} ${name}`}
															onClick={() =>
																save({
																	kind: "inventory",
																	action: "remove",
																	listingId,
																})
															}
														>
															{t("projects.remove")}
														</button>
													)}
												</li>
											);
										})}
									</ul>
								) : (
									<p>{t("inventory.emptyProject")}</p>
								)}
								<Link href="/inventory" className="btn btn-secondary">
									{t("inventory.nav")}
								</Link>
							</section>
							<section
								className={styles.section}
								aria-labelledby="project-snapshot-heading"
							>
								<h2 id="project-snapshot-heading">{t("projects.snapshot")}</h2>
								{project.snapshot ? (
									<>
										<p>
											{t(`retail.${project.snapshot.sector}`)} ·{" "}
											{formatDate(project.snapshot.createdAt)}
										</p>
										<div className={styles.actions}>
											<Link
												className="btn btn-secondary"
												href={`/decision?snapshotId=${project.snapshot.id}`}
											>
												{t("projects.openSnapshot")}
											</Link>
											{canEdit && (
												<button
													type="button"
													className="btn btn-quiet"
													disabled={disableSave}
													onClick={() =>
														save({ kind: "snapshot", snapshotId: null })
													}
												>
													{t("projects.remove")}
												</button>
											)}
										</div>
									</>
								) : (
									<p>{t("projects.emptySnapshot")}</p>
								)}
								{canEdit && !project.snapshot && (
									<Link className="btn btn-secondary" href="/decision">
										{t("home.decisionLink")}
									</Link>
								)}
							</section>
						</div>
						<div className={styles.stack}>
							<section
								className={styles.section}
								aria-labelledby="project-visit-heading"
							>
								<h2 id="project-visit-heading">{t("projects.itinerary")}</h2>
								{canEdit ? (
									<form
										className={styles.form}
										key={project.visitDate ?? ""}
										onSubmit={(event) => {
											event.preventDefault();
											const value = new FormData(event.currentTarget).get(
												"date",
											);
											void save({
												kind: "date",
												date: typeof value === "string" && value ? value : null,
											});
										}}
									>
										<label>
											{t("projects.visitDate")}
											<input
												type="date"
												name="date"
												defaultValue={project.visitDate ?? ""}
											/>
										</label>
										<button
											type="submit"
											className="btn btn-secondary"
											disabled={disableSave}
										>
											{t("projects.saveDate")}
										</button>
									</form>
								) : (
									<p>
										{project.visitDate
											? formatDate(project.visitDate, { timeZone: "UTC" })
											: t("projects.noDate")}
									</p>
								)}
								{route ? (
									<>
										{route.candidate && (
											<p>
												<strong>{route.candidate.label}</strong>
											</p>
										)}
										{route.itineraryStops?.length ? (
											<ol className={styles.stops}>
												{route.itineraryStops.map((stop, index) => (
													<li
														key={`${index}-${stop.longitude}-${stop.latitude}`}
													>
														{stop.label}
													</li>
												))}
											</ol>
										) : null}
										<div className={styles.actions}>
											<Link
												className="btn btn-secondary"
												href={`/site-visit?projectId=${project.id}`}
											>
												{t("projects.openVisit")}
											</Link>
											{canEdit && (
												<button
													type="button"
													className="btn btn-quiet"
													disabled={disableSave}
													onClick={() => save({ kind: "visit", route: null })}
												>
													{t("projects.remove")}
												</button>
											)}
										</div>
									</>
								) : (
									<p>{t("projects.emptyVisit")}</p>
								)}
								{canEdit && !route && (
									<Link className="btn btn-secondary" href="/site-visit">
										{t("nav.siteVisit")}
									</Link>
								)}
							</section>
							{project.role === "owner" && (
								<ProjectAccessPanel project={project} refresh={refresh} />
							)}
						</div>
					</div>
				</>
			) : (
				<p role="status">{t("projects.loading")}</p>
			)}
		</main>
	);
}
