import { createHash } from "node:crypto";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { databasePool } from "../../db/pool";
import type { RfiQuestion } from "../rfi/types";
import { AI_MODEL, aiConfigured, anthropic, REFUSAL_FALLBACK } from "./client";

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
Rules: use only what the document states; if a figure is absent, use null - never estimate. Convert units: power in MVA (1 MW at the stated power factor is NOT 1 MVA unless the document says so - leave null if only MW is given without MVA), water and wastewater in m³/day, land in hectares.
For every non-null figure add one evidence item with the field name, the 1-based page number and the exact sentence or table cell you read it from, copied verbatim.`;

const LEGAL_PROMPT = `Summarise the investor-facing requirements in this Vietnamese legal document for a draft checklist.
Rules: only requirements that the document itself states; cite the article (Điều/Khoản) for each; keep the original Vietnamese wording in "text" (shorten, do not paraphrase numbers or deadlines). Dates as YYYY-MM-DD, null when not stated.
Add evidence items quoting the document number, effective-date clause and each requirement's source sentence verbatim, with page numbers.`;

export function aiAvailable() {
	return aiConfigured();
}

async function extractFromPdf<T extends z.ZodType>(
	pdf: Uint8Array,
	prompt: string,
	schema: T,
) {
	const response = await anthropic().beta.messages.parse({
		model: AI_MODEL,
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

export async function extractParkSpecsDraft(
	pdf: Uint8Array,
	fileName: string,
	parkCode: string,
	actor: string,
) {
	const { output, model } = await extractFromPdf(
		pdf,
		PARK_PROMPT,
		parkSpecsSchema,
	);
	const { draft, dropped } = dropUnquoted(output, [
		"powerCapacityMva",
		"waterSupplyM3Day",
		"wastewaterCapacityM3Day",
		"availableLandHa",
	]);
	const id = await createDraft({
		kind: "park_specs",
		subject: parkCode,
		sourceName: fileName,
		sourceBytes: pdf,
		payload: { ...draft, dropped },
		model,
		actor,
	});
	return { id, draft, dropped };
}

export async function extractLegalDraft(
	pdf: Uint8Array,
	fileName: string,
	actor: string,
) {
	const { output, model } = await extractFromPdf(
		pdf,
		LEGAL_PROMPT,
		legalRequirementSchema,
	);
	const id = await createDraft({
		kind: "legal_requirement",
		subject: output.documentNumber ?? fileName,
		sourceName: fileName,
		sourceBytes: pdf,
		payload: output,
		model,
		actor,
	});
	return { id, draft: output };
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
export type RfiSummary = z.infer<typeof rfiSummarySchema>;

type Recipient = {
	recipientId: string;
	candidateName: string;
	status: string;
	answers: Record<string, string>;
};

const norm = (v: string) =>
	v.trim().toLowerCase().replace(/\s+/g, " ").replace(",", ".");

/** Keep only claims whose value is literally the recipient's answer; report the rest. */
export function verifyRfiSummary(
	summary: RfiSummary,
	recipients: Recipient[],
	questions: RfiQuestion[],
) {
	const byId = new Map(recipients.map((r) => [r.recipientId, r]));
	const qIds = new Set(questions.map((q) => q.id));
	let rejected = 0;
	const out: RfiSummary = {
		overview: summary.overview,
		questions: summary.questions
			.filter((q) => qIds.has(q.questionId))
			.map((q) => ({
				...q,
				claims: q.claims.filter((c) => {
					const actual = byId.get(c.recipientId)?.answers[q.questionId];
					const ok = actual !== undefined && norm(actual) === norm(c.value);
					if (!ok) rejected++;
					return ok;
				}),
			})),
	};
	return { summary: out, rejected };
}

/** Deterministic fallback (no AI): who answered what, best numeric value per question. */
export function ruleRfiSummary(
	questions: RfiQuestion[],
	recipients: Recipient[],
): RfiSummary {
	const answered = recipients.filter((r) => r.status === "responded");
	return {
		overview: `${answered.length}/${recipients.length} ứng viên đã trả lời.`,
		questions: questions.map((q) => {
			const claims = answered.flatMap((r) =>
				r.answers[q.id]
					? [{ recipientId: r.recipientId, value: r.answers[q.id] }]
					: [],
			);
			const nums = claims
				.map((c) => ({ ...c, n: Number(c.value.replace(",", ".")) }))
				.filter((c) => Number.isFinite(c.n));
			const name = (id: string) =>
				recipients.find((r) => r.recipientId === id)?.candidateName ?? id;
			let summary =
				claims.length === 0
					? "Chưa có câu trả lời."
					: `${claims.length} câu trả lời.`;
			if (q.answerType === "number" && nums.length > 1) {
				const max = nums.reduce((a, b) => (b.n > a.n ? b : a));
				const min = nums.reduce((a, b) => (b.n < a.n ? b : a));
				summary = `Cao nhất: ${name(max.recipientId)} (${max.value}${q.unit ? ` ${q.unit}` : ""}); thấp nhất: ${name(min.recipientId)} (${min.value}${q.unit ? ` ${q.unit}` : ""}).`;
			} else if (q.answerType === "date" && claims.length > 1) {
				const sorted = [...claims].sort((a, b) =>
					a.value.localeCompare(b.value),
				);
				summary = `Sớm nhất: ${name(sorted[0].recipientId)} (${sorted[0].value}); muộn nhất: ${name(sorted[sorted.length - 1].recipientId)} (${sorted[sorted.length - 1].value}).`;
			}
			return { questionId: q.id, summary, claims };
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
		};
	const data = JSON.stringify({
		questions: questions.map((q) => ({
			id: q.id,
			prompt: q.prompt,
			unit: q.unit ?? null,
			type: q.answerType,
		})),
		recipients: recipients.map((r) => ({
			recipientId: r.recipientId,
			candidate: r.candidateName,
			status: r.status,
			answers: r.answers,
		})),
	});
	const response = await anthropic().beta.messages.parse({
		model: AI_MODEL,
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
	};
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
		from market_entry.ai_drafts where (${kind ?? null}::text is null or kind = ${kind ?? null})
		order by created_at desc limit 100`;
}

export async function confirmDraft(id: string, actor: string) {
	const rows = await databasePool()`
		update market_entry.ai_drafts set status = 'confirmed', confirmed_by = ${actor}, confirmed_at = now()
		where draft_id = ${id} and status = 'draft' returning 1`;
	return rows.length > 0;
}

export async function discardDraft(id: string) {
	const rows = await databasePool()`
		update market_entry.ai_drafts set status = 'discarded' where draft_id = ${id} and status in ('draft', 'confirmed') returning 1`;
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
