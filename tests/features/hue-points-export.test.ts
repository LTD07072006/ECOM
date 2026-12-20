import { describe, expect, test } from "bun:test";
import type { Data } from "../../src/features/hue/model";
import {
	pointCoordinatesCsv,
	pointCsvFields,
	pointRows,
} from "../../src/features/hue/points-export";

const square = (code: string, name: string, west: number): GeoJSON.Feature => ({
	type: "Feature",
	geometry: {
		type: "Polygon",
		coordinates: [
			[
				[west, 16.4],
				[west + 0.01, 16.4],
				[west + 0.01, 16.41],
				[west, 16.41],
				[west, 16.4],
			],
		],
	},
	properties: { id: code, code, name, population: 1000, areaKm2: 1 },
});

/** One point; `lon`/`lat` keep every digit the source file publishes. */
const point = (
	id: string,
	name: string,
	lon: number,
	lat: number,
	props: Record<string, unknown> = {},
): GeoJSON.Feature => ({
	type: "Feature",
	geometry: { type: "Point", coordinates: [lon, lat] },
	properties: { id, name, kind: "cafe", ward: "19753", ...props },
});

const collection = (
	features: GeoJSON.Feature[],
): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features });

// Two wards; the point's `ward` is the code, so a name has to be looked up.
const data: Data = {
	wards: collection([
		square("19753", "Phường Phú Xuân", 107.5),
		square("20056", "Xã Phong Điền", 107.6),
	]),
	pois: collection([
		// ~1.1 km west of the centre used below.
		point("node/cafe", "Quán Cà Phê", 107.5752501, 16.4641901),
		// Unnamed, and outside any radius test below.
		point("node/far", "", 107.61, 16.41, { ward: "20056" }),
		// No coordinates: not a place, so it never reaches the table or the file.
		{
			type: "Feature",
			geometry: { type: "LineString", coordinates: [] },
			properties: { id: "way/road", name: "Đường", kind: "cafe", ward: "" },
		},
	]),
	companies: collection([
		point("overture/bank", "Ngân hàng", 107.5759, 16.4649, {
			kind: "bank_or_credit_union",
			address: "12 Lê Lợi, Phú Hội",
			source: "overture",
			sourceDate: "2026-11-18",
			confidence: 0.9994,
			siteType: "overture-establishment",
			sample: true,
		}),
	]),
};

const center = { lon: 107.57525, lat: 16.46419 };

describe("pointRows", () => {
	test("carries every CSV field and keeps the source's own digits", () => {
		const rows = pointRows(data);
		const cafe = rows.find((row) => row.id === "node/cafe");
		expect(cafe).toBeDefined();
		if (!cafe) return;
		expect(cafe.dataset).toBe("pois");
		expect(cafe.category).toBe("cafe");
		expect(cafe.wardCode).toBe("19753");
		expect(cafe.wardName).toBe("Phường Phú Xuân");
		expect(cafe.address).toBe("");
		expect(cafe.source).toBe("osm");
		expect(cafe.sourceDate).toBe("2026-12-03");
		expect(cafe.confidence).toBeNull();
		// 7 decimal places in, 7 out: no rounding, no grouping.
		expect(cafe.lat).toBe(16.4641901);
		expect(cafe.lon).toBe(107.5752501);
		expect(cafe.coordinates).toBe("16.4641901, 107.5752501");
	});

	test("reads the Overture source, date and confidence as published", () => {
		const bank = pointRows(data).find((row) => row.id === "overture/bank");
		expect(bank).toBeDefined();
		if (!bank) return;
		expect(bank.dataset).toBe("companies");
		expect(bank.address).toBe("12 Lê Lợi, Phú Hội");
		expect(bank.source).toBe("overture");
		expect(bank.sourceDate).toBe("2026-11-18");
		expect(bank.confidence).toBe(0.9994);
	});

	test("skips anything without coordinates and sorts by the label it shows", () => {
		const rows = pointRows(data);
		// The unnamed point shows its id, and that is what the order follows.
		expect(rows.map((row) => row.id)).toEqual([
			"overture/bank",
			"node/far",
			"node/cafe",
		]);
		expect(rows.map((row) => row.name || row.id)).toEqual([
			"Ngân hàng",
			"node/far",
			"Quán Cà Phê",
		]);
	});

	test("filters on the dataset axis", () => {
		expect(
			pointRows(data, { dataset: "companies" }).map((row) => row.id),
		).toEqual(["overture/bank"]);
		expect(
			pointRows(data, { dataset: "pois" }).find(
				(row) => row.id === "overture/bank",
			),
		).toBeUndefined();
	});

	test("a radius keeps the points inside it, nearest first, with the distance", () => {
		const rows = pointRows(data, { centers: [center], radiusKm: 0.2 });
		expect(rows.map((row) => row.id)).toEqual(["node/cafe", "overture/bank"]);
		const [cafe, bank] = rows;
		expect(cafe?.distanceKm).not.toBeNull();
		expect(cafe?.distanceKm ?? 1).toBeLessThan(bank?.distanceKm ?? 0);
		// The far point is ~4 km away: outside a 0.2 km scan.
		expect(rows.some((row) => row.id === "node/far")).toBe(false);
	});

	test("overlapping scans count each row once at its nearest distance", () => {
		const rows = pointRows(data, {
			centers: [center, center, { lon: 107.61, lat: 16.41 }],
			radiusKm: 0.2,
		});
		expect(rows.map((r) => r.id)).toEqual([
			"node/far",
			"node/cafe",
			"overture/bank",
		]);
		expect(rows[0]?.distanceKm).toBe(0);
	});
	test("no radius means no distance and no filtering", () => {
		const rows = pointRows(data, { centers: [center], radiusKm: null });
		expect(rows).toHaveLength(3);
		expect(rows.every((row) => row.distanceKm === null)).toBe(true);
	});
});

describe("pointCoordinatesCsv", () => {
	test("writes the documented fields, in order, once per point", () => {
		const csv = pointCoordinatesCsv(pointRows(data));
		const lines = csv.split("\r\n");
		expect(lines[0]).toBe(
			"id,name,dataset,category,ward_code,ward_name,address,latitude,longitude,source,source_date,confidence,site_type,sample,verification",
		);
		expect(pointCsvFields.length).toBe(15);
		expect(lines).toHaveLength(4);
		// Same field count on every line, so no comma inside a name breaks it.
		for (const line of lines) {
			expect(line.match(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/g)?.length ?? 0).toBe(14);
		}
	});

	test("keeps original precision and leaves confidence empty when the source states none", () => {
		const lines = pointCoordinatesCsv(pointRows(data)).split("\r\n");
		const cafe = lines.find((line) => line.startsWith('"node/cafe"'));
		expect(cafe).toBe(
			'"node/cafe","Quán Cà Phê","pois","cafe","19753","Phường Phú Xuân","",16.4641901,107.5752501,"osm","2026-12-03",,"","",""',
		);
		const bank = lines.find((line) => line.startsWith('"overture/bank"'));
		expect(bank).toBe(
			'"overture/bank","Ngân hàng","companies","bank_or_credit_union","19753","Phường Phú Xuân","12 Lê Lợi, Phú Hội",16.4649,107.5759,"overture","2026-11-18",0.9994,"overture-establishment","true","unverified"',
		);
	});

	test("escapes quotes, commas and line breaks inside one cell", () => {
		const rows = pointRows({
			pois: collection([
				point("node/odd", 'Quán "Ngon", Huế\nChi nhánh 2', 107.575, 16.464, {
					address: 'Kiệt 12, "Số 3"',
				}),
			]),
		});
		const line = pointCoordinatesCsv(rows).split("\n").slice(1).join("\n");
		expect(line).toContain('"Quán ""Ngon"", Huế\nChi nhánh 2"');
		expect(line).toContain('"Kiệt 12, ""Số 3"""');
	});

	test("defuses cells a spreadsheet would run as a formula", () => {
		const rows = pointRows({
			pois: collection([
				point("node/formula", '=HYPERLINK("http://x")', 107.575, 16.464, {
					address: "@SUM(A1)",
					ward: "-1",
				}),
				point("node/plus", "+84 234", 107.576, 16.465),
			]),
		});
		const csv = pointCoordinatesCsv(rows);
		expect(csv).toContain(`"'=HYPERLINK(""http://x"")"`);
		expect(csv).toContain(`"'@SUM(A1)"`);
		expect(csv).toContain(`"'+84 234"`);
		// A ward code is text, so the leading minus is defused too.
		expect(csv).toContain(`"'-1"`);
		// Tab and line break can never lead a cell: the point reader trims text.
		expect(
			pointRows({
				pois: collection([point("node/tab", "\tThuận Hóa\n", 107.5, 16.4)]),
			})[0]?.name,
		).toBe("Thuận Hóa");
	});

	test("an empty scope still writes the header line", () => {
		expect(pointCoordinatesCsv([])).toBe(pointCsvFields.join(","));
	});
});
