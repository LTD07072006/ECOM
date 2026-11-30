import { describe, expect, test } from "bun:test";
import { en, messages, translate } from "../../src/lib/i18n";

const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();

// ja/ko/zh dictionaries are partial; missing keys fall back to English.
for (const locale of ["ja", "ko", "zh-Hans", "zh-Hant"] as const) {
	describe(`${locale} dictionary`, () => {
		const dict = messages[locale];
		const keys = Object.keys(dict);

		test("only known keys, no empty strings, same placeholders as English", () => {
			for (const key of keys) {
				expect(Object.hasOwn(en, key)).toBe(true);
				const value = dict[key as keyof typeof en] ?? "";
				expect(value.trim().length).toBeGreaterThan(0);
				expect(placeholders(value)).toEqual(
					placeholders(en[key as keyof typeof en]),
				);
			}
		});

		test("falls back to English for untranslated keys", () => {
			const missing = Object.keys(en).filter((k) => !Object.hasOwn(dict, k));
			for (const key of missing) {
				expect(translate(locale, key as keyof typeof en)).toBe(
					en[key as keyof typeof en],
				);
			}
		});
	});
}
