import { describe, expect, test } from "bun:test";
import {
	isIntentPrefetchRoute,
	shouldIntentPrefetch,
} from "../../src/features/navigation/intent-prefetch";

describe("intent prefetch policy", () => {
	test("prefetches the stable public content routes", () => {
		for (const href of ["/decision", "/site-visit", "/investor-guide"]) {
			expect(isIntentPrefetchRoute(href)).toBe(true);
			expect(shouldIntentPrefetch(href, undefined)).toBe(true);
		}
	});

	test("never prefetches the map or the survey-backed research route", () => {
		// "/" carries the WeMap bundle; "/customer-research" renders a dynamic
		// published-survey read that must not be reused after a write.
		expect(isIntentPrefetchRoute("/")).toBe(false);
		expect(isIntentPrefetchRoute("/customer-research")).toBe(false);
		expect(isIntentPrefetchRoute("/customer-research?x=1")).toBe(false);
		expect(isIntentPrefetchRoute("/unknown")).toBe(false);
	});

	test("honours data saver and metered connection types", () => {
		expect(shouldIntentPrefetch("/investor-guide", { saveData: true })).toBe(
			false,
		);
		expect(
			shouldIntentPrefetch("/investor-guide", { effectiveType: "slow-2g" }),
		).toBe(false);
		expect(
			shouldIntentPrefetch("/investor-guide", { effectiveType: "2g" }),
		).toBe(false);
		expect(
			shouldIntentPrefetch("/investor-guide", { effectiveType: "3g" }),
		).toBe(true);
		expect(
			shouldIntentPrefetch("/investor-guide", { effectiveType: "4g" }),
		).toBe(true);
		expect(shouldIntentPrefetch("/investor-guide", null)).toBe(true);
	});
});
