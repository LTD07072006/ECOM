import { expect, test } from "bun:test";
import { demoCatalog } from "../../src/db/seed-data";
import { buildExecutiveBriefMarkdown } from "../../src/features/decision/executive-brief";
import { criteria } from "../../src/features/decision/model";
import { getProfile } from "../../src/features/geography/domain";

test("executive brief headings are translated for Japanese, Korean, and Chinese locales", () => {
	const profiles = demoCatalog.geographies
		.slice(1, 3)
		.map((geo) => getProfile(demoCatalog, geo.id))
		.filter((item): item is NonNullable<typeof item> => item !== null);
	const base = {
		locale: "en" as const,
		sector: "retail" as const,
		sectorLabel: "Retail",
		criteria,
		weights: [60, 40],
		profiles,
		evidence: { status: "unavailable" as const },
		officialResult: { ok: false as const, reasons: [] },
		generatedAt: new Date("2026-11-23T00:00:00.000Z"),
	};
	const english = buildExecutiveBriefMarkdown(base);
	const numbers = (brief: string) => brief.match(/\d+(?:\.\d+)?/g) ?? [];

	for (const [locale, headings] of [
		[
			"ja",
			[
				"## 1. 投資家の前提条件とターゲットセグメント",
				"## 2. 公開済み省別指標の比較",
				"## 3. 多基準評価と顧客ニーズの証拠",
			],
		],
		[
			"ko",
			[
				"## 1. 투자자 전제 및 목표 세그먼트",
				"## 2. 공개된 성과 지표 비교",
				"## 3. 다기준 평가 및 고객 증거",
			],
		],
		[
			"zh-Hans",
			[
				"## 1. 投资者假设与目标细分市场",
				"## 2. 已发布省级指标比较",
				"## 3. 多指标评估与客户需求证据",
			],
		],
		[
			"zh-Hant",
			[
				"## 1. 投資者假設與目標細分市場",
				"## 2. 已發布省級指標比較",
				"## 3. 多指標評估與客戶需求證據",
			],
		],
	] as const) {
		const brief = buildExecutiveBriefMarkdown({ ...base, uiLocale: locale });
		for (const heading of headings) expect(brief).toContain(heading);
		expect(brief).not.toContain("EXECUTIVE LOCATION BRIEF");
		expect(numbers(brief)).toEqual(numbers(english));
	}
});
