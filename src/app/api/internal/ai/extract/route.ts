import { z } from "zod";
import {
	aiAvailable,
	extractLegalDraft,
	extractParkSpecsDraft,
} from "../../../../../features/ai/extraction";
import { verifyRequestOperatorSession } from "../../../../../features/releases/authorization";
import { boundedQuery, observeApi } from "../../../../../lib/api-operations";
import { error, json } from "../../../../../lib/http";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const MAX_PDF = 20 * 1024 * 1024;

// multipart: file (PDF), kind (park_specs | legal_requirement), parkCode (park_specs only). Result is a draft.
export function POST(request: Request) {
	return observeApi(
		"internal",
		request,
		async () => {
			const op = await verifyRequestOperatorSession(request);
			if (!op) return error("Operator sign-in required.", 401);
			if (!boundedQuery(request)) return error("Invalid query.", 400);
			if (!aiAvailable())
				return error("Trợ lý AI chưa được cấu hình (ANTHROPIC_API_KEY).", 503);
			if (
				!request.headers.get("content-type")?.startsWith("multipart/form-data")
			)
				return error("multipart/form-data required.", 415);
			if (
				Number(request.headers.get("content-length") ?? 0) >
				MAX_PDF + 64 * 1024
			)
				return error("PDF vượt quá 20 MB.", 413);
			const form = await request.formData();
			const file = form.get("file");
			const kind = z
				.enum(["park_specs", "legal_requirement"])
				.safeParse(form.get("kind"));
			if (
				!(file instanceof File) ||
				file.size === 0 ||
				file.size > MAX_PDF ||
				!kind.success
			)
				return error("Cần tệp PDF và loại trích xuất.", 400);
			const bytes = new Uint8Array(await file.arrayBuffer());
			if (String.fromCharCode(...bytes.slice(0, 5)) !== "%PDF-")
				return error("Tệp không phải PDF.", 415);
			const name =
				file.name.replace(/[^\p{L}\p{N}._ -]/gu, "_").slice(0, 160) ||
				"document.pdf";
			try {
				if (kind.data === "park_specs") {
					const parkCode = z
						.string()
						.regex(/^[A-Z0-9_-]{2,40}$/)
						.safeParse(form.get("parkCode"));
					if (!parkCode.success) return error("Cần mã KCN.", 400);
					return json(
						{
							data: await extractParkSpecsDraft(
								bytes,
								name,
								parkCode.data,
								op.actor,
							),
						},
						{ status: 201 },
					);
				}
				return json(
					{ data: await extractLegalDraft(bytes, name, op.actor) },
					{ status: 201 },
				);
			} catch (cause) {
				if (cause instanceof Error && cause.message === "ai_no_output")
					return error("AI không trích xuất được nội dung hợp lệ.", 422);
				throw cause;
			}
		},
		true,
	);
}
