"use client";

import { type FormEvent, useState } from "react";
import type { MessageKey } from "../../lib/i18n/index";
import { useI18n } from "../../lib/i18n/provider";
import { projectErrorKey, projectRequest } from "./client";
import type { ProjectAccess, ProjectDetails } from "./contract";
import styles from "./projects.module.css";

export function ProjectAccessPanel({
	project,
	refresh,
}: {
	project: ProjectDetails;
	refresh: () => Promise<void>;
}) {
	const { t, formatDate } = useI18n();
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<MessageKey | null>(null);
	const [link, setLink] = useState<{ url: string; accessId: string } | null>(
		null,
	);
	const [copied, setCopied] = useState(false);
	const path = `/${project.id}/access`;

	async function invite(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (busy) return;
		const form = event.currentTarget;
		setBusy(true);
		setError(null);
		try {
			const data = Object.fromEntries(new FormData(form));
			const { access, invitePath } = await projectRequest<{
				access: ProjectAccess;
				invitePath: string;
			}>(path, { method: "POST", body: data });
			setLink({
				url: new URL(invitePath, window.location.origin).href,
				accessId: access.id,
			});
			setCopied(false);
			form.reset();
			await refresh();
		} catch (cause) {
			setError(projectErrorKey(cause));
		} finally {
			setBusy(false);
		}
	}

	async function revoke(accessId: string) {
		setBusy(true);
		setError(null);
		try {
			await projectRequest<void>(path, {
				method: "DELETE",
				body: { accessId },
			});
			if (link?.accessId === accessId) setLink(null);
			await refresh();
		} catch (cause) {
			setError(projectErrorKey(cause));
		} finally {
			setBusy(false);
		}
	}

	return (
		<section
			className={styles.section}
			aria-labelledby="project-access-heading"
		>
			<h2 id="project-access-heading">{t("projects.memberAccess")}</h2>
			{project.access.length ? (
				<ul className={styles.list}>
					{project.access.map((access) => (
						<li key={access.id}>
							<strong>{access.label}</strong>
							<span>
								{t(`projects.${access.role}`)} ·{" "}
								{access.expiresAt
									? t("projects.pendingInvite", {
											date: formatDate(access.expiresAt, {
												timeZone: "Asia/Ho_Chi_Minh",
											}),
										})
									: t("projects.membership")}
							</span>
							<button
								type="button"
								className="btn btn-quiet btn-sm"
								disabled={busy}
								onClick={() => revoke(access.id)}
							>
								{t(
									access.expiresAt
										? "projects.cancelInvite"
										: "projects.revoke",
								)}
							</button>
						</li>
					))}
				</ul>
			) : (
				<p>{t("projects.noMembers")}</p>
			)}
			<form className={styles.form} onSubmit={invite}>
				<label>
					{t("projects.nameForInvite")}
					<input name="label" maxLength={80} required />
				</label>
				<label>
					{t("projects.roleLabel")}
					<select name="role">
						<option value="viewer">{t("projects.viewer")}</option>
						<option value="editor">{t("projects.editor")}</option>
					</select>
				</label>
				<button type="submit" className="btn btn-primary" disabled={busy}>
					{t("projects.invite")}
				</button>
			</form>
			{error && (
				<p role="alert" className="field-error">
					{t(error)}
				</p>
			)}
			{link && (
				<div className={styles.invite}>
					<label>
						{t("projects.inviteLink")}
						<input
							readOnly
							value={link.url}
							onFocus={(event) => event.target.select()}
						/>
					</label>
					<p>{t("projects.copyHelp")}</p>
					<button
						type="button"
						className="btn btn-secondary"
						onClick={async () => {
							try {
								await navigator.clipboard.writeText(link.url);
								setCopied(true);
							} catch {
								setCopied(false);
							}
						}}
					>
						{t("projects.copy")}
					</button>
					{copied && <span role="status">{t("projects.copied")}</span>}
				</div>
			)}
		</section>
	);
}
