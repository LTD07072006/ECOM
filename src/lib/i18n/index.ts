import { en, type MessageKey } from "./en";
import { intlLocale, type UiLocale } from "./locale";
import { vi } from "./vi";

export type { MessageKey };
export { en, vi };

/** A locale's translated subset; missing keys fall back to English. */
export type Dictionary = Partial<Record<MessageKey, string>>;

/** Locales whose dictionary ships with the shell, so switching stays instant. */
export const EAGER_LOCALES = ["vi", "en"] as const;

const eager: Partial<Record<UiLocale, Dictionary>> = { en, vi };
const registered = new Map<UiLocale, Dictionary>();

type LazyLocale = Exclude<UiLocale, (typeof EAGER_LOCALES)[number]>;

// ja/ko/zh are partial drafts and only a minority of visitors read them, so
// they load as their own chunks instead of riding along with every page.
const lazyLoaders: Record<LazyLocale, () => Promise<Dictionary>> = {
	ja: async () => (await import("./ja")).ja,
	ko: async () => (await import("./ko")).ko,
	"zh-Hans": async () => (await import("./zh-hans")).zhHans,
	"zh-Hant": async () => (await import("./zh-hant")).zhHant,
};

export function isDictionaryEager(locale: UiLocale): boolean {
	return !Object.hasOwn(lazyLoaders, locale);
}

export function registerDictionary(locale: UiLocale, dictionary: Dictionary) {
	registered.set(locale, dictionary);
}

/** Fetches an on-demand dictionary and registers it for this runtime. */
export async function loadDictionary(locale: UiLocale): Promise<void> {
	if (isDictionaryEager(locale)) return;
	registerDictionary(locale, await lazyLoaders[locale as LazyLocale]());
}

/**
 * The dictionary the server inlines for a locale the client loads on demand,
 * so hydration renders the server's language instead of English.
 */
export function onDemandDictionary(locale: UiLocale): Dictionary | undefined {
	return isDictionaryEager(locale) ? undefined : registered.get(locale);
}

function dictionaryFor(locale: UiLocale): Dictionary {
	return registered.get(locale) ?? eager[locale] ?? en;
}

export type MessageParams = Record<string, string | number>;

export function translate(
	locale: UiLocale,
	key: MessageKey,
	params?: MessageParams,
): string {
	const template = dictionaryFor(locale)[key] ?? en[key];
	if (!params) return template;
	return template.replace(/\{(\w+)\}/g, (match, name: string) =>
		Object.hasOwn(params, name) ? String(params[name]) : match,
	);
}

export function hasMessage(locale: UiLocale, key: string): key is MessageKey {
	return Object.hasOwn(dictionaryFor(locale), key) || Object.hasOwn(en, key);
}

export function translateCode(
	locale: UiLocale,
	code: string | null | undefined,
	fallback: string | null | undefined,
): string | null {
	if (code && hasMessage(locale, code)) return translate(locale, code);
	return fallback ?? null;
}

export type Translator = (key: MessageKey, params?: MessageParams) => string;

export function createTranslator(locale: UiLocale): Translator {
	return (key, params) => translate(locale, key, params);
}

export function formatNumber(
	locale: UiLocale,
	value: number,
	options?: Intl.NumberFormatOptions,
): string {
	return new Intl.NumberFormat(intlLocale(locale), {
		maximumFractionDigits: 2,
		...options,
	}).format(value);
}

export function formatPercent(locale: UiLocale, fraction: number): string {
	return new Intl.NumberFormat(intlLocale(locale), {
		style: "percent",
		maximumFractionDigits: 1,
	}).format(fraction);
}

export function formatDate(
	locale: UiLocale,
	value: string | number | Date,
	options: { timeZone?: string; includeTime?: boolean } = {},
): string {
	const formatOptions: Intl.DateTimeFormatOptions = {
		dateStyle: "medium",
		...(options.includeTime && { timeStyle: "short" }),
		...(options.timeZone && { timeZone: options.timeZone }),
	};
	try {
		return new Intl.DateTimeFormat(intlLocale(locale), formatOptions).format(
			new Date(value),
		);
	} catch (cause) {
		if (!(cause instanceof RangeError)) throw cause;
		return new Intl.DateTimeFormat(intlLocale(locale), {
			...formatOptions,
			timeZone: "UTC",
		}).format(new Date(value));
	}
}
