import type postgres from "postgres";
import { createHash, randomBytes } from "node:crypto";
import { databasePool } from "../../db/pool";
import { type RfiQuestion, rfiQuestionsSchema, validateAnswers } from "./types";

export function hashToken(token: string): string {
	return createHash("sha256").update(token, "utf8").digest("hex");
}

type DateValue = Date | string | null;
type RfiRow = {
	rfi_id: string;
	title: string;
	questions: unknown;
	status: string;
	due_date: DateValue;
};
type RecipientRow = {
	recipient_id: string;
	rfi_id?: string;
	candidate_id: string;
	candidate_name: string;
	title?: string;
	questions?: unknown;
	status: string;
	responded_at: DateValue;
	due_date?: DateValue;
	rfi_status?: string;
};
type AnswerRow = { recipient_id: string; question_id: string; value: string };

const responseTokenPattern = /^[A-Za-z0-9_-]{43}$/;
const invalidTokenHash = hashToken("invalid-rfi-token");

function tokenHash(token: string): string {
	return responseTokenPattern.test(token) ? hashToken(token) : invalidTokenHash;
}

function dateOnly(value: DateValue): string | null {
	if (value === null) return null;
	return value instanceof Date
		? value.toISOString().slice(0, 10)
		: String(value).slice(0, 10);
}
function timestamp(value: DateValue): string | null {
	if (value === null) return null;
	return value instanceof Date
		? value.toISOString()
		: new Date(value).toISOString();
}
function parseQuestions(value: unknown): RfiQuestion[] {
	const parsed = rfiQuestionsSchema.safeParse(value);
	if (!parsed.success) throw new Error("invalid_questions");
	return parsed.data;
}

export async function createRfi(
	projectId: string,
	actor: string,
	input: {
		title: string;
		questions: RfiQuestion[];
		dueDate: string | null;
		candidateIds: string[];
	},
): Promise<{ rfiId: string; links: { candidateId: string; token: string }[] }> {
	const questions = rfiQuestionsSchema.parse(input.questions);
	const candidateIds = [...new Set(input.candidateIds)];
	if (candidateIds.length === 0) throw new Error("candidate_required");
	return databasePool().begin(async (sql) => {
		const candidates = await sql<{ candidate_id: string; name: string }[]>`
			select candidate_id, name from market_entry.site_project_candidates
			where project_id = ${projectId} and candidate_id = any(${candidateIds}::uuid[])
		`;
		if (candidates.length !== candidateIds.length)
			throw new Error("candidate_not_in_project");
		const rfis = await sql<RfiRow[]>`
			insert into market_entry.project_rfis (project_id, title, questions, status, due_date, created_by)
			values (${projectId}, ${input.title}, ${sql.json(questions)}, 'sent', ${input.dueDate}, ${actor})
			returning rfi_id, title, questions, status, due_date
		`;
		const rfi = rfis[0];
		if (!rfi) throw new Error("rfi_create_failed");
		const links: { candidateId: string; token: string }[] = [];
		for (const candidateId of candidateIds) {
			const candidate = candidates.find(
				(item) => item.candidate_id === candidateId,
			);
			const token = randomBytes(32).toString("base64url");
			await sql`
				insert into market_entry.project_rfi_recipients
				(rfi_id, candidate_id, contact_label, token_hash, status)
				values (${rfi.rfi_id}, ${candidateId}, ${candidate?.name ?? ""}, ${hashToken(token)}, 'pending')
			`;
			links.push({ candidateId, token });
		}
		return { rfiId: rfi.rfi_id, links };
	});
}

export async function listRfis(projectId: string): Promise<
	{
		id: string;
		title: string;
		status: string;
		dueDate: string | null;
		recipients: number;
		responded: number;
	}[]
> {
	const rows = await databasePool()<
		{
			rfi_id: string;
			title: string;
			status: string;
			due_date: DateValue;
			recipients: number | string;
			responded: number | string;
		}[]
	>`
		select r.rfi_id, r.title, r.status, r.due_date,
			count(rec.recipient_id)::int as recipients,
			count(rec.recipient_id) filter (where rec.status = 'responded')::int as responded
		from market_entry.project_rfis r
		left join market_entry.project_rfi_recipients rec on rec.rfi_id = r.rfi_id
		where r.project_id = ${projectId}
		group by r.rfi_id order by r.created_at desc, r.rfi_id
	`;
	const today = new Date().toISOString().slice(0, 10);
	return rows.map((row) => {
		const due = dateOnly(row.due_date);
		const closed = row.status === "closed" || (due !== null && due < today);
		return {
			id: row.rfi_id,
			title: row.title,
			status: closed ? "closed" : row.status,
			dueDate: due,
			recipients: Number(row.recipients),
			responded: Number(row.responded),
		};
	});
}

export async function getRfiComparison(
	projectId: string,
	rfiId: string,
): Promise<{
	rfi: { id: string; title: string; questions: RfiQuestion[]; status: string };
	recipients: {
		recipientId: string;
		candidateId: string;
		candidateName: string;
		status: string;
		respondedAt: string | null;
		answers: Record<string, string>;
	}[];
} | null> {
	const rows = await databasePool()<RfiRow[]>`
		select rfi_id, title, questions, status, due_date from market_entry.project_rfis
		where project_id = ${projectId} and rfi_id = ${rfiId} limit 1
	`;
	const rfi = rows[0];
	if (!rfi) return null;
	const due = dateOnly(rfi.due_date);
	const today = new Date().toISOString().slice(0, 10);
	const rfiStatus =
		rfi.status === "closed" || (due !== null && due < today)
			? "closed"
			: rfi.status;
	const recipients = await databasePool()<RecipientRow[]>`
		select rec.recipient_id, rec.candidate_id, c.name as candidate_name, rec.status, rec.responded_at
		from market_entry.project_rfi_recipients rec
		join market_entry.site_project_candidates c
			on c.candidate_id = rec.candidate_id and c.project_id = ${projectId}
		where rec.rfi_id = ${rfiId} order by c.name, rec.candidate_id
	`;
	const recipientIds = recipients.map((recipient) => recipient.recipient_id);
	const answers = recipientIds.length
		? await databasePool()<AnswerRow[]>`
			select recipient_id, question_id, value from market_entry.project_rfi_answers
			where recipient_id = any(${recipientIds}::uuid[])
		`
		: [];
	const answersByRecipient = new Map<string, Record<string, string>>();
	for (const answer of answers) {
		const current = answersByRecipient.get(answer.recipient_id) ?? {};
		current[answer.question_id] = answer.value;
		answersByRecipient.set(answer.recipient_id, current);
	}
	return {
		rfi: {
			id: rfi.rfi_id,
			title: rfi.title,
			questions: parseQuestions(rfi.questions),
			status: rfiStatus,
		},
		recipients: recipients.map((recipient) => ({
			recipientId: recipient.recipient_id,
			candidateId: recipient.candidate_id,
			candidateName: recipient.candidate_name,
			status: recipient.status,
			respondedAt: timestamp(recipient.responded_at),
			answers: answersByRecipient.get(recipient.recipient_id) ?? {},
		})),
	};
}

export async function getRfiByToken(token: string): Promise<{
	recipientId: string;
	title: string;
	candidateName: string;
	questions: RfiQuestion[];
	status: string;
	closed: boolean;
} | null> {
	const rows = await databasePool()<RecipientRow[]>`
		select rec.recipient_id, rec.status, c.name as candidate_name,
			r.title, r.questions, r.status as rfi_status, r.due_date
		from market_entry.project_rfi_recipients rec
		join market_entry.project_rfis r on r.rfi_id = rec.rfi_id
		join market_entry.site_project_candidates c on c.candidate_id = rec.candidate_id
		where rec.token_hash = ${tokenHash(token)} limit 1
	`;
	const row = rows[0];
	if (!row || row.title === undefined || row.questions === undefined)
		return null;
	const due = dateOnly(row.due_date ?? null);
	const today = new Date().toISOString().slice(0, 10);
	return {
		recipientId: row.recipient_id,
		title: row.title,
		candidateName: row.candidate_name,
		questions: parseQuestions(row.questions),
		status: row.status,
		closed: row.rfi_status === "closed" || (due !== null && due < today),
	};
}

type AnswerOutcome = "ok" | "not_found" | "closed" | "already_responded";

async function writeAnswers(
	sql: postgres.TransactionSql,
	recipient: RecipientRow | undefined,
	answers: Record<string, string>,
	decline: boolean,
): Promise<AnswerOutcome> {
	if (!recipient) return "not_found";
	const due = dateOnly(recipient.due_date ?? null);
	const today = new Date().toISOString().slice(0, 10);
	if (recipient.rfi_status === "closed" || (due !== null && due < today))
		return "closed";
	if (recipient.status === "responded" || recipient.status === "declined")
		return "already_responded";
	if (!decline) {
		if (recipient.questions === undefined) throw new Error("invalid_questions");
		const result = validateAnswers(
			parseQuestions(recipient.questions),
			answers,
		);
		if (!result.ok) throw new Error("invalid_answers");
		for (const [questionId, value] of Object.entries(result.clean)) {
			await sql`
				insert into market_entry.project_rfi_answers (recipient_id, question_id, value)
				values (${recipient.recipient_id}, ${questionId}, ${value})
				on conflict (recipient_id, question_id) do update set value = excluded.value
			`;
		}
	}
	await sql`
		update market_entry.project_rfi_recipients
		set status = ${decline ? "declined" : "responded"}, responded_at = now()
		where recipient_id = ${recipient.recipient_id}
	`;
	return "ok";
}

export async function submitRfiAnswers(
	token: string,
	answers: Record<string, string>,
	decline = false,
): Promise<AnswerOutcome> {
	return databasePool().begin(async (sql) => {
		const rows = await sql<RecipientRow[]>`
			select rec.recipient_id, rec.status, rec.rfi_id, r.questions,
				r.status as rfi_status, r.due_date
			from market_entry.project_rfi_recipients rec
			join market_entry.project_rfis r on r.rfi_id = rec.rfi_id
			where rec.token_hash = ${tokenHash(token)} for update of rec
		`;
		return writeAnswers(sql, rows[0], answers, decline);
	});
}

/** Partner (park developer / IPA) answers an RFI addressed to a candidate on one of its parks. */
export async function submitRfiAnswersAsPartner(
	recipientId: string,
	parkIds: string[],
	answers: Record<string, string>,
	decline = false,
): Promise<AnswerOutcome> {
	if (parkIds.length === 0) return "not_found";
	return databasePool().begin(async (sql) => {
		const rows = await sql<RecipientRow[]>`
			select rec.recipient_id, rec.status, rec.rfi_id, r.questions,
				r.status as rfi_status, r.due_date
			from market_entry.project_rfi_recipients rec
			join market_entry.project_rfis r on r.rfi_id = rec.rfi_id
			join market_entry.site_project_candidates c on c.candidate_id = rec.candidate_id
			join market_entry.industrial_parcels p on p.parcel_id = c.parcel_id
			where rec.recipient_id = ${recipientId} and p.park_id = any(${parkIds}::uuid[])
			for update of rec
		`;
		return writeAnswers(sql, rows[0], answers, decline);
	});
}

/** Open RFI requests for candidates located on the given parks. */
export async function listRfiRequestsForParks(parkIds: string[]) {
	if (parkIds.length === 0) return [];
	const rows = await databasePool()<
		(RecipientRow & {
			title: string;
			candidate_name: string;
			park_name: string;
			parcel_code: string;
		})[]
	>`
		select rec.recipient_id, rec.status, rec.rfi_id, r.questions, r.status as rfi_status, r.due_date,
			r.title, c.name as candidate_name, k.name as park_name, p.code as parcel_code
		from market_entry.project_rfi_recipients rec
		join market_entry.project_rfis r on r.rfi_id = rec.rfi_id
		join market_entry.site_project_candidates c on c.candidate_id = rec.candidate_id
		join market_entry.industrial_parcels p on p.parcel_id = c.parcel_id
		join market_entry.industrial_parks k on k.park_id = p.park_id
		where p.park_id = any(${parkIds}::uuid[]) and r.status <> 'draft'
		order by r.created_at desc limit 200
	`;
	return rows.map((row) => ({
		recipientId: row.recipient_id,
		title: row.title,
		candidateName: row.candidate_name,
		parkName: row.park_name,
		parcelCode: row.parcel_code,
		status: row.status,
		dueDate: dateOnly(row.due_date ?? null),
		closed: row.rfi_status === "closed",
		questions: parseQuestions(row.questions),
	}));
}

export async function setRfiStatus(
	projectId: string,
	rfiId: string,
	status: "draft" | "sent" | "closed",
): Promise<boolean> {
	const result = await databasePool()`
		update market_entry.project_rfis set status = ${status}
		where project_id = ${projectId} and rfi_id = ${rfiId}
	`;
	return result.count > 0;
}
