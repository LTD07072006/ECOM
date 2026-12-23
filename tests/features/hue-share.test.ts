import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { filterPoints, initialPoints } from "../../src/features/hue/points";
import {
	autoSurveyCenter,
	centersKey,
	consentedShareState,
	decodeShareState,
	defaultShareState,
	encodeShareState,
	maxSurveyCenters,
	publicScan,
	scanLink,
	type ShareState,
	shareLayers,
	shareUrl,
} from "../../src/features/hue/share-state";
import { surveyAnalysis } from "../../src/features/hue/survey";

test("public scan shares filters without private coordinates or notes", () => {
	const href =
		"https://example.test/hue?industry=cafe&lang=vi&poimode=heat&survey=107.5,16.4&radius=5&lon=107.5&lat=16.4&poicenter=107.5,16.4&note=PRIVATE#map";
	const link = new URL(scanLink(href, { dataset: "pois", id: "node/1" }, 2));
	for (const [key, value] of Object.entries({
		industry: "cafe",
		poimode: "heat",
		lang: "vi",
		scanKm: "2",
		sel: "pois:node/1",
	}))
		expect(link.searchParams.get(key)).toBe(value);
	expect(link.hash).toBe("#map");
	expect(link.href).not.toMatch(/107\.5|16\.4|radius=|survey=|PRIVATE/);
});

function richState(): ShareState {
	const state = defaultShareState();
	state.visible = {
		city: true,
		wards: true,
		roads: false,
		pois: true,
		population: false,
		companies: true,
	};
	state.namedAlleyOnly = true;
	state.compare = ["19753", "19789"];
	state.ward = {
		...state.ward,
		codes: ["19753", "19760"],
		metric: "density",
		binCount: 7,
		binMode: "quantile",
		admin: "ward",
		isolate: true,
		bins: [0, 2, 4],
		opacity: 0.5,
	};
	state.points = {
		...state.points,
		includeReview: true,
		establishmentsOnly: true,
		groups: ["food", "lodging"],
		kinds: ["cafe", "hotel"],
		verification: ["unverified"],
		siteTypes: ["osm-company"],
		hiddenCategories: ["hotel", "tourism"],
		industrial: "inside",
		center: { lon: 107.5909, lat: 16.4637 },
		radiusKm: 1,
	};
	state.roads = { kind: "primary", query: "phú xuân", ward: "19753" };
	state.selection = { dataset: "roads", id: "way/123456" };
	state.camera = { lon: 107.59091, lat: 16.46371, zoom: 13.5 };
	state.surveyCenters = [
		{ lon: 107.6, lat: 16.4 },
		{ lon: 107.61, lat: 16.41 },
	];
	state.radiusKm = 2;
	state.poiMode = "heat";
	state.industryKind = "cafe";
	return state;
}

describe("share-state encoding", () => {
	test("public scans reject bad values, duplicates and non-point layers", () => {
		const parse = (suffix: string, layer = "pois") => {
			const query = "sel=" + layer + ":a&scanKm=" + suffix;
			return publicScan(
				new URLSearchParams(query),
				decodeShareState(query).state.selection,
			);
		};
		for (const bad of [
			"",
			"-1",
			"0",
			"NaN",
			"999",
			"1&scanKm=5",
			"1&radius=0.5",
			"1&survey=107.5,16.4",
			"1&sel=pois:b",
		])
			expect(parse(bad)).toBeNull();
		expect(parse("1", "wards")).toBeNull();
		expect(parse("5", "companies")).toBe(5);
	});
	test("comparison restores up to five distinct codes independently of ward isolation", () => {
		const { state, issues } = decodeShareState(
			"?compare=19753,19753,19789,bad,19815,20001,20002,20003&ward=19789",
		);
		expect(state.compare).toEqual([
			"19753",
			"19789",
			"19815",
			"20001",
			"20002",
		]);
		expect(issues.map((x) => x.key)).toEqual(["compare", "compare"]);
		expect(state.ward.codes).toEqual(["19789"]);
	});
	test("a default visit leaves the URL alone", () => {
		const base = defaultShareState();
		expect(base.visible.population).toBe(false);
		expect(encodeShareState(base)).toBe("");
		expect(shareUrl("https://example.test/hue?utm=x#top", base)).toBe(
			"https://example.test/hue",
		);
	});

	test("all 64 layer combinations round-trip cleanly", () => {
		const total = 1 << shareLayers.length;
		expect(total).toBe(64);
		const defaultMask = 0b101111; // city, wards, roads, pois, companies ON; population OFF
		for (let mask = 0; mask < total; mask += 1) {
			const state = defaultShareState();
			const expectedLayers: string[] = [];
			for (let bit = 0; bit < shareLayers.length; bit += 1) {
				const layer = shareLayers[bit];
				const on = (mask & (1 << bit)) !== 0;
				state.visible[layer] = on;
				if (on) expectedLayers.push(layer);
			}
			const query = encodeShareState(state);
			if (mask === defaultMask) {
				expect(query).toBe("");
			} else if (mask === total - 1) {
				expect(query).toBe("layers=city,wards,roads,pois,population,companies");
			} else if (mask === 0) {
				expect(query).toBe("layers=");
			} else {
				expect(query).toBe(`layers=${expectedLayers.join(",")}`);
			}
			const decoded = decodeShareState(query);
			expect(decoded.issues).toEqual([]);
			expect(decoded.state.visible).toEqual(state.visible);
		}
	});

	test("no camera or coordinates appear without an explicit share", () => {
		const state = richState();
		state.camera = null;
		const query = encodeShareState(state);
		expect(query).not.toContain("lon=");
		expect(query).not.toContain("lat=");
		expect(query).not.toContain("zoom=");
		expect(decodeShareState(query).state.camera).toBeNull();
	});

	test("the camera appears once the reader shares", () => {
		const query = encodeShareState(richState());
		expect(query).toContain("lon=107.59091");
		expect(query).toContain("lat=16.46371");
		expect(query).toContain("zoom=13.5");
	});

	test("every field survives a round trip", () => {
		const state = richState();
		const decoded = decodeShareState(encodeShareState(state));
		expect(decoded.issues).toEqual([]);
		expect(decoded.state).toEqual(state);
	});

	test("free text with query and hash characters survives", () => {
		const state = defaultShareState();
		state.roads = { kind: "", query: "a&b=c#d", ward: "" };
		state.industryKind = "hotel";
		const decoded = decodeShareState(encodeShareState(state));
		expect(decoded.state.roads.query).toBe("a&b=c#d");
		expect(decoded.state.industryKind).toBe("hotel");
		const unknown = decodeShareState("?industry=bad&poimode=heat");
		expect(unknown.state.industryKind).toBe("");
		expect(unknown.state.poiMode).toBe("heat");
		expect(unknown.issues[0]?.key).toBe("industry");
	});
});

describe("share-state validation", () => {
	test("malformed coordinates, codes and unknown-only layers do not blank the map", () => {
		const { state, issues } = decodeShareState(
			"?layers=unknown&ward=no,19753&bins=5,0,1&survey=,15&lon=&lat=10&metric=density",
		);
		expect(state.visible).toEqual(defaultShareState().visible);
		expect(state.ward.codes).toEqual(["19753"]);
		expect(state.ward.bins).toEqual([0, 1]);
		expect(state.camera).toBeNull();
		expect(state.surveyCenters).toHaveLength(0);
		expect(state.ward.metric).toBe("density");
		expect(issues.length).toBeGreaterThan(3);
	});
	test("a bad value drops only itself", () => {
		const decoded = decodeShareState(
			"?metric=nonsense&classes=9&opacity=0.5&admin=ward&alley=1",
		);
		expect(decoded.state.ward.metric).toBe("population");
		expect(decoded.state.ward.binCount).toBe(5);
		expect(decoded.state.ward.opacity).toBe(0.5);
		expect(decoded.state.ward.admin).toBe("ward");
		expect(decoded.state.namedAlleyOnly).toBe(true);
		expect(decoded.issues.map((issue) => issue.key).sort()).toEqual([
			"classes",
			"metric",
		]);
		expect(
			decoded.issues.map((issue) => `${issue.key}:${issue.reason}`).sort(),
		).toEqual(["classes:invalid", "metric:unknown"]);
	});

	test("a selection id is independent of every other parameter", () => {
		const decoded = decodeShareState(
			"?sel=wards:does-not-exist&poimode=clusters&radius=3",
		);
		expect(decoded.state.selection).toEqual({
			dataset: "wards",
			id: "does-not-exist",
		});
		expect(decoded.state.poiMode).toBe("clusters");
		expect(decoded.state.radiusKm).toBe(3);
		expect(decoded.issues).toEqual([]);
	});

	test("an unknown selection dataset is rejected alone", () => {
		const decoded = decodeShareState("?sel=atlantis:1&metric=density");
		expect(decoded.state.selection).toBeNull();
		expect(decoded.state.ward.metric).toBe("density");
		expect(decoded.issues).toEqual([
			{ key: "sel", value: "atlantis:1", reason: "invalid" },
		]);
	});

	test("an id keeps its own separator", () => {
		const decoded = decodeShareState("?sel=roads:way:123");
		expect(decoded.state.selection).toEqual({
			dataset: "roads",
			id: "way:123",
		});
	});

	test("cameras need both coordinates; an invalid zoom keeps the rest", () => {
		expect(decodeShareState("?lon=107.5").state.camera).toBeNull();
		expect(decodeShareState("?lon=200&lat=16.4").state.camera).toBeNull();
		const partial = decodeShareState("?lon=107.5&lat=16.4&zoom=99");
		expect(partial.state.camera).toEqual({ lon: 107.5, lat: 16.4, zoom: null });
		expect(partial.issues).toEqual([
			{ key: "zoom", value: "99", reason: "invalid" },
		]);
	});

	test("survey centres are capped at two and reported", () => {
		const decoded = decodeShareState(
			"?survey=107.6,16.4;107.61,16.41;107.62,16.42",
		);
		expect(decoded.state.surveyCenters).toHaveLength(maxSurveyCenters);
		expect(decoded.state.surveyCenters).toEqual([
			{ lon: 107.6, lat: 16.4 },
			{ lon: 107.61, lat: 16.41 },
		]);
		expect(decoded.issues).toHaveLength(1);
		expect(decoded.issues[0]?.key).toBe("survey");
	});

	test("an empty layer list keeps every layer off", () => {
		expect(decodeShareState("?layers=").state.visible).toEqual({
			city: false,
			wards: false,
			roads: false,
			pois: false,
			population: false,
			companies: false,
		});
		const partial = decodeShareState("?layers=wards,roads,bogus");
		expect(partial.state.visible.wards).toBe(true);
		expect(partial.state.visible.roads).toBe(true);
		expect(partial.state.visible.city).toBe(false);
		expect(partial.issues).toEqual([
			{ key: "layers", value: "bogus", reason: "unknown" },
		]);
		expect(encodeShareState(partial.state)).toBe("layers=wards,roads");
	});

	test("unknown groups and verifications drop out, valid ones stay", () => {
		const decoded = decodeShareState(
			"?groups=food,nowhere&verify=review,nonsense&kinds=cafe",
		);
		expect(decoded.state.points.groups).toEqual(["food"]);
		expect(decoded.state.points.verification).toEqual(["review"]);
		expect(decoded.state.points.kinds).toEqual(["cafe"]);
		expect(decoded.issues).toHaveLength(2);
	});

	test("repeated list entries collapse", () => {
		expect(
			decodeShareState("?ward=19753,19753,19760").state.ward.codes,
		).toEqual(["19753", "19760"]);
	});

	test("an unparseable radius centre is reported, not applied", () => {
		const decoded = decodeShareState("?poicenter=107.5&poiradius=1");
		expect(decoded.state.points.center).toBeNull();
		expect(decoded.state.points.radiusKm).toBe(1);
		expect(decoded.issues[0]?.key).toBe("poicenter");
	});

	test("flags accept only 1 and 0", () => {
		expect(decodeShareState("?alley=yes").state.namedAlleyOnly).toBe(false);
		expect(decodeShareState("?alley=yes").issues[0]).toEqual({
			key: "alley",
			value: "yes",
			reason: "invalid",
		});
		expect(decodeShareState("?alley=0").state.namedAlleyOnly).toBe(false);
	});

	test("a query string with or without the leading mark reads the same", () => {
		expect(decodeShareState("?metric=density").state.ward.metric).toBe(
			"density",
		);
		expect(decodeShareState("metric=density").state.ward.metric).toBe(
			"density",
		);
	});

	test("junk parameters are ignored without an issue", () => {
		const decoded = decodeShareState("?utm_source=zalo&fbclid=1");
		expect(decoded.state).toEqual(defaultShareState());
		expect(decoded.issues).toEqual([]);
	});

	test("an out-of-range field is not written back", () => {
		const state = richState();
		state.ward.opacity = 1.4;
		state.radiusKm = 900;
		const query = encodeShareState(state);
		expect(query).not.toContain("opacity=");
		expect(query).not.toContain("&radius=");
		expect(decodeShareState(query).state.radiusKm).toBeNull();
		expect(decodeShareState(query).state.ward.opacity).toBe(0.82);
	});
});

/** The place named by the live deep link: Chùa Huyền Không Sơn Thượng. */
const pagoda = { lon: 107.4938092, lat: 16.4508253 };

describe("share-state radius centre", () => {
	const derive = (
		search: string,
		point: { lon: number; lat: number } | null = pagoda,
	) => {
		const { state } = decodeShareState(search);
		return autoSurveyCenter({
			radiusKm: state.radiusKm,
			dataset: state.selection?.dataset ?? null,
			explicitCenters: state.surveyCenters,
			point,
		});
	};

	test("the deep link's place becomes the centre of its radius", () => {
		expect(derive("?sel=pois:node%2F5614454822&radius=5")).toEqual(pagoda);
		expect(derive("?sel=companies:c1&radius=0.5")).toEqual(pagoda);
	});

	test("the band is 0.25–15 km; a hand-set radius stays manual", () => {
		expect(derive("?sel=pois:p1&radius=0.25")).toEqual(pagoda);
		expect(derive("?sel=pois:p1&radius=15")).toEqual(pagoda);
		for (const radius of ["0.05", "0.24", "15.01", "50", "nonsense"])
			expect(derive(`?sel=pois:p1&radius=${radius}`)).toBeNull();
		expect(derive("?sel=pois:p1")).toBeNull();
	});

	test("a centre stated in the link always wins", () => {
		expect(derive("?sel=pois:p1&radius=5&survey=107.6,16.4")).toBeNull();
	});

	test("only a place selection can seed the centre", () => {
		expect(derive("?sel=roads:way%2F1&radius=5")).toBeNull();
		expect(derive("?sel=wards:19753&radius=5")).toBeNull();
		expect(derive("?radius=5")).toBeNull();
	});

	test("an unplaceable or invalid point derives nothing", () => {
		expect(derive("?sel=pois:p1&radius=5", null)).toBeNull();
		expect(
			derive("?sel=pois:p1&radius=5", { lon: 200, lat: 16.45 }),
		).toBeNull();
		expect(
			derive("?sel=pois:p1&radius=5", { lon: Number.NaN, lat: 16.45 }),
		).toBeNull();
	});

	test("an invalid radius never invents a centre", () => {
		expect(derive("?sel=pois:p1&radius=0")).toBeNull();
		expect(derive("?sel=pois:p1&radius=-3")).toBeNull();
		expect(derive("?sel=atlantis:1&radius=5")).toBeNull();
	});
});

describe("share-state centre consent", () => {
	const derived = () => {
		const state = decodeShareState("?sel=pois:p1&radius=5").state;
		return { ...state, surveyCenters: [pagoda] };
	};

	test("a centre derived from a link is not written back to the URL", () => {
		const link = centersKey([], null);
		const mirrored = consentedShareState(derived(), { shared: "", link });
		const query = encodeShareState(mirrored);
		// Falling back to the safe place link also drops the radius, so a reload
		// cannot turn the legacy sel+radius shape into a fresh circle.
		expect(query).toContain("sel=pois:p1");
		expect(query).not.toContain("survey=");
		expect(query).not.toContain("radius=");
	});

	test("a centred link keeps its own centre; a shared centre stays after consent", () => {
		const query = "?survey=107.6,16.4&radius=5";
		const link = centersKey(decodeShareState(query).state.surveyCenters, null);
		const state = decodeShareState(query).state;
		expect(
			encodeShareState(consentedShareState(state, { shared: "", link })),
		).toContain("survey=107.6,16.4");
		const picked = { ...state, surveyCenters: [pagoda] };
		expect(
			encodeShareState(
				consentedShareState(picked, {
					shared: centersKey(picked.surveyCenters, null),
					link,
				}),
			),
		).toContain(`survey=${pagoda.lon},${pagoda.lat}`);
	});

	test("two shared centres keep A/B order and survive a radius change", () => {
		const [a, b] = [
			{ lon: 107.5902634, lat: 16.4666195 },
			{ lon: 107.5886452, lat: 16.4724473 },
		];
		const state = {
			...decodeShareState("?sel=pois:way%2F161714451").state,
			surveyCenters: [a, b],
			radiusKm: 1,
		};
		const consent = { shared: centersKey([a, b], null), link: "" };
		const first = encodeShareState(consentedShareState(state, consent));
		expect(first).toContain(`survey=${a.lon},${a.lat};${b.lon},${b.lat}`);
		expect(first).toContain("radius=1");
		expect(first).toContain("sel=pois:way%2F161714451");
		const changed = encodeShareState(
			consentedShareState({ ...state, radiusKm: 2.5 }, consent),
		);
		expect(changed).toContain(`survey=${a.lon},${a.lat};${b.lon},${b.lat}`);
		expect(changed).toContain("radius=2.5");
		const decoded = decodeShareState(changed).state;
		expect(decoded.surveyCenters).toEqual([a, b]);
		expect(decoded.radiusKm).toBe(2.5);
	});

	test("removing the centre drops the radius instead of repeating the legacy link", () => {
		const state = {
			...decodeShareState("?sel=pois:way%2F161714451&radius=1").state,
			surveyCenters: [],
		};
		const query = encodeShareState(
			consentedShareState(state, {
				shared: centersKey([], null),
				link: centersKey([], null),
			}),
		);
		expect(query).toBe("sel=pois:way%2F161714451");
		expect(decodeShareState(query).state.radiusKm).toBeNull();
	});

	test("an explicit centre wins over a viewed selection and survives reload", () => {
		const hotel = { lon: 107.5902634, lat: 16.4666195 };
		const state = {
			...decodeShareState("?sel=pois:way%2F161714451").state,
			surveyCenters: [hotel],
			radiusKm: 1,
			industryKind: "cafe",
		};
		const query = encodeShareState(state);
		const decoded = decodeShareState(query).state;
		expect(decoded.selection?.id).toBe("way/161714451");
		expect(decoded.surveyCenters).toEqual([hotel]);
		expect(decoded.radiusKm).toBe(1);
		expect(decoded.industryKind).toBe("cafe");
		expect(
			autoSurveyCenter({
				radiusKm: decoded.radiusKm,
				dataset: decoded.selection?.dataset ?? null,
				explicitCenters: decoded.surveyCenters,
				point: { lon: 107.5886452, lat: 16.4724473 },
			}),
		).toBeNull();
	});

	test("malformed legacy links drop bad values and never borrow a centre", () => {
		const { state, issues } = decodeShareState(
			"?sel=pois:way%2F161714451&radius=nonsense&survey=;bad",
		);
		expect(state.selection).toEqual({
			dataset: "pois",
			id: "way/161714451",
		});
		expect(state.radiusKm).toBeNull();
		expect(state.surveyCenters).toEqual([]);
		expect(issues.map((issue) => issue.key).sort()).toEqual([
			"radius",
			"survey",
		]);
		expect(
			autoSurveyCenter({
				radiusKm: 1,
				dataset: "pois",
				explicitCenters: [],
				point: null,
			}),
		).toBeNull();
	});

	test("selection ids with encoded path characters round-trip", () => {
		const state = defaultShareState();
		state.selection = { dataset: "pois", id: "way/161714451?x&y#z" };
		const query = encodeShareState(state);
		expect(query).toContain("sel=pois:way%2F161714451%3Fx%26y%23z");
		expect(decodeShareState(query).state.selection?.id).toBe(
			"way/161714451?x&y#z",
		);
	});

	test("an unshared point-filter centre is stripped with the survey centres", () => {
		const state = decodeShareState("?poicenter=107.6,16.4&poiradius=1").state;
		const mirrored = consentedShareState(state, {
			shared: "",
			link: centersKey([], null),
		});
		const query = encodeShareState(mirrored);
		expect(query).not.toContain("poicenter=");
		expect(query).toContain("poiradius=1");
	});
});

/* ------------------------------------------------- MAP-01 numeric centres */

const morin = { lon: 107.5902634, lat: 16.4666195 };
const dongBa = { lon: 107.5886452, lat: 16.4724473 };
const published = (() => {
	const load = (name: string) =>
		JSON.parse(
			readFileSync(
				new URL(`../../public/hue/${name}.geojson`, import.meta.url),
				"utf8",
			),
		) as GeoJSON.FeatureCollection;
	return filterPoints(
		{
			pois: load("pois"),
			companies: load("companies"),
			roads: load("roads"),
		},
		initialPoints,
	);
})();

function circleTotal(center: { lon: number; lat: number }) {
	const shape = surveyAnalysis(published, {
		centers: [center],
		radiusKm: 1,
		polygon: [],
	}).shapes[0];
	return {
		pois: shape.poiTotal,
		companies: shape.companyTotal,
		total: shape.poiTotal + shape.companyTotal,
		roadKm: Math.round(shape.roadKm * 100) / 100,
	};
}

test("MAP-01 · the two 1 km centres keep their own totals", () => {
	expect(circleTotal(morin)).toEqual({
		pois: 784,
		companies: 131,
		total: 915,
		roadKm: 75.56,
	});
	expect(circleTotal(dongBa)).toEqual({
		pois: 699,
		companies: 106,
		total: 805,
		roadKm: 68.45,
	});
});

test("MAP-01 · sharing the analysis area replays 915 or 805 by its explicit centre", () => {
	const link = (center: { lon: number; lat: number }) => {
		const state = {
			...decodeShareState("?sel=pois:way%2F161714451&industry=cafe").state,
			surveyCenters: [center],
			radiusKm: 1,
		};
		const decoded = decodeShareState(encodeShareState(state)).state;
		expect(decoded.surveyCenters).toEqual([center]);
		expect(decoded.selection?.id).toBe("way/161714451");
		expect(decoded.radiusKm).toBe(1);
		expect(decoded.industryKind).toBe("cafe");
		// The explicit centre beats the viewed market, so a clean tab keeps A's 915.
		expect(
			autoSurveyCenter({
				radiusKm: decoded.radiusKm,
				dataset: decoded.selection?.dataset ?? null,
				explicitCenters: decoded.surveyCenters,
				point: dongBa,
			}),
		).toBeNull();
		return decoded;
	};
	expect(circleTotal(link(morin).surveyCenters[0]).total).toBe(915);
	expect(circleTotal(link(dongBa).surveyCenters[0]).total).toBe(805);
});
