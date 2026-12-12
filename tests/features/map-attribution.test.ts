import { expect, test } from "bun:test";
import { boundaryProvenance } from "../../src/features/map/boundary-provenance";
import {
	attributionLinks,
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

test("credits give the active dataset priority over the bundle and keep its licence", () => {
	const bundled = boundaryProvenance();
	const current = boundaryProvenance({
		code: "revision",
		version: "v03",
		owner: "Release owner",
		dataAsOf: "2026-01-01",
		reviewedAt: "2026-02-01",
		reviewDueAt: "2027-02-01",
		freshness: "current",
		publicationStatus: "published",
		source: {
			id: "revised",
			publisher: "Current publisher",
			title: "Revised boundary release",
			url: "https://example.test/credits",
			citation: "New edition",
			license: "CC BY 4.0",
			access: "public",
			status: "active",
			updatedAt: "2026-02-01",
		},
	});
	expect(current.version).not.toBe(bundled.version);
	expect(current.publisher).toBe("Current publisher");
	expect(current.license).toBe("CC BY 4.0");
	expect(current.licenseUrl).toBeNull();
	expect(current.sourceUrl).toBe("https://example.test/credits");
});

test("credits include the bundled boundary provenance", () => {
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
