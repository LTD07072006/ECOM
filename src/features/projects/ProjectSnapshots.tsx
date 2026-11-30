"use client";
import { type FormEvent, useEffect, useState } from "react";
import { useLocale } from "../../lib/i18n/provider";
import styles from "./projects.module.css";

type Snapshot = {
	id: string;
	label: string;
	payload: unknown;
	createdAt?: string;
};
const copy = {
	vi: {
		title: "Snapshot",
		label: "Nhãn snapshot",
		create: "Tạo snapshot",
		empty: "Chưa có snapshot.",
		error: "Không thể tải snapshot.",
		view: "Xem payload",
	},
	en: {
		title: "Snapshots",
		label: "Snapshot label",
		create: "Create snapshot",
		empty: "No snapshots yet.",
		error: "Unable to load snapshots.",
		view: "View payload",
	},
} as const;
function msg(value: unknown, fallback: string) {
	return typeof value === "object" &&
		value !== null &&
		"error" in value &&
		typeof value.error === "string"
		? value.error
		: fallback;
}
export function ProjectSnapshots({
	projectId,
	canEdit,
}: {
	projectId: string;
	canEdit: boolean;
}) {
	const labels = copy[useLocale()];
	const [items, setItems] = useState<Snapshot[]>([]);
	const [label, setLabel] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	async function load() {
		try {
			const r = await fetch(
				`/api/projects/${encodeURIComponent(projectId)}/snapshots`,
				{ cache: "no-store" },
			);
			const body = await r.json().catch(() => null);
			if (!r.ok) throw new Error(msg(body, labels.error));
			setItems(Array.isArray(body?.data) ? body.data : []);
		} catch (e) {
			setError(e instanceof Error ? e.message : labels.error);
		}
	}
	// biome-ignore lint/correctness/useExhaustiveDependencies: request helpers intentionally capture current labels and project id.
	useEffect(() => {
		void load();
	}, []);
	async function create(e: FormEvent) {
		e.preventDefault();
		setBusy(true);
		setError("");
		try {
			const r = await fetch(
				`/api/projects/${encodeURIComponent(projectId)}/snapshots`,
				{
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({ label: label.trim() }),
				},
			);
			const body = await r.json().catch(() => null);
			if (!r.ok) throw new Error(msg(body, labels.error));
			setLabel("");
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
			{canEdit && (
				<form className={styles.actions} onSubmit={create}>
					<label className={styles.field} htmlFor="snapshot-label">
						{labels.label}
						<input
							id="snapshot-label"
							className="control-input"
							value={label}
							onChange={(e) => setLabel(e.target.value)}
							required
							disabled={busy}
						/>
					</label>
					<button className="btn btn-primary" type="submit" disabled={busy}>
						{labels.create}
					</button>
				</form>
			)}
			{items.length ? (
				items.map((item) => (
					<details key={item.id}>
						<summary>{item.label}</summary>
						<pre className={styles.json}>
							{JSON.stringify(item.payload, null, 2)}
						</pre>
					</details>
				))
			) : (
				<p className={styles.muted}>{labels.empty}</p>
			)}
		</section>
	);
}
