import { expect, test } from "bun:test";
import { GET as getPublicMarketActors } from "../../src/app/api/decision/market-actors/route";
import {
	GET as getInternalMarketActors,
	PATCH as patchInternalMarketActors,
	POST as postInternalMarketActors,
} from "../../src/app/api/internal/market-actors/route";

test("GET /api/decision/market-actors validates sector and geoIds query parameters", async () => {
	const badParam = await getPublicMarketActors(
		new Request("http://localhost/api/decision/market-actors?unknown=1"),
	);
	expect(badParam.status).toBe(400);

	const badSector = await getPublicMarketActors(
		new Request("http://localhost/api/decision/market-actors?sector=invalid"),
	);
	expect(badSector.status).toBe(400);

	const badGeoId = await getPublicMarketActors(
		new Request(
			"http://localhost/api/decision/market-actors?geoIds=not-a-uuid",
		),
	);
	expect(badGeoId.status).toBe(400);
});

test("internal market-actors endpoints enforce steward and reviewer tokens and HTTPS URL rules", async () => {
	const unauthGet = await getInternalMarketActors(
		new Request("http://localhost/api/internal/market-actors"),
	);
	expect(unauthGet.status).toBe(401);

	const prevSteward = process.env.RELEASE_STEWARD_TOKEN;
	const prevReviewer = process.env.RELEASE_REVIEWER_TOKEN;
	process.env.RELEASE_STEWARD_TOKEN =
		"steward-test-token-0123456789abcdef0123456789";
	process.env.RELEASE_REVIEWER_TOKEN =
		"reviewer-test-token-0123456789abcdef012345678";

	try {
		const stewardHeaders = {
			authorization: `Bearer ${process.env.RELEASE_STEWARD_TOKEN}`,
			"content-type": "application/json",
		};
		const reviewerHeaders = {
			authorization: `Bearer ${process.env.RELEASE_REVIEWER_TOKEN}`,
			"content-type": "application/json",
		};

		// Steward cannot call PATCH (reviewer only)
		const stewardPatch = await patchInternalMarketActors(
			new Request("http://localhost/api/internal/market-actors", {
				method: "PATCH",
				headers: stewardHeaders,
				body: JSON.stringify({
					actorId: "00000000-0000-4000-8000-000000000001",
					action: "verify",
					note: "Attempting self review.",
				}),
			}),
		);
		expect(stewardPatch.status).toBe(401);

		// Reviewer cannot call POST (steward only)
		const reviewerPost = await postInternalMarketActors(
			new Request("http://localhost/api/internal/market-actors", {
				method: "POST",
				headers: reviewerHeaders,
				body: JSON.stringify({}),
			}),
		);
		expect(reviewerPost.status).toBe(401);

		// Steward POST rejects insecure HTTP sourceUrl before hitting DB
		const invalidUrlPost = await postInternalMarketActors(
			new Request("http://localhost/api/internal/market-actors", {
				method: "POST",
				headers: stewardHeaders,
				body: JSON.stringify({
					geoId: "00000000-0000-4000-8000-000000000001",
					sector: "retail",
					actorKind: "competitor",
					name: "Insecure URL Actor",
					sourceName: "Registry",
					sourceUrl: "http://insecure.example.com",
					sourceLicense: "Public Official Registry",
				}),
			}),
		);
		expect(invalidUrlPost.status).toBe(400);
	} finally {
		process.env.RELEASE_STEWARD_TOKEN = prevSteward;
		process.env.RELEASE_REVIEWER_TOKEN = prevReviewer;
	}
});
