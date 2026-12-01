"use client";
import { type FormEvent, useEffect, useState } from "react";
import { useLocale } from "../../lib/i18n/provider";
import styles from "./projects.module.css";

type Candidate = { id: string; name: string };
type Survey = {
	id: string;
	candidateId: string | null;
	scheduledFor: string;
	note: string | null;
	status: "planned" | "done" | "cancelled";
};
const copy = {
	vi: {
		title: "Lịch khảo sát",
		candidate: "Ứng viên",
		date: "Thời gian",
		note: "Ghi chú",
		schedule: "Lên lịch",
		done: "Đã xong",
		cancel: "Hủy",
		empty: "Chưa có lịch khảo sát.",
		error: "Không thể tải lịch khảo sát.",
	},
	en: {
		title: "Survey schedule",
		candidate: "Candidate",
		date: "Date and time",
		note: "Note",
		schedule: "Schedule visit",
		done: "Done",
		cancel: "Cancel",
		empty: "No scheduled visits.",
		error: "Unable to load survey schedule.",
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
export function ProjectSurveys({
	projectId,
	candidates,
	canEdit,
}: {
	projectId: string;
	candidates: Candidate[];
	canEdit: boolean;
}) {
	const labels = copy[useLocale()];
	const [items, setItems] = useState<Survey[]>([]);
	const [candidateId, setCandidateId] = useState("");
	const [scheduledFor, setScheduledFor] = useState("");
	const [note, setNote] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	async function load() {
		try {
			const r = await fetch(
				`/api/projects/${encodeURIComponent(projectId)}/surveys`,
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
	async function schedule(e: FormEvent) {
		e.preventDefault();
		setBusy(true);
		setError("");
		try {
			const r = await fetch(
				`/api/projects/${encodeURIComponent(projectId)}/surveys`,
				{
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({
						candidateId: candidateId || null,
						scheduledFor: new Date(scheduledFor).toISOString(),
						note: note.trim() || null,
					}),
				},
			);
			const body = await r.json().catch(() => null);
			if (!r.ok) throw new Error(msg(body, labels.error));
			setScheduledFor("");
			setNote("");
			await load();
		} catch (x) {
			setError(x instanceof Error ? x.message : labels.error);
		} finally {
			setBusy(false);
		}
	}
	async function status(id: string, value: "done" | "cancelled") {
		setBusy(true);
		setError("");
		try {
			const r = await fetch(
				`/api/projects/${encodeURIComponent(projectId)}/surveys`,
				{
					method: "PATCH",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({ surveyId: id, status: value }),
				},
			);
			const body = await r.json().catch(() => null);
			if (!r.ok) throw new Error(msg(body, labels.error));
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
				<form className={styles.form} onSubmit={schedule}>
					<label className={styles.field} htmlFor="survey-candidate">
						{labels.candidate}
						<select
							id="survey-candidate"
							className="control-input"
							value={candidateId}
							onChange={(e) => setCandidateId(e.target.value)}
							disabled={busy}
						>
							<option value="">—</option>
							{candidates.map((c) => (
								<option key={c.id} value={c.id}>
									{c.name}
								</option>
							))}
						</select>
					</label>
					<label className={styles.field} htmlFor="survey-date">
						{labels.date}
						<input
							id="survey-date"
							className="control-input"
							type="datetime-local"
							value={scheduledFor}
							onChange={(e) => setScheduledFor(e.target.value)}
							required
							disabled={busy}
						/>
					</label>
					<label className={styles.field} htmlFor="survey-note">
						{labels.note}
						<textarea
							id="survey-note"
							className="control-textarea"
							value={note}
							onChange={(e) => setNote(e.target.value)}
							disabled={busy}
						/>
					</label>
					<button className="btn btn-primary" type="submit" disabled={busy}>
						{labels.schedule}
					</button>
				</form>
			)}
			{items.length ? (
				<div className={styles.tableWrap}>
					<table className={styles.table}>
						<thead>
							<tr>
								<th>{labels.candidate}</th>
								<th>{labels.date}</th>
								<th>{labels.note}</th>
								<th>Status</th>
							</tr>
						</thead>
						<tbody>
							{items.map((item) => (
								<tr key={item.id}>
									<td>
										{candidates.find((c) => c.id === item.candidateId)?.name ??
											"—"}
									</td>
									<td>
										<time dateTime={item.scheduledFor}>
											{new Date(item.scheduledFor).toLocaleString()}
										</time>
									</td>
									<td>{item.note ?? "—"}</td>
									<td>
										{item.status === "planned" && canEdit ? (
											<>
												<button
													className="btn btn-quiet btn-sm"
													type="button"
													disabled={busy}
													onClick={() => void status(item.id, "done")}
												>
													{labels.done}
												</button>{" "}
												<button
													className="btn btn-quiet btn-sm"
													type="button"
													disabled={busy}
													onClick={() => void status(item.id, "cancelled")}
												>
													{labels.cancel}
												</button>
											</>
										) : (
											item.status
										)}
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			) : (
				<p className={styles.muted}>{labels.empty}</p>
			)}
		</section>
	);
}
