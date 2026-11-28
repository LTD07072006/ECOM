import { expect, test } from "bun:test";
import { buildSiteVisitUrlFromShortlist } from "../../src/features/shortlist/site-visit-link";

test("builds a site-visit link from shortlist candidates with valid coordinates", () => {
	const url = buildSiteVisitUrlFromShortlist([
		{
			label: "Hà Nội",
			longitude: 105.8342,
			latitude: 21.0278,
		},
		{
			label: "Unavailable",
			longitude: null,
			latitude: 21.1,
		},
		{
			label: "Hải Phòng",
			longitude: 106.6881,
			latitude: 20.8449,
		},
	]);

	expect(url).not.toBeNull();
	if (!url) return;
	expect(url).toContain("/site-visit?");
	expect(new URL(url, "https://example.test").searchParams.get("label")).toBe(
		"Hà Nội",
	);
	expect(
		JSON.parse(
			new URL(url, "https://example.test").searchParams.get("compare") ?? "[]",
		),
	).toEqual([
		["Hà Nội", 105.8342, 21.0278],
		["Hải Phòng", 106.6881, 20.8449],
	]);
});

test("does not create a site-visit link when no shortlist candidate has coordinates", () => {
	expect(
		buildSiteVisitUrlFromShortlist([
			{ label: "Unknown", longitude: null, latitude: null },
		]),
	).toBeNull();
});
