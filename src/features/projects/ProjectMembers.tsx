"use client";
import { type FormEvent, useEffect, useState } from "react";
import { useLocale } from "../../lib/i18n/provider";
import styles from "./projects.module.css";
import type { ProjectRole } from "./ui-helpers";
export type ProjectMember = {
	actor: string;
	email?: string | null;
	role: ProjectRole;
	invitedBy?: string;
	createdAt?: string;
};
const copy = {
	vi: {
		title: "Thành viên",
		actor: "Email hoặc tài khoản operator",
		role: "Vai trò",
		viewer: "Xem",
		editor: "Chỉnh sửa",
		invite: "Mời thành viên",
		remove: "Xóa",
		empty: "Chưa có thành viên.",
		error: "Không thể tải thành viên.",
	},
	en: {
		title: "Members",
		actor: "Email or operator account",
		role: "Role",
		viewer: "Viewer",
		editor: "Editor",
		invite: "Invite member",
		remove: "Remove",
		empty: "No members yet.",
		error: "Unable to load members.",
	},
} as const;
function message(value: unknown, fallback: string) {
	return typeof value === "object" &&
		value !== null &&
		"error" in value &&
		typeof value.error === "string"
		? value.error
		: fallback;
}
export function ProjectMembers({
	projectId,
	canManage,
}: {
	projectId: string;
	canManage: boolean;
}) {
	const labels = copy[useLocale()];
	const [members, setMembers] = useState<ProjectMember[]>([]);
	const [actor, setActor] = useState("");
	const [role, setRole] = useState<"viewer" | "editor">("viewer");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	async function load() {
		try {
			const r = await fetch(
				`/api/projects/${encodeURIComponent(projectId)}/members`,
				{ cache: "no-store" },
			);
			const body = await r.json().catch(() => null);
			if (!r.ok) throw new Error(message(body, labels.error));
			setMembers(Array.isArray(body?.data) ? body.data : []);
		} catch (e) {
			setError(e instanceof Error ? e.message : labels.error);
		}
	}
	// biome-ignore lint/correctness/useExhaustiveDependencies: request helpers intentionally capture current labels and project id.
	useEffect(() => {
		void load();
	}, []);
	async function invite(e: FormEvent) {
		e.preventDefault();
		setBusy(true);
		setError("");
		try {
			const r = await fetch(
				`/api/projects/${encodeURIComponent(projectId)}/members`,
				{
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify(
						actor.includes("@")
							? { email: actor.trim(), role }
							: { actor: actor.trim(), role },
					),
				},
			);
			const body = await r.json().catch(() => null);
			if (!r.ok) throw new Error(message(body, labels.error));
			setActor("");
			await load();
		} catch (x) {
			setError(x instanceof Error ? x.message : labels.error);
		} finally {
			setBusy(false);
		}
	}
	async function remove(item: ProjectMember) {
		setBusy(true);
		setError("");
		try {
			const r = await fetch(
				`/api/projects/${encodeURIComponent(projectId)}/members?actor=${encodeURIComponent(item.actor)}`,
				{ method: "DELETE" },
			);
			const body = await r.json().catch(() => null);
			if (!r.ok) throw new Error(message(body, labels.error));
			await load();
		} catch (x) {
			setError(x instanceof Error ? x.message : labels.error);
		} finally {
			setBusy(false);
		}
	}
	return (
		<section className={styles.card}>
			<h2>{labels.title}</h2>
			{error && (
				<p className={styles.error} role="alert">
					{error}
				</p>
			)}
			{members.length ? (
				<div className={styles.tableWrap}>
					<table className={styles.table}>
						<thead>
							<tr>
								<th>{labels.actor}</th>
								<th>{labels.role}</th>
								{canManage && <th />}
							</tr>
						</thead>
						<tbody>
							{members.map((item) => (
								<tr key={item.actor}>
									<td>{item.email ?? item.actor}</td>
									<td>
										<span className={styles.badge}>
											{item.role === "viewer"
												? labels.viewer
												: item.role === "editor"
													? labels.editor
													: item.role}
										</span>
									</td>
									{canManage && (
										<td>
											<button
												className="btn btn-quiet btn-sm"
												type="button"
												disabled={busy || item.role === "owner"}
												onClick={() => void remove(item)}
											>
												{labels.remove}
											</button>
										</td>
									)}
								</tr>
							))}
						</tbody>
					</table>
				</div>
			) : (
				<p className={styles.muted}>{labels.empty}</p>
			)}
			{canManage && (
				<form className={styles.actions} onSubmit={invite}>
					<label className={styles.field} htmlFor="member-actor">
						{labels.actor}
						<input
							id="member-actor"
							className="control-input"
							value={actor}
							onChange={(e) => setActor(e.target.value)}
							required
							disabled={busy}
						/>
					</label>
					<label className={styles.field} htmlFor="member-role">
						{labels.role}
						<select
							id="member-role"
							className="control-input"
							value={role}
							onChange={(e) => setRole(e.target.value as "viewer" | "editor")}
							disabled={busy}
						>
							<option value="viewer">{labels.viewer}</option>
							<option value="editor">{labels.editor}</option>
						</select>
					</label>
					<button className="btn btn-primary" type="submit" disabled={busy}>
						{labels.invite}
					</button>
				</form>
			)}
		</section>
	);
}
