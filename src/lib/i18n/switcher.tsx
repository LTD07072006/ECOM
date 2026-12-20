"use client";

import { useRouter } from "next/navigation";
import { useRef } from "react";
import { loadDictionary, translate } from "./index";
import {
	LOCALE_COOKIE,
	UI_LOCALE_NAMES,
	UI_LOCALES,
	type UiLocale,
} from "./locale";
import { useI18n, useSetUiLocale } from "./provider";

export function LocaleSwitcher({
	variant = "select",
}: {
	variant?: "select" | "menu";
} = {}) {
	const { uiLocale, t } = useI18n();
	const setUiLocale = useSetUiLocale();
	const router = useRouter();
	const selection = useRef(0);
	const detailsRef = useRef<HTMLDetailsElement>(null);

	async function select(next: UiLocale) {
		const request = ++selection.current;
		const secure = window.location.protocol === "https:" ? "; Secure" : "";
		// biome-ignore lint/suspicious/noDocumentCookie: non-sensitive UI locale cookie read by Next.js server rendering
		document.cookie = `${LOCALE_COOKIE}=${next}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
		// vi/en are already in the shell; the rest arrive as their own chunk, so
		// the header never flashes English while the catalogue loads.
		try {
			await loadDictionary(next);
		} catch {
			// No chunk: let the server render the chosen language instead.
			if (request === selection.current) window.location.reload();
			return;
		}
		if (request !== selection.current) return;
		document.documentElement.lang = next;
		document.title = translate(next, "meta.appTitle");
		setUiLocale(next);
		if (detailsRef.current) detailsRef.current.open = false;
		// Server-rendered headings and previously visited routes use the cookie.
		router.refresh();
	}

	if (variant === "menu")
		return (
			<details
				className="locale-switcher locale-switcher--menu"
				ref={detailsRef}
			>
				<summary
					className="locale-switcher-summary"
					aria-label={t("common.language")}
					title={UI_LOCALE_NAMES[uiLocale]}
				>
					{uiLocale === "vi" ? "VI" : uiLocale === "en" ? "EN" : uiLocale}
				</summary>
				<div
					className="locale-switcher-menu"
					role="group"
					aria-label={t("common.language")}
				>
					{UI_LOCALES.map((item) => (
						<button
							key={item}
							type="button"
							lang={item}
							aria-pressed={uiLocale === item}
							onClick={() => void select(item)}
						>
							{UI_LOCALE_NAMES[item]}
						</button>
					))}
				</div>
			</details>
		);

	return (
		<label className="locale-switcher">
			<span className="sr-only">{t("common.language")}</span>
			<select
				value={uiLocale}
				onChange={(e) => void select(e.target.value as UiLocale)}
			>
				{UI_LOCALES.map((item) => (
					<option key={item} value={item} lang={item}>
						{UI_LOCALE_NAMES[item]}
					</option>
				))}
			</select>
		</label>
	);
}
