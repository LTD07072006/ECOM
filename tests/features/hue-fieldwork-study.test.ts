import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { nudgeCoordinates as nudgeWgs84 } from "../../src/features/hue/coordinates";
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
	addCustomFieldStop,
	addFieldStop,
	areFallbackSitesInPlan,
	buildFieldworkHandoffHref,
	canRouteStop,
	canStop,
	clearFieldworkHandoff,
	customStopId,
	defaultSiteChecklist,
	type FieldStop,
	fieldPlanSummary,
	fieldRouteBody,
	fieldRouteOffline,
	fieldWardLabel,
	frontageLimitMetres,
	mergeCompareHandoffStops,
	missingFieldTasks,
	missingSiteVerificationTasks,
	moveFieldStop,
	parseCompareUrlFallback,
	readFieldPlan,
	readFieldworkHandoff,
	readFootfallCount,
	readFrontageMetres,
	removeFieldStop,
	requestFieldRoute,
	resolveFieldPlan,
	saveFieldworkHandoff,
	setFieldStop,
	urlFallbackToHandoff,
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
	test("published, labelled and unnamed pins can all be measured locally within Huế", () => {
		const coordinates = { lon: 107.5616013, lat: 16.4539007 };
		for (const stop of [
			{
				id: "node/13764151602",
				name: "Cà phê Chân Cầu",
				isCustom: false,
				coordinates,
			},
			{ id: "custom:b", name: "Điểm khảo sát", isCustom: true, coordinates },
			{ id: "custom:c", name: "", isCustom: true, coordinates },
		]) {
			expect(canRouteStop(stop)).toBe(true);
			expect(
				canRouteStop({ ...stop, coordinates: { lon: NaN, lat: 16.45 } }),
			).toBe(false);
			expect(canRouteStop({ ...stop, coordinates: { lon: 0, lat: 0 } })).toBe(
				false,
			);
		}
	});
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

	test("prints one ward prefix, never a doubled one", () => {
		const stops: FieldStop[] = [
			{
				dataset: "custom",
				id: customStopId("C", { lon: 107.58005, lat: 16.47005 }),
				access: false,
				parking: false,
				delivery: "",
				rent: "",
				frontage: null,
				footfall: { morning: null, midday: null, evening: null },
				notes: "",
				mapAttributes: {
					source: "map",
					slot: "C",
					poiId: null,
					name: "Ghim C",
					coordinates: { lon: 107.58005, lat: 16.47005 },
					ward: "19789",
					wardName: "Phường Thuận Hóa",
				},
			},
		];
		const { rows } = resolveFieldPlan(data, stops);
		expect(rows[0]?.wardName).toBe("Phường Thuận Hóa");
		const options = { bridge: null, spanKm: null, route: null };
		const vi = fieldPlanSummary(rows, options, "vi");
		expect(vi).toContain("Phường Thuận Hóa");
		expect(vi).not.toContain("phường Phường");
		const en = fieldPlanSummary(rows, options, "en");
		expect(en).toContain("Phường Thuận Hóa");
		expect(en).not.toContain("ward Phường");
		// A bare name still gets the generic tag, once.
		expect(fieldWardLabel("Thuận Hóa", "vi")).toBe("phường Thuận Hóa");
		expect(fieldWardLabel("Thuận Hóa", "en")).toBe("ward Thuận Hóa");
		expect(fieldWardLabel("xã Hương Thủy", "vi")).toBe("xã Hương Thủy");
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

describe("fieldwork V5 layout", () => {
	test("keeps the map and stop/survey panel split on desktop and stacks on mobile", () => {
		const css = readFileSync("src/features/hue/studies/fieldwork.css", "utf8");
		expect(css).toContain(".fieldwork .study-grid");
		expect(css).toContain("minmax(0, 1.5fr) minmax(20rem, 0.9fr)");
		expect(css).toContain("@media (max-width: 58rem)");
		expect(css).toContain("fieldwork-photo-count");
	});

	test("renders a truthful local photo count rather than promising six persisted files", () => {
		const component = readFileSync(
			"src/features/hue/studies/Fieldwork.tsx",
			"utf8",
		);
		expect(component).toContain("{photos.length}/{fieldPhotoLimit}");
		expect(component).toContain("fieldPhotoLimit");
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

describe("P1.4 · Compare → Fieldwork handoff & custom/nudged stops", () => {
	function memoryStorage() {
		const map = new Map<string, string>();
		return {
			getItem: (key: string) => map.get(key) ?? null,
			setItem: (key: string, value: string) => {
				map.set(key, value);
			},
			removeItem: (key: string) => {
				map.delete(key);
			},
		};
	}

	test("buildFieldworkHandoffHref preserves spatial context and NEVER leaks private financial numbers", () => {
		const dirtyInput = {
			sites: [
				{
					slot: "A" as const,
					poiId: "node/1",
					name: "Cà phê Chân Cầu",
					coordinates: { lon: 107.5616013, lat: 16.4539007 },
					ward: "19789",
					checklist: defaultSiteChecklist("vi"),
				},
				{
					slot: "B" as const,
					poiId: null,
					name: "Ghim dịch 20 m",
					coordinates: { lon: 107.5983449, lat: 16.4695754 },
				},
				{
					slot: "C" as const,
					poiId: null,
					name: "Điểm C tùy chỉnh",
					coordinates: { lon: 107.58005, lat: 16.47005 },
				},
			],
			industry: "cafe" as const,
			radiusKm: 0.5,
			wards: ["19789"],
			// Simulate accidental private finance fields attached to the object
			rent: 12_000_000,
			fitOut: 120_000_000,
			payroll: 15_000_000,
			orders: 80,
			finance: [{ rent: 16_000_000, fitOut: 120_000_000 }],
		};

		const href = buildFieldworkHandoffHref(dirtyInput);
		expect(href.startsWith("/hue/fieldwork?")).toBe(true);
		expect(href).toContain("from=compare");
		expect(href).toContain("industry=cafe");
		expect(href).toContain("radius=0.5");
		expect(href).toContain("ward=19789");
		expect(href).not.toContain("%25");
		expect(new URL(href, "http://localhost").searchParams.get("survey")).toBe(
			"107.5616013,16.4539007;107.5983449,16.4695754;107.58005,16.47005",
		);

		for (const forbidden of [
			"rent",
			"fitOut",
			"payroll",
			"utilities",
			"operations",
			"price",
			"variableCost",
			"orders",
			"finance",
			"12000000",
			"120000000",
			"16000000",
		]) {
			expect(href).not.toContain(forbidden);
		}
	});

	test("buildFieldworkHandoffHref keeps A;B;C slot order, dedups coords, and skips invalid points", () => {
		const href = buildFieldworkHandoffHref({
			sites: [
				{
					slot: "C",
					coordinates: { lon: 107.58005, lat: 16.47005 },
				},
				{
					slot: "A",
					coordinates: { lon: 107.5616013, lat: 16.4539007 },
				},
				{
					slot: "B",
					coordinates: { lon: 107.5616013, lat: 16.4539007 },
				},
			],
			industry: "cafe",
			radiusKm: 0.5,
		});
		expect(new URL(href, "http://localhost").searchParams.get("survey")).toBe(
			"107.5616013,16.4539007;107.58005,16.47005",
		);

		const invalidHref = buildFieldworkHandoffHref({
			sites: [
				{
					slot: "A",
					coordinates: { lon: 107.5616013, lat: 16.4539007 },
				},
				{
					slot: "B",
					coordinates: { lon: Number.NaN, lat: 16.4695754 },
				},
			],
			industry: "cafe",
			radiusKm: 0.5,
		});
		expect(
			new URL(invalidHref, "http://localhost").searchParams.get("survey"),
		).toBe("107.5616013,16.4539007");
	});

	test("saveFieldworkHandoff / readFieldworkHandoff round-trips A/B/C sites and strips private finance keys", () => {
		const session = memoryStorage();
		const local = memoryStorage();
		const checklist = defaultSiteChecklist("vi");

		const saved = saveFieldworkHandoff(
			{
				sites: [
					{
						slot: "A",
						poiId: "node/1",
						name: "Quán A",
						coordinates: { lon: 107.58005, lat: 16.47005 },
						ward: "19789",
						checklist,
					},
					{
						slot: "B",
						poiId: null,
						name: "Mặt bằng dịch ghim B",
						coordinates: { lon: 107.5983449, lat: 16.4695754 },
						ward: "19789",
						checklist: ["Kiểm tra chỗ đậu xe", "Đo mặt tiền"],
					},
					{
						slot: "C",
						poiId: null,
						name: "Điểm khảo sát C",
						coordinates: { lon: 107.5616013, lat: 16.4539007 },
					},
				],
				industry: "restaurant",
				radiusKm: 0.75,
				...({ rent: 15_000_000, fitOut: 200_000_000 } as Record<
					string,
					unknown
				>),
			},
			{ session, local },
		);
		expect(saved).toBe(true);

		const restored = readFieldworkHandoff({ session, local });
		expect(restored).not.toBeNull();
		expect(restored?.industry).toBe("restaurant");
		expect(restored?.radiusKm).toBe(0.75);
		expect(restored?.sites).toHaveLength(3);
		expect(restored?.sites.map((s) => s.slot)).toEqual(["A", "B", "C"]);
		expect(restored?.sites[0]?.poiId).toBe("node/1");
		expect(restored?.sites[1]?.poiId).toBeNull();
		expect(JSON.stringify(restored)).not.toContain("15000000");
		expect(JSON.stringify(restored)).not.toContain("fitOut");

		clearFieldworkHandoff({ session, local });
		expect(readFieldworkHandoff({ session, local })).toBeNull();
	});

	test("custom/nudged Compare sites resolve with distinct source:map vs source:field and round-trip storage", () => {
		const session = memoryStorage();
		saveFieldworkHandoff(
			{
				sites: [
					{
						slot: "A",
						poiId: "node/1",
						name: "Quán A",
						coordinates: { lon: 107.58005, lat: 16.47005 },
						ward: "19789",
						checklist: defaultSiteChecklist("vi"),
					},
					{
						slot: "B",
						poiId: null,
						name: "Mặt bằng dịch 20 m",
						coordinates: { lon: 107.582, lat: 16.468 },
						ward: "19789",
						checklist: ["Hỏi tình trạng ngập"],
					},
				],
				industry: "cafe",
				radiusKm: 0.5,
			},
			session,
		);

		const handoff = readFieldworkHandoff(session);
		if (!handoff) throw new Error("handoff expected");

		// Pre-existing field note on node/1 must be preserved during merge!
		const existing: FieldStop[] = [
			fieldStop("node/1", { notes: "Ghi chú cũ tại chỗ" }),
		];
		const merged = mergeCompareHandoffStops(existing, handoff);
		expect(merged).toHaveLength(2);
		expect(merged[0]?.notes).toBe("Ghi chú cũ tại chỗ");
		expect(merged[1]?.dataset).toBe("custom");
		expect(merged[1]?.mapAttributes?.source).toBe("map");
		expect(merged[1]?.mapAttributes?.poiId).toBeNull();

		// Record site-specific field observations on the custom stop
		const customId = merged[1]?.id as string;
		const updated = setFieldStop(merged, customId, {
			access: true,
			parking: true,
			frontage: 5.2,
			approachDirection: "1 chiều từ cầu Trường Tiền",
			surveyedAt: "2026-12-18 09:30",
			floodStatus: "localized",
		});

		expect(missingSiteVerificationTasks(updated[1] as FieldStop)).toEqual([]);
		expect(missingSiteVerificationTasks(updated[0] as FieldStop)).toEqual([
			"frontage",
			"parking",
			"approachDirection",
			"access",
			"surveyedAt",
			"floodStatus",
		]);

		// Round-trip through localStorage serialization
		const roundTripped = readFieldPlan(writeFieldPlan(updated));
		expect(roundTripped).toHaveLength(2);
		expect(roundTripped[1]?.dataset).toBe("custom");
		expect(roundTripped[1]?.approachDirection).toBe(
			"1 chiều từ cầu Trường Tiền",
		);
		expect(roundTripped[1]?.surveyedAt).toBe("2026-12-18 09:30");
		expect(roundTripped[1]?.floodStatus).toBe("localized");
		expect(roundTripped[1]?.mapAttributes?.source).toBe("map");

		// Resolve plan: custom stop resolves without being dropped into `missing`
		const resolved = resolveFieldPlan(data, roundTripped);
		expect(resolved.missing).toEqual([]);
		expect(resolved.rows).toHaveLength(2);
		const customRow = resolved.rows[1];
		expect(customRow?.isCustom).toBe(true);
		expect(customRow?.mapSource.source).toBe("map");
		expect(customRow?.mapSource.slot).toBe("B");
		expect(customRow?.mapSource.poiId).toBeNull();
		expect(customRow?.fieldSource.source).toBe("field");
		expect(customRow?.fieldSource.approachDirection).toBe(
			"1 chiều từ cầu Trường Tiền",
		);
		expect(customRow?.fieldSource.surveyedAt).toBe("2026-12-18 09:30");
		expect(customRow?.fieldSource.floodStatus).toBe("localized");

		// Custom stop is blocked from published-POI-only server route, but offline straight line works!
		expect(
			fieldRouteBody({
				destination: {
					id: customRow?.id as string,
					coordinates: customRow?.coordinates as { lon: number; lat: number },
					isCustom: true,
				},
				origin: { kind: "preset", id: "truong-tien" },
				consent: true,
			}),
		).toEqual({ blocked: "destination" });
		const offline = fieldRouteOffline({
			destination: {
				id: customRow?.id as string,
				coordinates: customRow?.coordinates as { lon: number; lat: number },
				isCustom: true,
			},
			origin: { kind: "preset", id: "truong-tien" },
			consent: false,
		});
		expect(offline.status).toBe("ready");

		// Summary distinguishes map attributes from field observations
		const summaryVi = fieldPlanSummary(
			resolved.rows,
			{ bridge: null, spanKm: null, route: null },
			"vi",
		);
		expect(summaryVi).toContain("[B] Mặt bằng dịch 20 m");
		expect(summaryVi).toContain("[Bản đồ]");
		expect(summaryVi).toContain("Hướng tiếp cận: 1 chiều từ cầu Trường Tiền");
		expect(summaryVi).toContain("Ngày giờ khảo sát: 2026-12-18 09:30");
		expect(summaryVi).toContain("Ngập cục bộ khi mưa lớn");

		// Adding same custom stop again deduplicates
		const dup = addCustomFieldStop(updated, {
			slot: "B",
			poiId: null,
			name: "Mặt bằng dịch 20 m",
			coordinates: { lon: 107.582, lat: 16.468 },
		});
		expect(dup).toHaveLength(2);
	});
});

describe("P0.2 · preferred site handoff, clean-session URL recovery & WGS84 nudge", () => {
	function localMemoryStorage() {
		const map = new Map<string, string>();
		return {
			getItem: (key: string) => map.get(key) ?? null,
			setItem: (key: string, value: string) => {
				map.set(key, value);
			},
			removeItem: (key: string) => {
				map.delete(key);
			},
		};
	}

	test("validates preferredSlot and preferredSiteId without reordering stops or marking visited", () => {
		const session = localMemoryStorage();
		const siteA = {
			slot: "A" as const,
			poiId: "node/1",
			name: "Quán A",
			coordinates: { lon: 107.58005, lat: 16.47005 },
		};
		const siteB = {
			slot: "B" as const,
			poiId: null,
			name: "Ghim B",
			coordinates: { lon: 107.582, lat: 16.468 },
		};
		const customIdB = customStopId("B", siteB.coordinates);

		saveFieldworkHandoff(
			{
				sites: [siteA, siteB],
				industry: "cafe",
				radiusKm: 0.5,
				preferredSlot: "B",
				preferredSiteId: customIdB,
			},
			session,
		);
		const restored = readFieldworkHandoff(session);
		if (!restored) throw new Error("expected restored handoff");
		expect(restored.preferredSlot).toBe("B");
		expect(restored.preferredSiteId).toBe(customIdB);
		// Sites keep their original A, B order!
		expect(restored.sites.map((s) => s.slot)).toEqual(["A", "B"]);

		// Merging never reorders or marks visited
		const merged = mergeCompareHandoffStops([], restored);
		expect(merged.map((s) => s.id)).toEqual(["node/1", customIdB]);
		expect(merged.every((s) => !s.access && !s.parking && !s.surveyedAt)).toBe(
			true,
		);

		// Invalid preferredSlot / preferredSiteId are dropped
		saveFieldworkHandoff(
			{
				sites: [siteA, siteB],
				industry: "cafe",
				radiusKm: 0.5,
				preferredSlot: "C",
				preferredSiteId: "node/does-not-exist",
			},
			session,
		);
		const stripped = readFieldworkHandoff(session);
		expect(stripped?.preferredSlot).toBeUndefined();
		expect(stripped?.preferredSiteId).toBeUndefined();

		// buildFieldworkHandoffHref includes non-private prefer slot letter only when valid
		const hrefValid = buildFieldworkHandoffHref({
			sites: [siteA, siteB],
			industry: "cafe",
			radiusKm: 0.5,
			preferredSlot: "B",
		});
		expect(hrefValid).toContain("prefer=B");
		const hrefInvalid = buildFieldworkHandoffHref({
			sites: [siteA, siteB],
			industry: "cafe",
			radiusKm: 0.5,
			preferredSlot: "C",
		});
		expect(hrefInvalid).not.toContain("prefer=");
	});

	test("parseCompareUrlFallback allowlists public params, validates Huế bounds, deduplicates, and ignores private costs", () => {
		expect(
			parseCompareUrlFallback("?industry=cafe&survey=107.58,16.47"),
		).toBeNull();

		const query =
			"?from=compare&industry=restaurant&radius=0.75&ward=19789&survey=107.58005,16.47005;107.5800504,16.4700504;105.8542,21.0285;bad-coord;107.582,16.468&prefer=B&rent=99999999&fitOut=500000000&score=88&orders=120";
		const preview = parseCompareUrlFallback(query, data);
		expect(preview).not.toBeNull();
		expect(preview?.industry).toBe("restaurant");
		expect(preview?.radiusKm).toBe(0.75);
		expect(preview?.wards).toEqual(["19789"]);
		// Deduplicated identical coord + rejected Hanoi & bad-coord
		expect(preview?.sites).toHaveLength(2);
		expect(preview?.rejectedCount).toBe(2);
		expect(preview?.sites[0]?.slot).toBe("A");
		expect(preview?.sites[0]?.poiId).toBe("node/1");
		expect(preview?.sites[0]?.name).toBe("Quán A");
		expect(preview?.sites[1]?.slot).toBe("B");
		expect(preview?.preferredSlot).toBe("B");

		const serialized = JSON.stringify(preview);
		expect(serialized).not.toContain("99999999");
		expect(serialized).not.toContain("500000000");
		expect(serialized).not.toContain("rent");
		expect(serialized).not.toContain("score");
		expect(serialized).not.toContain("orders");
		expect(serialized).not.toContain("fitOut");
	});

	test("URL recovery rejects non-[ABC] prefer, detects duplicates by ID or 1e-6 deg, and preserves drafts on merge", () => {
		const preview = parseCompareUrlFallback(
			"?from=compare&industry=cafe&radius=0.5&survey=107.58005,16.47005;107.582,16.468&prefer=Z",
			data,
		);
		expect(preview?.preferredSlot).toBeUndefined();
		if (!preview) throw new Error("expected preview");

		// Pre-existing draft note on node/1 must be preserved when merging from recovery
		const existing: FieldStop[] = [
			fieldStop("node/1", { notes: "Giữ nguyên ghi chú thực địa" }),
		];
		const existingPlan = resolveFieldPlan(data, existing);
		expect(areFallbackSitesInPlan(existing, existingPlan.rows, preview)).toBe(
			false,
		);

		const handoff = urlFallbackToHandoff(preview, defaultSiteChecklist("vi"));
		if (!handoff) throw new Error("expected handoff");
		const merged = mergeCompareHandoffStops(existing, handoff);
		expect(merged).toHaveLength(2);
		expect(merged[0]?.notes).toBe("Giữ nguyên ghi chú thực địa");

		// Once both stops exist (even within 1e-6 deg), duplicate prevention reports true
		const mergedPlan = resolveFieldPlan(data, merged);
		expect(areFallbackSitesInPlan(merged, mergedPlan.rows, preview)).toBe(true);
	});

	test("WGS84 ellipsoid nudgeCoordinates shifts north/east and returns cleanly when undone", () => {
		const [eastLon, sameLat] = nudgeWgs84(107.5886, 16.469, 0, 10);
		expect(eastLon).toBeGreaterThan(107.5886);
		expect(sameLat).toBe(16.469);
		const [backLon, backLat] = nudgeWgs84(eastLon, sameLat, 0, -10);
		expect(Math.abs(backLon - 107.5886)).toBeLessThanOrEqual(1e-6);
		expect(Math.abs(backLat - 16.469)).toBeLessThanOrEqual(1e-6);
	});
});
