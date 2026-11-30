import { z } from "zod";
import {
	MEMO_TOKEN_PATTERN,
	memoSessionCookie,
	unlockMemoShare,
} from "../../../../../features/memo/shares";
import { boundedQuery, observeApi } from "../../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../../lib/http";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ password: z.string().min(1).max(128) });

export async function POST(
	request: Request,
	{ params }: { params: Promise<{ token: string }> },
) {
	return observeApi(
		"inquiries",
		request,
		async () => {
			if (!boundedQuery(request))
				return error("Invalid query parameters.", 400);
			const { token } = await params;
			if (!MEMO_TOKEN_PATTERN.test(token)) return error("Not found.", 404);
			const body = await readBoundedJson(request, 1024);
			if (!body.ok) return error(body.message, body.status);
			const parsed = bodySchema.safeParse(body.value);
			if (!parsed.success) return error("Password required.", 400);
			const result = await unlockMemoShare(token, parsed.data.password);
			if (!result.ok) {
				if (result.reason === "not_found")
					return error(
						"Liên kết không tồn tại, đã hết hạn hoặc bị thu hồi.",
						404,
					);
				if (result.reason === "locked")
					return error("Nhập sai quá nhiều lần. Thử lại sau 15 phút.", 429);
				return error("Mật khẩu không đúng.", 401);
			}
			const response = json({ data: { unlocked: true } });
			response.headers.append(
				"Set-Cookie",
				memoSessionCookie(token, result.session, result.maxAge),
			);
			return response;
		},
		true,
	);
}
