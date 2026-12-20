"use client";

import {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useState,
	type ReactNode,
} from "react";
import {
	formatDate,
	formatNumber,
	formatPercent,
	registerDictionary,
	translate,
	translateCode,
	type Dictionary,
	type MessageKey,
	type MessageParams,
} from "./index";
import {
	contentLocale,
	DEFAULT_PUBLIC_LOCALE,
	defaultLocaleForPath,
	LOCALE_COOKIE,
	type Locale,
	type UiLocale,
} from "./locale";

type LocaleContextValue = {
	locale: UiLocale;
	setLocale: (locale: UiLocale) => void;
};

const LocaleContext = createContext<LocaleContextValue>({
	locale: "en",
	setLocale: () => undefined,
});

export function LocaleProvider({
	locale,
	messages,
	children,
}: {
	locale: UiLocale;
	/** The server's dictionary for a locale the client loads on demand. */
	messages?: Dictionary;
	children: ReactNode;
}) {
	// Registered during render so hydration reads the server's language, not the
	// English fallback, before any child renders.
	if (messages) registerDictionary(locale, messages);
	const [currentLocale, setCurrentLocale] = useState(locale);

	useEffect(() => {
		setCurrentLocale(locale);
	}, [locale]);

	useEffect(() => {
		if (typeof document === "undefined") return;
		const hasCookie = new RegExp(`(?:^|;\\s*)${LOCALE_COOKIE}=`).test(
			document.cookie,
		);
		if (hasCookie) return;
		if (
			defaultLocaleForPath(window.location.pathname) === DEFAULT_PUBLIC_LOCALE
		)
			return;
		const secure = window.location.protocol === "https:" ? "; Secure" : "";
		// biome-ignore lint/suspicious/noDocumentCookie: non-sensitive UI locale cookie read by Next.js server rendering
		document.cookie = `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
	}, [locale]);

	return (
		<LocaleContext.Provider
			value={{ locale: currentLocale, setLocale: setCurrentLocale }}
		>
			{children}
		</LocaleContext.Provider>
	);
}

/** Content locale (vi/en) for local copy objects and vi/en data records. */
export function useLocale(): Locale {
	return contentLocale(useContext(LocaleContext).locale);
}

/** Full interface locale, including ja/ko/zh. */
export function useUiLocale(): UiLocale {
	return useContext(LocaleContext).locale;
}

export function useSetUiLocale() {
	return useContext(LocaleContext).setLocale;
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
