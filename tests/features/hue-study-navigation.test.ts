import { describe, expect, test } from "bun:test";
import {
	demoCenters,
	readStoredStudy,
	retryStudyLayers,
	type StudyScope,
	storeStudyScope,
	studyHeadings,
	studyKey,
	studyRoutes,
	studyScope,
	studyTitles,
} from "../../src/features/hue/studies/study";
import {
	askStudyAi,
	readStudyAiRequest,
	type StudyAiScope,
	studyAiPages,
} from "../../src/features/hue/studies/study-ai";

/* ------------------------------------------------------- retry and reuse */

test("only failed study layers get new retry URLs", () => {
	const attempts = { pois: 1, roads: 1 };
	expect(retryStudyLayers(attempts, ["companies", "pois"])).toEqual({
		pois: 2,
		roads: 1,
		companies: 1,
	});
	expect(retryStudyLayers(attempts, ["roads"])).toEqual({ pois: 1, roads: 2 });
	expect(retryStudyLayers(attempts, [])).toBe(attempts);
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
			expect(new Headers(init?.headers).get("accept")).toBe(
				"application/x-ndjson",
			);
			seen = init?.signal ?? undefined;
			controller.abort();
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
		expect(seen?.aborted).toBe(true);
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
