"use client";

import { createContext, useCallback, useContext, type ReactNode } from "react";
import {
	formatDate,
	formatNumber,
	formatPercent,
	translate,
	translateCode,
	type MessageKey,
	type MessageParams,
} from "./index";
import { contentLocale, type Locale, type UiLocale } from "./locale";

const LocaleContext = createContext<UiLocale>("en");

export function LocaleProvider({
	locale,
	children,
}: {
	locale: UiLocale;
	children: ReactNode;
}) {
	return (
		<LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>
	);
}

/** Content locale (vi/en) for local copy objects and vi/en data records. */
export function useLocale(): Locale {
	return contentLocale(useContext(LocaleContext));
}

/** Full interface locale, including ja/ko/zh. */
export function useUiLocale(): UiLocale {
	return useContext(LocaleContext);
}

export function useI18n() {
	const uiLocale = useUiLocale();
	const locale = contentLocale(uiLocale);
	const t = useCallback(
		(key: MessageKey, params?: MessageParams) =>
			translate(uiLocale, key, params),
		[uiLocale],
	);
	return {
		locale,
		uiLocale,
		t,
		tc: (
			code: string | null | undefined,
			fallback: string | null | undefined,
		) => translateCode(uiLocale, code, fallback),
		formatNumber: (value: number, options?: Intl.NumberFormatOptions) =>
			formatNumber(uiLocale, value, options),
		formatPercent: (value: number) => formatPercent(uiLocale, value),
		formatDate: (
			value: string | number | Date,
			options?: { timeZone?: string; includeTime?: boolean },
		) => formatDate(uiLocale, value, options),
	};
}
