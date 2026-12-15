import { describe, expect, test } from "bun:test";
import {
	decodeShareState,
	defaultShareState,
	encodeShareState,
	maxSurveyCenters,
	type ShareState,
	shareUrl,
} from "../../src/features/hue/share-state";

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
		expect(encodeShareState(defaultShareState())).toBe("");
		expect(
			shareUrl("https://example.test/hue?utm=x#top", defaultShareState()),
		).toBe("https://example.test/hue");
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
