"use client";

import {
	LOCALE_COOKIE,
	UI_LOCALE_NAMES,
	UI_LOCALES,
	type UiLocale,
} from "./locale";
import { useI18n } from "./provider";
import { useSetUiLocale } from "./provider";
import { loadDictionary } from "./index";

export function LocaleSwitcher() {
	const { uiLocale, t } = useI18n();
	const setUiLocale = useSetUiLocale();

	async function select(next: UiLocale) {
		if (next === uiLocale) return;
		const secure = window.location.protocol === "https:" ? "; Secure" : "";
		// biome-ignore lint/suspicious/noDocumentCookie: non-sensitive UI locale cookie read by Next.js server rendering
		document.cookie = `${LOCALE_COOKIE}=${next}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
		// vi/en are already in the shell; the rest arrive as their own chunk, so
		// the header never flashes English while the catalogue loads.
		try {
			await loadDictionary(next);
		} catch {
			// No chunk: let the server render the chosen language instead.
			window.location.reload();
			return;
		}
		document.documentElement.lang = next;
		setUiLocale(next);
	}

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
