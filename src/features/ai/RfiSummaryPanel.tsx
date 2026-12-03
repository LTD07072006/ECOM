"use client";

import { useEffect, useState } from "react";

type Rfi = { id: string; title: string; responded: number; recipients: number };
type Summary = {
	overview: string;
	questions: {
		questionId: string;
		questionPrompt?: string;
		unit?: string | null;
		summary: string;
		claims: {
			recipientId: string;
			value: string;
		}[];
		candidateNames?: Record<string, string>;
		missingCandidates?: string[];
	}[];
	rejectedClaims?: number;
	warnings?: string[];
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
	const [error, setError] = useState("");
	const [copied, setCopied] = useState(false);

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
		if (!rfiId) {
			setSummary(null);
			return;
		}
		const controller = new AbortController();
		setSummary(null);
		setError("");
		setCopied(false);
		fetch(`/api/projects/${projectId}/rfis/${rfiId}/summary`, {
			signal: controller.signal,
		})
			.then((r) => (r.ok ? r.json() : null))
			.then((b) => {
				if (controller.signal.aborted) return;
				setSummary(
					b?.data ? { payload: b.data.payload, model: b.data.model } : null,
				);
			})
			.catch((error: unknown) => {
				if (error instanceof DOMException && error.name === "AbortError")
					return;
			});
		return () => controller.abort();
	}, [projectId, rfiId]);

	async function generate() {
		setBusy(true);
		setError("");
		setCopied(false);
		try {
			const r = await fetch(
				`/api/projects/${projectId}/rfis/${rfiId}/summary`,
				{
					method: "POST",
				},
			);
			const b = await r.json().catch(() => null);
			if (!r.ok) {
				setError(b?.error ?? "Không tạo được bản tóm tắt RFI.");
				return;
			}
			setSummary({
				payload: {
					...b.data.summary,
					rejectedClaims: b.data.rejected,
					warnings: b.data.warnings,
				},
				model: b.data.model,
			});
		} catch {
			setError("Mất kết nối khi tạo bản tóm tắt RFI.");
		} finally {
			setBusy(false);
		}
	}

	async function copyMarkdown() {
		if (!summary) return;
		const lines = [
			"## Tóm tắt so sánh RFI (bản nháp)",
			`- **Tổng quan:** ${summary.payload.overview} (${summary.model === "rules" ? "quy tắc" : summary.model})`,
			"",
			...summary.payload.questions.flatMap((q) => [
				`- **${q.questionPrompt ?? q.questionId}**: ${q.summary}`,
				...q.claims.map(
					(c) =>
						`  - ${q.candidateNames?.[c.recipientId] ?? c.recipientId}: ${c.value}${q.unit ? ` ${q.unit}` : ""}`,
				),
				...(q.missingCandidates && q.missingCandidates.length > 0
					? [`  - Chưa trả lời: ${q.missingCandidates.join(", ")}`]
					: []),
			]),
		];
		await navigator.clipboard?.writeText(lines.join("\n"));
		setCopied(true);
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
			{error && <p role="alert">{error}</p>}
			{summary && (
				<div>
					<div
						style={{
							display: "flex",
							justifyContent: "space-between",
							alignItems: "center",
							gap: ".5rem",
						}}
					>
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
						<button
							type="button"
							className="btn btn-quiet btn-sm"
							onClick={() => void copyMarkdown()}
						>
							{copied ? "Đã sao chép" : "Sao chép Markdown"}
						</button>
					</div>
					{!!summary.payload.rejectedClaims && (
						<p role="status">
							Đã loại {summary.payload.rejectedClaims} giá trị AI nêu không khớp
							với câu trả lời gốc.
						</p>
					)}
					{summary.payload.warnings && summary.payload.warnings.length > 0 && (
						<ul role="status">
							{summary.payload.warnings.map((w) => (
								<li key={w}>
									<small>{w}</small>
								</li>
							))}
						</ul>
					)}
					<ul>
						{summary.payload.questions.map((q) => (
							<li key={q.questionId}>
								<strong>{q.questionPrompt ?? q.questionId}</strong>: {q.summary}
								{q.claims.length > 0 && (
									<ul>
										{q.claims.map((c) => (
											<li key={`${q.questionId}-${c.recipientId}-${c.value}`}>
												<small>
													{q.candidateNames?.[c.recipientId] ?? c.recipientId}:{" "}
													{c.value}
													{q.unit ? ` ${q.unit}` : ""}
												</small>
											</li>
										))}
									</ul>
								)}
								{q.missingCandidates && q.missingCandidates.length > 0 && (
									<p>
										<small>
											Chưa trả lời: {q.missingCandidates.join(", ")}
										</small>
									</p>
								)}
							</li>
						))}
					</ul>
				</div>
			)}
		</section>
	);
}
