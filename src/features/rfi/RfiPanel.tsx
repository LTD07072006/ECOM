"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocale } from "../../lib/i18n/provider";
import type { ProjectCandidate } from "../projects/types";
import { bestAnswerByQuestion, type RfiComparisonRecipient } from "./compare";
import { DEFAULT_RFI_QUESTIONS, type RfiQuestion } from "./types";

type Props = {
	projectId: string;
	candidates: ProjectCandidate[];
	canEdit: boolean;
	isSteward: boolean;
};
type Rfi = {
	id: string;
	title: string;
	status: string;
	dueDate: string | null;
	recipients: number;
	responded: number;
};
type Comparison = {
	rfi: { id: string; title: string; questions: RfiQuestion[]; status: string };
	recipients: RfiComparisonRecipient[];
};
type Link = { candidateId: string; url: string };
const copy = {
	vi: {
		heading: "Yêu cầu thông tin (RFI)",
		loading: "Đang tải…",
		error: "Không thể tải RFI.",
		create: "Tạo RFI",
		title: "Tiêu đề RFI",
		due: "Hạn phản hồi",
		candidates: "Địa điểm nhận yêu cầu",
		questions: "Câu hỏi",
		custom: "Câu hỏi bổ sung (không bắt buộc)",
		submit: "Gửi RFI",
		creating: "Đang tạo…",
		choose: "Chọn ít nhất một địa điểm.",
		sent: "RFI đã được gửi",
		once: "Liên kết chỉ hiển thị một lần",
		copy: "Sao chép",
		copied: "Đã sao chép",
		back: "Quay lại danh sách",
		compare: "So sánh câu trả lời",
		empty: "Chưa có RFI nào.",
		responded: "đã phản hồi",
		dueLabel: "Hạn",
		close: "Đóng RFI",
		closeConfirm: "Bạn có chắc muốn đóng RFI này không?",
		noAnswer: "Chưa trả lời",
		declined: "Từ chối",
		link: "Liên kết phản hồi",
		topics: {
			site: "Mặt bằng",
			power: "Điện",
			wastewater: "Nước thải",
			handover: "Bàn giao",
			other: "Khác",
		},
		statuses: {
			draft: "Nháp",
			sent: "Đã gửi",
			closed: "Đã đóng",
			pending: "Chờ phản hồi",
			responded: "Đã phản hồi",
			declined: "Đã từ chối",
		},
	},
	en: {
		heading: "Requests for information (RFI)",
		loading: "Loading…",
		error: "Could not load RFIs.",
		create: "Create RFI",
		title: "RFI title",
		due: "Response deadline",
		candidates: "Recipients",
		questions: "Questions",
		custom: "Additional question (optional)",
		submit: "Send RFI",
		creating: "Creating…",
		choose: "Choose at least one recipient.",
		sent: "RFI sent",
		once: "Links are shown only once",
		copy: "Copy",
		copied: "Copied",
		back: "Back to list",
		compare: "Compare responses",
		empty: "No RFIs yet.",
		responded: "responded",
		dueLabel: "Due",
		close: "Close RFI",
		closeConfirm: "Are you sure you want to close this RFI?",
		noAnswer: "No answer",
		declined: "Declined",
		link: "Response link",
		topics: {
			site: "Site",
			power: "Power",
			wastewater: "Wastewater",
			handover: "Handover",
			other: "Other",
		},
		statuses: {
			draft: "Draft",
			sent: "Sent",
			closed: "Closed",
			pending: "Pending",
			responded: "Responded",
			declined: "Declined",
		},
	},
} as const;
const topics: RfiQuestion["topic"][] = [
	"site",
	"power",
	"wastewater",
	"handover",
	"other",
];
function dateText(value: string | null, locale: "vi" | "en") {
	if (!value) return "—";
	return new Date(`${value}T00:00:00Z`).toLocaleDateString(
		locale === "vi" ? "vi-VN" : "en-US",
	);
}
function statusText(value: string, labels: Record<string, string>) {
	return labels[value] ?? value;
}

export function RfiPanel({ projectId, candidates, canEdit, isSteward }: Props) {
	const locale = useLocale();
	const text = copy[locale];
	const [rfis, setRfis] = useState<Rfi[]>([]);
	const [selected, setSelected] = useState<Comparison | null>(null);
	const [loading, setLoading] = useState(true);
	const [message, setMessage] = useState<string | null>(null);
	const [title, setTitle] = useState("");
	const [dueDate, setDueDate] = useState("");
	const [candidateIds, setCandidateIds] = useState<string[]>([]);
	const [questionIds, setQuestionIds] = useState(
		DEFAULT_RFI_QUESTIONS.map((q) => q.id),
	);
	const [custom, setCustom] = useState("");
	const [creating, setCreating] = useState(false);
	const [links, setLinks] = useState<Link[] | null>(null);
	const [copied, setCopied] = useState("");
	const load = useCallback(async () => {
		setLoading(true);
		try {
			const response = await fetch(`/api/projects/${projectId}/rfis`);
			const body = (await response.json()) as { data?: Rfi[]; error?: string };
			if (!response.ok) throw new Error(body.error ?? text.error);
			setRfis(body.data ?? []);
		} catch (error) {
			setMessage(error instanceof Error ? error.message : text.error);
		} finally {
			setLoading(false);
		}
	}, [projectId, text.error]);
	useEffect(() => {
		void load();
	}, [load]);
	async function show(id: string) {
		setMessage(null);
		try {
			const response = await fetch(`/api/projects/${projectId}/rfis/${id}`);
			const body = (await response.json()) as {
				data?: Comparison;
				error?: string;
			};
			if (!response.ok || !body.data) throw new Error(body.error ?? text.error);
			setSelected(body.data);
		} catch (error) {
			setMessage(error instanceof Error ? error.message : text.error);
		}
	}
	async function submit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!candidateIds.length) {
			setMessage(text.choose);
			return;
		}
		setCreating(true);
		setMessage(null);
		const questions = DEFAULT_RFI_QUESTIONS.filter((q) =>
			questionIds.includes(q.id),
		);
		if (custom.trim())
			questions.push({
				id: "custom_question",
				topic: "other",
				prompt: custom.trim(),
				answerType: "text",
			});
		try {
			const response = await fetch(`/api/projects/${projectId}/rfis`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					title,
					dueDate: dueDate || undefined,
					candidateIds,
					questions,
				}),
			});
			const body = (await response.json()) as {
				data?: { links: Link[] };
				error?: string;
			};
			if (!response.ok || !body.data) throw new Error(body.error ?? text.error);
			setLinks(
				body.data.links.map((item) => ({
					...item,
					url: new URL(item.url, window.location.origin).toString(),
				})),
			);
			setTitle("");
			setDueDate("");
			setCandidateIds([]);
			setCustom("");
			await load();
		} catch (error) {
			setMessage(error instanceof Error ? error.message : text.error);
		} finally {
			setCreating(false);
		}
	}
	async function close() {
		if (!selected || !window.confirm(text.closeConfirm)) return;
		const response = await fetch(
			`/api/projects/${projectId}/rfis/${selected.rfi.id}`,
			{
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ status: "closed" }),
			},
		);
		if (!response.ok) {
			setMessage(text.error);
			return;
		}
		setSelected({ ...selected, rfi: { ...selected.rfi, status: "closed" } });
		await load();
	}
	const groups = useMemo(
		() =>
			selected
				? topics
						.map((topic) => ({
							topic,
							questions: selected.rfi.questions.filter(
								(q) => q.topic === topic,
							),
						}))
						.filter((group) => group.questions.length)
				: [],
		[selected],
	);
	if (selected) {
		const best = bestAnswerByQuestion(
			selected.rfi.questions,
			selected.recipients,
		);
		return (
			<section className="panel" aria-labelledby="rfi-comparison">
				<button
					type="button"
					className="btn btn-quiet btn-sm"
					onClick={() => setSelected(null)}
				>
					{text.back}
				</button>
				<div className="panel-heading">
					<div>
						<h2 id="rfi-comparison">{selected.rfi.title}</h2>
						<p>{text.compare}</p>
					</div>
					{isSteward && canEdit && selected.rfi.status !== "closed" && (
						<button
							type="button"
							className="btn btn-danger"
							onClick={() => void close()}
						>
							{text.close}
						</button>
					)}
				</div>
				<div className="table-wrap">
					<table>
						<caption>
							{text.compare}: {selected.rfi.title}
						</caption>
						<thead>
							<tr>
								<th scope="col">{text.questions}</th>
								{selected.recipients.map((recipient) => (
									<th scope="col" key={recipient.recipientId}>
										{recipient.candidateName}
										<br />
										<small className={`status-chip status-${recipient.status}`}>
											{statusText(recipient.status, text.statuses)}
										</small>
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							{groups.map((group) => (
								<>
									{
										<tr key={`${group.topic}-topic`}>
											<th
												scope="rowgroup"
												colSpan={selected.recipients.length + 1}
											>
												{text.topics[group.topic]}
											</th>
										</tr>
									}
									{group.questions.map((question) => (
										<tr key={question.id}>
											<th scope="row">
												{question.prompt}
												{question.unit && ` (${question.unit})`}
											</th>
											{selected.recipients.map((recipient) => {
												const answer = recipient.answers[question.id];
												const winner = Boolean(
													answer &&
														best[question.id]?.includes(recipient.recipientId),
												);
												return (
													<td
														className={winner ? "is-best" : undefined}
														key={recipient.recipientId}
													>
														{recipient.status === "declined"
															? text.declined
															: answer || text.noAnswer}
													</td>
												);
											})}
										</tr>
									))}
								</>
							))}
						</tbody>
					</table>
				</div>
			</section>
		);
	}
	return (
		<section className="panel" aria-labelledby="rfi-heading">
			<h2 id="rfi-heading">{text.heading}</h2>
			{message && (
				<p role="alert" className="form-error">
					{message}
				</p>
			)}
			{loading ? (
				<p>{text.loading}</p>
			) : rfis.length ? (
				<div className="stack-sm">
					{rfis.map((rfi) => (
						<article className="panel panel-subtle" key={rfi.id}>
							<div className="panel-heading">
								<div>
									<h3>{rfi.title}</h3>
									<p>
										<span className={`status-chip status-${rfi.status}`}>
											{statusText(rfi.status, text.statuses)}
										</span>{" "}
										· {rfi.responded}/{rfi.recipients} {text.responded}
										{rfi.dueDate && (
											<>
												{" "}
												· {text.dueLabel}: {dateText(rfi.dueDate, locale)}
											</>
										)}
									</p>
								</div>
								<button
									type="button"
									className="btn btn-primary"
									onClick={() => void show(rfi.id)}
								>
									{text.compare}
								</button>
							</div>
						</article>
					))}
				</div>
			) : (
				<p>{text.empty}</p>
			)}
			{isSteward && canEdit && (
				<form
					className="panel panel-subtle form-grid"
					onSubmit={(event) => void submit(event)}
				>
					<h3>{text.create}</h3>
					<label>
						{text.title}
						<input
							required
							minLength={3}
							maxLength={200}
							value={title}
							onChange={(event) => setTitle(event.target.value)}
						/>
					</label>
					<label>
						{text.due}
						<input
							type="date"
							value={dueDate}
							onChange={(event) => setDueDate(event.target.value)}
						/>
					</label>
					<fieldset>
						<legend>{text.candidates}</legend>
						{candidates.map((candidate) => (
							<label className="checkbox-label" key={candidate.id}>
								<input
									type="checkbox"
									checked={candidateIds.includes(candidate.id)}
									onChange={() =>
										setCandidateIds((current) =>
											current.includes(candidate.id)
												? current.filter((id) => id !== candidate.id)
												: [...current, candidate.id],
										)
									}
								/>
								{candidate.name}
							</label>
						))}
					</fieldset>
					<fieldset>
						<legend>{text.questions}</legend>
						{topics.map((topic) => {
							const qs = DEFAULT_RFI_QUESTIONS.filter((q) => q.topic === topic);
							return qs.length ? (
								<div key={topic}>
									<h4>{text.topics[topic]}</h4>
									{qs.map((q) => (
										<label className="checkbox-label" key={q.id}>
											<input
												type="checkbox"
												checked={questionIds.includes(q.id)}
												onChange={() =>
													setQuestionIds((current) =>
														current.includes(q.id)
															? current.filter((id) => id !== q.id)
															: [...current, q.id],
													)
												}
											/>
											{q.prompt}
										</label>
									))}
								</div>
							) : null;
						})}
					</fieldset>
					<label>
						{text.custom}
						<textarea
							maxLength={300}
							value={custom}
							onChange={(event) => setCustom(event.target.value)}
						/>
					</label>
					<button type="submit" className="btn btn-primary" disabled={creating}>
						{creating ? text.creating : text.submit}
					</button>
				</form>
			)}
			{links && (
				<div className="panel panel-subtle" role="status">
					<h3>{text.sent}</h3>
					<p>
						<strong>{text.once}</strong>
					</p>
					<ul>
						{links.map((link) => (
							<li key={link.candidateId}>
								{candidates.find((c) => c.id === link.candidateId)?.name ??
									link.candidateId}
								: <a href={link.url}>{text.link}</a>{" "}
								<button
									type="button"
									className="btn btn-quiet btn-sm"
									onClick={() => {
										void navigator.clipboard.writeText(link.url);
										setCopied(link.url);
									}}
								>
									{copied === link.url ? text.copied : text.copy}
								</button>
							</li>
						))}
					</ul>
				</div>
			)}
		</section>
	);
}
