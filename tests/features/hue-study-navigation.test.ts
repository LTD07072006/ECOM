import { beforeEach, describe, expect, test } from "bun:test";
import {
	datasetPaths,
	datasetUrl,
} from "../../src/features/hue/dataset-loading";
import {
	demoCenters,
	readStoredStudy,
	resetStudyAttempts,
	retryStudyLayers,
	studyAttempts,
	studyHeadings,
	studyKey,
	studyRoutes,
	studyScope,
	studyTitles,
	storeStudyScope,
	type StudyScope,
} from "../../src/features/hue/studies/study";
import {
	type StudyAiScope,
	askStudyAi,
	readStudyAiRequest,
	studyAiPages,
} from "../../src/features/hue/studies/study-ai";

/* ------------------------------------------------------- retry and reuse */

const key = (layer: keyof typeof datasetPaths) =>
	datasetUrl(datasetPaths[layer], "v1", studyAttempts()[layer] ?? 0);

describe("study layer retry", () => {
	beforeEach(() => resetStudyAttempts());

	test("a retry asks again only for the layer that failed", () => {
		const before = {
			city: key("city"),
			wards: key("wards"),
			pois: key("pois"),
			companies: key("companies"),
			roads: key("roads"),
		};
		retryStudyLayers(["companies"]);
		expect(key("companies")).toBe(`${datasetPaths.companies}?v=v1&retry=1`);
		// Every other URL is byte-identical, so the loader's published body is
		// reused instead of being downloaded again.
		expect(key("city")).toBe(before.city);
		expect(key("wards")).toBe(before.wards);
		expect(key("pois")).toBe(before.pois);
		// A POI failure must never pull the 14 MB road file again.
		expect(key("roads")).toBe(before.roads);
	});

	test("counters outlive the route change and never restart at zero", () => {
		expect(studyAttempts()).toEqual({});
		const after = retryStudyLayers(["pois"]);
		expect(after).toEqual({ pois: 1 });
		// A later mount reads this module state, so it asks for the URL that
		// worked, not the one that served the bad body.
		expect(studyAttempts()).toBe(after);
		retryStudyLayers(["pois"]);
		expect(studyAttempts()).toEqual({ pois: 2 });
		expect(key("pois")).toBe(`${datasetPaths.pois}?v=v1&retry=2`);
	});

	test("nothing failed, nothing changes", () => {
		const idle = retryStudyLayers(["pois"]);
		// Identity, not just equality: the loader effect keys on this object and
		// must not re-subscribe five layers for nothing.
		expect(retryStudyLayers([])).toBe(idle);
	});

	test("a roads failure retries only roads", () => {
		const healthy = key("pois");
		expect(retryStudyLayers(["roads"])).toEqual({ roads: 1 });
		expect(key("pois")).toBe(healthy);
		expect(key("roads")).toBe(`${datasetPaths.roads}?v=v1&retry=1`);
	});
});

/* -------------------------------------------------------- tab handoff */

function memoryStore(initial: Record<string, string> = {}) {
	const map = new Map(Object.entries(initial));
	return {
		map,
		getItem: (name: string) => map.get(name) ?? null,
		setItem: (name: string, value: string) => void map.set(name, value),
	};
}

const enteredFinance = [
	{
		rent: 15_000_000,
		fitOut: 120_000_000,
		payroll: 40_000_000,
		utilities: 6_000_000,
		operations: 9_000_000,
		price: 35_000,
		variableCost: 12_000,
		days: 30,
		orders: 60,
	},
];

const scopeWithMoney: StudyScope = {
	wards: ["19789"],
	centers: demoCenters,
	industry: "cafe",
	radiusKm: 2,
	finance: enteredFinance,
};

describe("study tab handoff", () => {
	test("money typed into the comparison is never written as text", () => {
		const store = memoryStore();
		storeStudyScope(() => store, scopeWithMoney);
		const raw = store.map.get(studyKey) ?? "";
		expect(raw).not.toContain("rent");
		expect(JSON.parse(raw)).toEqual({
			wards: ["19789"],
			centers: demoCenters,
			industry: "cafe",
			radiusKm: 2,
		});
	});

	test("what comes back is sanitised again, so a hand-edited store cannot widen it", () => {
		const store = memoryStore({
			[studyKey]: JSON.stringify({
				wards: ["19789", "not-a-ward", "19789"],
				centers: [{ lon: 500, lat: 0 }, demoCenters[0]],
				industry: "evil",
				radiusKm: -1,
			}),
		});
		expect(
			studyScope(
				"",
				readStoredStudy(() => store),
			),
		).toEqual({
			wards: ["19789"],
			centers: [demoCenters[0]],
			industry: "cafe",
			radiusKm: 0.5,
		});
	});

	test("a disabled or corrupt store reads empty instead of throwing", () => {
		expect(
			readStoredStudy(() => {
				throw new DOMException("denied", "SecurityError");
			}),
		).toBeNull();
		expect(
			readStoredStudy(() => memoryStore({ [studyKey]: "{not json" })),
		).toBeNull();
		expect(readStoredStudy(() => memoryStore({ [studyKey]: "[]" }))).toBeNull();
		expect(readStoredStudy(() => memoryStore())).toBeNull();
		expect(() =>
			storeStudyScope(() => {
				throw new DOMException("denied", "SecurityError");
			}, scopeWithMoney),
		).not.toThrow();
	});
});

/* ------------------------------------------------------------- routes */

describe("study routes", () => {
	test("one table drives the route, its title and its heading", () => {
		expect([...studyRoutes].sort()).toEqual([...studyAiPages].sort());
		expect(new Set(studyRoutes).size).toBe(studyRoutes.length);
		for (const route of studyRoutes) {
			expect(studyTitles[route].every((label) => label.length > 0)).toBe(true);
			expect(studyHeadings[route].every((label) => label.length > 0)).toBe(
				true,
			);
		}
	});

	test("the header's next link always lands on a page that exists", () => {
		for (const route of studyRoutes) {
			const next =
				studyRoutes[(studyRoutes.indexOf(route) + 1) % studyRoutes.length];
			expect(studyRoutes).toContain(next);
			expect(studyTitles[next].length).toBe(2);
		}
		expect(
			studyRoutes[(studyRoutes.indexOf("heritage") + 1) % studyRoutes.length],
		).toBe("atlas");
	});
});

/* --------------------------------------------------------------- ask */

const aiScope: StudyAiScope = {
	wards: ["19789"],
	centers: [],
	industry: "cafe",
	radiusKm: 0.5,
};

function question() {
	const request = readStudyAiRequest(
		"compare",
		"vi",
		"Phường này có bao nhiêu quán cà phê?",
		false,
		aiScope,
	);
	if (!request) throw new Error("fixture question must be accepted");
	return request;
}

describe("study ai cancellation", () => {
	test("the question carries a signal so leaving the page stops it", async () => {
		let seen: AbortSignal | undefined;
		const controller = new AbortController();
		const fetchImpl = (async (_url: string, init?: RequestInit) => {
			seen = init?.signal ?? undefined;
			return new Response(JSON.stringify({ data: {} }), {
				status: 200,
				headers: { "content-type": "application/json" },
			});
		}) as unknown as typeof fetch;
		const reply = await askStudyAi(
			question(),
			fetchImpl,
			{},
			controller.signal,
		);
		expect(seen).toBe(controller.signal);
		// `{}` is not an answer, so the widget shows an error rather than a blank.
		expect(reply.ok).toBe(false);
	});

	test("an aborted request settles as an error, never as an answer", async () => {
		const controller = new AbortController();
		const fetchImpl = ((_url: string, init?: RequestInit) =>
			new Promise((_resolve, reject) => {
				init?.signal?.addEventListener("abort", () =>
					reject(new Error("aborted")),
				);
				controller.abort();
			})) as unknown as typeof fetch;
		const reply = await askStudyAi(
			question(),
			fetchImpl,
			{},
			controller.signal,
		);
		expect(controller.signal.aborted).toBe(true);
		expect(reply.ok).toBe(false);
	});
});
