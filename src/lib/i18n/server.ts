import { headers } from "next/headers";
import "./server-catalogue";
import {
	createTranslator,
	formatDate,
	formatNumber,
	formatPercent,
} from "./index";
import {
	contentLocale,
	LOCALE_HEADER,
	type Locale,
	parseUiLocale,
	type UiLocale,
} from "./locale";

export async function getUiLocale(): Promise<UiLocale> {
	const requestHeaders = await headers();
	return parseUiLocale(requestHeaders.get(LOCALE_HEADER));
}

/** Content locale (vi/en) for data records. */
export async function getLocale(): Promise<Locale> {
	return contentLocale(await getUiLocale());
}

export async function getI18n() {
	const uiLocale = await getUiLocale();
	const locale = contentLocale(uiLocale);
	return {
		locale,
		uiLocale,
		t: createTranslator(uiLocale),
		formatNumber: (value: number, options?: Intl.NumberFormatOptions) =>
			formatNumber(uiLocale, value, options),
		formatDate: (
			value: string | number | Date,
			options?: { timeZone?: string; includeTime?: boolean },
		) => formatDate(uiLocale, value, options),
		formatPercent: (value: number) => formatPercent(uiLocale, value),
	};
}
