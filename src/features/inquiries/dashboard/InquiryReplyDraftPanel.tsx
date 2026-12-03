"use client";

import { useEffect, useState } from "react";
import { safeSourceUrl } from "../../../lib/source-url";
import type { InquiryDraftReplyResult } from "../../ai/inquiry-reply-draft";

type Props = {
	referenceCode: string;
	anonymized: boolean;
	draft: InquiryDraftReplyResult | null;
	draftLocale: "vi" | "en";
	draftBusy: boolean;
	draftError: string;
	onDraftLocaleChange: (locale: "vi" | "en") => void;
	onGenerateDraft: () => void;
	onInsertToNote: (text: string) => void;
};

export function InquiryReplyDraftPanel({
	referenceCode,
	anonymized,
	draft,
	draftLocale,
	draftBusy,
	draftError,
	onDraftLocaleChange,
	onGenerateDraft,
	onInsertToNote,
}: Props) {
	const [editableSubject, setEditableSubject] = useState("");
	const [editableBody, setEditableBody] = useState("");
	const [copied, setCopied] = useState(false);

	const activeDraft =
		draft && draft.referenceCode === referenceCode ? draft : null;

	useEffect(() => {
		if (!activeDraft) {
			setEditableSubject("");
			setEditableBody("");
			setCopied(false);
			return;
		}
		setEditableSubject(activeDraft.subject);
		setEditableBody(activeDraft.replyBody);
		setCopied(false);
	}, [activeDraft]);

	if (anonymized) return null;

	async function copyDraft() {
		const content = `Subject: ${editableSubject}\n\n${editableBody}`;
		await navigator.clipboard?.writeText(content);
		setCopied(true);
	}

	function insertIntoInternalNote() {
		if (!activeDraft) return;
		const summaryNote = [
			`[Bản nháp phản hồi ${referenceCode} (${activeDraft.model})]`,
			`Tiêu đề: ${editableSubject}`,
			"",
			"Câu hỏi làm rõ cần gửi khách:",
			...activeDraft.clarifyingQuestions.map((q, idx) => `${idx + 1}. ${q}`),
			...(activeDraft.dataGaps.length > 0
				? [
						"",
						"Khoảng trống dữ liệu:",
						...activeDraft.dataGaps.map((g) => `- ${g}`),
					]
				: []),
		]
			.join("\n")
			.slice(0, 4900);
		onInsertToNote(summaryNote);
	}

	return (
		<section
			className="panel"
			aria-labelledby="inquiry-draft-reply-title"
			style={{ marginTop: "1rem" }}
		>
			<h3 id="inquiry-draft-reply-title">
				Trợ lý AI soạn phản hồi nháp (Steward duyệt trước khi gửi)
			</h3>
			<p className="muted">
				<small>
					Hệ thống chỉ dùng dữ liệu công bố và tự động ẩn email/SĐT/CCCD trước
					khi gọi AI. Không tự động gửi email.
				</small>
			</p>
			<div
				style={{
					display: "flex",
					flexWrap: "wrap",
					gap: "0.5rem",
					alignItems: "center",
				}}
			>
				<label>
					Ngôn ngữ nháp{" "}
					<select
						className="control-select"
						value={draftLocale}
						disabled={draftBusy}
						onChange={(e) => onDraftLocaleChange(e.target.value as "vi" | "en")}
					>
						<option value="vi">Tiếng Việt</option>
						<option value="en">English</option>
					</select>
				</label>
				<button
					type="button"
					className="btn btn-secondary btn-sm"
					disabled={draftBusy}
					onClick={onGenerateDraft}
				>
					{draftBusy ? "Đang soạn bản nháp…" : "AI soạn thư phản hồi nháp"}
				</button>
			</div>

			{draftError && (
				<p className="banner banner--error" role="alert">
					{draftError}
				</p>
			)}

			{activeDraft && (
				<div className="form-stack" style={{ marginTop: "0.75rem" }}>
					<p>
						<span className="status-badge">
							{activeDraft.model === "grounded-rules"
								? "quy tắc chuẩn xác (DB)"
								: activeDraft.model}
						</span>
					</p>

					{(activeDraft.warnings.length > 0 ||
						activeDraft.dataGaps.length > 0) && (
						<div className="banner banner--warning">
							<strong>Lưu ý & khoảng trống dữ liệu:</strong>
							<ul>
								{[...activeDraft.warnings, ...activeDraft.dataGaps].map(
									(item) => (
										<li key={item}>{item}</li>
									),
								)}
							</ul>
						</div>
					)}

					<label className="form-field">
						Tiêu đề thư nháp
						<input
							className="control-input"
							value={editableSubject}
							onChange={(e) => setEditableSubject(e.target.value)}
							maxLength={240}
						/>
					</label>

					<label className="form-field">
						Nội dung thư phản hồi nháp (có thể chỉnh sửa trước khi sao chép)
						<textarea
							className="control-textarea"
							rows={9}
							value={editableBody}
							onChange={(e) => setEditableBody(e.target.value)}
							maxLength={6000}
						/>
					</label>

					{activeDraft.clarifyingQuestions.length > 0 && (
						<div>
							<strong>
								Câu hỏi làm rõ gợi ý ({activeDraft.clarifyingQuestions.length}):
							</strong>
							<ol>
								{activeDraft.clarifyingQuestions.map((q) => (
									<li key={q}>{q}</li>
								))}
							</ol>
						</div>
					)}

					{activeDraft.citations.length > 0 && (
						<details>
							<summary>
								Nguồn trích dẫn CSDL ({activeDraft.citations.length})
							</summary>
							<ul>
								{activeDraft.citations.map((c) => {
									const safeUrl = safeSourceUrl(c.url ?? null);
									return (
										<li key={c.id}>
											{safeUrl ? (
												<a
													href={safeUrl}
													target="_blank"
													rel="noopener noreferrer"
												>
													{c.label}
												</a>
											) : (
												<span>{c.label}</span>
											)}{" "}
											— {c.source}
											{c.period ? ` (${c.period})` : ""}
											{c.isDemo ? " (DEMO)" : ""}
										</li>
									);
								})}
							</ul>
						</details>
					)}

					<div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
						<button
							type="button"
							className="btn btn-primary btn-sm"
							onClick={() => void copyDraft()}
						>
							{copied ? "Đã sao chép thư" : "Sao chép thư phản hồi"}
						</button>
						<button
							type="button"
							className="btn btn-secondary btn-sm"
							onClick={insertIntoInternalNote}
						>
							Đưa vào ghi chú nội bộ
						</button>
					</div>
				</div>
			)}
		</section>
	);
}
