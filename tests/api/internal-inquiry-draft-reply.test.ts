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
	const prevSteward = process.env.RELEASE_STEWARD_TOKEN;
	process.env.RELEASE_STEWARD_TOKEN =
		"steward-test-token-0123456789abcdef0123456789";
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
		process.env.RELEASE_STEWARD_TOKEN = prevSteward;
	}
});
