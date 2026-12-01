"use client";
import { useEffect, useState } from "react";
import { useLocale } from "../../lib/i18n/provider";
import type { RfiQuestion } from "./types";

type Props = { token: string };
type RfiData = {
	title: string;
	candidateName: string;
	questions: RfiQuestion[];
	status: string;
	closed: boolean;
};
const copy = {
	vi: {
		loading: "Đang tải yêu cầu…",
		error: "Không thể tải yêu cầu.",
		notFound: "Không tìm thấy liên kết phản hồi.",
		closed: "RFI đã đóng hoặc quá hạn.",
		submitted: "Cảm ơn bạn. Câu trả lời đã được gửi.",
		declined: "Bạn đã từ chối tham gia RFI này.",
		already: "Câu trả lời đã được gửi trước đó.",
		title: "Yêu cầu thông tin",
		candidate: "Địa điểm",
		submit: "Gửi câu trả lời",
		decline: "Từ chối tham gia",
		submitting: "Đang gửi…",
		declineConfirm: "Bạn có chắc muốn từ chối tham gia RFI này không?",
		serverError: "Không thể gửi câu trả lời.",
		yes: "Có",
		no: "Không",
	},
	en: {
		loading: "Loading request…",
		error: "Could not load the request.",
		notFound: "This response link was not found.",
		closed: "This RFI is closed or past its deadline.",
		submitted: "Thank you. Your answers were submitted.",
		declined: "You declined to participate in this RFI.",
		already: "This response was already submitted.",
		title: "Request for information",
		candidate: "Candidate",
		submit: "Submit answers",
		decline: "Decline to participate",
		submitting: "Submitting…",
		declineConfirm: "Are you sure you want to decline this RFI?",
		serverError: "Could not submit your answers.",
		yes: "Yes",
		no: "No",
	},
} as const;
type FinalState = "submitted" | "declined" | "already" | "closed" | "notFound";

export function RfiResponseForm({ token }: Props) {
	const locale = useLocale();
	const text = copy[locale];
	const [data, setData] = useState<RfiData | null>(null);
	const [answers, setAnswers] = useState<Record<string, string>>({});
	const [loading, setLoading] = useState(true);
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [final, setFinal] = useState<FinalState | null>(null);
	useEffect(() => {
		void (async () => {
			try {
				const response = await fetch(`/api/rfi-responses/${token}`);
				const body = (await response.json()) as {
					data?: RfiData;
					error?: string;
				};
				if (response.status === 404) {
					setFinal("notFound");
					return;
				}
				if (!response.ok || !body.data)
					throw new Error(body.error ?? text.error);
				setData(body.data);
				if (body.data.closed) setFinal("closed");
			} catch (cause) {
				setError(cause instanceof Error ? cause.message : text.error);
			} finally {
				setLoading(false);
			}
		})();
	}, [token, text.error]);
	async function submit(
		event: React.FormEvent<HTMLFormElement>,
		decline = false,
	) {
		event.preventDefault();
		if (decline && !window.confirm(text.declineConfirm)) return;
		setSubmitting(true);
		setError(null);
		try {
			const response = await fetch(`/api/rfi-responses/${token}`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					answers: decline ? {} : answers,
					...(decline ? { decline: true } : {}),
				}),
			});
			if (response.status === 409) {
				setFinal("already");
				return;
			}
			if (response.status === 410) {
				setFinal("closed");
				return;
			}
			if (response.status === 404) {
				setFinal("notFound");
				return;
			}
			const body = (await response.json()) as { error?: string };
			if (!response.ok) throw new Error(body.error ?? text.serverError);
			setFinal(decline ? "declined" : "submitted");
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : text.serverError);
		} finally {
			setSubmitting(false);
		}
	}
	if (loading)
		return (
			<main className="decision-page">
				<p>{text.loading}</p>
			</main>
		);
	if (error && !data)
		return (
			<main className="decision-page">
				<p role="alert" className="form-error">
					{error}
				</p>
			</main>
		);
	if (final) {
		const message = {
			submitted: text.submitted,
			declined: text.declined,
			already: text.already,
			closed: text.closed,
			notFound: text.notFound,
		}[final];
		return (
			<main className="decision-page">
				<section className="panel" role="status">
					<h1>{text.title}</h1>
					<p>{message}</p>
				</section>
			</main>
		);
	}
	if (!data) return null;
	return (
		<main className="decision-page">
			<header className="decision-page-header">
				<h1>{data.title}</h1>
				<p>
					{text.candidate}: {data.candidateName}
				</p>
			</header>
			<section className="panel">
				<form className="form-grid" onSubmit={(event) => void submit(event)}>
					<fieldset>
						<legend>{data.title}</legend>
						{data.questions.map((question) => (
							<div className="form-field" key={question.id}>
								<label htmlFor={`answer-${question.id}`}>
									{question.prompt}
									{question.unit && <span> ({question.unit})</span>}
								</label>
								{question.answerType === "number" && (
									<div>
										<input
											id={`answer-${question.id}`}
											type="number"
											step="any"
											value={answers[question.id] ?? ""}
											onChange={(event) =>
												setAnswers({
													...answers,
													[question.id]: event.target.value,
												})
											}
										/>
										{question.unit && (
											<span aria-hidden="true"> {question.unit}</span>
										)}
									</div>
								)}
								{question.answerType === "date" && (
									<input
										id={`answer-${question.id}`}
										type="date"
										value={answers[question.id] ?? ""}
										onChange={(event) =>
											setAnswers({
												...answers,
												[question.id]: event.target.value,
											})
										}
									/>
								)}
								{question.answerType === "text" && (
									<textarea
										id={`answer-${question.id}`}
										maxLength={2000}
										value={answers[question.id] ?? ""}
										onChange={(event) =>
											setAnswers({
												...answers,
												[question.id]: event.target.value,
											})
										}
									/>
								)}
								{question.answerType === "yes_no" && (
									<div
										role="radiogroup"
										aria-labelledby={`answer-${question.id}-label`}
									>
										<span
											id={`answer-${question.id}-label`}
											className="sr-only"
										>
											{question.prompt}
										</span>
										<label>
											<input
												type="radio"
												name={question.id}
												value="yes"
												checked={answers[question.id] === "yes"}
												onChange={(event) =>
													setAnswers({
														...answers,
														[question.id]: event.target.value,
													})
												}
											/>
											{text.yes}
										</label>
										<label>
											<input
												type="radio"
												name={question.id}
												value="no"
												checked={answers[question.id] === "no"}
												onChange={(event) =>
													setAnswers({
														...answers,
														[question.id]: event.target.value,
													})
												}
											/>
											{text.no}
										</label>
									</div>
								)}
							</div>
						))}
					</fieldset>
					{error && (
						<p role="alert" className="form-error">
							{error}
						</p>
					)}
					<div className="button-row">
						<button
							type="submit"
							className="btn btn-primary"
							disabled={submitting}
						>
							{submitting ? text.submitting : text.submit}
						</button>
						<button
							type="button"
							className="btn btn-quiet"
							disabled={submitting}
							onClick={(event) => {
								event.preventDefault();
								void submit(
									event as unknown as React.FormEvent<HTMLFormElement>,
									true,
								);
							}}
						>
							{text.decline}
						</button>
					</div>
				</form>
			</section>
		</main>
	);
}
