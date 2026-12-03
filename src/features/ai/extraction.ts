import { createHash } from "node:crypto";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { databasePool } from "../../db/pool";
import type { RfiQuestion } from "../rfi/types";
import {
	aiConfigured,
	anthropic,
	REFUSAL_FALLBACK,
	resolveAiModel,
} from "./client";
import { extractNumberTokenGroups, redactPii } from "./investor-chat-intent";

const evidence = z.array(
	z.object({
		field: z.string(),
		page: z.number().nullable(),
		quote: z.string(),
	}),
);

export const parkSpecsSchema = z.object({
	parkName: z.string().nullable(),
	powerCapacityMva: z.number().nullable(),
	waterSupplyM3Day: z.number().nullable(),
	wastewaterCapacityM3Day: z.number().nullable(),
	availableLandHa: z.number().nullable(),
	documentDate: z.string().nullable(),
	evidence,
});
export type ParkSpecsDraft = z.infer<typeof parkSpecsSchema>;

export const legalRequirementSchema = z.object({
	documentNumber: z.string().nullable(),
	title: z.string().nullable(),
	issuedDate: z.string().nullable(),
	effectiveDate: z.string().nullable(),
	requirements: z.array(
		z.object({
			text: z.string(),
			article: z.string().nullable(),
			sectors: z.array(
				z.enum([
					"retail",
					"manufacturing",
					"logistics",
					"enterprise",
					"data_center",
					"semiconductor",
					"agritech_coldchain",
					"all",
				]),
			),
		}),
	),
	evidence,
});
export type LegalRequirementDraft = z.infer<typeof legalRequirementSchema>;

const PARK_PROMPT = `Extract the industrial park's published infrastructure figures from this document (a park brochure, capability profile or utility sheet).
Rules: use only what the document states; if a figure is absent, use null - never estimate. Convert units: power in MVA (1 MW at the stated power factor is NOT 1 MVA unless the document says so - leave null if only MW is given without MVA), water and wastewater in m³/day, land in hectares. Dates must be YYYY-MM-DD (or null if only a quarter/year is given).
For every non-null figure add one evidence item with the field name, the 1-based page number and the exact sentence or table cell you read it from, copied verbatim.`;

const LEGAL_PROMPT = `Summarise the investor-facing requirements in this Vietnamese legal document for a draft checklist.
Rules: only requirements that the document itself states; cite the article (Điều/Khoản) for each; keep the original Vietnamese wording in "text" (shorten, do not paraphrase numbers or deadlines). Dates as YYYY-MM-DD, null when not stated.
Add evidence items quoting the document number, effective-date clause and each requirement's source sentence verbatim, with page numbers.`;

export function aiAvailable() {
	return aiConfigured();
}

export async function extractFromPdf<T extends z.ZodType>(
	pdf: Uint8Array,
	prompt: string,
	schema: T,
) {
	const response = await anthropic().beta.messages.parse({
		model: resolveAiModel("extraction"),
		max_tokens: 16_000,
		...REFUSAL_FALLBACK,
		output_config: { effort: "medium", format: betaZodOutputFormat(schema) },
		messages: [
			{
				role: "user",
				content: [
					{
						type: "document",
						source: {
							type: "base64",
							media_type: "application/pdf",
							data: Buffer.from(pdf).toString("base64"),
						},
					},
					{ type: "text", text: prompt },
				],
			},
		],
	});
	if (response.stop_reason === "refusal" || !response.parsed_output)
		throw new Error("ai_no_output");
	return {
		output: response.parsed_output as z.infer<T>,
		model: response.model,
	};
}

function isValidCalendarIsoDate(value: string): boolean {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
	const [year, month, day] = value.split("-").map(Number);
	const dt = new Date(Date.UTC(year, month - 1, day));
	return (
		dt.getUTCFullYear() === year &&
		dt.getUTCMonth() === month - 1 &&
		dt.getUTCDate() === day
	);
}

function extractNumbersFromText(text: string): number[] {
	const out: number[] = [];
	for (const match of text.matchAll(/\d+(?:[.,]\d+)*/g)) {
		const raw = match[0];
		if (!/[.,]/.test(raw)) {
			out.push(Number(raw));
			continue;
		}
		if (
			/^\d{1,3}(?:\.\d{3}){2,}$/.test(raw) ||
			/^\d{1,3}(?:,\d{3}){2,}$/.test(raw)
		) {
			out.push(Number(raw.replace(/[.,]/g, "")));
			continue;
		}
		if (/^\d{1,3}[.,]\d{3}$/.test(raw)) {
			out.push(Number(raw.replace(/[.,]/g, "")));
			out.push(Number(raw.replace(",", ".")));
			continue;
		}
		out.push(Number(raw.replace(",", ".")));
	}
	return out.filter(Number.isFinite);
}

/** Values Claude extracted that it could not back with a quote are dropped, not kept. */
export function dropUnquoted<
	T extends { evidence: { field: string; quote: string }[] },
>(draft: T, fields: (keyof T & string)[]) {
	const quoted = new Set(
		draft.evidence
			.filter((e) => e.quote.trim().length >= 4)
			.map((e) => e.field),
	);
	const dropped: string[] = [];
	const out = { ...draft };
	for (const f of fields) {
		if (out[f] !== null && !quoted.has(f)) {
			(out as Record<string, unknown>)[f] = null;
			dropped.push(f);
		}
	}
	return { draft: out, dropped };
}

const PARK_NUMERIC_FIELDS = [
	"powerCapacityMva",
	"waterSupplyM3Day",
	"wastewaterCapacityM3Day",
	"availableLandHa",
] as const;

export function sanitizeParkSpecsDraft(output: ParkSpecsDraft) {
	const { draft, dropped: unquotedDropped } = dropUnquoted(output, [
		...PARK_NUMERIC_FIELDS,
	]);
	const dropped = [...unquotedDropped];
	const quoteWarnings: string[] = [];
	const out: ParkSpecsDraft = { ...draft };

	if (out.documentDate !== null && !isValidCalendarIsoDate(out.documentDate)) {
		quoteWarnings.push(
			`Ngày tài liệu "${out.documentDate}" không đúng YYYY-MM-DD — đã đặt null.`,
		);
		out.documentDate = null;
	}

	for (const field of PARK_NUMERIC_FIELDS) {
		const value = out[field];
		if (value === null) continue;
		if (!Number.isFinite(value) || value <= 0) {
			out[field] = null;
			dropped.push(field);
			quoteWarnings.push(`Đã bỏ ${field}=${value} vì giá trị không dương.`);
			continue;
		}
		const matchingQuotes = out.evidence
			.filter((e) => e.field === field && e.quote.trim().length >= 4)
			.map((e) => e.quote);
		const digitsMatch = matchingQuotes.some((quote) =>
			extractNumbersFromText(quote).some((n) => Math.abs(n - value) < 1e-6),
		);
		if (!digitsMatch) {
			quoteWarnings.push(
				`Trường ${field}=${value} chưa thấy trùng khớp số nguyên văn trong trích dẫn — cần kiểm tra lại đơn vị/OCR.`,
			);
		}
	}

	return { draft: out, dropped: [...new Set(dropped)], quoteWarnings };
}

export function sanitizeLegalDraft(output: LegalRequirementDraft) {
	const { draft, dropped: unquotedDropped } = dropUnquoted(output, [
		"documentNumber",
		"issuedDate",
		"effectiveDate",
	]);
	const dropped = [...unquotedDropped];
	const warnings: string[] = [];
	const out: LegalRequirementDraft = { ...draft };

	if (out.issuedDate !== null && !isValidCalendarIsoDate(out.issuedDate)) {
		warnings.push(
			`Ngày ban hành "${out.issuedDate}" không đúng YYYY-MM-DD — đã đặt null.`,
		);
		out.issuedDate = null;
		dropped.push("issuedDate");
	}
	if (
		out.effectiveDate !== null &&
		!isValidCalendarIsoDate(out.effectiveDate)
	) {
		warnings.push(
			`Ngày hiệu lực "${out.effectiveDate}" không đúng YYYY-MM-DD — đã đặt null.`,
		);
		out.effectiveDate = null;
		dropped.push("effectiveDate");
	}

	const validEvidence = out.evidence.filter((e) => e.quote.trim().length >= 4);
	const keptRequirements = out.requirements.filter((req) => {
		const text = req.text.trim();
		if (!text) return false;
		const hasArticle = Boolean(req.article && req.article.trim().length >= 2);
		const normText = text.toLowerCase();
		const hasMatchingQuote = validEvidence.some((e) => {
			const q = e.quote.trim().toLowerCase();
			return (
				e.field === "requirements" ||
				(req.article && q.includes(req.article.trim().toLowerCase())) ||
				q.includes(normText.slice(0, Math.min(20, normText.length)))
			);
		});
		return hasArticle || hasMatchingQuote;
	});

	const droppedRequirements = out.requirements.length - keptRequirements.length;
	if (droppedRequirements > 0) {
		warnings.push(
			`Đã loại ${droppedRequirements} mục nghĩa vụ thiếu Điều/Khoản và thiếu trích dẫn gốc.`,
		);
	}
	out.requirements = keptRequirements;

	return {
		draft: out,
		dropped: [...new Set(dropped)],
		droppedRequirements,
		warnings,
	};
}

export async function createDraft(input: {
	kind: "park_specs" | "legal_requirement" | "rfi_comparison";
	subject: string;
	sourceName: string;
	sourceBytes?: Uint8Array;
	payload: object;
	model: string;
	actor: string;
}) {
	const sql = databasePool();
	const [row] = await sql<{ draft_id: string }[]>`
		insert into market_entry.ai_drafts (kind, subject, source_name, source_sha256, payload, model, created_by)
		values (${input.kind}, ${input.subject}, ${input.sourceName},
			${input.sourceBytes ? createHash("sha256").update(input.sourceBytes).digest("hex") : null},
			${sql.json(input.payload as never)}, ${input.model}, ${input.actor})
		returning draft_id`;
	return row.draft_id;
}

export async function findActiveDraftByChecksum<TPayload>(
	kind: "park_specs" | "legal_requirement",
	subject: string,
	sourceBytes: Uint8Array,
): Promise<{ draft_id: string; payload: TPayload } | null> {
	const sha256 = createHash("sha256").update(sourceBytes).digest("hex");
	const sql = databasePool();
	const rows =
		kind === "park_specs"
			? await sql<{ draft_id: string; payload: TPayload }[]>`
				select draft_id, payload from market_entry.ai_drafts
				where kind = 'park_specs' and subject = ${subject} and source_sha256 = ${sha256}
					and status in ('draft', 'confirmed', 'applied')
				order by created_at desc limit 1`
			: await sql<{ draft_id: string; payload: TPayload }[]>`
				select draft_id, payload from market_entry.ai_drafts
				where kind = 'legal_requirement' and source_sha256 = ${sha256}
					and status in ('draft', 'confirmed', 'applied')
				order by created_at desc limit 1`;
	return rows[0] ?? null;
}

export async function extractParkSpecsDraft(
	pdf: Uint8Array,
	fileName: string,
	parkCode: string,
	actor: string,
	options?: { force?: boolean },
) {
	if (!options?.force) {
		const existing = await findActiveDraftByChecksum<
			ParkSpecsDraft & { dropped?: string[]; quoteWarnings?: string[] }
		>("park_specs", parkCode, pdf);
		if (existing) {
			return {
				id: existing.draft_id,
				draft: existing.payload,
				dropped: existing.payload.dropped ?? [],
				quoteWarnings: existing.payload.quoteWarnings ?? [],
				duplicate: true,
			};
		}
	}

	const { output, model } = await extractFromPdf(
		pdf,
		PARK_PROMPT,
		parkSpecsSchema,
	);
	const { draft, dropped, quoteWarnings } = sanitizeParkSpecsDraft(output);
	const id = await createDraft({
		kind: "park_specs",
		subject: parkCode,
		sourceName: fileName,
		sourceBytes: pdf,
		payload: { ...draft, dropped, quoteWarnings },
		model,
		actor,
	});
	return { id, draft, dropped, quoteWarnings, duplicate: false };
}

export async function extractLegalDraft(
	pdf: Uint8Array,
	fileName: string,
	actor: string,
	options?: { force?: boolean },
) {
	if (!options?.force) {
		const existing = await findActiveDraftByChecksum<
			LegalRequirementDraft & {
				dropped?: string[];
				droppedRequirements?: number;
				warnings?: string[];
			}
		>("legal_requirement", fileName, pdf);
		if (existing) {
			return {
				id: existing.draft_id,
				draft: existing.payload,
				dropped: existing.payload.dropped ?? [],
				droppedRequirements: existing.payload.droppedRequirements ?? 0,
				warnings: existing.payload.warnings ?? [],
				duplicate: true,
			};
		}
	}

	const { output, model } = await extractFromPdf(
		pdf,
		LEGAL_PROMPT,
		legalRequirementSchema,
	);
	const { draft, dropped, droppedRequirements, warnings } =
		sanitizeLegalDraft(output);
	const id = await createDraft({
		kind: "legal_requirement",
		subject: draft.documentNumber ?? fileName,
		sourceName: fileName,
		sourceBytes: pdf,
		payload: { ...draft, dropped, droppedRequirements, warnings },
		model,
		actor,
	});
	return {
		id,
		draft,
		dropped,
		droppedRequirements,
		warnings,
		duplicate: false,
	};
}

// ---------- RFI comparison ----------

export const rfiSummarySchema = z.object({
	overview: z.string(),
	questions: z.array(
		z.object({
			questionId: z.string(),
			summary: z.string(),
			claims: z.array(z.object({ recipientId: z.string(), value: z.string() })),
		}),
	),
});
export type RfiSummaryOutput = z.infer<typeof rfiSummarySchema>;

export type RfiSummary = {
	overview: string;
	questions: {
		questionId: string;
		questionPrompt?: string;
		unit?: string | null;
		summary: string;
		claims: { recipientId: string; value: string }[];
		candidateNames?: Record<string, string>;
		missingCandidates?: string[];
	}[];
};

type Recipient = {
	recipientId: string;
	candidateName: string;
	status: string;
	answers: Record<string, string>;
};

const norm = (v: string) =>
	v.trim().toLowerCase().replace(/\s+/g, " ").replace(",", ".");

const POSITIVE_BOOL_ANSWERS = new Set([
	"yes",
	"true",
	"1",
	"co",
	"có",
	"đáp ứng",
	"dap ung",
]);
const NEGATIVE_BOOL_ANSWERS = new Set([
	"no",
	"false",
	"0",
	"khong",
	"không",
	"chưa",
	"chua",
]);

/** Keep only claims whose value is literally the recipient's answer and guard summary numbers against fabrication. */
export function verifyRfiSummary(
	summary: RfiSummaryOutput,
	recipients: Recipient[],
	questions: RfiQuestion[],
) {
	const byId = new Map(recipients.map((r) => [r.recipientId, r]));
	const qById = new Map(questions.map((q) => [q.id, q]));
	const baseline = ruleRfiSummary(questions, recipients);
	const baselineById = new Map(
		baseline.questions.map((q) => [q.questionId, q]),
	);

	let rejected = 0;
	const warnings: string[] = [];
	const fallbackQuestions: string[] = [];
	const answeredCount = recipients.filter(
		(r) => r.status === "responded",
	).length;

	const isTokenGrounded = (group: number[], allowed: Set<number>) =>
		group.some(
			(n) =>
				(n < 10 && Number.isInteger(n)) ||
				allowed.has(Math.round(n * 1000) / 1000),
		);

	const overviewAllowed = new Set<number>([answeredCount, recipients.length]);
	const overviewBad = extractNumberTokenGroups(summary.overview).some(
		(group) => !isTokenGrounded(group, overviewAllowed),
	);
	const finalOverview = overviewBad ? baseline.overview : summary.overview;
	if (overviewBad) {
		warnings.push(
			"Tóm tắt tổng quan RFI chứa số liệu ngoài dữ liệu thực tế — đã chuyển sang tóm tắt quy tắc.",
		);
	}

	const mappedQuestions: RfiSummary["questions"] = summary.questions
		.filter((q) => qById.has(q.questionId))
		.map((q) => {
			const qMeta = qById.get(q.questionId);
			const baseQ = baselineById.get(q.questionId);
			let rejectedInQuestion = 0;
			const verifiedClaims = q.claims
				.filter((c) => {
					const recipient = byId.get(c.recipientId);
					const actual = recipient?.answers[q.questionId];
					const ok = actual !== undefined && norm(actual) === norm(c.value);
					if (!ok) {
						rejected += 1;
						rejectedInQuestion += 1;
					}
					return ok;
				})
				.map((c) => ({ recipientId: c.recipientId, value: c.value }));

			const allowedNumbers = new Set<number>([
				answeredCount,
				recipients.length,
				verifiedClaims.length,
			]);
			for (const c of verifiedClaims) {
				for (const group of extractNumberTokenGroups(c.value)) {
					for (const n of group) {
						allowedNumbers.add(Math.round(n * 1000) / 1000);
					}
				}
			}
			const hasUngroundedNumber = extractNumberTokenGroups(q.summary).some(
				(group) => !isTokenGrounded(group, allowedNumbers),
			);
			const strippedAllClaims =
				rejectedInQuestion > 0 &&
				verifiedClaims.length === 0 &&
				(baseQ?.claims.length ?? 0) > 0;

			let finalSummary = q.summary;
			if ((hasUngroundedNumber || strippedAllClaims) && baseQ) {
				finalSummary = baseQ.summary;
				fallbackQuestions.push(q.questionId);
				warnings.push(
					`Câu hỏi "${qMeta?.prompt ?? q.questionId}": tóm tắt AI chứa số liệu ngoài câu trả lời gốc — đã chuyển sang tóm tắt quy tắc.`,
				);
			}

			const finalClaims =
				strippedAllClaims && baseQ ? baseQ.claims : verifiedClaims;
			const candidateNames: Record<string, string> = {};
			for (const c of finalClaims) {
				const name = byId.get(c.recipientId)?.candidateName;
				if (name) candidateNames[c.recipientId] = name;
			}

			return {
				questionId: q.questionId,
				questionPrompt: qMeta?.prompt,
				unit: qMeta?.unit ?? null,
				summary: finalSummary,
				claims: finalClaims,
				candidateNames,
				missingCandidates: baseQ?.missingCandidates ?? [],
			};
		});

	const out: RfiSummary = {
		overview: finalOverview,
		questions: mappedQuestions,
	};
	return { summary: out, rejected, warnings, fallbackQuestions };
}

/** Deterministic fallback (no AI): who answered what, extremes, boolean tallies, and missing candidates. */
export function ruleRfiSummary(
	questions: RfiQuestion[],
	recipients: Recipient[],
): RfiSummary {
	const answered = recipients.filter((r) => r.status === "responded");
	return {
		overview: `${answered.length}/${recipients.length} ứng viên đã trả lời.`,
		questions: questions.map((q) => {
			const name = (id: string) =>
				recipients.find((r) => r.recipientId === id)?.candidateName ?? id;
			const claims = answered.flatMap((r) =>
				r.answers[q.id]?.trim()
					? [{ recipientId: r.recipientId, value: r.answers[q.id] }]
					: [],
			);
			const candidateNames = Object.fromEntries(
				claims.map((c) => [c.recipientId, name(c.recipientId)]),
			);
			const missingCandidates = recipients
				.filter((r) => !r.answers[q.id]?.trim())
				.map((r) => r.candidateName);
			const nums = claims
				.map((c) => ({ ...c, n: Number(c.value.replace(",", ".")) }))
				.filter((c) => Number.isFinite(c.n));

			let summary =
				claims.length === 0
					? "Chưa có câu trả lời."
					: `${claims.length} câu trả lời.`;

			if (q.answerType === "number" && nums.length > 1) {
				const max = nums.reduce((a, b) => (b.n > a.n ? b : a));
				const min = nums.reduce((a, b) => (b.n < a.n ? b : a));
				summary = `Cao nhất: ${name(max.recipientId)} (${max.value}${q.unit ? ` ${q.unit}` : ""}); thấp nhất: ${name(min.recipientId)} (${min.value}${q.unit ? ` ${q.unit}` : ""}).`;
			} else if (q.answerType === "number" && nums.length === 1) {
				summary = `${name(nums[0].recipientId)} (${nums[0].value}${q.unit ? ` ${q.unit}` : ""}).`;
			} else if (q.answerType === "date" && claims.length > 1) {
				const sorted = [...claims].sort((a, b) =>
					a.value.localeCompare(b.value),
				);
				summary = `Sớm nhất: ${name(sorted[0].recipientId)} (${sorted[0].value}); muộn nhất: ${name(sorted[sorted.length - 1].recipientId)} (${sorted[sorted.length - 1].value}).`;
			} else if (q.answerType === "date" && claims.length === 1) {
				summary = `${name(claims[0].recipientId)} (${claims[0].value}).`;
			} else if (q.answerType === "yes_no" && claims.length > 0) {
				let yesCount = 0;
				let noCount = 0;
				for (const c of claims) {
					const val = c.value.trim().toLowerCase();
					if (POSITIVE_BOOL_ANSWERS.has(val)) yesCount += 1;
					else if (NEGATIVE_BOOL_ANSWERS.has(val)) noCount += 1;
				}
				summary = `Có: ${yesCount}; Không: ${noCount}.`;
			} else if (q.answerType === "text" && claims.length > 0) {
				const distinct = new Set(claims.map((c) => norm(c.value)));
				summary = `${claims.length} câu trả lời (${distinct.size} nội dung khác nhau).`;
			}

			return {
				questionId: q.id,
				questionPrompt: q.prompt,
				unit: q.unit ?? null,
				summary,
				claims,
				candidateNames,
				missingCandidates,
			};
		}),
	};
}

export async function summarizeRfi(
	questions: RfiQuestion[],
	recipients: Recipient[],
) {
	if (!aiAvailable())
		return {
			summary: ruleRfiSummary(questions, recipients),
			model: "rules",
			rejected: 0,
			warnings: [] as string[],
		};
	const data = JSON.stringify({
		questions: questions.map((q) => ({
			id: q.id,
			prompt: redactPii(q.prompt).sanitized,
			unit: q.unit ?? null,
			type: q.answerType,
		})),
		recipients: recipients.map((r) => ({
			recipientId: r.recipientId,
			candidate: redactPii(r.candidateName).sanitized,
			status: r.status,
			answers: Object.fromEntries(
				Object.entries(r.answers).map(([k, v]) => [
					k,
					redactPii(String(v)).sanitized,
				]),
			),
		})),
	});
	try {
		const response = await anthropic().beta.messages.parse({
			model: resolveAiModel("rfi"),
			max_tokens: 8_000,
			...REFUSAL_FALLBACK,
			system:
				"You compare answers to a site RFI (request for information) from several industrial-park candidates for an investment committee. Write in Vietnamese. For each question, summarise the differences that matter for a factory decision (capacity gaps, earliest handover, missing answers). Every value you mention must be copied exactly from the answers and listed in claims with its recipientId; never compute, round or infer values. Do not recommend a winner.",
			output_config: {
				effort: "medium",
				format: betaZodOutputFormat(rfiSummarySchema),
			},
			messages: [{ role: "user", content: data }],
		});
		if (response.stop_reason === "refusal" || !response.parsed_output)
			return {
				summary: ruleRfiSummary(questions, recipients),
				model: "rules",
				rejected: 0,
				warnings: ["AI không trả về bản tóm tắt hợp lệ; dùng tóm tắt quy tắc."],
			};
		const verified = verifyRfiSummary(
			response.parsed_output,
			recipients,
			questions,
		);
		return {
			summary: verified.summary,
			model: response.model,
			rejected: verified.rejected,
			warnings: verified.warnings,
		};
	} catch {
		return {
			summary: ruleRfiSummary(questions, recipients),
			model: "rules",
			rejected: 0,
			warnings: ["Không gọi được dịch vụ AI; dùng tóm tắt quy tắc."],
		};
	}
}

// ---------- Draft review ----------

export async function listDrafts(kind?: string) {
	return databasePool()<
		{
			draft_id: string;
			kind: string;
			subject: string;
			source_name: string;
			payload: unknown;
			model: string;
			status: string;
			created_by: string;
			created_at: Date;
			confirmed_by: string | null;
			applied_by: string | null;
		}[]
	>`
		select draft_id, kind, subject, source_name, payload, model, status, created_by, created_at, confirmed_by, applied_by
		from market_entry.ai_drafts
		where kind in ('park_specs', 'legal_requirement')
			and (${kind ?? null}::text is null or kind = ${kind ?? null})
		order by created_at desc limit 100`;
}

export async function confirmDraft(id: string, actor: string) {
	const rows = await databasePool()`
		update market_entry.ai_drafts set status = 'confirmed', confirmed_by = ${actor}, confirmed_at = now()
		where draft_id = ${id} and kind in ('park_specs', 'legal_requirement') and status = 'draft' returning 1`;
	return rows.length > 0;
}

export async function discardDraft(id: string) {
	const rows = await databasePool()`
		update market_entry.ai_drafts set status = 'discarded'
		where draft_id = ${id} and kind in ('park_specs', 'legal_requirement') and status in ('draft', 'confirmed') returning 1`;
	return rows.length > 0;
}

/** Second person applies a confirmed park-specs draft to the park record. */
export async function applyParkSpecsDraft(
	id: string,
	actor: string,
): Promise<"ok" | "not_found" | "wrong_state" | "same_person"> {
	return databasePool().begin(async (tx) => {
		const [row] = await tx<
			{
				kind: string;
				status: string;
				subject: string;
				payload: ParkSpecsDraft;
				confirmed_by: string | null;
			}[]
		>`
			select kind, status, subject, payload, confirmed_by from market_entry.ai_drafts where draft_id = ${id} for update`;
		if (!row || row.kind !== "park_specs") return "not_found";
		if (row.status !== "confirmed") return "wrong_state";
		if (row.confirmed_by === actor) return "same_person";
		const p = parkSpecsSchema.parse(row.payload);
		const updated = await tx`
			update market_entry.industrial_parks set
				power_capacity_mva = coalesce(${p.powerCapacityMva}, power_capacity_mva),
				water_supply_m3_day = coalesce(${p.waterSupplyM3Day}, water_supply_m3_day),
				wastewater_capacity_m3_day = coalesce(${p.wastewaterCapacityM3Day}, wastewater_capacity_m3_day),
				specs_confirmed_at = coalesce(${p.documentDate}::date, current_date)
			where code = ${row.subject} returning 1`;
		if (updated.length === 0) return "not_found";
		await tx`update market_entry.ai_drafts set status = 'applied', applied_by = ${actor}, applied_at = now() where draft_id = ${id}`;
		return "ok";
	});
}
