"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import {
	type FormEvent,
	type KeyboardEvent,
	useEffect,
	useRef,
	useState,
} from "react";
import { createPortal } from "react-dom";
import { useLocale } from "../../lib/i18n/provider";
import { safeSourceUrl } from "../../lib/source-url";
import { ECOM_OPEN_CHAT_EVENT } from "../decision/btl-demo-preset";
import type { InvestorChatResponse } from "./investor-chat";

const InquiryDialog = dynamic(
	() => import("../inquiries/InquiryDialog").then((mod) => mod.InquiryDialog),
	{ ssr: false },
);

type ChatTurn =
	| {
			id: string;
			role: "user";
			content: string;
	  }
	| {
			id: string;
			role: "assistant";
			content: string;
			response: InvestorChatResponse;
	  };

const COPY = {
	vi: {
		launcher: "Hỏi trợ lý thị trường",
		title: "Trợ lý Market Entry ECOM",
		subtitle:
			"Hỏi đáp nhiều lượt dựa trên dữ liệu đã công bố. Không nhập email, SĐT hay CCCD.",
		reset: "Làm mới",
		close: "Đóng",
		startersTitle: "Câu hỏi gợi ý:",
		starters: [
			"So sánh Hà Nội và Hải Phòng về dân số, GRDP và FDI",
			"Ở TP.HCM hoặc Bình Dương hiện có lô đất KCN nào không?",
			"Đầu tư ngành bán lẻ cần kiểm tra văn bản pháp lý nào (Nghị định 342/2026/NĐ-CP)?",
			"Đã có khảo sát nhu cầu khách hàng (needs/wants) được xác minh chưa?",
		],
		placeholder: "Hỏi về tỉnh, ngành, KCN, pháp lý hoặc ưu đãi…",
		send: "Gửi",
		sending: "Đang tra cứu…",
		sourcesSummary: "Nguồn trích dẫn",
		gapsHeading: "Khoảng trống / lưu ý dữ liệu:",
		rulesBadge: "quy tắc chuẩn xác (DB)",
		followUpsLabel: "Hỏi tiếp:",
		inquiryTrigger: "Gửi yêu cầu tư vấn chuyên sâu",
		demoTag: " (DEMO)",
		errorFallback: "Không gửi được câu hỏi. Vui lòng thử lại.",
	},
	en: {
		launcher: "Ask Market Assistant",
		title: "ECOM Market Entry Copilot",
		subtitle:
			"Multi-turn Q&A strictly grounded in published data. Do not share email, phone, or ID numbers.",
		reset: "Reset",
		close: "Close",
		startersTitle: "Suggested questions:",
		starters: [
			"Compare Ha Noi and Hai Phong on population, GRDP, and FDI",
			"Are any industrial parcels available in HCMC or Binh Duong?",
			"What legal requirements apply to retail (Decree 342/2026/ND-CP)?",
			"Is there any verified customer needs/wants survey evidence?",
		],
		placeholder: "Ask about provinces, sectors, parks, legal or incentives…",
		send: "Send",
		sending: "Checking…",
		sourcesSummary: "Sources & citations",
		gapsHeading: "Data gaps & notices:",
		rulesBadge: "grounded-rules (DB)",
		followUpsLabel: "Follow up:",
		inquiryTrigger: "Request specialist support",
		demoTag: " (DEMO)",
		errorFallback: "Could not send your question. Please try again.",
	},
} as const;

export function InvestorChatWidget() {
	const pathname = usePathname() ?? "/";
	const locale = useLocale();
	const t = COPY[locale];

	const [open, setOpen] = useState(false);
	const [turns, setTurns] = useState<ChatTurn[]>([]);
	const [input, setInput] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const endRef = useRef<HTMLDivElement | null>(null);
	const launcherRef = useRef<HTMLButtonElement | null>(null);
	const dialogRef = useRef<HTMLDialogElement | null>(null);
	const composerRef = useRef<HTMLTextAreaElement | null>(null);
	const turnCounter = useRef(0);

	const hiddenRoute =
		pathname === "/embed" ||
		pathname.startsWith("/embed/") ||
		pathname === "/internal" ||
		pathname.startsWith("/internal/");

	// Native modal dialog: the browser owns the top layer, inertness and Escape.
	// The nested inquiry dialog keeps its own Escape/focus handling.
	useEffect(() => {
		if (!open) return;
		const dialog = dialogRef.current;
		if (!dialog) return;

		const returnFocus =
			document.activeElement instanceof HTMLElement &&
			document.activeElement !== document.body
				? document.activeElement
				: null;

		if (!dialog.open) dialog.showModal();
		const focusFrame = requestAnimationFrame(() =>
			composerRef.current?.focus({ preventScroll: true }),
		);

		function handleCancel(event: Event) {
			// The nested inquiry dialog consumes Escape while it is open.
			event.preventDefault();
			if (document.querySelector(".dialog-backdrop")) return;
			setOpen(false);
		}

		function handleClose() {
			setOpen(false);
		}

		dialog.addEventListener("cancel", handleCancel);
		dialog.addEventListener("close", handleClose);

		return () => {
			cancelAnimationFrame(focusFrame);
			dialog.removeEventListener("cancel", handleCancel);
			dialog.removeEventListener("close", handleClose);
			if (dialog.open) dialog.close();
			(returnFocus ?? launcherRef.current)?.focus({ preventScroll: true });
		};
	}, [open]);

	useEffect(() => {
		if (!open) return;
		const prefersReduced =
			typeof window !== "undefined" &&
			window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
		endRef.current?.scrollIntoView({
			behavior: prefersReduced ? "auto" : "smooth",
		});
	}, [open]);

	function scrollToBottom() {
		requestAnimationFrame(() => {
			const prefersReduced =
				typeof window !== "undefined" &&
				window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
			endRef.current?.scrollIntoView({
				behavior: prefersReduced ? "auto" : "smooth",
			});
		});
	}

	useEffect(() => {
		if (hiddenRoute) return;
		function onOpenChat(event: Event) {
			const detail = (event as CustomEvent<{ prompt?: string }>).detail;
			setOpen(true);
			if (detail?.prompt?.trim()) {
				setInput(detail.prompt.trim());
			}
		}
		window.addEventListener(ECOM_OPEN_CHAT_EVENT, onOpenChat);
		return () => window.removeEventListener(ECOM_OPEN_CHAT_EVENT, onOpenChat);
	}, [hiddenRoute]);

	if (hiddenRoute) return null;

	async function sendMessage(rawText: string) {
		const trimmed = rawText.trim();
		if (!trimmed || busy) return;
		setError("");

		turnCounter.current += 1;
		const userTurn: ChatTurn = {
			id: `user-${turnCounter.current}`,
			role: "user",
			content: trimmed,
		};
		const nextTurns = [...turns, userTurn];
		setTurns(nextTurns);
		setInput("");
		setBusy(true);
		scrollToBottom();

		const sliced = nextTurns.slice(-12);
		const firstUserIdx = sliced.findIndex((turn) => turn.role === "user");
		const apiMessages = (
			firstUserIdx >= 0 ? sliced.slice(firstUserIdx) : sliced
		).map((turn) => ({ role: turn.role, content: turn.content }));

		try {
			const res = await fetch("/api/ai/chat", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ messages: apiMessages, locale }),
			});
			const payload = await res.json().catch(() => null);
			if (!res.ok || !payload?.data) {
				setError(payload?.error ?? t.errorFallback);
				setTurns(turns);
				setInput(trimmed);
				return;
			}
			const data = payload.data as InvestorChatResponse;
			try {
				window.sessionStorage.setItem(
					"ecom:last-ai-stp-reply",
					JSON.stringify({
						content: data.answer,
						updatedAt: new Date().toISOString(),
					}),
				);
			} catch {
				// Ignore storage access errors
			}
			turnCounter.current += 1;
			setTurns((prev) => [
				...prev,
				{
					id: `assistant-${turnCounter.current}`,
					role: "assistant",
					content: data.answer,
					response: data,
				},
			]);
			scrollToBottom();
		} catch {
			setError(t.errorFallback);
			setTurns(turns);
			setInput(trimmed);
		} finally {
			setBusy(false);
		}
	}

	function handleSubmit(event: FormEvent) {
		event.preventDefault();
		void sendMessage(input);
	}

	function handleTextareaKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
		if (event.key === "Enter" && !event.shiftKey) {
			event.preventDefault();
			void sendMessage(input);
		}
	}

	return (
		<>
			<button
				ref={launcherRef}
				type="button"
				className="chat-launcher"
				aria-label={t.launcher}
				title={t.launcher}
				aria-expanded={open}
				aria-controls="investor-chat-drawer"
				onClick={() => setOpen((prev) => !prev)}
			>
				<svg
					viewBox="0 0 24 24"
					width="19"
					height="19"
					fill="none"
					stroke="currentColor"
					strokeWidth="1.6"
					strokeLinejoin="round"
					aria-hidden="true"
				>
					<path d="M20 15a2 2 0 0 1-2 2h-6l-4 4v-4H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2zM8 9h8M8 12h5" />
				</svg>
				<span>{t.launcher}</span>
			</button>

			{open &&
				createPortal(
					// biome-ignore lint/a11y/useKeyWithClickEvents: the backdrop only dismisses the modal; Escape and the Close button are the keyboard path
					<dialog
						ref={dialogRef}
						id="investor-chat-drawer"
						className="chat-drawer"
						aria-labelledby="investor-chat-title"
						onClick={(event) => {
							if (event.target === event.currentTarget) setOpen(false);
						}}
					>
						<header className="chat-drawer-header">
							<div>
								<h2 id="investor-chat-title" className="chat-drawer-title">
									{t.title}
								</h2>
								<p className="chat-drawer-subtitle">{t.subtitle}</p>
							</div>
							<div className="chat-drawer-actions">
								{turns.length > 0 && (
									<button
										type="button"
										className="btn btn-sm"
										disabled={busy}
										onClick={() => {
											setTurns([]);
											setError("");
										}}
									>
										{t.reset}
									</button>
								)}
								<button
									type="button"
									className="btn btn-sm"
									onClick={() => setOpen(false)}
								>
									{t.close}
								</button>
							</div>
						</header>

						<div className="chat-messages">
							{turns.length === 0 && (
								<div className="chat-starters">
									<p className="chat-starters-title">{t.startersTitle}</p>
									{t.starters.map((starter) => (
										<button
											key={starter}
											type="button"
											className="chat-chip"
											onClick={() => void sendMessage(starter)}
										>
											{starter}
										</button>
									))}
								</div>
							)}

							<div role="log" aria-live="polite" aria-relevant="additions">
								{turns.map((turn) => {
									if (turn.role === "user") {
										return (
											<div
												key={turn.id}
												className="chat-bubble chat-bubble--user"
											>
												<p className="chat-answer-text">{turn.content}</p>
											</div>
										);
									}

									const r = turn.response;
									return (
										<article
											key={turn.id}
											className="chat-bubble chat-bubble--assistant"
										>
											<p className="chat-answer-text">{r.answer}</p>

											<div className="chat-meta-row">
												<span className="chat-badge">
													{r.model === "grounded-rules"
														? t.rulesBadge
														: r.model}
												</span>
												{r.context.geographyLabels.length > 0 && (
													<span>{r.context.geographyLabels.join(" · ")}</span>
												)}
											</div>

											{(r.warnings.length > 0 || r.dataGaps.length > 0) && (
												<div className="chat-gaps">
													<strong>{t.gapsHeading}</strong>
													<ul>
														{[...r.warnings, ...r.dataGaps].map((item) => (
															<li key={item}>{item}</li>
														))}
													</ul>
												</div>
											)}

											{r.citations.length > 0 && (
												<details className="chat-citations">
													<summary>
														{t.sourcesSummary} ({r.citations.length})
													</summary>
													<ul>
														{r.citations.map((c) => {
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
																	{c.isDemo ? t.demoTag : ""}
																</li>
															);
														})}
													</ul>
												</details>
											)}

											{r.suggestedFollowUps.length > 0 && (
												<div className="chat-followups">
													<small>{t.followUpsLabel}</small>
													{r.suggestedFollowUps.map((followUp) => (
														<button
															key={followUp}
															type="button"
															className="chat-chip"
															disabled={busy}
															onClick={() => void sendMessage(followUp)}
														>
															{followUp}
														</button>
													))}
												</div>
											)}

											{r.suggestInquiry && (
												<div className="chat-inquiry-cta">
													<InquiryDialog
														geographyIds={r.context.geographyIds}
														geographyLabels={r.context.geographyLabels}
														trigger={t.inquiryTrigger}
														triggerClassName="btn btn-cta btn-sm"
													/>
												</div>
											)}
										</article>
									);
								})}
							</div>

							{error && (
								<p role="alert" className="chat-gaps">
									{error}
								</p>
							)}
							<div ref={endRef} />
						</div>

						<form className="chat-composer" onSubmit={handleSubmit}>
							<textarea
								ref={composerRef}
								rows={2}
								maxLength={1000}
								placeholder={t.placeholder}
								value={input}
								onChange={(e) => setInput(e.target.value)}
								onKeyDown={handleTextareaKeyDown}
								aria-label={t.placeholder}
							/>
							<button
								type="submit"
								className="btn btn-primary btn-sm"
								disabled={busy || !input.trim()}
							>
								{busy ? t.sending : t.send}
							</button>
						</form>
					</dialog>,
					document.body,
				)}
		</>
	);
}
