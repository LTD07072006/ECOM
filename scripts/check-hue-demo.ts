#!/usr/bin/env bun
/**
 * Checks docs/qa/hue-demo.html against the published Huế layers.
 *
 * The deck quotes figures, so the figures are recomputed here with the same
 * modules the page uses: a stale deck or a changed snapshot fails the run
 * instead of shipping a wrong number to a slide.
 *
 *   bun run scripts/check-hue-demo.ts
 */

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Data } from "../src/features/hue/model";
import {
	marketGaps,
	type Sector,
	type SitePin,
	scoreSites,
} from "../src/features/hue/site-score";

const root = join(import.meta.dir, "..");
const deckPath = join(root, "docs/qa/hue-demo.html");

const failures: string[] = [];
function check(ok: boolean, message: string): void {
	if (ok) console.log(`  ok   ${message}`);
	else {
		failures.push(message);
		console.log(`  FAIL ${message}`);
	}
}

function read(name: string): GeoJSON.FeatureCollection {
	return JSON.parse(
		readFileSync(join(root, `public/hue/${name}.geojson`), "utf8"),
	) as GeoJSON.FeatureCollection;
}

const data: Data = {
	city: read("city"),
	wards: read("wards"),
	roads: read("roads"),
	pois: read("pois"),
	companies: read("companies"),
};

const vi = new Intl.NumberFormat("vi-VN");
const vi2 = new Intl.NumberFormat("vi-VN", {
	minimumFractionDigits: 2,
	maximumFractionDigits: 2,
});

/* ---------------------------------------------------------------- deck file */

console.log("deck");
check(existsSync(deckPath), "docs/qa/hue-demo.html exists");
const html = readFileSync(deckPath, "utf8");

check(html.startsWith("<!doctype html>"), "declares the doctype");
check(/<html lang="vi">/.test(html), 'the document language is "vi"');
check(/<title>[^<]+<\/title>/.test(html), "has a title");
check(/<style>[\s\S]+<\/style>/.test(html), "styles are inline");
check(/@media print\s*\{/.test(html), "has print rules");
check(/@media \(max-width: 640px\)/.test(html), "has a narrow-screen rule");
check(!/<script\b/i.test(html), "runs no script");
check(!/<link\b/i.test(html), "loads no stylesheet");
check(!/<img\b/i.test(html), "embeds no image");
check(!/\bsrc=/i.test(html), "references no fetched asset");
check(!/@import|url\(\s*["']?https?:/i.test(html), "imports no remote CSS");

const anchors = [...html.matchAll(/<a href="([^"]+)"/g)].map(
	(match) => match[1],
);
check(anchors.length >= 8, `links ${anchors.length} sources (at least 8)`);
check(
	anchors.every((href) => href.startsWith("https://")),
	"every link is https",
);

/* ------------------------------------------------------------------- stats */

console.log("snapshot figures");
const wards = data.wards?.features ?? [];
const roads = data.roads?.features ?? [];
const pois = data.pois?.features ?? [];
const companies = data.companies?.features ?? [];

const roadName = (feature: GeoJSON.Feature) =>
	String(feature.properties?.name ?? "").trim();
const named = roads.filter((feature) => roadName(feature) !== "");
const alleys = roads.filter(
	(feature) => feature.properties?.alley === true && roadName(feature) !== "",
);
const alleyNames = new Set(alleys.map((feature) => roadName(feature)));

let population = 0;
let areaKm2 = 0;
for (const feature of wards) {
	const props = feature.properties ?? {};
	if (typeof props.population === "number") population += props.population;
	if (typeof props.areaKm2 === "number") areaKm2 += props.areaKm2;
}

const sampleCompanies = companies.filter(
	(feature) => feature.properties?.sample !== false,
);
const reviewCompanies = companies.filter(
	(feature) => feature.properties?.sample === false,
);
const overtureCompanies = sampleCompanies.filter(
	(feature) => feature.properties?.source === "overture",
);
const osmCompanies = sampleCompanies.filter(
	(feature) => feature.properties?.source !== "overture",
);
const companyWards = new Set(
	sampleCompanies
		.map((feature) => String(feature.properties?.ward ?? ""))
		.filter(Boolean),
);
const overtureKinds = new Set(
	overtureCompanies.map((feature) => String(feature.properties?.kind ?? "")),
);
const unnamedPois = pois.filter(
	(feature) => String(feature.properties?.name ?? "").trim() === "",
);
const coveredWards = new Set(
	pois.map((feature) => String(feature.properties?.ward ?? "")).filter(Boolean),
);

const expected: [number, number][] = [
	[wards.length, 40],
	[Math.round(population), 1432986],
	[Math.round(areaKm2 * 10) / 10, 4947.1],
	[roads.length, 30444],
	[named.length, 3053],
	[alleys.length, 259],
	[alleyNames.size, 226],
	[pois.length, 2935],
	[unnamedPois.length, 1185],
	[sampleCompanies.length, 968],
	[overtureCompanies.length, 951],
	[osmCompanies.length, 17],
	[reviewCompanies.length, 2],
	[companyWards.size, 35],
	[overtureKinds.size, 27],
	[coveredWards.size, 38],
];
for (const [actual, wanted] of expected)
	check(actual === wanted, `${wanted} in the layers (actual ${actual})`);

const statStrings = [
	vi.format(wards.length),
	vi.format(Math.round(population)),
	`${vi.format(Math.round(areaKm2 * 10) / 10)} km²`,
	vi.format(roads.length),
	vi.format(named.length),
	vi.format(alleys.length),
	vi.format(alleyNames.size),
	vi.format(pois.length),
	vi.format(sampleCompanies.length),
	vi.format(coveredWards.size),
];
for (const value of statStrings)
	check(html.includes(value), `the deck shows ${value}`);

/* the business layer is quoted by source, scope and wording, not just totals */
const quoted = [
	`${vi.format(overtureCompanies.length)} Overture`,
	`${vi.format(osmCompanies.length)} node OSM`,
	`${overtureKinds.size} nhóm`,
	`${companyWards.size}/40`,
	"không phải danh bạ doanh nghiệp",
	"không phải hồ sơ pháp lý",
];
for (const value of quoted)
	check(html.includes(value), `the deck says ${value}`);

// The published layer drops one access-instruction point; a deck quoting 2.935
// must not quietly count it back in.
check(
	!pois.some((feature) => feature.properties?.id === "node/12622178803"),
	"the excluded access-instruction point is absent from pois.geojson",
);

/* ----------------------------------------------------------- scored centres */

console.log("scored centres");
const sampleIds = ["node/9852477504", "node/13408519702", "node/6328612948"];
const pins: SitePin[] = sampleIds.map((id) => {
	const feature = pois.find((entry) => entry.properties?.id === id);
	if (!feature || feature.geometry?.type !== "Point")
		throw new Error(`sample point ${id} is missing from pois.geojson`);
	const [lon, lat] = feature.geometry.coordinates;
	return {
		lon: Number(lon),
		lat: Number(lat),
		name: String(feature.properties?.name ?? id),
	};
});
check(pins.length === 3, "three sample cafés resolve to coordinates");

const rows = scoreSites(data, pins, "food", 1);
check(rows.length === 3, "three rows are scored");
check(
	rows.every((row) => row.reason === null && row.score !== null),
	"all three rows carry a score",
);
check(
	rows.every((row) => row.referenceSize === coveredWards.size),
	"the percentile sample is the 38 covered wards",
);

const shred = (value: number | null) =>
	value === null ? "—" : vi2.format(value);
const integer = (value: number | null) =>
	value === null ? "—" : vi.format(value);

for (const [index, row] of rows.entries()) {
	check(
		html.includes(
			rows
				.map((r) =>
					[integer(r.establishments), integer(r.companyPoints)].join(" + "),
				)
				.join(", "),
		),
		"the deck separates Overture establishments and OSM company points in each circle",
	);
	const cells = [
		integer(row.proxy === null ? null : Math.round(row.proxy)),
		integer(row.companies),
		integer(row.competitors),
		integer(row.main),
		integer(row.local),
	];
	if (!row.percentiles) continue;
	cells.push(
		shred(row.percentiles.demand),
		shred(row.percentiles.competition),
		shred(row.percentiles.access),
		shred(row.score),
	);
	const printed =
		html
			.split("<tr>")
			.find((line) => line.split("</tr>")[0].includes(sampleIds[index]))
			?.split("</tr>")[0] ?? "";
	const values = [
		...printed.matchAll(/<td class="num">(?:<strong>)?([\d.,]+)/g),
	].map((m) => m[1]);
	check(
		printed.includes(row.pin.name) &&
			printed.includes(row.ward) &&
			values.length === cells.length,
		`row identity and column count: ${row.pin.name}`,
	);
	for (const [column, cell] of cells.entries())
		check(values[column] === cell, `${row.pin.name}: the deck shows ${cell}`);
}

/* ------------------------------------------------------------- market gaps */

console.log("market gaps");
for (const [sector, expectedRows] of [
	["food", [29, 9, 2]],
	["shopping", [27, 11, 2]],
	["lodging", [24, 14, 2]],
] as [Sector, number[]][]) {
	const rows = marketGaps(data, sector);
	const count = (status: string) =>
		rows.filter((row) => row.status === status).length;
	check(rows.length === 40, `${sector}: all 40 wards are listed`);
	check(
		count("known") === expectedRows[0] &&
			count("zero") === expectedRows[1] &&
			count("missing") === expectedRows[2],
		`${sector}: ${expectedRows[0]} known, ${expectedRows[1]} zero, ${expectedRows[2]} missing`,
	);
}

const foodGaps = marketGaps(data, "food");
const gapFigures = [
	["known", "/40 địa bàn có số đo", "địa bàn có POI ăn uống"],
	["zero", " địa bàn tô hổ phách", "địa bàn có POI khác"],
	["missing", " địa bàn xám", "địa bàn chưa có POI nào"],
] as const;
for (const [status, script, card] of gapFigures) {
	const count = foodGaps.filter((row) => row.status === status).length;
	check(
		html.includes(`${count}${script}`) &&
			html.includes(`<b>${count}</b><span>${card}`),
		`food: ${status} count in both script and gap card`,
	);
}
for (const code of ["20179", "20182"]) {
	const row = foodGaps.find((entry) => entry.code === code);
	check(
		row?.status === "missing" && row.color === "#d9d5cb",
		`ward ${code} is greyed out as missing data`,
	);
}
const zeroFood = foodGaps.find((row) => row.status === "zero");
check(
	zeroFood !== undefined && zeroFood.color === "#e8b364",
	"a zero row is amber, not grey and not a tint",
);

/* ------------------------------------------------------------------ report */

console.log(
	`\n${failures.length ? "FAILED" : "PASS"}: ${failures.length} failure(s), ${expected.length + statStrings.length + gapFigures.length} figures compared`,
);
if (failures.length) {
	for (const failure of failures) console.log(`  - ${failure}`);
	process.exit(1);
}
