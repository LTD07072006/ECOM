import { describe, expect, test } from "bun:test";
import type { Feature, FeatureCollection } from "geojson";
import {
	applyExclusions,
	atlasBanks,
	atlasBankValue,
	atlasFigure,
	atlasGroupCoverage,
	atlasMetric,
	atlasNumber,
	atlasRows,
	atlasValue,
	classifyAtlas,
	decodeShortlist,
	encodeShortlist,
	hasExclusions,
	noExclusions,
	rankAtlasRows,
	sectorColor,
	shortlistAdd,
	shortlistReady,
	shortlistReason,
	shortlistRemove,
	shortlistStorageKey,
} from "../../src/features/hue/studies/atlas-data";
import type { Data } from "../../src/features/hue/model";

function ward(
	code: string,
	name: string,
	population: number | null,
	areaKm2: number | null,
): Feature {
	const properties: Record<string, unknown> = { code, name };
	if (population !== null) properties.population = population;
	if (areaKm2 !== null) properties.areaKm2 = areaKm2;
	return {
		type: "Feature",
		geometry: {
			type: "Polygon",
			coordinates: [
				[
					[107.5, 16.4],
					[107.51, 16.4],
					[107.51, 16.41],
					[107.5, 16.4],
				],
			],
		},
		properties,
	};
}

function point(wardCode: string, kind: string): Feature {
	return {
		type: "Feature",
		geometry: { type: "Point", coordinates: [107.5, 16.4] },
		properties: { ward: wardCode, kind, name: `${kind} ${wardCode}` },
	};
}

function road(wardMeters: Record<string, number>, alley = false): Feature {
	return {
		type: "Feature",
		geometry: {
			type: "LineString",
			coordinates: [
				[107.5, 16.4],
				[107.52, 16.42],
			],
		},
		properties: { alley, wardMeters },
	};
}

function collection(features: Feature[]): FeatureCollection {
	return { type: "FeatureCollection", features };
}

/**
 * Four wards of the two-bank proxy plus one unit outside that list, one ward
 * with no POI at all and one with no area, so a missing figure can be told from
 * a measured zero.
 */
function fixture(): Data {
	return {
		wards: collection([
			ward("19753", "Phường Phú Xuân", 50000, 5),
			ward("19774", "Phường Thuận An", 20000, 10),
			ward("19777", "Phường Vỹ Dạ", 30000, 6),
			ward("19789", "Phường Thuận Hóa", 98923, 7.57),
			ward("90001", "Xã Hương Thủy", null, 20),
		]),
		pois: collection([
			point("19789", "cafe"),
			point("19789", "cafe"),
			point("19789", "restaurant"),
			point("19789", "hotel"),
			point("19777", "school"),
			point("19753", "hospital"),
		]),
		companies: collection([
			point("19789", "company"),
			point("19789", "company"),
		]),
		roads: collection([
			road({ "19789": 1000, "19777": 600 }),
			road({ "19789": 400, "19777": 100 }, true),
		]),
	};
}

describe("atlas rows", () => {
	test("splits the clipped road length into streets and kiệt/ngõ", () => {
		const rows = atlasRows(fixture());
		const thuanHoa = rows.find((row) => row.code === "19789");
		expect(thuanHoa?.roadsKm).toBeCloseTo(1.4, 6);
		expect(thuanHoa?.alleyKm).toBeCloseTo(0.4, 6);
		expect(thuanHoa?.streetKm).toBeCloseTo(1, 6);
		expect(thuanHoa?.alleySegments).toBe(1);
		const vyDa = rows.find((row) => row.code === "19777");
		expect(vyDa?.alleySegments).toBe(1);
		expect(vyDa?.streetKm).toBeCloseTo(0.6, 6);
	});

	test("labels the four bank-proxy wards and leaves the rest unbanked", () => {
		const rows = atlasRows(fixture());
		const bank = new Map(rows.map((row) => [row.code, row.bank]));
		expect(bank.get("19753")).toBe("north");
		expect(bank.get("19774")).toBe("north");
		expect(bank.get("19777")).toBe("south");
		expect(bank.get("19789")).toBe("south");
		expect(bank.get("90001")).toBeNull();
	});

	test("reads coverage, gaps and the dominant sector from the POI layer", () => {
		const rows = atlasRows(fixture());
		const thuanHoa = rows.find((row) => row.code === "19789");
		expect(thuanHoa?.pois).toBe(4);
		expect(thuanHoa?.sector).toBe("food");
		expect(thuanHoa?.sectorShare).toBeCloseTo(75, 6);
		expect(thuanHoa?.gaps?.length).toBe(11);
		expect(thuanHoa?.coverage).toBeCloseTo((2 / 13) * 100, 6);
	});

	test("an absent POI layer stays null, never a measured zero", () => {
		const data = fixture();
		const rows = atlasRows({ ...data, pois: undefined });
		const thuanHoa = rows.find((row) => row.code === "19789");
		expect(thuanHoa?.pois).toBeNull();
		expect(thuanHoa?.groups).toBeNull();
		expect(thuanHoa?.coverage).toBeNull();
		expect(thuanHoa?.gaps).toBeNull();
		expect(thuanHoa?.sector).toBeNull();
		expect(atlasValue(thuanHoa as never, "coverage")).toBeNull();
	});

	test("an absent road layer leaves both densities null", () => {
		const data = fixture();
		const rows = atlasRows({ ...data, roads: undefined });
		const thuanHoa = rows.find((row) => row.code === "19789");
		expect(thuanHoa?.roadsKm).toBeNull();
		expect(thuanHoa?.streetKm).toBeNull();
		expect(thuanHoa?.alleyKm).toBeNull();
		expect(thuanHoa?.alleySegments).toBeNull();
		expect(atlasValue(thuanHoa as never, "streetDensity")).toBeNull();
	});

	test("a unit with no population or area has no ratio, not a zero", () => {
		const rows = atlasRows(fixture());
		const ngoai = rows.find((row) => row.code === "90001");
		expect(ngoai?.population).toBeNull();
		expect(atlasValue(ngoai as never, "density")).toBeNull();
		expect(atlasValue(ngoai as never, "population")).toBeNull();
	});

	test("density is a ratio of the ward's own figures", () => {
		const rows = atlasRows(fixture());
		const thuanHoa = rows.find((row) => row.code === "19789");
		expect(atlasValue(thuanHoa as never, "density")).toBeCloseTo(
			98923 / 7.57,
			6,
		);
		expect(atlasValue(thuanHoa as never, "poiDensity")).toBeCloseTo(
			4 / 7.57,
			6,
		);
	});
});

describe("atlas classification", () => {
	test("five rank-held classes over the measured units, missing kept apart", () => {
		const rows = atlasRows(fixture());
		const classification = classifyAtlas(rows, "population");
		expect(classification.buckets).toHaveLength(5);
		const counted = classification.buckets.reduce(
			(sum, bucket) => sum + bucket.count,
			0,
		);
		expect(counted).toBe(4);
		expect(classification.missing).toEqual(["90001"]);
		expect(classification.fill.has("90001")).toBe(false);
		// Four measured units fill the first four classes in rank order.
		expect(classification.buckets.map((bucket) => bucket.count)).toEqual([
			1, 1, 1, 1, 0,
		]);
		expect(classification.buckets[0].from).toBe(20000);
		expect(classification.buckets[3].from).toBe(98923);
		// A class nobody lands in carries no range and is not read as a figure.
		expect(classification.buckets[4].from).toBeNull();
	});

	test("the sector fill uses the published group colour", () => {
		const rows = atlasRows(fixture());
		const classification = classifyAtlas(rows, "sector");
		expect(classification.buckets).toHaveLength(0);
		expect(classification.fill.get("19789")).toBe(sectorColor("food"));
		expect(classification.fill.get("19777")).toBe(sectorColor("education"));
		expect(classification.sectors.map((sector) => sector.id)).toContain("food");
		expect(classification.missing).toContain("19774");
	});

	test("every metric has a label, a unit and a period", () => {
		for (const key of [
			"population",
			"density",
			"companies",
			"poiDensity",
			"sector",
			"streetDensity",
			"alleyDensity",
			"coverage",
			"gaps",
		] as const) {
			const metric = atlasMetric(key);
			expect(metric.key).toBe(key);
			expect(metric.label.vi.length).toBeGreaterThan(0);
			expect(metric.label.en.length).toBeGreaterThan(0);
			expect(metric.unit.vi.length).toBeGreaterThan(0);
			expect(metric.period.vi.length).toBeGreaterThan(0);
		}
	});
});

describe("atlas exclusions", () => {
	test("a threshold drops only measured units below it", () => {
		const rows = atlasRows(fixture());
		const rules = { ...noExclusions, population: 30000 };
		const { kept, excluded } = applyExclusions(rows, rules, "population");
		expect(kept.map((row) => row.code)).toEqual([
			"19753",
			"19777",
			"19789",
			"90001",
		]);
		expect(excluded.map((entry) => entry.code)).toEqual(["19774"]);
		const thuanAn = excluded.find((entry) => entry.code === "19774");
		expect(thuanAn?.reasons).toHaveLength(1);
		expect(thuanAn?.reasons[0].id).toBe("population");
		expect(thuanAn?.reasons[0].limit).toBe(30000);
		expect(thuanAn?.reasons[0].value).toBe(20000);
		// No figure is unknown, not below the limit.
		const ngoai = excluded.find((entry) => entry.code === "90001");
		expect(ngoai).toBeUndefined();
	});

	test("the missing-figure rule drops units the active metric cannot measure", () => {
		const rows = atlasRows(fixture());
		const { kept, excluded } = applyExclusions(
			rows,
			{ ...noExclusions, requireData: true },
			"density",
		);
		expect(kept.map((row) => row.code)).toContain("19789");
		expect(excluded.map((entry) => entry.code)).toEqual(["90001"]);
		expect(excluded[0].reasons[0].id).toBe("missing");
	});

	test("several rules report every reason a unit trips", () => {
		const rows = atlasRows(fixture());
		const rules = {
			...noExclusions,
			population: 40000,
			density: 5000,
		};
		const { excluded } = applyExclusions(rows, rules, "population");
		const thuanAn = excluded.find((entry) => entry.code === "19774");
		expect(thuanAn?.reasons.map((reason) => reason.id).sort()).toEqual([
			"density",
			"population",
		]);
	});

	test("no rules means nothing is dropped", () => {
		const rows = atlasRows(fixture());
		expect(hasExclusions(noExclusions)).toBe(false);
		const { kept, excluded } = applyExclusions(rows, noExclusions, "density");
		expect(excluded).toHaveLength(0);
		expect(kept).toHaveLength(rows.length);
	});
});

describe("atlas banks", () => {
	test("sums each bank and builds density from the sums", () => {
		const banks = atlasBanks(atlasRows(fixture()));
		const north = banks.find((bank) => bank.bank === "north");
		const south = banks.find((bank) => bank.bank === "south");
		expect(north?.population).toBe(70000);
		expect(north?.areaKm2).toBe(15);
		expect(north?.density).toBeCloseTo(70000 / 15, 6);
		expect(south?.population).toBe(128923);
		expect(south?.density).toBeCloseTo(128923 / 13.57, 6);
		expect(south?.alleyKm).toBeCloseTo(0.5, 6);
		expect(atlasBankValue(south as never, "poiDensity")).toBeCloseTo(
			5 / 13.57,
			6,
		);
	});

	test("a bank the layer does not carry reports no totals", () => {
		const data = fixture();
		const rows = atlasRows({
			...data,
			wards: collection(
				(data.wards?.features ?? []).filter(
					(feature) =>
						(feature.properties as Record<string, unknown>).code !== "19774",
				),
			),
		});
		const north = atlasBanks(rows).find((bank) => bank.bank === "north");
		expect(north?.missing).toEqual(["19774"]);
		expect(north?.population).toBeNull();
		expect(north?.coverage).toBeNull();
		expect(north?.sector).toBeNull();
	});
});

describe("atlas ranking", () => {
	test("orders by the metric, shares a rank on a tie and lists the unmeasured last", () => {
		const rows = atlasRows(fixture());
		const ranked = rankAtlasRows(rows, "population");
		expect(ranked.map((entry) => entry.row.code)).toEqual([
			"19789",
			"19753",
			"19777",
			"19774",
			"90001",
		]);
		expect(ranked.map((entry) => entry.rank)).toEqual([1, 2, 3, 4, null]);
		expect(ranked[4].value).toBeNull();
	});

	test("ascending order puts the smallest measured figure first", () => {
		const ranked = rankAtlasRows(atlasRows(fixture()), "population", "asc");
		expect(ranked[0].row.code).toBe("19774");
		expect(ranked[0].rank).toBe(1);
	});
});

describe("atlas group coverage", () => {
	test("counts points and names the units with a gap", () => {
		const coverage = atlasGroupCoverage(atlasRows(fixture()));
		const food = coverage?.find((group) => group.id === "food");
		expect(food?.total).toBe(3);
		expect(food?.units).toBe(1);
		expect(food?.missing.length).toBe(4);
		const lodging = coverage?.find((group) => group.id === "lodging");
		expect(lodging?.total).toBe(1);
	});

	test("no POI layer means no coverage rows", () => {
		const data = fixture();
		expect(
			atlasGroupCoverage(atlasRows({ ...data, pois: undefined })),
		).toBeNull();
	});
});

describe("atlas shortlist", () => {
	test("holds at most three places and never repeats one", () => {
		let list = shortlistAdd([], "19789");
		list = shortlistAdd(list, "19789");
		list = shortlistAdd(list, "19753");
		list = shortlistAdd(list, "19777");
		list = shortlistAdd(list, "19774");
		expect(list.map((entry) => entry.code)).toEqual([
			"19789",
			"19753",
			"19777",
		]);
	});

	test("keeps a written reason per place and removes one by code", () => {
		let list = shortlistAdd(shortlistAdd([], "19789"), "19753");
		list = shortlistReason(list, "19789", "Mật độ POI cao nhất");
		expect(list.find((entry) => entry.code === "19789")?.reason).toBe(
			"Mật độ POI cao nhất",
		);
		list = shortlistRemove(list, "19753");
		expect(list.map((entry) => entry.code)).toEqual(["19789"]);
	});

	test("compare opens with two places only when every reason is written", () => {
		let list = shortlistAdd([], "19789");
		expect(shortlistReady(list)).toBe(false);
		list = shortlistAdd(list, "19753");
		expect(shortlistReady(list)).toBe(false);
		list = shortlistReason(list, "19789", "lý do A");
		list = shortlistReason(list, "19753", "   ");
		expect(shortlistReady(list)).toBe(false);
		list = shortlistReason(list, "19753", "lý do B");
		expect(shortlistReady(list)).toBe(true);
	});

	test("stored text survives a round trip and garbage reads as empty", () => {
		const list = shortlistReason(
			shortlistAdd(shortlistAdd([], "19789"), "19753"),
			"19789",
			"giữ nguyên, có dấu phẩy",
		);
		expect(decodeShortlist(encodeShortlist(list))).toEqual(list);
		expect(decodeShortlist(null)).toEqual([]);
		expect(decodeShortlist("{")).toEqual([]);
		expect(decodeShortlist('{"code":"19789"}')).toEqual([]);
		expect(decodeShortlist('[{"code":"19789"},{"code":""}]')).toEqual([
			{ code: "19789", reason: "" },
		]);
		expect(decodeShortlist(encodeShortlist(list))[0].reason).toContain(",");
		expect(shortlistStorageKey).toContain("hue.atlas");
	});
});

describe("atlas figures", () => {
	test("a missing figure is an em dash and a measured one keeps its unit", () => {
		expect(atlasNumber(null, 0, "vi")).toBe("—");
		expect(atlasNumber(1234.5, 1, "en")).toBe("1,234.5");
		expect(atlasFigure(12, atlasMetric("density"), "en")).toBe("12 people/km²");
		expect(atlasFigure(null, atlasMetric("population"), "vi")).toBe("—");
	});
});

describe("atlas English metric labels", () => {
	test("spell kiệt/ngõ out in English instead of leaving a Vietnamese word", () => {
		expect(atlasMetric("streetDensity").label.en).toBe(
			"Street density (alleys excluded)",
		);
		expect(atlasMetric("alleyDensity").label.en).toBe("Alley density");
		// Vietnamese labels stay as written.
		expect(atlasMetric("streetDensity").label.vi).toBe(
			"Mật độ đường phố (không gồm kiệt, ngõ)",
		);
		expect(atlasMetric("alleyDensity").label.vi).toBe("Mật độ kiệt, ngõ");
	});
});
