"use client";

import { useEffect, useState } from "react";

type Rfi = { id: string; title: string; responded: number; recipients: number };
type Summary = {
	overview: string;
	questions: {
		questionId: string;
		summary: string;
		claims: { recipientId: string; value: string }[];
	}[];
	rejectedClaims?: number;
};

/** Draft comparison of RFI answers (AI when configured, rule-based otherwise). Values are verified against the answers. */
export function RfiSummaryPanel({
	projectId,
	canEdit,
}: {
	projectId: string;
	canEdit: boolean;
}) {
	const [rfis, setRfis] = useState<Rfi[]>([]);
	const [rfiId, setRfiId] = useState("");
	const [summary, setSummary] = useState<{
		payload: Summary;
		model: string;
	} | null>(null);
	const [busy, setBusy] = useState(false);

	useEffect(() => {
		fetch(`/api/projects/${projectId}/rfis`)
			.then((r) => (r.ok ? r.json() : null))
			.then((b) => {
				setRfis(b?.data ?? []);
				if (b?.data?.[0]) setRfiId(b.data[0].id);
			})
			.catch(() => {});
	}, [projectId]);

	useEffect(() => {
		if (!rfiId) return;
		fetch(`/api/projects/${projectId}/rfis/${rfiId}/summary`)
			.then((r) => (r.ok ? r.json() : null))
			.then((b) =>
				setSummary(
					b?.data ? { payload: b.data.payload, model: b.data.model } : null,
				),
			)
			.catch(() => {});
	}, [projectId, rfiId]);

	async function generate() {
		setBusy(true);
		const r = await fetch(`/api/projects/${projectId}/rfis/${rfiId}/summary`, {
			method: "POST",
		});
		const b = await r.json().catch(() => null);
		setBusy(false);
		if (r.ok)
			setSummary({
				payload: { ...b.data.summary, rejectedClaims: b.data.rejected },
				model: b.data.model,
			});
	}

	if (rfis.length === 0) return null;
	return (
		<section aria-labelledby="rfi-summary-title">
			<h3 id="rfi-summary-title">
				Tóm tắt khác biệt giữa các câu trả lời RFI (bản nháp)
			</h3>
			<label>
				RFI{" "}
				<select value={rfiId} onChange={(e) => setRfiId(e.target.value)}>
					{rfis.map((r) => (
						<option key={r.id} value={r.id}>
							{r.title} ({r.responded}/{r.recipients})
						</option>
					))}
				</select>
			</label>{" "}
			{canEdit && (
				<button
					type="button"
					className="btn btn-sm"
					disabled={busy || !rfiId}
					onClick={() => void generate()}
				>
					{busy ? "Đang tóm tắt…" : "Tạo bản tóm tắt"}
				</button>
			)}
			{summary && (
				<div>
					<p>
						<strong>{summary.payload.overview}</strong>{" "}
						<small>
							(
							{summary.model === "rules"
								? "quy tắc, không dùng AI"
								: summary.model}
							; bản nháp — cần người xác nhận trước khi trình)
						</small>
					</p>
					{!!summary.payload.rejectedClaims && (
						<p role="status">
							Đã loại {summary.payload.rejectedClaims} giá trị AI nêu không khớp
							với câu trả lời gốc.
						</p>
					)}
					<ul>
						{summary.payload.questions.map((q) => (
							<li key={q.questionId}>
								<strong>{q.questionId}</strong>: {q.summary}
							</li>
						))}
					</ul>
				</div>
			)}
		</section>
	);
}
