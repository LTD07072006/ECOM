import { APIConnectionError, APIError } from "@anthropic-ai/sdk";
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
const MAX_FORM = MAX_PDF + 64 * 1024;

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
			const contentType = request.headers.get("content-type");
			if (!contentType?.startsWith("multipart/form-data"))
				return error("multipart/form-data required.", 415);
			if (Number(request.headers.get("content-length") ?? 0) > MAX_FORM)
				return error("PDF vượt quá 20 MB.", 413);
			if (!request.body) return error("Cần tệp PDF.", 400);
			let bytesRead = 0;
			const boundedBody = request.body.pipeThrough(
				new TransformStream<Uint8Array, Uint8Array>({
					transform(chunk, controller) {
						bytesRead += chunk.byteLength;
						if (bytesRead > MAX_FORM)
							controller.error(new Error("upload_too_large"));
						else controller.enqueue(chunk);
					},
				}),
			);
			const form = await new Response(boundedBody, {
				headers: { "content-type": contentType },
			})
				.formData()
				.catch(() => null);
			if (bytesRead > MAX_FORM) return error("PDF vượt quá 20 MB.", 413);
			if (!form) return error("Không đọc được biểu mẫu tải tệp.", 400);
			const file = form.get("file");
			const kind = z
				.enum(["park_specs", "legal_requirement"])
				.safeParse(form.get("kind"));
			if (file instanceof File && file.size > MAX_PDF)
				return error("PDF vượt quá 20 MB.", 413);
			if (!(file instanceof File) || file.size === 0 || !kind.success)
				return error("Cần tệp PDF và loại trích xuất.", 400);
			const bytes = new Uint8Array(await file.arrayBuffer());
			if (String.fromCharCode(...bytes.slice(0, 5)) !== "%PDF-")
				return error("Tệp không phải PDF.", 415);
			const name =
				file.name.replace(/[^\p{L}\p{N}._ -]/gu, "_").slice(0, 160) ||
				"document.pdf";
			const force = form.get("force") === "1";
			try {
				if (kind.data === "park_specs") {
					const parkCode = z
						.string()
						.regex(/^[A-Z0-9_-]{2,40}$/)
						.safeParse(form.get("parkCode"));
					if (!parkCode.success) return error("Cần mã KCN.", 400);
					const result = await extractParkSpecsDraft(
						bytes,
						name,
						parkCode.data,
						op.actor,
						{ force },
					);
					return json(
						{ data: result },
						{ status: result.duplicate ? 200 : 201 },
					);
				}
				const result = await extractLegalDraft(bytes, name, op.actor, {
					force,
				});
				return json({ data: result }, { status: result.duplicate ? 200 : 201 });
			} catch (cause) {
				if (cause instanceof Error && cause.message === "ai_no_output")
					return error("AI không trích xuất được nội dung hợp lệ.", 422);
				if (cause instanceof APIError) {
					if (cause.status === 401 || cause.status === 403)
						return error(
							"Máy chủ chưa được cấp quyền dùng dịch vụ trích xuất AI.",
							503,
						);
					if (
						cause.status === 429 ||
						cause instanceof APIConnectionError ||
						(cause.status ?? 0) >= 500
					)
						return error(
							"Dịch vụ AI tạm thời không phản hồi. Hãy thử lại sau.",
							503,
						);
					return error("Dịch vụ AI từ chối xử lý tài liệu này.", 502);
				}
				throw cause;
			}
		},
		true,
	);
}
