import { z } from "zod";
import {
	consumeLoginToken,
	portalSessionCookie,
} from "../../../../../features/portal/identity";
import { boundedQuery, observeApi } from "../../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../../lib/http";

export const dynamic = "force-dynamic";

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
				.object({ token: z.string().max(64) })
				.safeParse(body.value);
			if (!parsed.success) return error("Token required.", 400);
			const result = await consumeLoginToken(parsed.data.token);
			if (!result)
				return error(
					"Liên kết đăng nhập không hợp lệ, đã dùng hoặc đã hết hạn.",
					401,
				);
			const response = json({ data: { signedIn: true } });
			response.headers.append(
				"Set-Cookie",
				portalSessionCookie(result.session, result.maxAge),
			);
			return response;
		},
		true,
	);
}
