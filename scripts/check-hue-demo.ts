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
import { financeReadout } from "../src/features/hue/compare-finance";
import { industryCounts } from "../src/features/hue/competition";
import { matchesMarketCategory } from "../src/features/hue/market-categories";
import type { Data } from "../src/features/hue/model";
import { poiGroup, pointProperties } from "../src/features/hue/points";
import {
	marketGaps,
	type Sector,
	type SitePin,
	scoreSites,
} from "../src/features/hue/site-score";
import { atlasRows, atlasValue } from "../src/features/hue/studies/atlas-data";
import {
	allSources,
	centerCensus,
	defaultSources,
} from "../src/features/hue/studies/customers-analysis";
import { fieldCorridors } from "../src/features/hue/studies/fieldwork-corridor";
import { heritageFacets } from "../src/features/hue/studies/heritage-study";

const root = join(import.meta.dir, "..");
const deckPath = join(root, "docs/qa/hue-demo.html");

const failures: string[] = [];
let compared = 0;
function check(ok: boolean, message: string): void {
	compared += 1;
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
	[sampleCompanies.length, 934],
	[overtureCompanies.length, 917],
	[osmCompanies.length, 17],
	[reviewCompanies.length, 17],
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

/* ------------------------------------------------- the six-page defence route */

/*
 * The 7-minute journey quotes one figure per page. Every one of them is
 * recomputed here from `public/hue/`, so a slide cannot drift from the layers
 * even though the prose is written by hand.
 */
console.log("\nsix-page route");

const routePoi = data.pois?.features ?? [];

const byKindCount = (categories: readonly string[]) =>
	routePoi.filter((feature) =>
		matchesMarketCategory(pointProperties(feature).kind, categories),
	);
const namedPoints = (features: readonly GeoJSON.Feature[]) =>
	features.filter(
		(feature) => String(pointProperties(feature).name ?? "") !== "",
	);

const cafe = byKindCount(["cafe"]);
const restaurant = byKindCount(["restaurant"]);
const hotel = byKindCount(["hotel"]);
const tourismCategory = byKindCount(["tourism"]);
const tourismGroup = routePoi.filter(
	(feature) => poiGroup(pointProperties(feature).kind) === "tourism",
);
for (const [key, features] of [
	["cafe", cafe],
	["restaurant", restaurant],
	["hotel", hotel],
	["tourism", tourismCategory],
] as const) {
	const row = industryCounts(data).find((entry) => entry.key === key);
	check(
		row?.count === features.length,
		`${key}: industryCounts equals the category filter (${features.length})`,
	);
}
check(
	namedPoints(cafe).length === 235 && cafe.length === 318,
	"the map shows 235 named cafés of 318 counted",
);
check(
	namedPoints(restaurant).length === 293 && restaurant.length === 407,
	"the map shows 293 named restaurants of 407 counted",
);
check(
	namedPoints(hotel).length === 127 && hotel.length === 151,
	"the map shows 127 named hotels of 151 counted",
);
check(
	namedPoints(tourismCategory).length === 109 && tourismCategory.length === 262,
	"the map shows 109 named tourism points of 262 counted",
);

/* 21 versus 20 is a predicate difference, not a rounding error */
const mot = { lon: 107.5983449, lat: 16.4695754 };
const chanCau = { lon: 107.5616013, lat: 16.4539007 };
const censusAt = (
	center: { lon: number; lat: number },
	sources: typeof allSources,
) => centerCensus(data, "cafe", center, 1, sources);
const motAll = censusAt(mot, allSources);
const chanAll = censusAt(chanCau, allSources);
const motDefault = censusAt(mot, defaultSources);
const sum = (counts: Record<string, number>) =>
	Object.values(counts).reduce((total, value) => total + value, 0);
check(
	chanAll.counts.industry === 2 &&
		chanAll.counts.lodging === 8 &&
		chanAll.counts.education === 0 &&
		chanAll.counts.heritage === 1 &&
		sum(chanAll.counts) === 11,
	"Chân Cầu counts 2 + 8 + 0 + 1 = 11 with all four sources",
);
check(
	motAll.counts.industry === 81 &&
		motAll.counts.lodging === 147 &&
		motAll.counts.education === 13 &&
		motAll.counts.heritage === 21 &&
		sum(motAll.counts) === 262 &&
		motAll.named === 205,
	"Mọt counts 81 + 147 + 13 + 21 = 262 with all four sources, 205 named",
);
check(
	motDefault.counts.industry === 81 && sum(motDefault.counts) === 81,
	"the toggled map draws 81 pins around Mọt by default",
);
check(
	html.includes("2 + 8 + 0 + 1 = 11") &&
		html.includes("81 + 147 + 13 + 21 = 262"),
	"the deck prints both census equations",
);

const tourismInMot = tourismCategory.filter((feature) => {
	const coordinates =
		feature.geometry?.type === "Point" ? feature.geometry.coordinates : null;
	if (!coordinates) return false;
	const lat = Number(coordinates[1]);
	const lon = Number(coordinates[0]);
	return Math.hypot((lat - mot.lat) * 111.32, (lon - mot.lon) * 106.6) <= 1;
});
check(
	tourismInMot.length === 21,
	`Mọt 1 km holds 21 market-category tourism points (actual ${tourismInMot.length})`,
);
const onlyDifference = tourismInMot.filter(
	(feature) => poiGroup(pointProperties(feature).kind) !== "tourism",
);
check(
	onlyDifference.length === 1 &&
		pointProperties(onlyDifference[0]).id === "way/118540998" &&
		pointProperties(onlyDifference[0]).kind === "museum",
	"the single difference is way/118540998, a museum",
);
check(
	tourismCategory.length - tourismGroup.length === 26,
	`category and group tourism differ by 26 points (actual ${tourismCategory.length - tourismGroup.length})`,
);

/* two population sources, no conversion */
const profilePopulation = 1432986;
const profileArea = 4947.14;
const yearbookPopulation = 1190336;
const yearbookArea = 4947.11;
const gap = profilePopulation - yearbookPopulation;
const gapPercent = (gap / yearbookPopulation) * 100;
const mixedDensity = profilePopulation / profileArea;
check(
	gap === 242650 &&
		Math.abs(gapPercent - 20.39) < 0.005 &&
		Math.abs(mixedDensity - 289.66) < 0.005,
	"the population gap is 242.650 people, +20,39%, mixed density 289,66",
);
check(
	Math.abs(yearbookPopulation / yearbookArea - 240.6) < 0.05,
	"the yearbook density is 240,6 people per km²",
);
const R = 6371.0088;
const ringArea = (ring: number[][]) => {
	let total = 0;
	for (let index = 0; index < ring.length - 1; index += 1) {
		const [lon1, lat1] = ring[index];
		const [lon2, lat2] = ring[index + 1];
		total +=
			((((lon2 - lon1) * Math.PI) / 180) *
				(Math.sin((lat1 * Math.PI) / 180) + Math.sin((lat2 * Math.PI) / 180))) /
			2;
	}
	return Math.abs(total) * R * R;
};
const geometryArea = (geometry: GeoJSON.Geometry | null): number => {
	if (geometry === null) return 0;
	if (geometry.type === "Polygon")
		return ringArea((geometry.coordinates[0] ?? []) as number[][]);
	if (geometry.type === "MultiPolygon")
		return geometry.coordinates.reduce(
			(total, polygon) => total + ringArea((polygon[0] ?? []) as number[][]),
			0,
		);
	return 0;
};
const wardArea = (data.wards?.features ?? []).reduce(
	(total, feature) => total + geometryArea(feature.geometry),
	0,
);
check(
	Math.abs(wardArea - 4838.3) < 0.5 &&
		Math.abs(yearbookArea - wardArea - 108.8) < 0.5 &&
		Math.abs((1 - wardArea / yearbookArea) * 100 - 2.2) < 0.05,
	"the OCHA geometry covers 4.838,3 km², 108,8 km² below the yearbook (-2,20%)",
);

/* the atlas row the deck quotes */
const atlas = atlasRows(data);
const thuanHoa = atlas.find((row) => row.code === "19789");
const phuXuan = atlas.find((row) => row.code === "19753");
const density = (row: typeof thuanHoa) =>
	row?.areaKm2 ? Math.round((row.population ?? 0) / row.areaKm2) : 0;
const alley = (row: typeof thuanHoa) =>
	atlasValue(row as never, "alleyDensity");
const fixed2 = (value: number | null | undefined) =>
	value === null || value === undefined
		? ""
		: value.toFixed(2).replace(".", ",");
check(
	thuanHoa?.population === 98923 &&
		thuanHoa.areaKm2 === 7.57 &&
		density(thuanHoa) === 13068 &&
		fixed2(alley(thuanHoa)) === "1,50" &&
		thuanHoa.companies === 235 &&
		thuanHoa.pois === 977,
	"Thuận Hóa: 98.923 · 7,57 km² · 13.068 · 1,50 · 235 · 977",
);
check(
	phuXuan?.population === 130247 &&
		density(phuXuan) === 12548 &&
		fixed2(alley(phuXuan)) === "0,43",
	"Phú Xuân: 130.247 · 12.548 · 0,43",
);
for (const value of ["98.923", "13.068", "1,50", "130.247", "12.548", "0,43"])
	check(html.includes(value), `the deck shows ${value}`);

/* the 500-million inputs, typed exactly as the deck prints them */
const demoFinance = {
	rent: 15_000_000,
	fitOut: 300_000_000,
	payroll: 20_000_000,
	utilities: 5_000_000,
	operations: 5_000_000,
	price: 45_000,
	variableCost: 18_000,
	days: 30,
	orders: 90,
};
const base = financeReadout(demoFinance);
const scenario = (orders: number) => financeReadout({ ...demoFinance, orders });
check(
	base.usable &&
		base.monthlyFixed === 45_000_000 &&
		base.contribution === 27_000 &&
		base.breakEvenPerDay === 56,
	"the typed assumptions break even at 56 orders a day",
);
check(
	base.surplusMonth === 27_900_000 &&
		base.maxRent === 42_900_000 &&
		Math.abs((base.paybackMonths ?? 0) - 10.75) < 0.005,
	"90 orders a day leaves 27,9 triệu and pays the fit-out back in 10,75 months",
);
check(
	scenario(60).surplusMonth === 3_600_000 &&
		scenario(120).surplusMonth === 52_200_000,
	"60 and 120 orders a day move the surplus, not the method",
);
for (const value of [
	"45 triệu",
	"56 đơn/ngày",
	"27,9 triệu",
	"42,9 triệu",
	"10,75",
])
	check(html.includes(value), `the deck shows ${value}`);

/* fieldwork and heritage */
const corridors = fieldCorridors(data);
const truongTien = corridors.find((corridor) =>
	(corridor.name ?? "").includes("Trường Tiền"),
);
check(
	corridors.length === 5 &&
		Math.round((truongTien?.spanKm ?? 0) * 1000) === 521 &&
		truongTien?.north?.poiTotal === 24 &&
		truongTien?.north?.poiNamed === 17 &&
		truongTien?.south?.poiTotal === 48 &&
		truongTien?.south?.poiNamed === 27,
	"Cầu Trường Tiền spans 521 m with 24 (17 named) and 48 (27 named) points",
);
for (const value of ["521 m", "24 (17 tên)", "48 (27 tên)"])
	check(html.includes(value), `the deck shows ${value}`);

const ngoMon = routePoi.find(
	(feature) => pointProperties(feature).id === "way/172657562",
);
const ngoCoordinates =
	ngoMon?.geometry?.type === "Point" ? ngoMon.geometry.coordinates : null;
if (!ngoCoordinates)
	throw new Error("Ngọ Môn way/172657562 is missing from pois.geojson");
const facets = heritageFacets(
	data,
	{ lon: Number(ngoCoordinates[0]), lat: Number(ngoCoordinates[1]) },
	2,
);
const inside = (id: string) => facets.find((facet) => facet.id === id)?.inside;
check(
	inside("sights") === 6 &&
		inside("tourism") === 108 &&
		inside("lodging") === 156 &&
		inside("foods") === 528 &&
		inside("crafts") === 1,
	"Ngọ Môn 2 km: 6 sights, 108 tourism, 156 lodging, 528 food, 1 craft",
);
for (const value of ["6 · 108 · 156 · 528 · 1", "108", "156", "528"])
	check(html.includes(value), `the deck shows ${value}`);

/* the deck title carries the route, not the old three-café demo */
check(
	/<h1>500 triệu đồng, một quán cà phê: sáu trang, bảy phút<\/h1>/.test(html),
	"the title names the 500-million six-page route",
);
check(html.includes("Kịch bản 7 phút"), "the script slide is seven minutes");

/* ------------------------------------------------------------------ report */

console.log(
	`\n${failures.length ? "FAILED" : "PASS"}: ${failures.length} failure(s), ${compared} checks compared`,
);
if (failures.length) {
	for (const failure of failures) console.log(`  - ${failure}`);
	process.exit(1);
}
