"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Locale } from "../../../lib/i18n/locale";
import type {
	HueAiWardScopeMode,
	ResolvedHueAiWardScope,
} from "../hue-ai-scope";
import { featureProperties } from "../workspace-data";
import type { StudyProps, StudyScope } from "./study";
import "./study-ai.css";
import {
	askStudyAi,
	centerSendability,
	publicCentre,
	readStudyAiRequest,
	type StudyAiAction,
	type StudyAiAnswer,
	type StudyAiPage,
	studyAiClientTimeoutMs,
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
	staleScope: string;
	privateScope: string;
	catalogueOnlyScope: string;
	scopeHeading: string;
	scopeSelected: string;
	scopeCompare: string;
	scopeEmpty: string;
	scopeSwitchLabel: string;
	scopeCapNotice: string;
};

const copy: Record<Locale, Copy> = {
	vi: {
		assistant: "Trợ lý AI",
		show: "Mở trợ lý",
		hide: "Ẩn trợ lý",
		note: "Không gửi tọa độ riêng, ghi chú hay câu trả lời khảo sát. Bảng tổng hợp gồm phường, tâm công khai, số điểm và bán kính.",
		consent:
			"Tôi đồng ý gửi bảng tổng hợp, câu hỏi và số liệu tài chính cho nhà cung cấp AI.",
		questionLabel: "Câu hỏi về phạm vi đang chọn",
		placeholder: "Có bao nhiêu quán cà phê trong bán kính 500 m quanh B?",
		ask: "Hỏi Trợ lý AI",
		askRules: "Xem tóm tắt dữ liệu",
		consentHint: "Không nhập thông tin cá nhân.",
		asking: "Đang hỏi…",
		suggestions: "Gợi ý câu hỏi",
		error: "Chưa hỏi được",
		tooShort: "Nhập một câu hỏi ngắn trước khi hỏi.",
		fromModel: "Trả lời từ mô hình",
		fromRules: "Tổng hợp từ dữ liệu công bố",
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
		staleScope:
			"Câu trả lời này dựa trên phạm vi trước đó. Hỏi lại để cập nhật theo phạm vi đang chọn.",
		privateScope:
			"Có tâm riêng nên không gửi danh sách tâm để giữ đúng thứ tự A/B. Trợ lý chỉ nhận địa bàn và số liệu tài chính nếu đồng ý.",
		catalogueOnlyScope:
			"Có mốc công khai chưa gắn dữ liệu địa điểm nên không gửi danh sách tâm để giữ đúng thứ tự A/B. Trợ lý chỉ nhận địa bàn đã chọn (và số liệu tài chính nếu đồng ý).",
		scopeHeading: "Phạm vi",
		scopeSelected: "Phường đang xem",
		scopeCompare: "Nhóm so sánh",
		scopeEmpty: "Toàn thành phố",
		scopeSwitchLabel: "Chọn phạm vi phường",
		scopeCapNotice:
			"Nhóm so sánh có hơn 3 phường: trợ lý chỉ nhận tối đa 3 phường đầu tiên (không cắt danh sách so sánh).",
	},
	en: {
		assistant: "AI assistant",
		show: "Open assistant",
		hide: "Hide assistant",
		note: "No private coordinates, notes or survey answers are sent. The summary covers wards, public centres, counts and radius.",
		consent:
			"I agree to send my question, scope summary and financial figures to the AI provider.",
		questionLabel: "Question about the selected scope",
		placeholder: "How many cafés are within 500 m of B?",
		ask: "Ask the AI assistant",
		askRules: "Summarize data only",
		consentHint: "Do not enter personal details.",
		asking: "Asking…",
		suggestions: "Suggested questions",
		error: "Could not ask",
		tooShort: "Type a short question before asking.",
		fromModel: "Answered by the model",
		fromRules: "Summarized from published data",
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
		staleScope:
			"This answer reflects an earlier scope. Ask again to refresh for the current scope.",
		privateScope:
			"A center is private. All centers stay local to preserve A/B ordering. AI can use wards and consented finance only.",
		catalogueOnlyScope:
			"A public landmark is not linked to a place entry, so centres stay local to preserve A/B ordering. The assistant uses selected wards (and consented finance) only.",
		scopeHeading: "Scope",
		scopeSelected: "Selected ward",
		scopeCompare: "Compare group",
		scopeEmpty: "Whole city",
		scopeSwitchLabel: "Choose ward scope",
		scopeCapNotice:
			"The compare group has more than 3 wards: the assistant receives at most the first 3 wards (your compare list is unchanged).",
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

export function trackAiViewport(
	panel: HTMLElement | null,
	viewport = window.visualViewport,
) {
	if (!panel || !viewport) return;
	const sync = () => {
		panel.style.setProperty("--ai-height", `${viewport.height}px`);
		panel.style.setProperty("--ai-top", `${viewport.offsetTop}px`);
	};
	sync();
	viewport.addEventListener("resize", sync);
	viewport.addEventListener("scroll", sync);
	return () => {
		viewport.removeEventListener("resize", sync);
		viewport.removeEventListener("scroll", sync);
	};
}

function scopeSignature(scope: StudyScope): string {
	return JSON.stringify({
		wards: scope.wards.slice(0, 3),
		centers: scope.centers
			.slice(0, 3)
			.map((center) => [center.lon, center.lat]),
		industry: scope.industry,
		radiusKm: scope.radiusKm,
		finance: scope.finance ?? null,
	});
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

export type StudyAiProps = Omit<StudyProps, "update" | "loadRoads"> & {
	page: StudyAiPage;
	defaultOpen?: boolean;
	/** True when rendered inside HueAiDrawer so it avoids nested aside landmarks. */
	embedded?: boolean;
	wardScopeMeta?: ResolvedHueAiWardScope;
	onWardScopeModeChange?: (mode: HueAiWardScopeMode) => void;
	update?: StudyProps["update"];
	loadRoads?: StudyProps["loadRoads"];
};

export function StudyAI({
	data,
	locale,
	scope,
	page,
	defaultOpen = false,
	embedded = false,
	wardScopeMeta,
	onWardScopeModeChange,
}: StudyAiProps) {
	// Narrowed here so a wider parent type can never index the copy table blindly.
	const resolvedLocale: Locale = locale === "en" ? "en" : "vi";
	const text = copy[resolvedLocale];
	const [open, setOpen] = useState(defaultOpen || embedded);
	const [question, setQuestion] = useState("");
	const [consent, setConsent] = useState(false);
	const [pending, setPending] = useState(false);
	const [streamFacts, setStreamFacts] = useState<string | null>(null);
	const [answer, setAnswer] = useState<StudyAiAnswer | null>(null);
	const [answeredScope, setAnsweredScope] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [panel, setPanel] = useState<"explain" | "sources" | null>(null);
	const inFlight = useRef<AbortController | null>(null);
	const unmountedRef = useRef(false);
	const [submitted, setSubmitted] = useState("");
	const messagesRef = useRef<HTMLDivElement | null>(null);
	const exchangeRef = useRef<HTMLDivElement | null>(null);
	const asideRef = useRef<HTMLElement | null>(null);
	const inputRef = useRef<HTMLInputElement | null>(null);
	/** Whatever had focus when the panel opened; Escape gives it back. */
	const triggerRef = useRef<HTMLElement | null>(null);
	const pendingFocusRef = useRef(false);
	const format = nf(resolvedLocale);
	const currentScopeKey = scopeSignature(scope);
	const prevScopeKeyRef = useRef(currentScopeKey);
	const isOpen = embedded || open;

	useEffect(() => {
		if (!isOpen || embedded) return;
		return trackAiViewport(asideRef.current);
	}, [isOpen, embedded]);

	useEffect(() => {
		if (!pending && !answer && !error) return;
		const messages = messagesRef.current;
		if (messages && exchangeRef.current)
			messages.scrollTop = exchangeRef.current.offsetTop;
	}, [pending, answer, error]);

	useEffect(() => {
		if (prevScopeKeyRef.current !== currentScopeKey) {
			prevScopeKeyRef.current = currentScopeKey;
			inFlight.current?.abort();
			setPending(false);
			setStreamFacts(null);
			setPanel(null);
		}
	}, [currentScopeKey]);

	useEffect(() => {
		unmountedRef.current = false;
		return () => {
			unmountedRef.current = true;
			inFlight.current?.abort();
		};
	}, []);

	useEffect(() => {
		if (embedded) return;
		const onOpenAi = (event: Event) => {
			event.preventDefault();
			const active = document.activeElement;
			triggerRef.current =
				active instanceof HTMLElement && active !== document.body
					? active
					: null;
			pendingFocusRef.current = true;
			setOpen(true);
			const target = document.getElementById("study-ai") ?? asideRef.current;
			const reducedMotion = window.matchMedia?.(
				"(prefers-reduced-motion: reduce)",
			).matches;
			target?.scrollIntoView({
				behavior: reducedMotion ? "auto" : "smooth",
				block: "start",
			});
			requestAnimationFrame(() => {
				inputRef.current?.focus({ preventScroll: true });
			});
		};
		window.addEventListener("hue:open-ai", onOpenAi);
		return () => window.removeEventListener("hue:open-ai", onOpenAi);
	}, [embedded]);

	/* Escape collapses the inline panel; Heritage's drawer embeds this and
	 * already closes itself on Escape, so it keeps ownership there. */
	useEffect(() => {
		if (embedded || !open) return;
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key !== "Escape" || event.defaultPrevented) return;
			event.preventDefault();
			setOpen(false);
			triggerRef.current?.focus({ preventScroll: true });
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [embedded, open]);

	useEffect(() => {
		if (!isOpen || !pendingFocusRef.current) return;
		pendingFocusRef.current = false;
		inputRef.current?.focus({ preventScroll: true });
	}, [isOpen]);

	/*
	 * A centre is private only when no published layer or catalogue holds it. A
	 * public monument is not “a private centre” just because its catalogue record
	 * is not a POI id the payload can send — yet it still gets an honest notice.
	 */
	const privateScope = scope.centers.some(
		(center) => !publicCentre(center, data),
	);
	const catalogueOnlyScope =
		!privateScope &&
		scope.centers.some(
			(center) => centerSendability(center, data) === "catalogue-only",
		);

	async function submit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		// Enter in the field submits the form while the button is already
		// disabled, so a second answer could overtake the first one.
		if (pending) return;
		const payload = readStudyAiRequest(
			page,
			resolvedLocale,
			question,
			consent,
			scope,
			scope.finance,
		);
		if (!payload) {
			setError(text.tooShort);
			return;
		}
		const submittedScopeKey = currentScopeKey;
		const controller = new AbortController();
		inFlight.current = controller;
		let timedOut = false;
		const timeout = setTimeout(() => {
			timedOut = true;
			controller.abort();
		}, studyAiClientTimeoutMs);
		setSubmitted(payload.question);
		setPending(true);
		setAnswer(null);
		setStreamFacts(null);
		setError(null);
		try {
			const reply = await askStudyAi(
				payload,
				fetch,
				data,
				controller.signal,
				studyAiClientTimeoutMs,
				(facts) => {
					if (!unmountedRef.current && !controller.signal.aborted)
						setStreamFacts(facts);
				},
			);
			// Ignore responses settled after unmount (while still surfacing timeouts).
			if (unmountedRef.current || (controller.signal.aborted && !timedOut)) {
				return;
			}
			setPending(false);
			if (reply.ok) {
				setStreamFacts(null);
				setQuestion((draft) => (draft === question ? "" : draft));
				setAnswer(reply.answer);
				setAnsweredScope(submittedScopeKey);
				setPanel(null);
			} else if (timedOut) {
				setError(
					resolvedLocale === "vi"
						? "Quá thời gian chờ (55 giây). Vui lòng thử lại."
						: "Request timed out after 55 seconds. Please try again.",
				);
			} else {
				setError(reply.message);
			}
		} finally {
			clearTimeout(timeout);
			if (inFlight.current === controller) inFlight.current = null;
		}
	}

	function run(action: StudyAiAction) {
		if (action.id === "explain" || action.id === "sources")
			setPanel(panel === action.id ? null : action.id);
	}

	const evidence = answer?.evidence;
	const staleAnswer =
		answer !== null &&
		answeredScope !== null &&
		answeredScope !== currentScopeKey;

	const activeScopeMode: HueAiWardScopeMode =
		wardScopeMeta?.mode ?? (scope.wards.length > 1 ? "compare" : "selected");
	const publishedWardNames = useMemo(() => {
		const names = new Map<string, string>();
		for (const feature of data.wards?.features ?? []) {
			const props = featureProperties(feature);
			const code = props.code ?? props.id;
			if (code && props.name.trim() !== "") names.set(code, props.name);
		}
		return names;
	}, [data.wards]);
	const activeWardOptions = wardScopeMeta
		? wardScopeMeta.wardOptions
		: scope.wards
				.slice(0, 3)
				.map((code) => ({ code, name: publishedWardNames.get(code) ?? code }));

	const body = (
		<div id="study-ai-body" hidden={!isOpen}>
			<div className="study-ai-messages" ref={messagesRef}>
				<section
					className="study-ai-scope"
					aria-label={text.scopeHeading}
					data-scope-mode={activeScopeMode}
				>
					<p className="study-ai-note">
						<strong>{text.scopeHeading}:</strong>{" "}
						{activeWardOptions.length > 0 ? (
							<>
								{activeScopeMode === "selected"
									? text.scopeSelected
									: text.scopeCompare}
								{" · "}
								{activeWardOptions
									.map((option) =>
										option.name && option.name !== option.code
											? `${option.name} (${option.code})`
											: option.code,
									)
									.join(", ")}
							</>
						) : (
							text.scopeEmpty
						)}
					</p>
					{wardScopeMeta?.canSwitch && onWardScopeModeChange ? (
						<fieldset className="study-ai-scope-switch">
							<legend>{text.scopeSwitchLabel}</legend>
							<label>
								<input
									type="radio"
									name="study-ai-ward-scope"
									value="selected"
									checked={activeScopeMode === "selected"}
									onChange={() => onWardScopeModeChange("selected")}
								/>
								<span>
									{text.scopeSelected}
									{wardScopeMeta.selectedWardCode
										? ` (${wardScopeMeta.selectedWardCode})`
										: ""}
								</span>
							</label>
							<label>
								<input
									type="radio"
									name="study-ai-ward-scope"
									value="compare"
									checked={activeScopeMode === "compare"}
									onChange={() => onWardScopeModeChange("compare")}
								/>
								<span>
									{text.scopeCompare} ({wardScopeMeta.compareCodes.length})
								</span>
							</label>
						</fieldset>
					) : null}
					{wardScopeMeta?.mode === "compare" &&
					wardScopeMeta.compareTruncated ? (
						<p className="study-ai-status" role="status">
							{text.scopeCapNotice}
						</p>
					) : null}
				</section>
				<details className="study-ai-privacy">
					<summary>
						{resolvedLocale === "vi" ? "Dữ liệu được gửi" : "What gets sent"}
					</summary>
					<p className="study-ai-note">{text.note}</p>
				</details>
				{privateScope && (
					<p className="study-ai-status" role="status">
						{text.privateScope}
					</p>
				)}
				{catalogueOnlyScope && (
					<p className="study-ai-status" role="status">
						{text.catalogueOnlyScope}
					</p>
				)}

				<div className="study-ai-suggest" hidden={!!answer || pending}>
					<p>{text.suggestions}</p>
					<ul>
						{studyAiSuggestedQuestions(page, resolvedLocale).map(
							(suggestion) => (
								<li key={suggestion}>
									<button type="button" onClick={() => setQuestion(suggestion)}>
										{suggestion}
									</button>
								</li>
							),
						)}
					</ul>
				</div>

				<div ref={exchangeRef} className="study-ai-exchange">
					{submitted && (pending || answer || error) ? (
						<p className="study-ai-sent">{submitted}</p>
					) : null}
					{error ? (
						<p className="study-ai-error" role="alert">
							{text.error}: {error}
						</p>
					) : null}

					<div
						className="study-ai-live"
						aria-live="polite"
						aria-atomic="false"
						aria-busy={pending}
					>
						{pending ? (
							<p className="study-ai-note" role="status">
								{text.asking}
							</p>
						) : null}
						{streamFacts ? (
							<p className="study-ai-text">{streamFacts}</p>
						) : null}

						{answer ? (
							<div className="study-ai-answer">
								{staleAnswer ? (
									<p className="study-ai-stale" role="status">
										{text.staleScope}
									</p>
								) : null}
								{answer.model === "off-topic" ? (
									<p className="study-ai-text">{answer.answer}</p>
								) : (
									<>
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
											<details>
												<summary>
													{text.gaps} ({answer.dataGaps.length})
												</summary>
												<ul className="study-ai-list">
													{answer.dataGaps.map((gap) => (
														<li key={gap}>{gap}</li>
													))}
												</ul>
											</details>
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
																value={`${ward.population === null ? "" : `${format.format(ward.population)} ${resolvedLocale === "vi" ? "người" : "people"} · `}${format.format(ward.pois)} POI${resolvedLocale === "vi" ? `, trong đó ${format.format(ward.namedPois)} có tên` : `, ${format.format(ward.namedPois)} named`} · ${format.format(ward.companies)} ${resolvedLocale === "vi" ? "cơ sở thuộc mẫu (chưa xác minh)" : "sample establishments (unverified)"}`}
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
																label={`${center.label} · ${center.name ?? (resolvedLocale === "vi" ? "điểm tự chọn" : "custom point")} · ${format.format(center.radiusKm)} km`}
																value={`${format.format(center.pois)} POI · ${format.format(center.industry)} ${evidence.industryLabel} · ${format.format(center.companies)} ${resolvedLocale === "vi" ? "cơ sở thuộc mẫu (chưa xác minh)" : "sample establishments (unverified)"}`}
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
																			? resolvedLocale === "vi"
																				? "chưa đủ dữ liệu hợp lệ (cần giá bán > biến phí và số ngày mở 1–31)"
																				: "incomplete inputs (need price > variable cost and 1–31 opening days)"
																			: `${format.format(line.breakEvenOrdersPerDay)} ${resolvedLocale === "vi" ? "đơn/ngày" : "orders/day"} · ${resolvedLocale === "vi" ? "thuê tối đa" : "rent ceiling"} ${format.format(line.rentCeiling ?? 0)}`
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
											<div className="study-ai-suggest">
												<ul className="study-ai-suggest-list">
													{answer.followUps.map((followUp) => (
														<li key={followUp}>
															<button
																type="button"
																onClick={() => setQuestion(followUp)}
															>
																{followUp}
															</button>
														</li>
													))}
												</ul>
											</div>
										) : null}
									</>
								)}
							</div>
						) : null}
					</div>
				</div>
			</div>
			<form className="study-ai-form" onSubmit={submit}>
				<label className="study-ai-consent">
					<input
						type="checkbox"
						checked={consent}
						onChange={(event) => setConsent(event.target.checked)}
					/>
					<span>{text.consent}</span>
				</label>

				<label className="study-ai-label" htmlFor="study-ai-question">
					{text.questionLabel}
				</label>
				<div className="study-rows">
					<input
						ref={inputRef}
						id="study-ai-question"
						aria-describedby="study-ai-hint"
						value={question}
						maxLength={studyAiMaxQuestion}
						placeholder={text.placeholder}
						autoComplete="off"
						onChange={(event) => setQuestion(event.target.value)}
					/>
					<button
						type="submit"
						disabled={pending || !question.trim()}
						aria-busy={pending || undefined}
					>
						{pending ? text.asking : studyAiAskLabel(resolvedLocale, consent)}
					</button>
				</div>

				<p id="study-ai-hint" className="study-ai-note">
					{!consent &&
						(resolvedLocale === "vi"
							? "Không gửi cho AI. "
							: "Not sent to AI. ")}
					{text.consentHint}
				</p>
			</form>
		</div>
	);

	if (embedded) {
		return <div className="study-ai study-ai--embedded">{body}</div>;
	}

	return (
		<aside
			ref={asideRef}
			data-open={open}
			className="study-ai"
			aria-label={text.assistant}
		>
			<div className="study-ai-head">
				<h2>
					{text.assistant}
					<span className="study-ai-page">
						{studyAiPageLabel(page, resolvedLocale)}
					</span>
				</h2>
				<button
					type="button"
					className="study-ai-toggle"
					aria-expanded={open}
					aria-controls="study-ai-body"
					onClick={(event) => {
						if (!open) triggerRef.current = event.currentTarget;
						setOpen(!open);
					}}
				>
					{open ? text.hide : text.show}
				</button>
			</div>

			{body}
		</aside>
	);
}
