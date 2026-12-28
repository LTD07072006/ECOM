import { describe, expect, test } from "bun:test";
import { studyRoutes } from "../../src/features/hue/studies/study";
import {
	hueNavHref,
	isShortHuePath,
} from "../../src/features/navigation/hue-path";
import {
	isIntentPrefetchRoute,
	shouldIntentPrefetch,
} from "../../src/features/navigation/intent-prefetch";

describe("intent prefetch policy", () => {
	test("keeps family paths while translating navigation links", () => {
		for (const prefix of ["", "/hue"]) {
			const home = prefix || "/";
			expect(hueNavHref(home, "/hue")).toBe(home);
			expect(hueNavHref(home, "/hue/compare")).toBe(`${prefix}/compare`);
		}
		expect(hueNavHref("/credits", "/hue")).toBe("/hue");
		expect(isShortHuePath("/")).toBe(true);
		expect(isShortHuePath("/compare/extra")).toBe(false);
	});

	test("allows shell prefetch for every Huế study tab", () => {
		for (const route of studyRoutes) {
			expect(isIntentPrefetchRoute(`/${route}`)).toBe(true);
			const href = `/hue/${route}`;
			expect(isIntentPrefetchRoute(href)).toBe(true);
			expect(shouldIntentPrefetch(href, undefined)).toBe(true);
		}
	});

	test("skips the heavy map, query variants and retired national routes", () => {
		expect(isIntentPrefetchRoute("/hue")).toBe(false);
		expect(isIntentPrefetchRoute("/hue/atlas?ward=19789")).toBe(false);
		expect(isIntentPrefetchRoute("/huex")).toBe(false);
		expect(isIntentPrefetchRoute("/unknown")).toBe(false);
		for (const retired of [
			"/",
			"/decision",
			"/customer-research",
			"/investor-guide",
			"/site-visit",
		])
			expect(isIntentPrefetchRoute(retired)).toBe(false);
	});

	test("honours data saver and metered connection types", () => {
		expect(shouldIntentPrefetch("/hue/atlas", { saveData: true })).toBe(false);
		expect(
			shouldIntentPrefetch("/hue/atlas", { effectiveType: "slow-2g" }),
		).toBe(false);
		expect(shouldIntentPrefetch("/hue/atlas", { effectiveType: "2g" })).toBe(
			false,
		);
		expect(shouldIntentPrefetch("/hue/atlas", { effectiveType: "3g" })).toBe(
			true,
		);
		expect(shouldIntentPrefetch("/hue/atlas", { effectiveType: "4g" })).toBe(
			true,
		);
		expect(shouldIntentPrefetch("/hue/atlas", null)).toBe(true);
	});
});
