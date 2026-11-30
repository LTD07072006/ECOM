import { describe, expect, test } from "bun:test";
import { en, messages } from "../../src/lib/i18n";

const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();

// ja/ko/zh dictionaries: complete coverage once translated; fallback to English otherwise.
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

		test.skipIf(keys.length === 0)("covers every English key", () => {
			const missing = Object.keys(en).filter((k) => !Object.hasOwn(dict, k));
			expect(missing).toEqual([]);
		});
	});
}
