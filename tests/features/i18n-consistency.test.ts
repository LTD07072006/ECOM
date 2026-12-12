import { describe, expect, test } from "bun:test";
import { ja } from "../../src/lib/i18n/ja";
import { ko } from "../../src/lib/i18n/ko";
import { en } from "../../src/lib/i18n/en";
import {
	checkDictionary,
	coverage,
	placeholders,
	spacedHanKeys,
} from "../../src/lib/i18n/consistency";
import { vi } from "../../src/lib/i18n/vi";
import { zhHans } from "../../src/lib/i18n/zh-hans";
import { zhHant } from "../../src/lib/i18n/zh-hant";

const dictionaries = { vi, ja, ko, "zh-Hans": zhHans, "zh-Hant": zhHant };

describe("shipped dictionaries", () => {
	for (const [locale, dictionary] of Object.entries(dictionaries)) {
		test(`${locale} has no structural problems`, () => {
			expect(checkDictionary(locale, dictionary)).toEqual([]);
		});
	}

	test("zh-Hans writes Chinese without spaces between characters", () => {
		expect(spacedHanKeys(zhHans)).toEqual([]);
	});

	test("vi translates every English key", () => {
		const report = coverage("vi", vi);
		expect(report.missing).toEqual([]);
		expect(report.keys).toBe(Object.keys(en).length);
	});
});

describe("checkDictionary", () => {
	test("flags keys that are not in the English dictionary", () => {
		const problems = checkDictionary("xx", { "not.a.key": "value" });
		expect(problems).toHaveLength(1);
		expect(problems[0]).toContain("not.a.key");
	});

	test("flags empty and whitespace-only values", () => {
		const problems = checkDictionary("xx", {
			"map.workspace": "",
			"common.close": "   ",
		});
		expect(problems).toHaveLength(2);
	});

	test("flags a placeholder that English does not have", () => {
		const problems = checkDictionary("xx", {
			"map.coverage": "{ready} of {total} {extra} published.",
		});
		expect(problems).toHaveLength(1);
		expect(problems[0]).toContain("extra");
	});

	test("accepts a translation that reorders placeholders", () => {
		expect(
			checkDictionary("xx", {
				"map.coverage": "在 {total} 個省級邊界中已發布 {ready} 個。",
			}),
		).toEqual([]);
	});
});

describe("coverage", () => {
	test("reports missing and still-English keys separately", () => {
		const report = coverage("xx", {
			"map.workspace": en["map.workspace"],
			"common.close": "Close",
		});
		expect(report.keys).toBe(2);
		expect(report.missing).toContain("search.none");
		expect(report.untranslated).toEqual(["map.workspace", "common.close"]);
	});
});

describe("spacedHanKeys", () => {
	test("flags Chinese written with spaces between characters", () => {
		expect(
			spacedHanKeys({ "map.aria": "互動式 地圖 的 provincial 界線" }),
		).toEqual(["map.aria"]);
	});

	test("keeps normal Chinese and Japanese untouched", () => {
		expect(
			spacedHanKeys({
				"map.aria": "省級邊界的互動式地圖",
				"map.coverage": "已發布 34 / 34 個省級邊界。",
			}),
		).toEqual([]);
	});
});

test("placeholders returns sorted placeholder names", () => {
	expect(placeholders("{total} of {ready}")).toEqual(["ready", "total"]);
	expect(placeholders("no placeholders")).toEqual([]);
});
