import { expect, test } from "bun:test";
import {
	composeDeterministicReply,
	extractChatContext,
} from "../../src/features/ai/investor-chat-intent";
import {
	createMarketActorSchema,
	type PublicMarketActor,
	reviewMarketActorSchema,
	summarizeMarketActors,
} from "../../src/features/decision/market-actors";

const VALID_GEO_ID = "00000000-0000-4000-8000-000000000001";
const OTHER_GEO_ID = "00000000-0000-4000-8000-000000000002";

function makeVerifiedActor(
	overrides: Partial<PublicMarketActor> = {},
): PublicMarketActor {
	return {
		actorId: "00000000-0000-4000-8000-000000000101",
		geoId: VALID_GEO_ID,
		provinceCode: "01",
		provinceName: "Ha Noi",
		sector: "retail",
		actorKind: "competitor",
		name: "Verified Retail Operator A",
		address: "Hoan Kiem, Ha Noi",
		latitude: 21.0285,
		longitude: 105.8542,
		channelPresence: "omnichannel",
		sourceName: "National Business Registration Portal",
		sourceUrl: "https://dangkykinhdoanh.gov.vn/example",
		sourceLicense: "Public Official Registry",
		licenseVerified: true,
		isDemo: false,
		verificationStatus: "verified",
		verifiedAt: "2026-12-01T00:00:00.000Z",
		...overrides,
	};
}

test("createMarketActorSchema validates HTTPS URLs and paired coordinates", () => {
	const ok = createMarketActorSchema.safeParse({
		geoId: VALID_GEO_ID,
		sector: "retail",
		actorKind: "competitor",
		name: "Sample Retailer",
		latitude: 21.02,
		longitude: 105.85,
		channelPresence: "omnichannel",
		sourceName: "Official Registry",
		sourceUrl: "https://dangkykinhdoanh.gov.vn/record/1",
		sourceLicense: "Public Official Registry",
		licenseVerified: true,
		isDemo: false,
	});
	expect(ok.success).toBe(true);

	const httpRejected = createMarketActorSchema.safeParse({
		geoId: VALID_GEO_ID,
		sector: "retail",
		actorKind: "competitor",
		name: "Sample Retailer",
		sourceName: "Official Registry",
		sourceUrl: "http://example.com/insecure",
		sourceLicense: "Public Official Registry",
	});
	expect(httpRejected.success).toBe(false);

	const unpairedCoords = createMarketActorSchema.safeParse({
		geoId: VALID_GEO_ID,
		sector: "retail",
		actorKind: "distributor",
		name: "Sample Distributor",
		latitude: 21.02,
		sourceName: "Official Registry",
		sourceUrl: "https://dangkykinhdoanh.gov.vn/record/2",
		sourceLicense: "Public Official Registry",
	});
	expect(unpairedCoords.success).toBe(false);
});

test("reviewMarketActorSchema enforces action enum and minimum note length", () => {
	const ok = reviewMarketActorSchema.safeParse({
		actorId: VALID_GEO_ID,
		action: "verify",
		note: "Verified source URL and official registry license.",
	});
	expect(ok.success).toBe(true);

	const shortNote = reviewMarketActorSchema.safeParse({
		actorId: VALID_GEO_ID,
		action: "verify",
		note: "short",
	});
	expect(shortNote.success).toBe(false);
});

test("summarizeMarketActors explains missing verification and source rights", () => {
	const summary = summarizeMarketActors(
		[
			makeVerifiedActor({ isDemo: true }),
			makeVerifiedActor({ licenseVerified: false }),
			makeVerifiedActor({ verificationStatus: "draft" }),
		],
		{ sector: "retail", selectedGeoIds: [VALID_GEO_ID, OTHER_GEO_ID] },
	);

	expect(summary.status).toBe("unavailable");
	expect(summary.totalVerified).toBe(0);
	expect(summary.missingGeoIds).toEqual([VALID_GEO_ID, OTHER_GEO_ID]);
	expect(summary.disclosure.vi).toContain("xác minh độc lập");
	expect(summary.disclosure.vi).toContain("quyền sử dụng nguồn");
	expect(summary.disclosure.en).toContain("independent verification");
	for (const text of [summary.disclosure.vi, summary.disclosure.en])
		expect(text).not.toMatch(/\b(M03|R4)\b/);
});

test("summarizeMarketActors groups verified actors by kind, channel, and province gap", () => {
	const summary = summarizeMarketActors(
		[
			makeVerifiedActor({
				actorKind: "competitor",
				channelPresence: "omnichannel",
			}),
			makeVerifiedActor({
				actorId: "00000000-0000-4000-8000-000000000102",
				actorKind: "distributor",
				channelPresence: "b2b_direct",
			}),
		],
		{ sector: "retail", selectedGeoIds: [VALID_GEO_ID, OTHER_GEO_ID] },
	);

	expect(summary.status).toBe("available");
	expect(summary.totalVerified).toBe(2);
	expect(summary.byKind.competitor).toBe(1);
	expect(summary.byKind.distributor).toBe(1);
	expect(summary.byChannel.omnichannel).toBe(1);
	expect(summary.byChannel.b2b_direct).toBe(1);
	expect(summary.coveredGeoIds).toEqual([VALID_GEO_ID]);
	expect(summary.missingGeoIds).toEqual([OTHER_GEO_ID]);
});

test("competition answers disclose unavailable verified records without internal codes", () => {
	const context = extractChatContext([
		{
			role: "user",
			content:
				"Tìm đối thủ cạnh tranh và nhà phân phối ngành bán lẻ tại Hà Nội",
		},
	]);
	expect(context.intents).toContain("competition");

	const reply = composeDeterministicReply(
		context,
		{
			provinces: [],
			parcels: [],
			legalItems: [],
			incentives: [],
			surveys: [],
			marketActors: [],
			citations: [],
			dataGaps: [],
			geographyIds: [],
			geographyLabels: [],
		},
		"vi",
	);
	expect(reply.answer).toContain("xác minh độc lập");
	expect(reply.answer).toContain("quyền sử dụng nguồn");
	expect(reply.answer).not.toMatch(/\b(M03|R4)\b/);
});
