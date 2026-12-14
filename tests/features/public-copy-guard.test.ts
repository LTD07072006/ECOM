import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Inline copy lives next to the components it belongs to, so a shortening pass
// cannot be checked from the dictionary tests. These guards cover the public
// surfaces that ship inline COPY blocks: research, the decision panels, the
// investor guide and the assistant widget.
const INLINE_COPY_FILES = [
	"src/features/customer-research/CustomerResearchStudio.tsx",
	"src/features/ai/InvestorChatWidget.tsx",
	"src/features/guide/InvestorLicensingRoadmap.tsx",
	"src/features/decision/ExecutivePdfReport.tsx",
	"src/features/decision/BtlDemoPresetBar.tsx",
	"src/features/decision/RetailScenario.tsx",
	"src/features/decision/MarketWhitespacePanel.tsx",
	"src/features/decision/MarketOpportunityMatrix.tsx",
	"src/features/decision/ProvinceComparisonCharts.tsx",
	"src/features/decision/SurveyDistributionChart.tsx",
	"src/features/decision/MarketActorsPanel.tsx",
	"src/features/decision/executive-brief.ts",
	"src/features/decision/TcoModelPanel.tsx",
];

// Internal process vocabulary that must not reach a public label: sales phrasing,
// the upstream AI vendor name, spec section numbers and walkthrough control codes.
const BANNED_IN_PUBLIC_COPY: Array<[RegExp, string]> = [
	[/1-Click/, "sales phrasing"],
	[/xKiro/, "internal AI vendor name"],
	[/§\d/, "spec section reference"],
	[/\b(?:Flow )?T0\d\b/, "internal walkthrough code"],
	[/\bM03\/R4\b/, "internal verification code"],
	[
		/Khoảng trống vàng|Blue Ocean|White-space|AI Copilot|Giả thuyết BTL/i,
		"marketing copy",
	],
];

const root = join(import.meta.dir, "../..");

test("public inline copy avoids internal process vocabulary", () => {
	const violations: string[] = [];
	for (const file of INLINE_COPY_FILES) {
		const source = readFileSync(join(root, file), "utf8");
		for (const [pattern, reason] of BANNED_IN_PUBLIC_COPY) {
			const match = source.match(pattern);
			if (match) violations.push(`${file}: ${match[0]} (${reason})`);
		}
	}
	expect(violations).toEqual([]);
});

test("research COPY keeps the same interpolation tokens in both locales", () => {
	const source = readFileSync(
		join(root, "src/features/customer-research/CustomerResearchStudio.tsx"),
		"utf8",
	);
	const block = source.slice(source.indexOf("const COPY = {"));
	const locales = [...block.matchAll(/^\t(vi|en): \{[\s\S]*?^\t\},/gm)].map(
		(match) => match[0],
	);
	expect(locales.length).toBe(2);

	// A dropped interpolation silently renders an empty string in the UI.
	const tokens = (localeBlock: string) =>
		[...localeBlock.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
	expect(tokens(locales[0])).toEqual(tokens(locales[1]));
	expect(tokens(locales[0]).length).toBeGreaterThan(0);
});
