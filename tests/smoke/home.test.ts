import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { isIntentPrefetchRoute } from "../../src/features/navigation/intent-prefetch";
import { en } from "../../src/lib/i18n/en";
import { vi } from "../../src/lib/i18n/vi";

const hueTabs = [
	"/hue/atlas",
	"/hue",
	"/hue/customers",
	"/hue/compare",
	"/hue/fieldwork",
	"/hue/heritage",
] as const;

test("the public home is the Huế map, with no national screen behind it", () => {
	expect(readFileSync("src/app/page.tsx", "utf8")).toContain("./hue/page");
	expect(readFileSync("src/app/loading.tsx", "utf8")).toContain(
		"./hue/loading",
	);

	const page = readFileSync("src/app/hue/page.tsx", "utf8");
	expect(page).toContain("HueWorkspace");
	// The workspace owns the shell's main landmark and the skip link target.
	expect(readFileSync("src/features/hue/HueWorkspace.tsx", "utf8")).toContain(
		'id="main-content"',
	);
	// The brand is still localized copy in both dictionaries, not a hard-coded string.
	for (const messages of [vi, en]) {
		expect(messages["home.title"]).toContain("Huế");
		expect(messages["meta.appTitle"]).toBe(messages["home.title"]);
		expect(messages["meta.appDescription"]).toContain("Huế");
	}
});

test("the header offers exactly the six Huế tabs", () => {
	const header = readFileSync("src/components/SiteHeader.tsx", "utf8");
	for (const href of hueTabs) expect(header).toContain(`"${href}"`);
	expect(header.match(/\[\s*"\//g)?.length ?? 0).toBe(hueTabs.length);
	for (const retired of [
		"/customer-research",
		"/decision",
		"/investor-guide",
		"/site-visit",
		"Nationwide",
		"Toàn quốc",
	])
		expect({ retired, found: header.includes(retired) }).toEqual({
			retired,
			found: false,
		});
});

test("national screens are retired while credits, privacy and inquiry status stay", () => {
	for (const route of [
		"customer-research",
		"decision",
		"investor-guide",
		"site-visit",
	])
		expect(existsSync(`src/app/${route}`)).toBe(false);

	for (const page of [
		"src/app/credits/page.tsx",
		"src/app/privacy/inquiries/page.tsx",
		"src/app/inquiries/status/page.tsx",
		"src/app/not-found.tsx",
		"src/app/error.tsx",
	])
		expect(existsSync(page)).toBe(true);

	// Support is the shell's inquiry dialog; inquiry status keeps its own route.
	const header = readFileSync("src/components/SiteHeader.tsx", "utf8");
	expect(header).toContain("InquiryDialog");
	expect(header).not.toContain("InvestorChatWidget");
	expect(header).toContain("hue:open-ai");
	const layout = readFileSync("src/app/layout.tsx", "utf8");
	expect(layout).toContain("<SiteFooter />");
	expect(layout).not.toContain("styles/chat.css");
	const footer = readFileSync("src/components/SiteFooter.tsx", "utf8");
	for (const href of [
		...hueTabs,
		"/credits",
		"/inquiries/status",
		"/privacy/inquiries",
	]) {
		expect(footer).toContain(`"${href}"`);
	}
	const credits = readFileSync("src/app/credits/page.tsx", "utf8");
	expect(credits).toContain("hueMapCredits");
	expect(credits).not.toContain("loadProvinceBoundaryDataset");
	expect(header).toContain('t("nav.requestSupport")');
});

test("the brand opens the Huế map and the read pages return to it", () => {
	const header = readFileSync("src/components/SiteHeader.tsx", "utf8");
	expect(header).toContain("href={home}");
	expect(header).toContain("router.prefetch(home)");
	expect(header).toContain('href="#main-content"');

	for (const page of [
		"src/app/credits/page.tsx",
		"src/app/inquiries/status/page.tsx",
		"src/app/privacy/inquiries/page.tsx",
		"src/app/not-found.tsx",
		"src/app/error.tsx",
	]) {
		const body = readFileSync(page, "utf8");
		expect({ page, back: body.includes('href="/hue"') }).toEqual({
			page,
			back: true,
		});
		expect({ page, root: body.includes('href="/"') }).toEqual({
			page,
			root: false,
		});
	}
});

test("the intent prefetch policy warms the study tabs, never the heavy map", () => {
	expect(isIntentPrefetchRoute("/hue/customers")).toBe(true);
	expect(isIntentPrefetchRoute("/hue/compare")).toBe(true);
	expect(isIntentPrefetchRoute("/hue")).toBe(false);
	for (const retired of [
		"/customer-research",
		"/decision",
		"/site-visit",
		"/investor-guide",
	])
		expect({ retired, warm: isIntentPrefetchRoute(retired) }).toEqual({
			retired,
			warm: false,
		});
});

test("study CTAs point at Huế tabs, not at retired national screens", () => {
	const widget = readFileSync("src/features/hue/studies/study-ai.ts", "utf8");
	expect(widget).toContain('href: "/hue/customers"');

	for (const file of ["Customers.tsx", "Fieldwork.tsx", "Heritage.tsx"]) {
		const body = readFileSync(`src/features/hue/studies/${file}`, "utf8");
		for (const dead of ["/customer-research", "/site-visit", "/decision"])
			expect({ file, dead, found: body.includes(dead) }).toEqual({
				file,
				dead,
				found: false,
			});
	}
});
