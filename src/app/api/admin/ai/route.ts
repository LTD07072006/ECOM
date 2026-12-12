import {
	cancelCodex,
	command,
	readAdmin,
	updateAdmin,
} from "../../../../features/ai/admin-gateway";
import {
	clearOperatorSessionCookie,
	createOperatorSessionCookie,
	extractOperatorSessionClaims,
	revokeOperatorSession,
	verifyOperatorToken,
	verifyRequestOperatorSession,
} from "../../../../features/releases/authorization";
import { boundedQuery, observeApi } from "../../../../lib/api-operations";
import { json, readBoundedJson } from "../../../../lib/http";

export const dynamic = "force-dynamic";
const denied = (status: number) => json({ ok: false }, { status });
function session(header: string) {
	return json(
		{ ok: true },
		{
			headers: {
				"Set-Cookie": header,
			},
		},
	);
}
function handle(request: Request) {
	return observeApi(
		request.method === "POST" ? "internal_auth" : "internal",
		request,
		async () => {
			if (!boundedQuery(request)) return denied(400);
			if (request.method !== "GET" && !request.headers.has("origin"))
				return denied(403);
			const cookie = request.headers.get("cookie");
			if (request.method === "DELETE") {
				const claims = extractOperatorSessionClaims(cookie, Date.now(), "ai");
				if (claims?.jti) {
					await revokeOperatorSession({ ...claims, jti: claims.jti });
					await cancelCodex(claims.jti).catch(() => {});
				}
				return session(clearOperatorSessionCookie("ai"));
			}
			if (
				!process.env.ECOM_AI_SETTINGS_DIR ||
				!process.env.CLIPROXY_MANAGEMENT_KEY
			)
				return denied(503);
			if (request.headers.has("authorization")) return denied(403);
			let payload: unknown;
			if (request.method === "POST") {
				const body = await readBoundedJson(request, 8192);
				if (!body.ok) return denied(body.status);
				payload = body.value;
				if (
					payload &&
					typeof payload === "object" &&
					"action" in payload &&
					payload.action === "login"
				) {
					const user =
						"token" in payload && typeof payload.token === "string"
							? verifyOperatorToken(payload.token)
							: null;
					if (user?.role !== "steward") return denied(403);
					const result = createOperatorSessionCookie(user, Date.now(), "ai");
					return result ? session(result.header) : denied(403);
				}
			}
			const identity = await verifyRequestOperatorSession(request, "ai");
			if (!identity) return denied(401);
			if (identity.role !== "steward") return denied(403);
			if (request.method === "GET") return json(await readAdmin());
			const parsed = command.safeParse(payload);
			if (!parsed.success) return denied(400);
			const claims = extractOperatorSessionClaims(cookie, Date.now(), "ai");
			if (!claims?.jti) return denied(401);
			const result = await updateAdmin(parsed.data, claims.jti);
			const status = typeof result === "number" ? result : 200;
			if (process.env.NODE_ENV === "production")
				console.info(
					JSON.stringify({
						event: "ai_admin",
						actor: identity.actor,
						action: parsed.data.action,
						status,
					}),
				);
			if (typeof result !== "number") return json(result);
			return status === 200 ? json({ ok: true }) : denied(status);
		},
		true,
	);
}
export function GET(request: Request) {
	return handle(request);
}
export function POST(request: Request) {
	return handle(request);
}
export function DELETE(request: Request) {
	return handle(request);
}
