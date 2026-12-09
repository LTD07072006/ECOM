"use client";

import {
	LOCALE_COOKIE,
	UI_LOCALE_NAMES,
	UI_LOCALES,
	type UiLocale,
} from "./locale";
import { useI18n } from "./provider";
import { useSetUiLocale } from "./provider";

export function LocaleSwitcher() {
	const { uiLocale, t } = useI18n();
	const setUiLocale = useSetUiLocale();

	function select(next: UiLocale) {
		if (next === uiLocale) return;
		const secure = window.location.protocol === "https:" ? "; Secure" : "";
		// biome-ignore lint/suspicious/noDocumentCookie: non-sensitive UI locale cookie read by Next.js server rendering
		document.cookie = `${LOCALE_COOKIE}=${next}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
		document.documentElement.lang = next;
		setUiLocale(next);
	}

	return (
		<label className="locale-switcher">
			<span className="sr-only">{t("common.language")}</span>
			<select
				value={uiLocale}
				onChange={(e) => select(e.target.value as UiLocale)}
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
