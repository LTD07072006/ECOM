import { en, type MessageKey } from "./en";

/**
 * Structural checks for a locale dictionary. Text review is a human job;
 * these catch the mistakes that break rendering: unknown keys, empty values
 * and placeholders that no longer match the English template.
 */
export function placeholders(value: string): string[] {
	return [...value.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
}

export function checkDictionary(
	locale: string,
	dictionary: Record<string, string>,
): string[] {
	const problems: string[] = [];
	for (const [key, value] of Object.entries(dictionary)) {
		if (!Object.hasOwn(en, key)) {
			problems.push(`${locale} ${key}: key is not in the English dictionary`);
			continue;
		}
		if (!value.trim()) {
			problems.push(`${locale} ${key}: empty value`);
			continue;
		}
		const expected = placeholders(en[key as MessageKey]);
		const actual = placeholders(value);
		if (actual.join() !== expected.join()) {
			problems.push(
				`${locale} ${key}: placeholders ${actual.join(" ")} do not match ${expected.join(" ")}`,
			);
		}
	}
	return problems;
}

export type Coverage = {
	locale: string;
	keys: number;
	/** English keys this locale does not translate yet; they fall back to English. */
	missing: string[];
	/** Values still identical to English, which usually means untranslated. */
	untranslated: string[];
};

export function coverage(
	locale: string,
	dictionary: Record<string, string>,
): Coverage {
	const keys = Object.keys(dictionary);
	return {
		locale,
		keys: keys.length,
		missing: Object.keys(en).filter((key) => !Object.hasOwn(dictionary, key)),
		untranslated: keys.filter(
			(key) => dictionary[key] === en[key as MessageKey],
		),
	};
}

/**
 * Chinese written with spaces between characters is a sign of a word-by-word
 * machine translation, e.g. "選取 a 省 在 該 地圖". Normal spacing between a
 * Han character and a number or Latin word is fine.
 */
export function spacedHanKeys(dictionary: Record<string, string>): string[] {
	return Object.keys(dictionary).filter((key) =>
		/[\u3400-\u9FFF] +[\u3400-\u9FFF]/.test(dictionary[key]),
	);
}
