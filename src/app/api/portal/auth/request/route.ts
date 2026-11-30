import { z } from "zod";
import { requestLoginLink } from "../../../../../features/portal/identity";
import { boundedQuery, observeApi } from "../../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../../lib/http";

export const dynamic = "force-dynamic";

// Same response whether or not the address is known (no account enumeration).
export function POST(request: Request) {
	return observeApi(
		"inquiries",
		request,
		async () => {
			if (!boundedQuery(request))
				return error("Invalid query parameters.", 400);
			const body = await readBoundedJson(request, 1024);
			if (!body.ok) return error(body.message, body.status);
			const parsed = z
				.object({ email: z.string().max(254) })
				.safeParse(body.value);
			if (!parsed.success) return error("Email required.", 400);
			const { devLink } = await requestLoginLink(
				parsed.data.email,
				new URL(request.url).origin,
			);
			return json(
				{ data: { sent: true, ...(devLink ? { devLink } : {}) } },
				{ status: 202 },
			);
		},
		true,
	);
}
