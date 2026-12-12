import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
	en,
	isDictionaryEager,
	loadDictionary,
	onDemandDictionary,
	registerDictionary,
	translate,
} from "../../src/lib/i18n";
import { ja } from "../../src/lib/i18n/ja";
import { UI_LOCALES } from "../../src/lib/i18n/locale";

/**
 * The shell ships the two dictionaries that must switch without a round trip.
 * Everything else is fetched when it is needed, so the first load never pays
 * for six catalogues.
 */
describe("shell dictionary catalogue", () => {
	test("only vi and en ship with the shell", () => {
		expect(UI_LOCALES.filter(isDictionaryEager)).toEqual(["vi", "en"]);
		for (const locale of ["ja", "ko", "zh-Hans", "zh-Hant"] as const) {
			expect(isDictionaryEager(locale)).toBe(false);
		}
	});

	test("an on-demand locale falls back to English until its catalogue loads", async () => {
		registerDictionary("ja", {});
		expect(translate("ja", "site.specs")).toBe(en["site.specs"]);

		await loadDictionary("ja");
		const japanese = ja["site.specs"] ?? "";
		expect(japanese.length).toBeGreaterThan(0);
		expect(translate("ja", "site.specs")).toBe(japanese);
		expect(japanese).not.toBe(en["site.specs"]);
	});

	test("the shell never receives the dictionaries the client fetches", () => {
		expect(onDemandDictionary("en")).toBeUndefined();
		expect(onDemandDictionary("vi")).toBeUndefined();
	});

	test("shell catalogue does not statically import on-demand dictionaries", () => {
		const source = readFileSync("src/lib/i18n/index.ts", "utf8");
		for (const lazy of ["ja", "ko", "zh-hans", "zh-hant"]) {
			const staticImport = new RegExp(
				`^\\s*import[^\\n]*from\\s+["']\\./${lazy}["']`,
				"m",
			);
			expect(source, `${lazy} must stay a dynamic import`).not.toMatch(
				staticImport,
			);
		}
	});
});
