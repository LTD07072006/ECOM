import { beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type {
	StudyAiFinanceEntry,
	StudyAiScope,
} from "../../src/features/hue/studies/study-ai";
import {
	buildStudyEvidence,
	checkStudyAnswer,
	composeStudyReply,
	numbersIn,
	outOfScopeWardNames,
	type PublishedStudyData,
	publicPointToleranceKm,
	studyAiFinanceLines,
	studyAiTotals,
} from "../../src/features/hue/studies/study-ai-evidence";
import {
	answerStudyQuestion,
	planStudyAiProvider,
	studyAiBodySchema,
} from "../../src/features/hue/studies/study-ai-server";

/* ------------------------------------------------------- published fixtures */

const collection = (
	features: Record<string, unknown>[],
): GeoJSON.FeatureCollection => ({
	type: "FeatureCollection",
	features: features as unknown as GeoJSON.Feature[],
});

const point = (
	id: string,
	name: string,
	kind: string,
	ward: string,
	lon: number,
	lat: number,
	sample = true,
) => ({
	type: "Feature",
	properties: { id, name, kind, ward, sample },
	geometry: { type: "Point", coordinates: [lon, lat] },
});

/** Cà phê Chân Cầu and Mọt are the two public example centres of the note. */
const A = { lon: 107.5616013, lat: 16.4539007 };
const B = { lon: 107.5983449, lat: 16.4695754 };

const fixture: PublishedStudyData = {
	version: "fixture-0001",
	wards: collection([
		{
			type: "Feature",
			properties: {
				code: "19789",
				id: "19789",
				name: "Phường Thuận Hóa",
				population: 98923,
				areaKm2: 7.57,
			},
			geometry: { type: "Polygon", coordinates: [] },
		},
		{
			type: "Feature",
			properties: {
				code: "19815",
				id: "19815",
				name: "Phường An Cựu",
				population: 55305,
				areaKm2: 16.71,
			},
			geometry: { type: "Polygon", coordinates: [] },
		},
	]),
	pois: collection([
		point("node/1", "Cà phê Chân Cầu", "cafe", "19789", A.lon, A.lat),
		point("node/2", "Quán Hai", "cafe", "19789", 107.562, 16.454),
		point("node/3", "Quán Ba", "restaurant", "19789", 107.5625, 16.4545),
		point("node/4", "", "cafe", "19815", 107.59, 16.47),
		point("node/5", "Mọt", "cafe", "19815", B.lon, B.lat),
	]),
	companies: collection([
		point("company/1", "Dịch vụ Một", "cafe", "19789", 107.5618, 16.4541, true),
		// A review-only row: it must never be counted nor named.
		point(
			"company/2",
			"Hồ sơ Chờ Duyệt",
			"cafe",
			"19789",
			107.5619,
			16.4542,
			false,
		),
	]),
};

const scope: StudyAiScope = {
	wards: ["19789"],
	centers: [A, B],
	industry: "cafe",
	radiusKm: 0.5,
};

const finance: StudyAiFinanceEntry = {
	rent: 30_000_000,
	fitOut: 200_000_000,
	payroll: 20_000_000,
	utilities: 5_000_000,
	operations: 5_000_000,
	price: 60_000,
	variableCost: 20_000,
	days: 30,
	orders: 40,
};

/* ------------------------------------------------------------- the payload */

describe("study ai request schema", () => {
	const base = {
		page: "compare",
		locale: "vi",
		question: "B có bao nhiêu quán cà phê?",
		consent: true,
		scope: {
			wards: ["19789"],
			centers: ["node/13764151602"],
			industry: "cafe",
			radiusKm: 0.5,
		},
	};

	test("strips a notes or contact field instead of forwarding it", () => {
		const parsed = studyAiBodySchema.parse({
			...base,
			notes: "khách quen, gọi trước",
			contact: "0905 123 456",
		});
		expect("notes" in parsed).toBe(false);
		expect("contact" in parsed).toBe(false);
		expect(JSON.stringify(parsed)).not.toContain("0905");
	});

	test("refuses a radius, a ward code, a centre count or a question outside the bound", () => {
		const bad = (patch: Record<string, unknown>) =>
			studyAiBodySchema.safeParse({ ...base, ...patch }).success;
		expect(bad({ scope: { ...base.scope, centers: [A] } })).toBe(false);
		expect(bad({ scope: { ...base.scope, radiusKm: 0.01 } })).toBe(false);
		expect(bad({ scope: { ...base.scope, radiusKm: 60 } })).toBe(false);
		expect(bad({ scope: { ...base.scope, wards: ["1978"] } })).toBe(false);
		expect(bad({ scope: { ...base.scope, industry: "factory" } })).toBe(false);
		expect(
			bad({
				scope: {
					...base.scope,
					centers: [A, B, A, B],
				},
			}),
		).toBe(false);
		expect(bad({ question: "x".repeat(501) })).toBe(false);
		expect(bad({ page: "dashboard" })).toBe(false);
	});
});

/* --------------------------------------------------------------- evidence */

describe("study ai evidence", () => {
	test("recounts the published totals and never the client's", () => {
		expect(studyAiTotals(fixture)).toEqual({
			wards: 2,
			pois: 5,
			namedPois: 4,
			companyRows: 2,
			companySample: 1,
			companyReview: 1,
		});
	});

	test("counts each circle separately, anchor included, and names the published point", () => {
		const evidence = buildStudyEvidence({
			page: "customers",
			locale: "vi",
			data: fixture,
			scope,
		});
		const [a, b] = evidence.centers;
		expect(a).toMatchObject({
			label: "A",
			publicId: "node/1",
			name: "Cà phê Chân Cầu",
			ward: "19789",
			wardName: "Phường Thuận Hóa",
			pois: 3,
			namedPois: 3,
			companies: 1,
			industry: 2,
		});
		expect(b).toMatchObject({
			label: "B",
			publicId: "node/5",
			name: "Mọt",
			pois: 1,
			industry: 1,
			companies: 0,
		});
		expect(evidence.wards[0]).toMatchObject({
			name: "Phường Thuận Hóa",
			population: 98923,
			pois: 3,
			namedPois: 3,
			companies: 1,
		});
	});

	test("keeps the review-only company row out of every figure and label", () => {
		const evidence = buildStudyEvidence({
			page: "customers",
			locale: "vi",
			data: fixture,
			scope,
		});
		expect(JSON.stringify(evidence)).not.toContain("Chờ Duyệt");
		expect(evidence.totals.companyReview).toBe(1);
	});

	test("sends no coordinate, and a taken centre keeps no name", () => {
		const taken = { lon: 107.58, lat: 16.46 };
		const evidence = buildStudyEvidence({
			page: "customers",
			locale: "vi",
			data: fixture,
			scope: { ...scope, centers: [taken] },
		});
		const json = JSON.stringify(evidence);
		expect(json).not.toContain("107.58");
		expect(json).not.toContain("16.46");
		expect(evidence.centers[0]).toMatchObject({
			publicId: null,
			name: null,
			pois: 0,
		});
		expect(evidence.dataGaps.join(" ")).toContain("không trùng điểm công khai");
	});

	test("a centre beyond the tolerance is not renamed", () => {
		const near = {
			lon: A.lon + 0.002,
			lat: A.lat + 0.002,
		};
		const evidence = buildStudyEvidence({
			page: "customers",
			locale: "vi",
			data: fixture,
			scope: { ...scope, centers: [near] },
		});
		expect(evidence.centers[0].publicId).toBeNull();
		expect(publicPointToleranceKm).toBeLessThan(0.3);
	});

	test("omits finance unless the caller passed it", () => {
		const withFinance = buildStudyEvidence({
			page: "compare",
			locale: "vi",
			data: fixture,
			scope,
			finance: [finance],
		});
		expect(withFinance.finance).toHaveLength(1);
		const without = buildStudyEvidence({
			page: "compare",
			locale: "vi",
			data: fixture,
			scope,
		});
		expect(without.finance).toHaveLength(0);
	});

	test("names the ward scope and the published limits", () => {
		const evidence = buildStudyEvidence({
			page: "heritage",
			locale: "vi",
			data: fixture,
			scope,
		});
		expect(evidence.citations.map((citation) => citation.id)).toContain(
			"unesco",
		);
		expect(evidence.limits.join(" ")).toContain("5 POI");
		expect(evidence.dataGaps.join(" ")).toContain("ranh bảo vệ");
	});

	test("grounds the model on the shared metric definitions, in both locales", () => {
		const vi = buildStudyEvidence({
			page: "customers",
			locale: "vi",
			data: fixture,
			scope,
		});
		const viLimits = vi.limits.join(" ");
		// The tourism category, the sample's provenance, coverage, population split.
		expect(viLimits).toContain("phân loại thị trường");
		expect(viLimits).toContain("pháp nhân");
		expect(viLimits).toContain("không phải độ tin cậy");
		expect(viLimits).toContain("hồ sơ sắp xếp");
		const en = buildStudyEvidence({
			page: "customers",
			locale: "en",
			data: fixture,
			scope,
		});
		const enLimits = en.limits.join(" ");
		expect(enLimits).toContain("market category");
		expect(enLimits).toContain("legal entity");
		expect(enLimits).toContain("not confidence");
		expect(enLimits).toContain("reorganisation");
	});
});

/* ---------------------------------------------------------------- finance */

describe("study ai finance", () => {
	test("rounds break-even up and keeps fitting-out out of the monthly cost", () => {
		const [line] = studyAiFinanceLines([finance]);
		expect(line.problem).toBeNull();
		expect(line.monthlyFixed).toBe(60_000_000);
		expect(line.contributionPerOrder).toBe(40_000);
		// 60,000,000 / 40,000 / 30 = 50 orders a day.
		expect(line.breakEvenOrdersPerDay).toBe(50);
		expect(line.gapOrders).toBe(-10);
		expect(line.fitOut).toBe(200_000_000);
		// The site loses 12,000,000 a month, so fitting-out never repays.
		expect(line.paybackMonths).toBeNull();
		// Rent may rise to 48,000,000 - 30,000,000 of other fixed cost.
		expect(line.rentCeiling).toBe(18_000_000);
	});

	test("reports a payback only when the month is in surplus", () => {
		const [line] = studyAiFinanceLines([{ ...finance, orders: 60 }]);
		expect(line.gapOrders).toBe(10);
		// 40,000 x 60 x 30 - 60,000,000 = 12,000,000 a month.
		expect(line.paybackMonths).toBeCloseTo(16.7, 1);
	});

	test("stops instead of inventing a result when a denominator is not positive", () => {
		const [flat] = studyAiFinanceLines([
			{ ...finance, price: 20_000, variableCost: 20_000 },
		]);
		expect(flat.problem).toBe("contribution");
		expect(flat.breakEvenOrdersPerDay).toBeNull();
		const [noDays] = studyAiFinanceLines([{ ...finance, days: 0 }]);
		expect(noDays.problem).toBe("days");
		const [missing] = studyAiFinanceLines([{ ...finance, rent: Number.NaN }]);
		expect(missing.problem).toBe("inputs");
	});
});

/* ----------------------------------------------------------------- checks */

describe("study ai answer checks", () => {
	const evidence = buildStudyEvidence({
		page: "compare",
		locale: "vi",
		data: fixture,
		scope,
		finance: [finance],
	});
	const outOfScope = outOfScopeWardNames(fixture, scope.wards);
	const check = (answer: string, citationIds: string[] = []) =>
		checkStudyAnswer({
			answer,
			citationIds,
			evidence,
			outOfScopeWards: outOfScope,
		});

	test("folds list markers and thousands separators instead of inventing numbers", () => {
		// A numbered list must not read as an invented figure.
		expect(numbersIn("1. Bước một\n2. Bước hai")).toEqual([]);
		expect(numbersIn("1.893 POI")).toContain(1893);
		expect(numbersIn("0,5 km")).toContain(0.5);
	});

	test("admits an answer whose numbers are all in the evidence", () => {
		const result = check(
			"Tâm B có 1 POI và 1 quán cà phê trong 0,5 km, tính cả mốc; hòa vốn 50 đơn/ngày.",
			["osm"],
		);
		expect(result.ok).toBe(true);
		if (result.ok) expect(result.citations.map((c) => c.id)).toEqual(["osm"]);
	});

	test("binds counts to the metric and location, not just the evidence number pool", () => {
		for (const answer of [
			"Tâm B có 98923 POI.",
			"Centre B has 3 POIs.",
			"Tâm A có 3 quán cà phê.",
			"Tâm B có 1 cơ sở thuộc mẫu.",
			"Phường Thuận Hóa có 3 người.",
			"Tâm A hòa vốn 40 đơn/ngày.",
		]) {
			expect(check(answer)).toMatchObject({ ok: false, problem: "numbers" });
		}
		expect(check("Centre A has 3 POIs and Centre B has 1 POI.").ok).toBe(true);
		expect(check("Phường Thuận Hóa có 98.923 người, 3 POI.").ok).toBe(true);
	});

	test("rejects a number the evidence does not carry", () => {
		const result = check("Tâm B có 42 quán cà phê trong 0,5 km.");
		expect(result).toMatchObject({ ok: false, problem: "numbers" });
	});

	test("does not read an out-of-scope ward name inside an ordinary word", () => {
		// "cần cứu" folds to "can cuu", which contains "an cuu" as plain text.
		const result = check("Tâm B cần cứu thêm số khách trong 0,5 km.");
		expect(result.ok).toBe(true);
	});

	test("rejects a ward the reader left out of the scope", () => {
		const result = check("Phường An Cựu có 3 POI nên nên khảo sát trước.");
		expect(result).toMatchObject({ ok: false, problem: "scope" });
	});

	test("allows naming Huế wards when no ward is selected (city-wide scope)", () => {
		expect(outOfScopeWardNames(fixture, [])).toEqual([]);
		expect(outOfScopeWardNames(fixture, ["19789"])).toContain("Phường An Cựu");
	});

	test("allows the active radius in metres before any centre is placed", () => {
		const cityWideEvidence = buildStudyEvidence({
			page: "map",
			locale: "vi",
			data: fixture,
			scope: { wards: [], centers: [], industry: "cafe", radiusKm: 0.5 },
		});
		const okResult = checkStudyAnswer({
			answer:
				"Bạn có thể bắt đầu khảo sát trong bán kính 500 m ở Phường Thuận Hóa.",
			citationIds: ["osm"],
			evidence: cityWideEvidence,
			outOfScopeWards: outOfScopeWardNames(fixture, []),
		});
		expect(okResult.ok).toBe(true);
		const badResult = checkStudyAnswer({
			answer: "Khu này có 42 quán cà phê.",
			citationIds: ["osm"],
			evidence: cityWideEvidence,
			outOfScopeWards: outOfScopeWardNames(fixture, []),
		});
		expect(badResult).toMatchObject({ ok: false, problem: "numbers" });
	});

	test("rejects a link that is not a citation", () => {
		const bad = check("Xem https://example.com/khong-co trong 0,5 km.");
		expect(bad).toMatchObject({ ok: false, problem: "links" });
		const good = check(
			"Nguồn: https://www.openstreetmap.org/copyright trong 0,5 km.",
		);
		expect(good.ok).toBe(true);
	});

	test("does not substitute unrelated citations when none match", () => {
		expect(check("Tâm B có 1 POI trong 0,5 km.", ["invented"])).toMatchObject({
			ok: false,
			problem: "links",
		});
	});
	test("drops an unknown citation id and keeps a known one", () => {
		const result = check("Tâm B có 1 POI trong 0,5 km.", ["osm", "invented"]);
		expect(result.ok).toBe(true);
		if (result.ok)
			expect(result.citations.map((citation) => citation.id)).toEqual(["osm"]);
	});

	test("rejects an empty answer", () => {
		expect(check("   ")).toMatchObject({ ok: false, problem: "empty" });
	});
});

/* --------------------------------------------------------------- fallback */

describe("study ai rule table", () => {
	const evidence = buildStudyEvidence({
		page: "compare",
		locale: "vi",
		data: fixture,
		scope,
		finance: [finance],
	});

	test("states the counts, the denominators and what is still missing", () => {
		const reply = composeStudyReply(evidence, "vi", "outage");
		expect(reply).toContain("Phường Thuận Hóa");
		expect(reply).toContain("50");
		expect(reply).toContain("0,5");
		expect(reply).toContain("Chưa có: số khách");
		expect(reply).toContain("Bước tiếp");
	});

	test("says nothing was sent when the reader has not consented", () => {
		const reply = composeStudyReply(evidence, "vi", "no-consent");
		expect(reply).toContain("Chưa đồng ý");
		expect(composeStudyReply(evidence, "en", "invalid")).toContain("rejected");
	});
});

/* --------------------------------------------------------------- provider */

describe("study ai provider plan", () => {
	const managedEnv = {
		NODE_ENV: "test",
		CLIPROXY_API_KEY: "test-key",
		CLIPROXY_BASE_URL: "https://gateway.example/v1",
		ECOM_AI_SETTINGS_DIR: "/tmp/ai",
	};

	test("uses the admin-selected aliases on a managed deployment", () => {
		const plan = planStudyAiProvider(managedEnv, ["custom-a/glm-5.3"]);
		expect(plan.kind).toBe("cliproxy");
		expect(plan.models).toEqual(["custom-a/glm-5.3"]);
		expect(JSON.stringify(plan.models)).not.toContain("test-key");
	});

	test("serves no model when the managed selection is empty", () => {
		expect(planStudyAiProvider(managedEnv, []).kind).toBe("none");
	});

	test("falls back to the environment provider off a managed deployment", () => {
		expect(
			planStudyAiProvider({ NODE_ENV: "test", ZAI_API_KEY: "k" }, null),
		).toMatchObject({ kind: "zai", models: ["glm-5.3"] });
		expect(
			planStudyAiProvider(
				{
					NODE_ENV: "test",
					ECOM_AI_CHAT_PROVIDER: "cliproxy",
					CLIPROXY_API_KEY: "k",
					CLIPROXY_BASE_URL: "https://gateway.example/v1",
					CLIPROXY_CHAT_MODELS: "zai/glm-5.3",
				},
				null,
			),
		).toMatchObject({ kind: "cliproxy", models: ["zai/glm-5.3"] });
		// A `custom-` alias needs the managed settings dir to be accepted at all.
		expect(
			planStudyAiProvider(
				{
					NODE_ENV: "test",
					ECOM_AI_CHAT_PROVIDER: "cliproxy",
					CLIPROXY_API_KEY: "k",
					CLIPROXY_BASE_URL: "https://gateway.example/v1",
					CLIPROXY_CHAT_MODELS: "custom-a/glm-5.3",
				},
				null,
			).kind,
		).toBe("none");
		expect(planStudyAiProvider({ NODE_ENV: "test" }, null).kind).toBe("none");
	});
});

/* ----------------------------------------------------- end-to-end, no net */

const MANAGED_ENV = {
	NODE_ENV: "test",
	CLIPROXY_API_KEY: "test-key",
	CLIPROXY_BASE_URL: "https://gateway.example/v1",
	ECOM_AI_SETTINGS_DIR: "/tmp/ai",
};

function modelReply(reply: Record<string, unknown>) {
	return new Response(
		JSON.stringify({
			model: "custom-a/glm-5.3",
			choices: [{ message: { content: JSON.stringify(reply) } }],
		}),
		{ status: 200, headers: { "content-type": "application/json" } },
	);
}

const asFetch = (
	impl: (url: string, init?: RequestInit) => Promise<Response>,
) => impl as unknown as typeof fetch;

const validReply = {
	answer: "Tâm B có 1 POI và 1 quán cà phê trong 0,5 km, tính cả mốc.",
	citationIds: ["osm"],
	dataGaps: [],
	suggestedFollowUps: ["Cần đếm khách theo ca."],
	suggestInquiry: false,
};

const baseRequest = {
	page: "customers" as const,
	locale: "vi" as const,
	question: "B có bao nhiêu quán cà phê?",
	consent: true,
	scope,
};

describe("study ai answer pipeline", () => {
	for (const [locale, question] of [
		["vi", "Cây nhị phân là gì?"],
		["en", "Explain binary search trees"],
		["en", "Write a Python function"],
		["vi", "Công thức nấu phở"],
	] as const) {
		test(`answers locally without streaming unrelated facts: ${question}`, async () => {
			const events: string[] = [];
			const result = await answerStudyQuestion(
				{
					request: { ...baseRequest, locale, question },
					anonymous: false,
					allowAi: true,
					onFacts: (text) => events.push(text),
				},
				{
					readPublished: async () => fixture,
					settings: async () => {
						events.push("settings");
						return [];
					},
				},
			);
			expect(events).toEqual([]);
			expect(result.model).toBe("off-topic");
			expect(result.answer).toContain(
				locale === "vi" ? "thị trường Huế" : "Huế market",
			);
			expect(result.answer.length).toBeLessThan(100);
			expect(result.actions).toEqual([]);
			expect(result.citations).toEqual([]);
		});
	}
	test("a natural city answer reveals POIs and the sample before completion", async () => {
		const frames: string[] = [];
		const result = await answerStudyQuestion(
			{
				request: {
					...baseRequest,
					scope: { ...scope, wards: [], centers: [] },
					question: "Huế có bao nhiêu POI và cơ sở?",
				},
				anonymous: false,
				allowAi: true,
				onFacts: (text) => frames.push(text),
			},
			{
				readPublished: async () => fixture,
				settings: async () => ["custom-a/glm-5.3"],
				envMap: MANAGED_ENV,
				fetchImpl: asFetch(async () => {
					const reply = JSON.stringify({
						...validReply,
						answer: "Huế có các POI. Các cơ sở thuộc mẫu chưa xác minh.",
					});
					const body = [
						reply.slice(0, reply.indexOf("Các cơ")),
						reply.slice(reply.indexOf("Các cơ")),
					]
						.map(
							(content) =>
								"data: " +
								JSON.stringify({ choices: [{ delta: { content } }] }) +
								"\n\n",
						)
						.join("");
					return new Response(body + "data: [DONE]\n", {
						headers: { "Content-Type": "text/event-stream" },
					});
				}),
			},
		);
		expect(result.aiUsed).toBe(true);
		expect(frames).toHaveLength(3);
		expect(frames[0]).not.toContain("POI");
		expect(frames[1]).toContain("POI");
		expect(frames[1]).not.toContain("cơ sở");
		expect(frames[2]).toContain("cơ sở thuộc mẫu");
	});
	test("rejects a real population misused as a POI count even after retry", async () => {
		const facts: string[] = [];
		const content = JSON.stringify({
			...validReply,
			answer: "Tâm B có 98923 POI.",
		});
		const frame = JSON.stringify({ choices: [{ delta: { content } }] });
		const result = await answerStudyQuestion(
			{
				request: baseRequest,
				anonymous: false,
				allowAi: true,
				onFacts: (text) => facts.push(text),
			},
			{
				readPublished: async () => fixture,
				settings: async () => ["custom-a/glm-5.3"],
				envMap: MANAGED_ENV,
				fetchImpl: asFetch(
					async () =>
						new Response(`data: ${frame}\n\ndata: [DONE]\n`, {
							headers: { "Content-Type": "text/event-stream" },
						}),
				),
			},
		);
		expect(result.reason).toBe("invalid");
		expect(facts[0]).toContain("1 POI tính cả mốc");
		expect(facts.join("")).not.toMatch(/98[.,]?923 POI/);
	});
	test("streams scope before provider, then finance and new facts without repeating or resetting on repair", async () => {
		const facts: string[] = [];
		let calls = 0;
		let advance = () => {};
		const result = await answerStudyQuestion(
			{
				request: { ...baseRequest, finance: [finance] },
				anonymous: false,
				allowAi: true,
				onFacts: (text) => {
					facts.push(text);
					advance();
				},
			},
			{
				readPublished: async () => fixture,
				settings: async () => ["custom-a/glm-5.3"],
				envMap: MANAGED_ENV,
				fetchImpl: asFetch(async (_, init) => {
					expect(JSON.parse(String(init?.body)).stream).toBe(true);
					const repair = ++calls === 2;
					if (!repair) expect(facts[0]).toContain("Tâm B");
					const first = repair
						? "Quanh tâm B có 1 POI. Hãy khảo sát. "
						: "Tâm A hòa vốn 50 đơn/ngày. ";
					const second = repair
						? "Không có số liệu về lượng khách."
						: "SECRET. 987654321 POI.";
					const raw = JSON.stringify({ ...validReply, answer: first + second });
					const cut = raw.indexOf(second);
					return new Response(
						new ReadableStream({
							start(controller) {
								function send(content: string) {
									const frame = JSON.stringify({
										choices: [{ delta: { content } }],
									});
									for (const byte of new TextEncoder().encode(
										`data: ${frame}\n\n`,
									))
										controller.enqueue(Uint8Array.of(byte));
								}
								function finish() {
									advance = () => {};
									controller.enqueue(
										new TextEncoder().encode("data: [DONE]\n"),
									);
									controller.close();
								}
								advance = () => {
									advance = finish;
									send(raw.slice(cut));
									if (!repair) finish();
								};
								send(raw.slice(0, cut));
							},
						}),
						{ headers: { "Content-Type": "text/event-stream" } },
					);
				}),
			},
		);
		expect(calls).toBe(2);
		expect(facts).toHaveLength(4);
		expect(facts[0]).not.toContain("hòa vốn");
		expect(facts[1]).toContain("hòa vốn 50");
		expect(facts[2]).toContain("Bước tiếp");
		expect(facts[3]).toContain("doanh thu");
		for (let i = 1; i < facts.length; i++)
			expect(facts[i]).toStartWith(facts[i - 1]);
		expect(facts[3].match(/Tâm B/g)).toHaveLength(1);
		expect(facts.join("")).not.toMatch(/SECRET|987654321/);
		expect(result.answer).toBe(
			"Quanh tâm B có 1 POI. Hãy khảo sát. Không có số liệu về lượng khách.",
		);
	});
	test("sends nothing without consent and still answers from the rule table", async () => {
		let called = 0;
		const answer = await answerStudyQuestion(
			{
				request: { ...baseRequest, consent: false },
				allowAi: true,
				anonymous: false,
			},
			{
				readPublished: async () => fixture,
				settings: async () => ["custom-a/glm-5.3"],
				envMap: MANAGED_ENV,
				fetchImpl: asFetch(async () => {
					called += 1;
					return modelReply(validReply);
				}),
			},
		);
		expect(called).toBe(0);
		expect(answer.aiUsed).toBe(false);
		expect(answer.model).toBe("grounded-rules");
		expect(answer.answer).toContain("Chưa đồng ý");
	});

	test("keeps typed money out of the evidence when consent is off", async () => {
		const answer = await answerStudyQuestion(
			{
				request: {
					...baseRequest,
					page: "compare",
					consent: false,
					finance: [finance],
				},
				allowAi: true,
				anonymous: false,
			},
			{
				readPublished: async () => fixture,
				settings: async () => ["custom-a/glm-5.3"],
				envMap: MANAGED_ENV,
				fetchImpl: asFetch(async () => modelReply(validReply)),
			},
		);
		expect(answer.evidence.finance).toHaveLength(0);
		expect(answer.answer).not.toContain("60.000.000");
	});

	test("sends the managed alias a summary with counts and no coordinates", async () => {
		const bodies: string[] = [];
		const answer = await answerStudyQuestion(
			{ request: baseRequest, allowAi: true, anonymous: false },
			{
				readPublished: async () => fixture,
				settings: async () => ["custom-a/glm-5.3"],
				envMap: MANAGED_ENV,
				fetchImpl: asFetch(async (_url, init) => {
					bodies.push(String(init?.body ?? ""));
					return modelReply(validReply);
				}),
			},
		);
		expect(answer.aiUsed).toBe(true);
		expect(answer.model).toBe("custom-a/glm-5.3");
		expect(answer.citations.map((citation) => citation.id)).toEqual(["osm"]);
		const body = bodies.join("\n");
		expect(body).toContain("Phường Thuận Hóa");
		expect(body).toContain("node/5");
		expect(body).not.toContain("107.5983449");
		expect(body).not.toContain("test-key");
	});

	test("masks personal identifiers before the provider sees the question", async () => {
		const bodies: string[] = [];
		const answer = await answerStudyQuestion(
			{
				request: {
					...baseRequest,
					question: "Gọi 0905 123 456 hỏi quán Mọt giúp em",
				},
				allowAi: true,
				anonymous: false,
			},
			{
				readPublished: async () => fixture,
				settings: async () => ["custom-a/glm-5.3"],
				envMap: MANAGED_ENV,
				fetchImpl: asFetch(async (_url, init) => {
					bodies.push(String(init?.body ?? ""));
					return modelReply(validReply);
				}),
			},
		);
		const body = bodies.join("\n");
		expect(body).not.toContain("0905 123 456");
		expect(body).toContain("đã ẩn");
		expect(answer.warnings.join(" ")).toContain("ẩn thông tin cá nhân");
	});

	test("rejects an invented number and answers from the rule table", async () => {
		const answer = await answerStudyQuestion(
			{ request: baseRequest, allowAi: true, anonymous: false },
			{
				readPublished: async () => fixture,
				settings: async () => ["custom-a/glm-5.3"],
				envMap: MANAGED_ENV,
				fetchImpl: asFetch(async () =>
					modelReply({ ...validReply, answer: "Tâm B có 42 quán cà phê." }),
				),
			},
		);
		expect(answer.aiUsed).toBe(false);
		expect(answer.answer).toContain("bị loại");
		expect(answer.answer).not.toContain("42");
	});

	test("auto-repairs a minor grounding slip in one retry and returns the grounded answer", async () => {
		let calls = 0;
		const answer = await answerStudyQuestion(
			{ request: baseRequest, allowAi: true, anonymous: false },
			{
				readPublished: async () => fixture,
				settings: async () => ["custom-a/glm-5.3"],
				envMap: MANAGED_ENV,
				fetchImpl: asFetch(async () => {
					calls += 1;
					return calls === 1
						? modelReply({
								...validReply,
								answer: "Gợi ý 7 bước xem xét tâm B trong 0,5 km.",
							})
						: modelReply({
								...validReply,
								answer: "Gợi ý bảy bước xem xét tâm B trong 0,5 km.",
							});
				}),
			},
		);
		expect(calls).toBe(2);
		expect(answer.aiUsed).toBe(true);
		expect(answer.answer).toContain("bảy bước");
	});

	test("falls back when the provider errors, returns nothing or times out", async () => {
		const failing: ((url: string, init?: RequestInit) => Promise<Response>)[] =
			[
				async () => {
					throw new Error("network down");
				},
				async () => new Response("nope", { status: 502 }),
				async () =>
					new Response(JSON.stringify({ choices: [] }), { status: 200 }),
			];
		for (const fetchImpl of failing) {
			const answer = await answerStudyQuestion(
				{ request: baseRequest, allowAi: true, anonymous: false },
				{
					readPublished: async () => fixture,
					settings: async () => ["custom-a/glm-5.3"],
					envMap: MANAGED_ENV,
					fetchImpl: asFetch(fetchImpl),
				},
			);
			expect(answer.aiUsed).toBe(false);
			expect(answer.answer).toContain("Không kết nối được");
			expect(answer.evidence.centers).toHaveLength(2);
		}
	});

	test("serves no model to an anonymous visitor when no public alias is set", async () => {
		// Only a `zai/` alias may answer a guest, so the gateway is never called.
		let called = 0;
		const answer = await answerStudyQuestion(
			{ request: baseRequest, allowAi: true, anonymous: true },
			{
				readPublished: async () => fixture,
				settings: async () => ["custom-a/glm-5.3"],
				envMap: MANAGED_ENV,
				fetchImpl: asFetch(async () => {
					called += 1;
					return modelReply(validReply);
				}),
			},
		);
		expect(called).toBe(0);
		expect(answer.aiUsed).toBe(false);
		expect(answer.answer).toContain("Không kết nối được");
	});

	test("answers from the rules when the deployment serves no model at all", async () => {
		const answer = await answerStudyQuestion(
			{ request: baseRequest, allowAi: false, anonymous: false },
			{ readPublished: async () => fixture, envMap: { NODE_ENV: "test" } },
		);
		expect(answer.aiUsed).toBe(false);
		expect(answer.answer).toContain("chưa được cấu hình");
		expect(answer.actions.map((action) => action.id)).toContain("map");
	});
});

/* ------------------------------------------------ the real published files */

describe("published Huế layers", () => {
	let data: PublishedStudyData;

	beforeAll(() => {
		const read = (file: string) =>
			JSON.parse(
				readFileSync(join(process.cwd(), "public", "hue", file), "utf8"),
			) as GeoJSON.FeatureCollection;
		data = {
			version: "test",
			wards: read("wards.geojson"),
			pois: read("pois.geojson"),
			companies: read("companies.geojson"),
		};
	});

	test("recounts 2.935 POIs, 1.754 named and 772 of 951 company rows", () => {
		const totals = studyAiTotals(data);
		expect(totals.wards).toBe(40);
		expect(totals.pois).toBe(2935);
		expect(totals.namedPois).toBe(1754);
		expect(totals.companyRows).toBe(951);
		expect(totals.companySample).toBe(772);
		expect(totals.companyReview).toBe(179);
	});

	test("matches the four scans of the note at 5 km and 500 m", () => {
		const evidence = buildStudyEvidence({
			page: "customers",
			locale: "vi",
			data,
			scope: {
				wards: ["19789"],
				centers: [A, B],
				industry: "cafe",
				radiusKm: 5,
			},
		});
		const [a, b] = evidence.centers;
		expect(a).toMatchObject({ pois: 1893, industry: 268 });
		expect(b).toMatchObject({ pois: 1850, industry: 266 });

		const narrow = buildStudyEvidence({
			page: "customers",
			locale: "vi",
			data,
			scope: {
				wards: ["19789"],
				centers: [A, B],
				industry: "cafe",
				radiusKm: 0.5,
			},
		});
		expect(narrow.centers[0]).toMatchObject({ pois: 8, industry: 1 });
		expect(narrow.centers[1]).toMatchObject({ pois: 377, industry: 41 });
		expect(
			buildStudyEvidence({
				page: "customers",
				locale: "vi",
				data,
				scope: { ...scope, centers: [B], industry: "tourism", radiusKm: 0.5 },
			}).centers[0].industry,
		).toBe(11);
	});

	test("resolves the two public example centres to their published ids", () => {
		const evidence = buildStudyEvidence({
			page: "compare",
			locale: "vi",
			data,
			scope: { ...scope, centers: [A, B] },
		});
		expect(evidence.centers[0]).toMatchObject({
			publicId: "node/13764151602",
			name: "Cà phê Chân Cầu",
		});
		expect(evidence.centers[1]).toMatchObject({
			publicId: "node/9852477504",
			name: "Mọt",
		});
		expect(JSON.stringify(evidence)).not.toContain("107.5616013");
		expect(evidence.wards[0]).toMatchObject({
			name: "Phường Thuận Hóa",
			population: 98923,
			pois: 977,
		});
	});
});
