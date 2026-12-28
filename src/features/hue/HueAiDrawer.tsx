"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Locale } from "../../lib/i18n/locale";
import type {
	HueAiWardScopeMode,
	ResolvedHueAiWardScope,
} from "./hue-ai-scope";
import type { Data } from "./model";
import { StudyAI, trackAiViewport } from "./studies/StudyAI";
import type { StudyScope } from "./studies/study";
import "./studies/study-ai.css";

export type HueAiDrawerProps = {
	locale: Locale;
	data: Data;
	scope: StudyScope;
	onlineBasemap?: boolean;
	wardScopeMeta?: ResolvedHueAiWardScope;
	onWardScopeModeChange?: (mode: HueAiWardScopeMode) => void;
	/** The map is scrolled past; the header trigger stays, this button steps aside. */
	launcherHidden?: boolean;
};

const drawerCopy: Record<
	Locale,
	{
		launcher: string;
		openAria: string;
		drawerAria: string;
		subtitle: string;
		closeAria: string;
	}
> = {
	vi: {
		launcher: "Trợ lý AI",
		openAria: "Mở Trợ lý AI",
		drawerAria: "Trợ lý AI bản đồ Huế",
		subtitle: "Bản đồ Huế",
		closeAria: "Đóng Trợ lý AI",
	},
	en: {
		launcher: "AI Assistant",
		openAria: "Open AI Assistant",
		drawerAria: "Huế map AI assistant",
		subtitle: "Huế map",
		closeAria: "Close AI Assistant",
	},
};

export function HueAiDrawer({
	locale,
	data,
	scope,
	onlineBasemap = false,
	wardScopeMeta,
	onWardScopeModeChange,
	launcherHidden = false,
}: HueAiDrawerProps) {
	const resolvedLocale: Locale = locale === "en" ? "en" : "vi";
	const text = drawerCopy[resolvedLocale];
	const [open, setOpen] = useState(false);
	const [hasOpened, setHasOpened] = useState(false);
	const launcherRef = useRef<HTMLButtonElement | null>(null);
	const drawerRef = useRef<HTMLElement | null>(null);
	const focusInputRef = useRef(false);
	const [full, setFull] = useState<Element | null>(null);
	useEffect(() => {
		const refresh = () => setFull(document.fullscreenElement);
		document.addEventListener("fullscreenchange", refresh);
		return () => document.removeEventListener("fullscreenchange", refresh);
	}, []);
	useEffect(() => {
		if (open)
			return trackAiViewport(
				(full ?? document.body).querySelector<HTMLElement>("#hue-ai-drawer"),
			);
	}, [open, full]);
	const restoreFocus = useCallback(() => {
		requestAnimationFrame(() => {
			const trigger = launcherRef.current?.getClientRects().length
				? launcherRef.current
				: document.querySelector<HTMLElement>(".site-ai-trigger");
			trigger?.focus();
		});
	}, []);

	useEffect(() => {
		const onOpenAi = (event: Event) => {
			event.preventDefault();
			focusInputRef.current = true;
			setHasOpened(true);
			setOpen(true);
			requestAnimationFrame(() => {
				const input =
					drawerRef.current?.querySelector<HTMLInputElement>(
						"#study-ai-question",
					);
				if (input) {
					focusInputRef.current = false;
					input.focus({ preventScroll: true });
				}
			});
		};
		window.addEventListener("hue:open-ai", onOpenAi);
		return () => window.removeEventListener("hue:open-ai", onOpenAi);
	}, []);

	useEffect(() => {
		if (!open) return;
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key !== "Escape") return;
			event.preventDefault();
			setOpen(false);
			restoreFocus();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [open, restoreFocus]);

	useEffect(() => {
		if (!open || !hasOpened || !focusInputRef.current) return;
		focusInputRef.current = false;
		const input =
			drawerRef.current?.querySelector<HTMLInputElement>("#study-ai-question");
		input?.focus({ preventScroll: true });
	}, [open, hasOpened]);

	function openDrawer() {
		focusInputRef.current = true;
		setHasOpened(true);
		setOpen(true);
	}

	function closeDrawer() {
		setOpen(false);
		restoreFocus();
	}

	const controls = (
		<>
			<button
				ref={launcherRef}
				type="button"
				className="hue-ai-launcher"
				data-testid="hue-ai-launcher"
				aria-label={text.openAria}
				aria-expanded={open}
				aria-controls="hue-ai-drawer"
				hidden={open || launcherHidden}
				onClick={openDrawer}
			>
				<svg
					viewBox="0 0 20 20"
					width="18"
					height="18"
					fill="none"
					stroke="currentColor"
					strokeWidth="1.75"
					strokeLinecap="round"
					strokeLinejoin="round"
					aria-hidden="true"
					focusable="false"
				>
					<path d="M10 2.5l1.6 4.4L16 8.5l-4.4 1.6L10 14.5l-1.6-4.4L4 8.5l4.4-1.6L10 2.5z" />
					<path d="M15.5 13.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7.7-1.8z" />
				</svg>
				<span>{text.launcher}</span>
			</button>

			{hasOpened ? (
				<aside
					ref={drawerRef}
					id="hue-ai-drawer"
					className="hue-ai-drawer"
					aria-label={text.drawerAria}
					hidden={!open}
				>
					<div className="hue-ai-drawer-header">
						<div className="hue-ai-drawer-heading">
							<h2 className="hue-ai-drawer-title">{text.launcher}</h2>
							<p className="hue-ai-drawer-subtitle">{text.subtitle}</p>
						</div>
						<button
							type="button"
							className="hue-ai-drawer-close"
							aria-label={text.closeAria}
							onClick={closeDrawer}
						>
							<svg
								viewBox="0 0 16 16"
								width="16"
								height="16"
								fill="none"
								stroke="currentColor"
								strokeWidth="1.75"
								strokeLinecap="round"
								strokeLinejoin="round"
								aria-hidden="true"
								focusable="false"
							>
								<path d="M4 4l8 8M12 4l-8 8" />
							</svg>
						</button>
					</div>
					<div className="hue-ai-drawer-body">
						<StudyAI
							page="map"
							locale={resolvedLocale}
							onlineBasemap={onlineBasemap}
							data={data}
							scope={scope}
							wardScopeMeta={wardScopeMeta}
							onWardScopeModeChange={onWardScopeModeChange}
							defaultOpen
							embedded
						/>
					</div>
				</aside>
			) : null}
		</>
	);
	return full || hasOpened
		? createPortal(controls, full ?? document.body)
		: controls;
}
