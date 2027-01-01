import { expect, test } from "bun:test";

import {
	decodeTile,
	importPois,
	parsePermission,
} from "../../scripts/hue-import-pois";

const rights = {
	authorized: true,
	provenance: "licensed batch 1",
	attribution: "© WeMap",
};
const point = (name: string, kind = "cafe", lon = 107.59, lat = 16.46) => ({
	type: "Feature",
	geometry: { type: "Point", coordinates: [lon, lat] },
	properties: { name, kind },
});

test("permission, provenance and credit are all mandatory", () => {
	for (const args of [
		["file"],
		["--authorized", "", "credit", "file"],
		["--authorized", "batch", " ", "file"],
	])
		expect(() => parsePermission(args)).toThrow();
});

test("matches shipped and incoming POIs only with similar kind, folded name and close location", () => {
	const result = importPois(
		[
			point("Cafe Tattoo", "coffee_shop", 107.2256917, 16.2822467),
			point("Đồi Mới"),
			point(" DOI  MOI ", "coffee_shop", 107.59003),
			point("Đồi Mới", "bank"),
			point("Different"),
			point("Đồi Mới", "cafe", 107.591),
			point(" "),
			point("Bad", "bank", NaN),
			point("Outside", "bank", 107.1, 15.91),
		],
		rights,
	);
	expect(result.features.map((f) => f.properties.name)).toEqual([
		"Đồi Mới",
		"Đồi Mới",
		"Different",
		"Đồi Mới",
	]);
	expect(result.features[0]?.properties).toMatchObject({
		ward: expect.any(String),
		verification: "unverified",
		source: "WeMap",
		attribution: rights.attribution,
		provenance: rights.provenance,
	});
});

test("z14 XYZ tile decodes named POI layer only", () => {
	// Synthetic vt-pbf tile: identical point (2214,1496) in poi and other.
	const bytes = Buffer.from(
		"GkB4AQoDcG9pKIAgEhEIKhIEAAABARgBIgUJzCKwFxoEbmFtZRoIc3ViY2xhc3MiCQoHRXhhbXBsZSIGCgRjYWZlGkJ4AQoFb3RoZXIogCASEQgqEgQAAAEBGAEiBQnMIrAXGgRuYW1lGghzdWJjbGFzcyIJCgdFeGFtcGxlIgYKBGNhZmU=",
		"base64",
	);
	expect(() => decodeTile("13/13088/7432.pbf", bytes)).toThrow();
	const rows = decodeTile("14/13088/7432.pbf", bytes);
	expect(rows).toHaveLength(1);
	expect(importPois(rows, rights).features[0]?.properties).toMatchObject({
		name: "Example",
		kind: "cafe",
	});
});
