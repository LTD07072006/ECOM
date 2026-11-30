import { z } from "zod";
import {
	getRfiByToken,
	submitRfiAnswers,
} from "../../../../features/rfi/repository";
import { boundedQuery, observeApi } from "../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../lib/http";

export const dynamic = "force-dynamic";
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const responseSchema = z.object({
	answers: z
		.record(z.string(), z.string())
		.refine((answers) => Object.keys(answers).length <= 40),
	decline: z.boolean().optional(),
});
async function getToken(params: Promise<{ token: string }>) {
	const token = (await params).token;
	return tokenPattern.test(token) ? token : null;
}
export async function GET(
	request: Request,
	{ params }: { params: Promise<{ token: string }> },
) {
	return observeApi(
		"inquiries",
		request,
		async () => {
			if (!boundedQuery(request))
				return error("Invalid query parameters.", 400);
			const token = await getToken(params);
			if (!token) return error("RFI response not found.", 404);
			const response = await getRfiByToken(token);
			if (!response) return error("RFI response not found.", 404);
			return json({
				data: {
					title: response.title,
					candidateName: response.candidateName,
					questions: response.questions,
					status: response.status,
					closed: response.closed,
				},
			});
		},
		true,
	);
}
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
			const token = await getToken(params);
			if (!token) return error("RFI response not found.", 404);
			const body = await readBoundedJson(request, 64 * 1024);
			if (!body.ok) return error(body.message, body.status);
			const parsed = responseSchema.safeParse(body.value);
			if (!parsed.success) return error("Invalid RFI response.", 400);
			try {
				const result = await submitRfiAnswers(
					token,
					parsed.data.answers,
					parsed.data.decline ?? false,
				);
				switch (result) {
					case "ok":
						return json({ data: true });
					case "not_found":
						return error("RFI response not found.", 404);
					case "closed":
						return error("This RFI is closed.", 410);
					case "already_responded":
						return error("This RFI response was already submitted.", 409);
				}
			} catch (cause) {
				if (cause instanceof Error && cause.message === "invalid_answers")
					return error("Invalid RFI answers.", 400);
				throw cause;
			}
		},
		true,
	);
}
