"use client";

import { useEffect, useRef, useState } from "react";
import type { Locale } from "../../../lib/i18n/locale";
import type { StudyProps } from "./study";
import "./study-ai.css";
import {
	askStudyAi,
	publicCentre,
	readStudyAiRequest,
	type StudyAiAction,
	type StudyAiAnswer,
	type StudyAiPage,
	studyAiMaxQuestion,
	studyAiPageLabel,
	studyAiSuggestedQuestions,
} from "./study-ai";

type Copy = {
	assistant: string;
	show: string;
	hide: string;
	note: string;
	consent: string;
	questionLabel: string;
	placeholder: string;
	ask: string;
	askRules: string;
	consentHint: string;
	asking: string;
	suggestions: string;
	error: string;
	tooShort: string;
	fromModel: string;
	fromRules: string;
	warnings: string;
	gaps: string;
	missing: string;
	version: string;
	wards: string;
	centers: string;
	finance: string;
	limits: string;
	sources: string;
	close: string;
	disclaimer: string;
};

const copy: Record<Locale, Copy> = {
	vi: {
		assistant: "Trợ lý AI",
		show: "Mở trợ lý",
		hide: "Ẩn trợ lý",
		note: "Trợ lý chỉ nhận bảng tổng hợp của phạm vi đang chọn: phường, tâm A/B/C, số điểm và bán kính. Không gửi tọa độ riêng, ghi chú, câu trả lời khảo sát, số điện thoại hay email. Chỉ đối chiếu tâm trùng mốc công khai. Khi đồng ý, câu hỏi và số liệu tài chính đã nhập cũng được xử lý. Đừng nhập thông tin cá nhân.",
		consent:
			"Tôi đồng ý gửi bảng tổng hợp này tới nhà cung cấp AI đã cấu hình trên máy chủ.",
		questionLabel: "Câu hỏi về phạm vi đang chọn",
		placeholder: "Ví dụ: B có bao nhiêu quán cà phê trong 500 m?",
		ask: "Hỏi Trợ lý AI",
		askRules: "Hỏi (chỉ bảng quy tắc)",
		consentHint:
			"Chưa tích đồng ý: câu hỏi chỉ được trả lời bằng bảng quy tắc trên máy chủ, không gửi tới nhà cung cấp AI.",
		asking: "Đang hỏi…",
		suggestions: "Gợi ý câu hỏi",
		error: "Chưa hỏi được",
		tooShort: "Nhập một câu hỏi ngắn trước khi hỏi.",
		fromModel: "Trả lời từ mô hình",
		fromRules: "Trả lời từ bảng quy tắc",
		warnings: "Lưu ý",
		gaps: "Còn thiếu",
		missing: "Chưa có tâm hoặc số liệu cho mục này.",
		version: "Phiên bản dữ liệu",
		wards: "Địa bàn đang chọn",
		centers: "Tâm bán kính",
		finance: "Hòa vốn theo đầu vào của bạn",
		limits: "Giới hạn của số liệu",
		sources: "Nguồn đã dẫn",
		close: "Đóng",
		disclaimer:
			"Trợ lý không xác nhận cơ sở còn hoạt động, không thay khảo sát thực địa và không phải ý kiến pháp lý.",
	},
	en: {
		assistant: "AI assistant",
		show: "Open assistant",
		hide: "Hide assistant",
		note: "The assistant receives only the summary of the selected scope: wards, centres A/B/C, point counts and radius. No private coordinates, notes, survey answers, phone numbers or emails are sent. Only exact public points are matched. Consent includes your question and entered financial figures. Do not type personal details.",
		consent:
			"I agree to send this summary to the AI provider configured on the server.",
		questionLabel: "Question about the selected scope",
		placeholder: "For example: how many cafés does B have within 500 m?",
		ask: "Ask the AI assistant",
		askRules: "Ask (rule table only)",
		consentHint:
			"No consent ticked: the question is answered by the server's rule table only and is not sent to the AI provider.",
		asking: "Asking…",
		suggestions: "Suggested questions",
		error: "Could not ask",
		tooShort: "Type a short question before asking.",
		fromModel: "Answered by the model",
		fromRules: "Answered by the rule table",
		warnings: "Notes",
		gaps: "Still missing",
		missing: "No centre or figures for this item yet.",
		version: "Dataset version",
		wards: "Selected wards",
		centers: "Radius centres",
		finance: "Break-even from your inputs",
		limits: "Limits of these figures",
		sources: "Cited sources",
		close: "Close",
		disclaimer:
			"The assistant does not confirm a business is still open, does not replace a field visit and is not legal advice.",
	},
};

const nf = (locale: Locale) =>
	new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US", {
		maximumFractionDigits: 2,
	});

/**
 * The ask button's own label. Asking is allowed before consent — the server then
 * answers from its rule table with no provider call — so the button says which
 * of the two answers it will get instead of reading as a consented AI request.
 */
export function studyAiAskLabel(locale: Locale, consent: boolean): string {
	const text = copy[locale === "en" ? "en" : "vi"];
	return consent ? text.ask : text.askRules;
}

/** One entry in the "show the calculation" panel: a label and a value. */
function Row({ label, value }: { label: string; value: string }) {
	return (
		<div className="study-ai-row">
			<dt>{label}</dt>
			<dd>{value}</dd>
		</div>
	);
}

export function StudyAI({
	data,
	locale,
	scope,
	page,
}: StudyProps & { page: StudyAiPage }) {
	// Narrowed here so a wider parent type can never index the copy table blindly.
	const text = copy[locale === "en" ? "en" : "vi"];
	const [open, setOpen] = useState(false);
	const [question, setQuestion] = useState("");
	const [consent, setConsent] = useState(false);
	const [pending, setPending] = useState(false);
	const inFlight = useRef<AbortController | null>(null);
	useEffect(() => () => inFlight.current?.abort(), []);
	const [answer, setAnswer] = useState<StudyAiAnswer | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [panel, setPanel] = useState<"explain" | "sources" | null>(null);
	const format = nf(locale);
	/*
	 * A centre is private only when no published layer or catalogue holds it. A
	 * public monument is not “a private centre” just because its catalogue record
	 * is not a POI id the payload can send.
	 */
	const privateScope = scope.centers.some(
		(center) => !publicCentre(center, data),
	);

	async function submit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		// Enter in the field submits the form while the button is already
		// disabled, so a second answer could overtake the first one.
		if (pending) return;
		const payload = readStudyAiRequest(
			page,
			locale,
			question,
			consent,
			scope,
			scope.finance,
		);
		if (!payload) {
			setError(text.tooShort);
			return;
		}
		const controller = new AbortController();
		inFlight.current = controller;
		setPending(true);
		setError(null);
		const reply = await askStudyAi(payload, fetch, data, controller.signal);
		// A navigation or a scope change unmounts this widget; its answer is stale.
		if (controller.signal.aborted) return;
		setPending(false);
		if (reply.ok) setAnswer(reply.answer);
		else setError(reply.message);
	}

	function run(action: StudyAiAction) {
		if (action.id === "explain" || action.id === "sources")
			setPanel(panel === action.id ? null : action.id);
	}

	const evidence = answer?.evidence;

	return (
		<aside className="study-ai" aria-label={text.assistant}>
			<div className="study-ai-head">
				<h2>
					{text.assistant}
					<span className="study-ai-page">
						{studyAiPageLabel(page, locale)}
					</span>
				</h2>
				<button
					type="button"
					className="study-ai-toggle"
					aria-expanded={open}
					aria-controls="study-ai-body"
					onClick={() => setOpen(!open)}
				>
					{open ? text.hide : text.show}
				</button>
			</div>

			<div id="study-ai-body" hidden={!open}>
				<p className="study-ai-note">{text.note}</p>
				{privateScope && (
					<p role="status">
						{locale === "vi"
							? "Có tâm riêng. Không gửi bất kỳ tâm nào để tránh nhầm A/B. AI chỉ nhận địa bàn và số liệu tài chính nếu đồng ý."
							: "A center is private. All centers stay local to preserve A/B labels. AI can use wards and consented finance only."}
					</p>
				)}

				<label className="study-ai-consent">
					<input
						type="checkbox"
						checked={consent}
						onChange={(event) => setConsent(event.target.checked)}
					/>
					<span>{text.consent}</span>
				</label>

				<form className="study-ai-form" onSubmit={submit}>
					<label className="study-ai-label" htmlFor="study-ai-question">
						{text.questionLabel}
					</label>
					<div className="study-rows">
						<input
							id="study-ai-question"
							value={question}
							maxLength={studyAiMaxQuestion}
							placeholder={text.placeholder}
							onChange={(event) => setQuestion(event.target.value)}
						/>
						<button type="submit" disabled={pending || !question.trim()}>
							{pending ? text.asking : studyAiAskLabel(locale, consent)}
						</button>
					</div>
					{!consent && question.trim() !== "" ? (
						<p className="study-ai-note">{text.consentHint}</p>
					) : null}
				</form>

				<div className="study-ai-suggest">
					<p>{text.suggestions}</p>
					<ul>
						{studyAiSuggestedQuestions(page, locale).map((suggestion) => (
							<li key={suggestion}>
								<button type="button" onClick={() => setQuestion(suggestion)}>
									{suggestion}
								</button>
							</li>
						))}
					</ul>
				</div>

				{error ? (
					<p className="study-ai-error" role="alert">
						{text.error}: {error}
					</p>
				) : null}

				{answer ? (
					<div className="study-ai-answer">
						<p className="study-ai-model">
							{answer.aiUsed ? text.fromModel : text.fromRules}
							{answer.aiUsed ? ` · ${answer.model}` : ""}
						</p>
						<p className="study-ai-text">{answer.answer}</p>

						{answer.warnings.length > 0 ? (
							<>
								<h3>{text.warnings}</h3>
								<ul className="study-ai-list">
									{answer.warnings.map((warning) => (
										<li key={warning}>{warning}</li>
									))}
								</ul>
							</>
						) : null}

						{answer.dataGaps.length > 0 ? (
							<>
								<h3>{text.gaps}</h3>
								<ul className="study-ai-list">
									{answer.dataGaps.map((gap) => (
										<li key={gap}>{gap}</li>
									))}
								</ul>
							</>
						) : null}

						<div className="study-actions">
							{answer.actions.map((action) =>
								action.href ? (
									<a key={action.id} href={action.href}>
										{action.label}
									</a>
								) : (
									<button
										key={action.id}
										type="button"
										aria-expanded={panel === action.id}
										onClick={() => run(action)}
									>
										{action.label}
									</button>
								),
							)}
						</div>

						{panel === "sources" ? (
							<section className="study-ai-panel">
								<h3>{text.limits}</h3>
								<ul className="study-ai-list">
									{(evidence?.limits ?? []).map((limit) => (
										<li key={limit}>{limit}</li>
									))}
								</ul>
								<h3>{text.sources}</h3>
								<ul className="study-ai-sources">
									{answer.citations.map((citation) => (
										<li key={citation.id}>
											{citation.url ? (
												<a
													href={citation.url}
													rel="noreferrer noopener"
													target="_blank"
												>
													{citation.label}
												</a>
											) : (
												<span>{citation.label}</span>
											)}
											<span className="study-ai-source-meta">
												{citation.source}
												{citation.period ? ` · ${citation.period}` : ""}
											</span>
										</li>
									))}
								</ul>
							</section>
						) : null}

						{panel === "explain" ? (
							<section className="study-ai-panel">
								<h3>{text.wards}</h3>
								{evidence?.wards?.length ? (
									<dl className="study-ai-rows">
										{evidence.wards.map((ward) => (
											<Row
												key={ward.code}
												label={ward.name}
												value={`${format.format(ward.pois)} POI · ${format.format(ward.namedPois)} ${locale === "vi" ? "có tên" : "named"} · ${format.format(ward.companies)} ${locale === "vi" ? "dòng công ty đã duyệt" : "company rows"}${ward.population === null ? "" : ` · ${format.format(ward.population)} ${locale === "vi" ? "người" : "people"}`}`}
											/>
										))}
									</dl>
								) : (
									<p>{text.missing}</p>
								)}

								<h3>{text.centers}</h3>
								{evidence?.centers?.length ? (
									<dl className="study-ai-rows">
										{evidence.centers.map((center) => (
											<Row
												key={center.label}
												label={`${center.label} · ${center.name ?? (locale === "vi" ? "điểm tự chọn" : "taken point")} · ${format.format(center.radiusKm)} km`}
												value={`${format.format(center.pois)} POI · ${format.format(center.industry)} ${evidence.industryLabel} · ${format.format(center.companies)} ${locale === "vi" ? "dòng công ty" : "company rows"}`}
											/>
										))}
									</dl>
								) : (
									<p>{text.missing}</p>
								)}

								{evidence?.finance?.length ? (
									<>
										<h3>{text.finance}</h3>
										<dl className="study-ai-rows">
											{evidence.finance.map((line) => (
												<Row
													key={line.label}
													label={line.label}
													value={
														line.breakEvenOrdersPerDay === null
															? locale === "vi"
																? "dừng: thiếu đầu vào hoặc mẫu số không dương"
																: "stopped: inputs missing or a denominator is not positive"
															: `${format.format(line.breakEvenOrdersPerDay)} ${locale === "vi" ? "đơn/ngày" : "orders/day"} · ${locale === "vi" ? "thuê tối đa" : "rent ceiling"} ${format.format(line.rentCeiling ?? 0)}`
													}
												/>
											))}
										</dl>
									</>
								) : null}

								<h3>{text.limits}</h3>
								<ul className="study-ai-list">
									{(evidence?.limits ?? []).map((limit) => (
										<li key={limit}>{limit}</li>
									))}
								</ul>
								<p className="study-ai-version">
									{text.version}: {evidence?.version ?? "—"}
								</p>
								<p className="study-ai-version">{text.disclaimer}</p>
							</section>
						) : null}

						{answer.followUps.length > 0 ? (
							<ul className="study-ai-suggest">
								{answer.followUps.map((followUp) => (
									<li key={followUp}>
										<button type="button" onClick={() => setQuestion(followUp)}>
											{followUp}
										</button>
									</li>
								))}
							</ul>
						) : null}
					</div>
				) : null}
			</div>
		</aside>
	);
}
