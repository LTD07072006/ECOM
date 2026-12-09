import { expect, test } from "bun:test";
import { GET as getPublicMarketActors } from "../../src/app/api/decision/market-actors/route";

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
