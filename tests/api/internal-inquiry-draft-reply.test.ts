import { expect, test } from "bun:test";
import { POST } from "../../src/app/api/internal/inquiries/[referenceCode]/draft-reply/route";

test("POST /api/internal/inquiries/[referenceCode]/draft-reply requires steward authentication", async () => {
	const response = await POST(
		new Request(
			"http://localhost/api/internal/inquiries/INQ-2026-ABCD1234/draft-reply",
			{ method: "POST" },
		),
		{ params: Promise.resolve({ referenceCode: "INQ-2026-ABCD1234" }) },
	);
	expect(response.status).toBe(401);
});

test("POST /api/internal/inquiries/[referenceCode]/draft-reply validates query, referenceCode, and locale when authenticated", async () => {
	// Shared operator auth requires both distinct tokens and no named-operator config.
	const saved = {
		steward: process.env.RELEASE_STEWARD_TOKEN,
		reviewer: process.env.RELEASE_REVIEWER_TOKEN,
		operators: process.env.ECOM_OPERATORS,
		requireNamed: process.env.ECOM_REQUIRE_NAMED_OPERATORS,
	};
	process.env.RELEASE_STEWARD_TOKEN =
		"steward-test-token-0123456789abcdef0123456789";
	process.env.RELEASE_REVIEWER_TOKEN =
		"reviewer-test-token-0123456789abcdef012345678";
	delete process.env.ECOM_OPERATORS;
	delete process.env.ECOM_REQUIRE_NAMED_OPERATORS;
	try {
		const authHeader = {
			authorization: `Bearer ${process.env.RELEASE_STEWARD_TOKEN}`,
		};

		const badQuery = await POST(
			new Request(
				"http://localhost/api/internal/inquiries/INQ-2026-ABCD1234/draft-reply?extra=1",
				{ method: "POST", headers: authHeader },
			),
			{ params: Promise.resolve({ referenceCode: "INQ-2026-ABCD1234" }) },
		);
		expect(badQuery.status).toBe(400);

		const badRef = await POST(
			new Request(
				"http://localhost/api/internal/inquiries/NOT-A-VALID-REF/draft-reply",
				{ method: "POST", headers: authHeader },
			),
			{ params: Promise.resolve({ referenceCode: "NOT-A-VALID-REF" }) },
		);
		expect(badRef.status).toBe(404);

		const badLocale = await POST(
			new Request(
				"http://localhost/api/internal/inquiries/INQ-2026-ABCD1234/draft-reply",
				{
					method: "POST",
					headers: { ...authHeader, "content-type": "application/json" },
					body: JSON.stringify({ locale: "fr" }),
				},
			),
			{ params: Promise.resolve({ referenceCode: "INQ-2026-ABCD1234" }) },
		);
		expect(badLocale.status).toBe(400);
	} finally {
		for (const [name, value] of [
			["RELEASE_STEWARD_TOKEN", saved.steward],
			["RELEASE_REVIEWER_TOKEN", saved.reviewer],
			["ECOM_OPERATORS", saved.operators],
			["ECOM_REQUIRE_NAMED_OPERATORS", saved.requireNamed],
		] as const) {
			if (value === undefined) delete process.env[name];
			else process.env[name] = value;
		}
	}
});
