import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
	createHueRouteClient,
	formatHueRouteSummary,
	type HueRoute,
} from "../../src/features/hue/hue-routing";
import type { Data } from "../../src/features/hue/model";
import {
	acceptFieldPhoto,
	fieldPhotoLimit,
	fieldPhotoMaxBytes,
} from "../../src/features/hue/studies/field-photo";
import {
	corridorsMissing,
	fieldCorridors,
	roadsWithin,
	stopCandidates,
} from "../../src/features/hue/studies/fieldwork-corridor";
import {
	addFieldStop,
	canStop,
	type FieldStop,
	fieldPlanSummary,
	fieldRouteBody,
	frontageLimitMetres,
	missingFieldTasks,
	moveFieldStop,
	readFieldPlan,
	readFootfallCount,
	readFrontageMetres,
	removeFieldStop,
	requestFieldRoute,
	resolveFieldPlan,
	setFieldStop,
	writeFieldPlan,
} from "../../src/features/hue/studies/fieldwork-plan";

const road = (
	id: string,
	name: string,
	coordinates: [number, number][],
	extra: Record<string, unknown> = {},
): GeoJSON.Feature => ({
	type: "Feature",
	properties: { id, name, kind: "residential", ...extra },
	geometry: { type: "LineString", coordinates },
});

const point = (
	id: string,
	name: string,
	coordinates: [number, number],
	extra: Record<string, unknown> = {},
): GeoJSON.Feature => ({
	type: "Feature",
	properties: { id, name, kind: "cafe", ward: "19789", ...extra },
	geometry: { type: "Point", coordinates },
});

/**
 * Cầu Trường Tiền runs north-south on lon 107.58 between lat 16.466 and 16.470 —
 * a 444 m span, so the two 250 m ends do not swallow each other. A long street
 * 11 m north of the north end passes close while both of its vertices sit
 * kilometres away, so the widened-box prefilter must not skip it.
 */
const bridges: GeoJSON.FeatureCollection = {
	type: "FeatureCollection",
	features: [
		road("way/1", "Cầu Trường Tiền", [
			[107.58, 16.466],
			[107.58, 16.47],
		]),
		road("way/2", "Lê Lợi", [
			[107.5799, 16.4701],
			[107.5801, 16.4701],
		]),
		road(
			"way/3",
			"Kiệt 12",
			[
				[107.5801, 16.4679],
				[107.5801, 16.4669],
			],
			{ kind: "service", alley: true, surface: "concrete" },
		),
		road(
			"way/4",
			"",
			[
				[107.5802, 16.4699],
				[107.5803, 16.4699],
			],
			{ kind: "service", alley: true },
		),
		road("way/5", "Đường dài", [
			[107.55, 16.4701],
			[107.62, 16.4701],
		]),
		road("way/6", "Xa lộ", [
			[107.6, 16.5],
			[107.61, 16.5],
		]),
	],
};

const data: Data = {
	roads: bridges,
	pois: {
		type: "FeatureCollection",
		features: [
			point("node/1", "Quán A", [107.58005, 16.47005]),
			point("node/2", "", [107.58005, 16.46605]),
			point("node/3", "Quán xa", [107.6, 16.5]),
		],
	},
	companies: {
		type: "FeatureCollection",
		features: [
			point("cmp/1", "Công ty mẫu", [107.58, 16.47], { sample: true }),
			point("cmp/2", "Chỉ rà soát", [107.58, 16.47], { sample: false }),
		],
	},
};

const liveRoute: HueRoute = {
	mode: "live",
	destinationId: "node/1",
	originId: "truong-tien",
	origin: [107.5787, 16.4638],
	destination: [107.58005, 16.47005],
	distanceMeters: 712,
	durationSeconds: 155,
	geometry: {
		type: "LineString",
		coordinates: [
			[107.5787, 16.4638],
			[107.58, 16.47],
		],
	},
	estimate: false,
	provider: "wemap",
	externalUrl:
		"https://www.google.com/maps/dir/?api=1&destination=16.470050%2C107.580050",
};

const estimateRoute: HueRoute = {
	...liveRoute,
	mode: "estimate",
	durationSeconds: null,
	geometry: {
		type: "LineString",
		coordinates: [liveRoute.origin, liveRoute.destination],
	},
	estimate: true,
	provider: "straight-line",
};

function answer(payload: unknown, status = 200) {
	return async () =>
		new Response(JSON.stringify(payload), {
			status,
			headers: { "content-type": "application/json" },
		});
}

describe("fieldwork corridor", () => {
	test("reads the actual bridge road, both 250 m ends and the streets inside them", () => {
		const [corridor] = fieldCorridors(data);
		expect(corridor?.name).toBe("Cầu Trường Tiền");
		expect(corridor?.spanKm).toBeGreaterThan(0.4);
		expect(corridor?.spanKm).toBeLessThan(0.5);
		expect(corridor?.north.coordinates.lat).toBeGreaterThan(
			corridor?.south.coordinates.lat ?? 0,
		);
		expect(corridor?.north.poiTotal).toBe(1);
		expect(corridor?.north.poiNamed).toBe(1);
		// An unnamed point counts in the total and never in the named subset.
		expect(corridor?.south.poiTotal).toBe(1);
		expect(corridor?.south.poiNamed).toBe(0);
		const northRoads = corridor?.north.roads.map((entry) => entry.name) ?? [];
		// The long street's own vertices sit kilometres away, so its presence proves
		// the widened-box prefilter did not drop a road that still passes close.
		expect(northRoads).toContain("Lê Lợi");
		expect(northRoads).toContain("Đường dài");
		expect(northRoads).not.toContain("Xa lộ");
		expect(corridor?.north.unnamedSegments).toBe(1);
		expect(
			corridor?.south.roads.find((entry) => entry.name === "Kiệt 12")?.alley,
		).toBe(true);
		expect(corridor?.south.roads.some((entry) => entry.name === "Xa lộ")).toBe(
			false,
		);
	});

	test("refuses to invent a corridor when the roads layer is absent", () => {
		expect(fieldCorridors({ pois: data.pois })).toEqual([]);
		expect(corridorsMissing({ pois: data.pois })).toEqual([]);
		expect(corridorsMissing(data)).toContain("Cầu Phú Xuân");
	});

	test("a named road group carries its class, alley flag and nearest distance", () => {
		const { roads } = roadsWithin(data, { lon: 107.58005, lat: 16.46605 }, 250);
		const alley = roads.find((entry) => entry.name === "Kiệt 12");
		expect(alley?.alley).toBe(true);
		expect(alley?.meters).toBeLessThan(120);
		expect(alley?.kind).toBe("service");
	});

	test("only a named point inside an end becomes a suggested stop", () => {
		const [corridor] = fieldCorridors(data);
		if (!corridor) throw new Error("corridor fixture changed");
		const ids = stopCandidates(data, corridor).map((candidate) => candidate.id);
		expect(ids).toEqual(["node/1"]);
	});
});

/** A sheet row with every local field at its empty value. */
const fieldStop = (id: string, patch: Partial<FieldStop> = {}): FieldStop => ({
	dataset: "pois",
	id,
	access: false,
	parking: false,
	delivery: "",
	rent: "",
	frontage: null,
	footfall: { morning: null, midday: null, evening: null },
	notes: "",
	...patch,
});

describe("fieldwork plan", () => {
	test("stores published references and on-site fields, nothing else", () => {
		const stops: FieldStop[] = [
			fieldStop("node/1", {
				access: true,
				delivery: "7–9h",
				rent: "12 triệu/tháng",
				frontage: 4.5,
				footfall: { morning: 12, midday: 30, evening: null },
				notes: "Cổng bên hông",
			}),
		];
		expect(readFieldPlan(writeFieldPlan(stops))).toEqual(stops);
		expect(readFieldPlan(null)).toEqual([]);
		expect(readFieldPlan("not json")).toEqual([]);
		expect(
			readFieldPlan(
				'[{"dataset":"companies","id":"cmp/1"},{"dataset":"pois"}]',
			),
		).toEqual([]);
	});

	test("reads a sheet written before rent, frontage and footfall existed", () => {
		const [old] = readFieldPlan(
			'[{"dataset":"pois","id":"node/1","access":true,"parking":false,"delivery":"7h","notes":"a"}]',
		);
		expect(old?.access).toBe(true);
		expect(old?.delivery).toBe("7h");
		expect(old?.rent).toBe("");
		expect(old?.frontage).toBeNull();
		expect(old?.footfall).toEqual({
			morning: null,
			midday: null,
			evening: null,
		});
	});

	test("keeps a count or a frontage only when it is a real on-site reading", () => {
		expect(readFootfallCount(" 12 ")).toBe(12);
		expect(readFootfallCount("0")).toBe(0);
		expect(readFootfallCount("")).toBeNull();
		expect(readFootfallCount("-3")).toBeNull();
		expect(readFootfallCount("12.5")).toBeNull();
		expect(readFootfallCount("99999")).toBeNull();
		expect(readFrontageMetres("4,5")).toBe(4.5);
		expect(readFrontageMetres("4.5")).toBe(4.5);
		expect(readFrontageMetres("4.5 m")).toBeNull();
		expect(readFrontageMetres("0")).toBeNull();
		expect(readFrontageMetres(String(frontageLimitMetres + 1))).toBeNull();
		expect(readFrontageMetres("")).toBeNull();
	});

	test("caps the sheet and clamps free text instead of keeping it whole", () => {
		const rows = Array.from({ length: 9 }, (_, index) =>
			fieldStop(`node/${index}`, {
				delivery: "x".repeat(200),
				rent: "z".repeat(200),
				notes: "y".repeat(900),
			}),
		);
		const parsed = readFieldPlan(JSON.stringify(rows));
		expect(parsed).toHaveLength(6);
		expect(parsed[0]?.delivery).toHaveLength(80);
		expect(parsed[0]?.rent).toHaveLength(80);
		expect(parsed[0]?.notes).toHaveLength(600);
	});

	test("reorders, removes and edits by published id", () => {
		const base = ["node/1", "node/2", "node/3"].map((id) => fieldStop(id));
		expect(moveFieldStop(base, "node/3", -1).map((stop) => stop.id)).toEqual([
			"node/1",
			"node/3",
			"node/2",
		]);
		expect(moveFieldStop(base, "node/1", -1).map((stop) => stop.id)).toEqual([
			"node/1",
			"node/2",
			"node/3",
		]);
		expect(removeFieldStop(base, "node/2").map((stop) => stop.id)).toEqual([
			"node/1",
			"node/3",
		]);
		const [edited] = setFieldStop(base, "node/1", {
			access: true,
			delivery: " 7–9h ",
			rent: " 12 triệu/tháng ",
			frontage: 4.5,
			footfall: { morning: 12 },
			notes: "bậc thềm",
		});
		expect(edited?.access).toBe(true);
		expect(edited?.delivery).toBe("7–9h");
		expect(edited?.rent).toBe("12 triệu/tháng");
		expect(edited?.frontage).toBe(4.5);
		expect(edited?.footfall).toEqual({
			morning: 12,
			midday: null,
			evening: null,
		});
		expect(missingFieldTasks(edited as FieldStop)).toEqual(["parking"]);
		expect(missingFieldTasks(fieldStop("node/9", { access: true }))).toEqual([
			"parking",
			"delivery",
			"frontage",
			"footfall",
			"notes",
		]);
		const [cleared] = setFieldStop([edited as FieldStop], "node/1", {
			frontage: null,
			footfall: { morning: null },
		});
		expect(cleared?.frontage).toBeNull();
		expect(cleared?.footfall).toEqual({
			morning: null,
			midday: null,
			evening: null,
		});
	});

	test("resolves names from the loaded layer and reports an id it cannot", () => {
		const stops: FieldStop[] = [
			fieldStop("node/1", {
				access: true,
				parking: true,
				delivery: "7h",
				notes: "a",
			}),
			fieldStop("node/gone"),
		];
		const plan = resolveFieldPlan(data, stops);
		expect(plan.rows).toHaveLength(1);
		expect(plan.rows[0]?.name).toBe("Quán A");
		expect(plan.rows[0]?.wardName).toBe("19789");
		expect(plan.missing).toEqual(["node/gone"]);
	});

	test("adds only a named published point, once, up to the limit", () => {
		const [named, unnamedFeature] = data.pois?.features ?? [];
		if (!named || !unnamedFeature) throw new Error("poi fixture changed");
		const selection = { dataset: "pois" as const, feature: named };
		expect(canStop(selection)).toBe(true);
		const unnamed = { dataset: "pois" as const, feature: unnamedFeature };
		expect(canStop(unnamed)).toBe(false);
		const once = addFieldStop([], selection);
		expect(once).toEqual([fieldStop("node/1")]);
		expect(addFieldStop(once, selection)).toHaveLength(1);
		expect(addFieldStop([], null)).toEqual([]);
	});
});

describe("fieldwork consent gate and route realism", () => {
	const destination = {
		id: "node/1",
		coordinates: { lon: 107.58005, lat: 16.47005 },
	};
	const origin = { kind: "preset" as const, id: "truong-tien" };

	test("sends nothing at all while consent is unticked", async () => {
		expect(fieldRouteBody({ destination, origin, consent: false })).toEqual({
			blocked: "consent",
		});
		let calls = 0;
		const outcome = await requestFieldRoute(
			{
				run: async () => {
					calls += 1;
					return { status: "ready", route: liveRoute };
				},
			},
			{ destination, origin, consent: false },
		);
		expect(outcome).toEqual({ status: "blocked", reason: "consent" });
		expect(calls).toBe(0);
	});

	test("with consent the body carries the published id and one origin only", () => {
		expect(fieldRouteBody({ destination, origin, consent: true })).toEqual({
			body: { destinationId: "node/1", originId: "truong-tien" },
		});
		expect(
			fieldRouteBody({
				destination,
				origin: {
					kind: "point",
					coordinates: { lon: 107.58005, lat: 16.47005 },
				},
				consent: true,
			}),
		).toEqual({
			body: { destinationId: "node/1", origin: [107.58005, 16.47005] },
		});
		expect(
			fieldRouteBody({
				destination,
				origin: { kind: "point", coordinates: { lon: 106, lat: 10 } },
				consent: true,
			}),
		).toEqual({ blocked: "origin" });
		expect(
			fieldRouteBody({ destination: null, origin, consent: true }),
		).toEqual({
			blocked: "destination",
		});
	});

	test("a live provider answer is drawn as a route, never as a straight line", async () => {
		const client = createHueRouteClient(answer({ data: liveRoute }));
		const outcome = await requestFieldRoute(client, {
			destination,
			origin,
			consent: true,
		});
		expect(outcome.status).toBe("ready");
		if (outcome.status !== "ready") return;
		expect(outcome.route.estimate).toBe(false);
		expect(outcome.route.provider).toBe("wemap");
		expect(outcome.route.durationSeconds).toBe(155);
		const summary = formatHueRouteSummary(outcome.route, "vi");
		expect(summary).toContain("712 m");
		expect(summary).not.toContain("chim bay");
	});

	test("an unavailable provider falls back to a labelled straight estimate", async () => {
		const client = createHueRouteClient(answer({ data: estimateRoute }));
		const outcome = await requestFieldRoute(client, {
			destination,
			origin,
			consent: true,
		});
		expect(outcome.status).toBe("ready");
		if (outcome.status !== "ready") return;
		expect(outcome.route.estimate).toBe(true);
		expect(outcome.route.durationSeconds).toBeNull();
		expect(outcome.route.geometry.coordinates).toHaveLength(2);
		expect(formatHueRouteSummary(outcome.route, "vi")).toContain("chim bay");
	});

	test("a refused request reports an error instead of drawing a route", async () => {
		const client = createHueRouteClient(answer({ error: "no" }, 503));
		expect(
			await requestFieldRoute(client, { destination, origin, consent: true }),
		).toEqual({ status: "error" });
	});

	test("drops a payload that is not the published route shape", async () => {
		const client = createHueRouteClient(
			answer({ data: { ...liveRoute, externalUrl: "https://example.com/" } }),
		);
		expect(
			await requestFieldRoute(client, { destination, origin, consent: true }),
		).toEqual({ status: "error" });
	});
});

describe("fieldwork summary", () => {
	test("states that it is local and unsent, and lists what is still open", () => {
		const stops: FieldStop[] = [
			fieldStop("node/1", {
				access: true,
				delivery: "7–9h",
				rent: "12 triệu/tháng",
				frontage: 4.5,
				footfall: { morning: 12, midday: 30, evening: null },
			}),
		];
		const { rows } = resolveFieldPlan(data, stops);
		const vi = fieldPlanSummary(
			rows,
			{
				bridge: "Cầu Trường Tiền",
				spanKm: 0.222,
				route: "712 m",
				photos: { "node/1": 2 },
			},
			"vi",
		);
		expect(vi).toContain("bản nháp");
		expect(vi).toContain("chưa gửi");
		expect(vi).toContain("Quán A");
		expect(vi).toContain("Cầu Trường Tiền");
		expect(vi).toContain("chưa ghi");
		expect(vi).toContain("4,5 m");
		expect(vi).toContain("12 triệu/tháng");
		expect(vi).toContain("sáng 12");
		expect(vi).toContain("Ảnh cục bộ: 2");
		expect(vi).toContain("Còn thiếu 2 mục");
		const en = fieldPlanSummary(
			rows,
			{ bridge: null, spanKm: null, route: null },
			"en",
		);
		expect(en).toContain("local draft, not sent");
		expect(en).toContain("2 checks still open across 1 stops");
		expect(
			fieldPlanSummary([], { bridge: null, spanKm: null, route: null }, "vi"),
		).toBe("");
	});

	test("carries no link and no photo data into the copied record", () => {
		const stops: FieldStop[] = [
			fieldStop("node/1", {
				rent: "12 triệu/tháng",
				frontage: 4.5,
				footfall: { morning: 12, midday: null, evening: null },
			}),
		];
		const { rows } = resolveFieldPlan(data, stops);
		const text = fieldPlanSummary(
			rows,
			{ bridge: null, spanKm: null, route: null, photos: { "node/1": 3 } },
			"en",
		);
		for (const forbidden of ["http", "blob:", "data:", "file:", "www."])
			expect(text).not.toContain(forbidden);
	});
});

describe("local fieldwork photos", () => {
	test("accepts an image of bounded size up to a fixed count", () => {
		expect(acceptFieldPhoto({ type: "image/jpeg", size: 1024 }, 0)).toEqual({
			ok: true,
		});
		expect(
			acceptFieldPhoto({ type: "application/pdf", size: 1024 }, 0),
		).toEqual({ ok: false, reason: "type" });
		expect(acceptFieldPhoto({ type: "image/png", size: 0 }, 0)).toEqual({
			ok: false,
			reason: "size",
		});
		expect(
			acceptFieldPhoto({ type: "image/png", size: fieldPhotoMaxBytes + 1 }, 0),
		).toEqual({ ok: false, reason: "size" });
		expect(
			acceptFieldPhoto({ type: "image/png", size: 1024 }, fieldPhotoLimit),
		).toEqual({ ok: false, reason: "limit" });
	});
});

describe("fieldwork privacy regression", () => {
	test("a route request carries published ids only, never a private reading", () => {
		const built = fieldRouteBody({
			destination: {
				id: "node/1",
				coordinates: { lon: 107.58005, lat: 16.47005 },
			},
			origin: { kind: "preset", id: "truong-tien" },
			consent: true,
		});
		if (!("body" in built)) throw new Error("fixture changed");
		expect(Object.keys(built.body).sort()).toEqual([
			"destinationId",
			"originId",
		]);
		const wire = JSON.stringify(built.body);
		for (const forbidden of ["rent", "frontage", "footfall", "12 triệu"])
			expect(wire).not.toContain(forbidden);
	});

	test("the stored sheet holds no image bytes and no link", () => {
		const stored = writeFieldPlan([
			fieldStop("node/1", { rent: "12 triệu/tháng", frontage: 4.5 }),
		]);
		for (const forbidden of ["blob:", "data:", "http"])
			expect(stored).not.toContain(forbidden);
	});

	test("the AI evidence builder cannot read the local sheet", () => {
		for (const file of ["study-ai-evidence", "study-ai-server"]) {
			const source = readFileSync(
				new URL(`../../src/features/hue/studies/${file}.ts`, import.meta.url),
				"utf8",
			);
			for (const name of [
				"fieldwork-plan",
				"field-photo",
				"FieldStop",
				"localStorage",
			])
				expect(source).not.toContain(name);
		}
	});
});
