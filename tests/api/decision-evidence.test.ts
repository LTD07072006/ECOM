import { afterEach, expect, spyOn, test } from "bun:test";
import { GET } from "../../src/app/api/decision/evidence/route";
import * as poolModule from "../../src/db/pool";
import * as surveyRepo from "../../src/features/decision/survey-evidence-repository";

let spy: ReturnType<
	typeof spyOn<typeof surveyRepo, "loadPublishedSurveyStudiesResult">
>;
let poolSpy: ReturnType<typeof spyOn<typeof poolModule, "databasePool">>;

afterEach(() => {
	spy?.mockRestore();
	poolSpy?.mockRestore();
});

function mockPoolBegin(begin: () => Promise<unknown>) {
	poolSpy = spyOn(poolModule, "databasePool").mockReturnValue({
		begin,
	} as never);
}

test("GET /api/decision/evidence returns explicit unavailable state when no survey is published (T04 absent)", async () => {
	spy = spyOn(surveyRepo, "loadPublishedSurveyStudiesResult").mockResolvedValue(
		{ status: "ok", studies: [] },
	);
	const response = await GET(
		new Request("http://localhost/api/decision/evidence?sector=retail"),
	);
	expect(response.status).toBe(200);
	const body = await response.json();
	expect(body.data).toEqual({
		status: "unavailable",
		reason: "no_published_survey",
		studies: [],
	});
});

test("GET /api/decision/evidence returns published survey metadata and aggregates (T04 present)", async () => {
	spy = spyOn(surveyRepo, "loadPublishedSurveyStudiesResult").mockResolvedValue(
		{
			status: "ok",
			studies: [
				{
					studyId: "20000000-0000-4000-8000-000000000001",
					code: "SURVEY-RETAIL-2025",
					sector: "retail",
					title: {
						vi: "Khảo sát nhu cầu bán lẻ 2025",
						en: "Retail Needs Study 2025",
					},
					segment: "Urban households",
					method: "Stratified CATI",
					sampleSize: 1200,
					periodStart: "2025-03-01",
					periodEnd: "2025-05-31",
					periodLabel: "Q2 2025",
					sourceName: "National Research Institute",
					sourceUrl: "https://nso.gov.vn/retail-study",
					isDemo: true,
					coveredGeoIds: ["10000000-0000-4000-8000-000000000002"],
					questions: [
						{
							questionId: "20000000-0000-4000-8000-000000000010",
							questionCode: "Q1_CHANNEL",
							prompt: {
								vi: "Kênh mua sắm ưu tiên",
								en: "Preferred retail channel",
							},
							responseType: "single_choice",
						},
					],
					aggregates: [
						{
							aggregateId: "20000000-0000-4000-8000-000000000020",
							questionId: "20000000-0000-4000-8000-000000000010",
							questionCode: "Q1_CHANNEL",
							geoId: "10000000-0000-4000-8000-000000000002",
							sampleSize: 600,
							optionLabel: "Modern trade",
							valuePercent: 64.5,
							valueNumeric: null,
							unit: "%",
							qualityStatus: "verified",
						},
					],
				},
			],
		},
	);

	const response = await GET(
		new Request(
			"http://localhost/api/decision/evidence?sector=retail&geoIds=10000000-0000-4000-8000-000000000002",
		),
	);
	expect(response.status).toBe(200);
	const body = await response.json();
	expect(body.data.status).toBe("synthetic");
	expect(body.data.studies[0]).toMatchObject({
		sampleSize: 1200,
		method: "Stratified CATI",
		periodStart: "2025-03-01",
		periodEnd: "2025-05-31",
		sourceName: "National Research Institute",
		isDemo: true,
	});
	expect(body.data.studies[0].questions[0].questionCode).toBe("Q1_CHANNEL");
});

test("GET /api/decision/evidence rejects invalid sectors or malformed UUIDs", async () => {
	expect(
		(
			await GET(
				new Request("http://localhost/api/decision/evidence?sector=unknown"),
			)
		).status,
	).toBe(400);
	expect(
		(
			await GET(
				new Request("http://localhost/api/decision/evidence?geoIds=not-a-uuid"),
			)
		).status,
	).toBe(400);
	expect(
		(
			await GET(
				new Request("http://localhost/api/decision/evidence?customerType=b2g"),
			)
		).status,
	).toBe(400);
});

test("GET /api/decision/evidence forwards customerType filter and includes §2.5 disclosures", async () => {
	spy = spyOn(surveyRepo, "loadPublishedSurveyStudiesResult").mockResolvedValue(
		{
			status: "ok",
			studies: [
				{
					studyId: "20000000-0000-4000-8000-000000000009",
					code: "SURVEY-WTP-2026",
					sector: "logistics",
					title: {
						vi: "Khảo sát khoảng giá sẵn sàng chi trả",
						en: "WTP Band Study",
					},
					segment: "B2B — Industrial parks",
					segmentProfile: {
						customerType: "b2b",
						geography: "Northern industrial parks",
						demographicsOrOrg: "Export manufacturers",
						behavior: "Quarterly logistics contracts",
						needsWants: "Cold-chain SLA compliance",
						buyerRole: "Logistics Manager",
					},
					method: "Structured B2B interview",
					sampleSize: 120,
					periodStart: "2026-01-01",
					periodEnd: "2026-06-30",
					periodLabel: "H1 2026",
					sourceName: "Pilot Research",
					sourceUrl: "https://example.test/wtp",
					isDemo: false,
					coveredGeoIds: ["10000000-0000-4000-8000-000000000002"],
					questions: [
						{
							questionId: "20000000-0000-4000-8000-000000000019",
							questionCode: "WILLINGNESS_TO_PAY_BAND",
							prompt: { vi: "Khoảng giá", en: "WTP band" },
							responseType: "scale",
						},
					],
					aggregates: [],
				},
			],
		},
	);

	const response = await GET(
		new Request(
			"http://localhost/api/decision/evidence?sector=logistics&customerType=b2b",
		),
	);
	expect(response.status).toBe(200);
	expect(spy).toHaveBeenCalledWith("logistics", undefined, "b2b");
	const body = await response.json();
	expect(body.meta.customerType).toBe("b2b");
	expect(body.data.studies[0].segmentProfile.customerType).toBe("b2b");
	expect(body.data.studies[0].disclosures[0]).toMatchObject({
		indicatorCode: "WILLINGNESS_TO_PAY_BAND",
		severity: "warning",
	});
});

test("a failed published-survey read is unavailable while an empty read is no_published_survey", async () => {
	// Both calls go through the real repository boundary; only the pool is mocked.
	mockPoolBegin(async () => []);
	const empty = await GET(
		new Request("http://localhost/api/decision/evidence?sector=retail"),
	);
	expect(empty.status).toBe(200);
	expect((await empty.json()).data).toEqual({
		status: "unavailable",
		reason: "no_published_survey",
		studies: [],
	});

	poolSpy.mockRestore();
	mockPoolBegin(async () => {
		throw new Error("lock timeout: relation market_entry.survey_studies");
	});
	const failed = await GET(
		new Request("http://localhost/api/decision/evidence?sector=retail"),
	);
	expect(failed.status).toBe(503);
	const body = await failed.json();
	expect(body).toEqual({
		error: "Customer needs evidence is temporarily unavailable.",
	});
	expect(JSON.stringify(body)).not.toContain("survey_studies");
	expect(JSON.stringify(body)).not.toContain("lock timeout");
	expect(JSON.stringify(body)).not.toContain("no_published_survey");
});
