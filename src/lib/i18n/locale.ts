export const LOCALES = ["vi", "en"] as const;

export type Locale = (typeof LOCALES)[number];

/** Interface languages. Content data (Record<Locale, …>) stays vi/en; other UI locales read English content. */
export const UI_LOCALES = [
	"vi",
	"en",
	"ja",
	"ko",
	"zh-Hans",
	"zh-Hant",
] as const;
export type UiLocale = (typeof UI_LOCALES)[number];

export const UI_LOCALE_NAMES: Record<UiLocale, string> = {
	vi: "Tiếng Việt",
	en: "English",
	ja: "日本語",
	ko: "한국어",
	"zh-Hans": "简体中文",
	"zh-Hant": "繁體中文",
};

export function isUiLocale(value: unknown): value is UiLocale {
	return (
		typeof value === "string" &&
		(UI_LOCALES as readonly string[]).includes(value)
	);
}

export function parseUiLocale(
	value: string | null | undefined,
	fallback: UiLocale = "en",
): UiLocale {
	return isUiLocale(value) ? value : fallback;
}

/** Content locale used for vi/en data records. */
export function contentLocale(locale: UiLocale): Locale {
	return locale === "vi" ? "vi" : "en";
}

export const DEFAULT_PUBLIC_LOCALE: Locale = "en";
export const DEFAULT_INTERNAL_LOCALE: Locale = "vi";
export const DEFAULT_LOCALE: Locale = DEFAULT_PUBLIC_LOCALE;

export const LOCALE_COOKIE = "ecom_locale";
export const LOCALE_HEADER = "x-ecom-locale";

export function isLocale(value: unknown): value is Locale {
	return (
		typeof value === "string" && (LOCALES as readonly string[]).includes(value)
	);
}

export function defaultLocaleForPath(pathname: string): Locale {
	return pathname === "/internal" || pathname.startsWith("/internal/")
		? DEFAULT_INTERNAL_LOCALE
		: DEFAULT_PUBLIC_LOCALE;
}

export function parseLocale(
	value: string | null | undefined,
	fallback: Locale = DEFAULT_LOCALE,
): Locale {
	return isLocale(value) ? value : fallback;
}

const INTL: Record<UiLocale, string> = {
	vi: "vi-VN",
	en: "en-US",
	ja: "ja-JP",
	ko: "ko-KR",
	"zh-Hans": "zh-CN",
	"zh-Hant": "zh-TW",
};

export function intlLocale(locale: UiLocale): string {
	return INTL[locale];
}
