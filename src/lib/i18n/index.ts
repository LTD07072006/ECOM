import { en, type MessageKey } from "./en";
import { ja } from "./ja";
import { ko } from "./ko";
import { intlLocale, type UiLocale } from "./locale";
import { vi } from "./vi";
import { zhHans } from "./zh-hans";
import { zhHant } from "./zh-hant";

export type { MessageKey };
export { en, vi };

// ja/ko/zh dictionaries may be partial: missing keys fall back to English.
export const messages: Record<UiLocale, Partial<Record<MessageKey, string>>> = {
	en,
	vi,
	ja,
	ko,
	"zh-Hans": zhHans,
	"zh-Hant": zhHant,
};

export type MessageParams = Record<string, string | number>;

export function translate(
	locale: UiLocale,
	key: MessageKey,
	params?: MessageParams,
): string {
	const template = messages[locale][key] ?? en[key];
	if (!params) return template;
	return template.replace(/\{(\w+)\}/g, (match, name: string) =>
		Object.hasOwn(params, name) ? String(params[name]) : match,
	);
}

export function hasMessage(locale: UiLocale, key: string): key is MessageKey {
	return Object.hasOwn(messages[locale], key) || Object.hasOwn(en, key);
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
