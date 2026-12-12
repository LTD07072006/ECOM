import { expect, test } from "bun:test";
import {
	attributionLinks,
	boundaryProvenance,
	creditsLink,
	creditsStrings,
	osmCopyrightUrl,
} from "../../src/features/map/map-attribution";

test("WeMap mark appears only while the WeMap basemap is active", () => {
	const wemap = attributionLinks("wemap");
	expect(wemap.map(({ label }) => label)).toEqual([
		"Powered by WeMap",
		"© OpenStreetMap",
	]);
	expect(wemap[0]?.href).toBe("https://wemap.vn");
	// The OSM credit still links to the licence page, as ODbL requires.
	expect(wemap[1]?.href).toBe(osmCopyrightUrl);
	for (const provider of ["openfreemap", "openstreetmap", null] as const) {
		expect(
			attributionLinks(provider).some(({ label }) => label.includes("WeMap")),
		).toBe(false);
	}
});

test("fallback providers show their own required attribution", () => {
	expect(attributionLinks("openfreemap").map(({ label }) => label)).toEqual([
		"OpenFreeMap",
		"© OpenMapTiles",
		"Data from OpenStreetMap",
	]);
	expect(attributionLinks("openstreetmap").map(({ label }) => label)).toEqual([
		"© OpenStreetMap contributors",
	]);
	expect(attributionLinks(null)).toEqual([]);
});

test("the credit ends at a localized credits page and keeps its locale", () => {
	expect(creditsLink("vi")).toEqual({ label: "Ghi nguồn", href: "/credits" });
	expect(creditsLink("en")).toEqual({ label: "Credits", href: "/credits" });
	for (const locale of ["en", "vi", "ja", "ko", "zh-Hans", "zh-Hant"] as const)
		expect(creditsLink(locale).label.length).toBeGreaterThan(0);
	expect(creditsStrings("vi").title).not.toBe(creditsStrings("en").title);
	// Draft locales read English rather than a half-translated page.
	expect(creditsStrings("ja")).toBe(creditsStrings("en"));
});

test("credits page states the published boundary provenance", () => {
	const provenance = boundaryProvenance();
	expect(provenance.publisher).toContain("OCHA HDX");
	expect(provenance.title).toContain("COD-AB");
	expect(provenance.version).toBe("COD-AB v02");
	expect(provenance.license).toBe("CC BY 3.0 IGO");
	expect(provenance.licenseUrl).toBe(
		"https://creativecommons.org/licenses/by/3.0/igo/",
	);
	expect(provenance.sourceUrl).toContain("data.humdata.org");
	// Every shown field comes from the release manifest, not from a copy.
	expect(provenance.citation).toContain("Cục Thống kê");
	expect(provenance.dataAsOf).toBe("2025-07-01");
});
