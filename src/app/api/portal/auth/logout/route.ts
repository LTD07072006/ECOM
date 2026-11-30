import {
	clearPortalSessionCookie,
	endPortalSession,
	PORTAL_SESSION_COOKIE,
} from "../../../../../features/portal/identity";
import { boundedQuery, observeApi } from "../../../../../lib/api-operations";
import { error, json } from "../../../../../lib/http";

export const dynamic = "force-dynamic";

export function POST(request: Request) {
	return observeApi(
		"internal",
		request,
		async () => {
			if (!boundedQuery(request))
				return error("Invalid query parameters.", 400);
			const cookie = request.headers.get("cookie") ?? "";
			const session = cookie
				.split(";")
				.map((p) => p.trim())
				.find((p) => p.startsWith(`${PORTAL_SESSION_COOKIE}=`))
				?.slice(PORTAL_SESSION_COOKIE.length + 1);
			await endPortalSession(session ?? null);
			const response = json({ data: { signedOut: true } });
			response.headers.append("Set-Cookie", clearPortalSessionCookie());
			return response;
		},
		true,
	);
}
