import {
	compareOutcomeVsExpected,
	type DecisionSnapshot,
	diffDecisionSnapshots,
	type OutcomeMetricComparison,
	type OutcomeRecord,
	type OutcomeStatus,
	type ShortlistAction,
	type SnapshotDiff,
	type WeightVersionRecord,
} from "./decision-log";
import type { EvidenceSummary } from "./evidence";
import type { Locale } from "./types";

export type ReportQuestionKeyVi =
	| "Khảo sát đâu trước?"
	| "Phục vụ ai?"
	| "Mức giá nào?"
	| "Đối thủ nào?"
	| "Rủi ro nào?"
	| "Cần xác minh gì?";

export type ReportVerificationInput = {
	verifiedCount?: number;
	pendingCount?: number;
	disputedCount?: number;
	note?: string | null;
};

export type ReportFinanceInput = {
	monthlyRentVnd?: number | null;
	fixedCostVnd?: number | null;
	variableCostPerOrderVnd?: number | null;
	breakEvenOrdersPerDay?: number | null;
};

export type SiteReportFinance = ReportFinanceInput & {
	label: string;
	breakEvenOrdersPerMonth: number | null;
	demand: number | null;
	surplus: number | null;
};
export type ReportAddonInput = {
	siteFinance?: readonly SiteReportFinance[];
	locale?: Locale;
	evidenceSummary?: EvidenceSummary | null;
	currentCandidates?: DecisionSnapshot["candidates"];
	beforeSnapshot?: DecisionSnapshot | null;
	afterSnapshot?: DecisionSnapshot | null;
	includeFinance?: boolean;
	sixQuestions?: Partial<Record<ReportQuestionKeyVi, string>>;
	limitations?: readonly string[];
	outcomes?: readonly OutcomeRecord[];
	weightVersions?: readonly WeightVersionRecord[];
	verificationSummary?: ReportVerificationInput | null;
	dataDates?: Readonly<Record<string, string | null>> | null;
	financeSummary?: ReportFinanceInput | null;
};

export type ReportShortlistSummary = {
	keep: number;
	defer: number;
	reject: number;
	deferAll: boolean;
	sites: readonly {
		siteId: string;
		label: string | null;
		action: ShortlistAction;
		reconsiderCondition: string | null;
	}[];
};

export type ReportVerificationSummary = {
	verifiedCount: number;
	pendingCount: number;
	disputedCount: number;
	note: string;
};

export type ReportOutcomeSummary = {
	count: number;
	mode: "measurement_plan_only" | "compared";
	items: readonly {
		outcomeId: string;
		siteId: string;
		period: string;
		status: OutcomeStatus;
		zeroOrderRecorded: boolean;
		comparisons: readonly OutcomeMetricComparison[];
		assumptionsToReview: readonly string[];
	}[];
};

export type ResearchReportAddon = {
	siteFinance?: readonly SiteReportFinance[];
	locale: Locale;
	sixQuestions: Readonly<Record<string, string>>;
	evidenceTable: readonly ReportEvidenceRow[];
	candidateDecisions: readonly ReportCandidateDecision[];
	limitations: readonly string[];
	historyDiff: SnapshotDiff | null;
	shortlistSummary: ReportShortlistSummary;
	verificationSummary: ReportVerificationSummary;
	outcomeSummary: ReportOutcomeSummary;
	weightVersionNote: string | null;
	dataDates: Readonly<Record<string, string | null>>;
	financeIncluded: boolean;
	financeSummary: Readonly<ReportFinanceInput> | null;
};

type ReportEvidenceRow = {
	code?: string;
	siteId: string;
	group: string;
	label: string;
	value: number | string | null;
	unit: string;
	status: string;
	source: string;
	sourceDate: string | null;
	sampleSize: number | null;
	caveat: string | null;
};

type ReportCandidateDecision = {
	siteId: string;
	label: string | null;
	geographicRank: number | null;
	scenarioConclusion: string;
	nextAction: string;
	reasonCodes: readonly string[];
	shortlistAction: ShortlistAction;
};

const QUESTIONS_VI: readonly ReportQuestionKeyVi[] = [
	"Khảo sát đâu trước?",
	"Phục vụ ai?",
	"Mức giá nào?",
	"Đối thủ nào?",
	"Rủi ro nào?",
	"Cần xác minh gì?",
] as const;

const QUESTIONS_EN_MAP: Readonly<Record<ReportQuestionKeyVi, string>> = {
	"Khảo sát đâu trước?": "Where to survey first?",
	"Phục vụ ai?": "Who to serve?",
	"Mức giá nào?": "What price range?",
	"Đối thủ nào?": "Which competitors?",
	"Rủi ro nào?": "What are the risks?",
	"Cần xác minh gì?": "What needs verification?",
};

const DEFAULT_LIMITATIONS_VI = [
	"Mẫu mỏng",
	"968 cơ sở mẫu chưa xác minh",
	"Chênh lệch dân số 1.432.986 vs 1.190.336",
	"Cắt sông",
	"Lưu cục bộ",
] as const;

const DEFAULT_LIMITATIONS_EN = [
	"Thin sample",
	"968 sample businesses unverified",
	"Population discrepancy 1,432,986 vs 1,190,336",
	"River crossing cut",
	"Local-only storage",
] as const;

function sanitizePublicText(value: string): string {
	return value
		.replace(/\bGPS\b/gi, "[redacted]")
		.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[redacted-email]")
		.replace(/\b(?:\+84|0)\d{8,10}\b/g, "[redacted-phone]")
		.trim();
}

function resolveShortlistAction(candidate: {
	feasibilityStatus: string;
	shortlistAction?: ShortlistAction;
}): ShortlistAction {
	if (candidate.shortlistAction) return candidate.shortlistAction;
	if (
		candidate.feasibilityStatus === "shortlisted" ||
		candidate.feasibilityStatus === "priority_survey"
	) {
		return "keep";
	}
	return "defer";
}

export function buildResearchReportAddon(
	input: ReportAddonInput,
): ResearchReportAddon {
	const locale: Locale = input.locale ?? "vi";
	const missingText = locale === "en" ? "No data yet" : "Chưa có dữ liệu";

	const questions = Object.fromEntries(
		QUESTIONS_VI.map((questionKey) => {
			const label =
				locale === "en" ? QUESTIONS_EN_MAP[questionKey] : questionKey;
			const raw = input.sixQuestions?.[questionKey]?.trim();
			return [label, raw ? sanitizePublicText(raw) : missingText];
		}),
	);

	const evidenceTable = Object.values(
		input.evidenceSummary?.sites ?? {},
	).flatMap((site) =>
		site.rows
			.filter(
				(row) =>
					input.includeFinance ||
					(row.code !== "op_capacity" && row.code !== "op_rent"),
			)
			.map((row) => ({
				code: row.code,
				siteId: site.siteId,
				group: row.group,
				label: sanitizePublicText(row.label),
				value:
					typeof row.value === "string"
						? sanitizePublicText(row.value)
						: row.value,
				unit: row.unit,
				status: row.status,
				source: sanitizePublicText(row.source),
				sourceDate: row.sourceDate ?? null,
				sampleSize: row.sampleSize ?? null,
				caveat: row.caveat ? sanitizePublicText(row.caveat) : null,
			})),
	);

	const snapshotCandidates =
		input.currentCandidates ?? input.afterSnapshot?.candidates ?? [];
	const candidates: ReportCandidateDecision[] = snapshotCandidates.map(
		(candidate, index) => ({
			siteId: candidate.siteId,
			label: candidate.label ? sanitizePublicText(candidate.label) : null,
			geographicRank:
				candidate.gisScoreRaw == null ? null : (candidate.rank ?? index + 1),
			scenarioConclusion: sanitizePublicText(candidate.recommendation),
			nextAction: sanitizePublicText(candidate.nextAction),
			reasonCodes: Object.freeze([...candidate.reasonCodes]),
			shortlistAction: resolveShortlistAction(candidate),
		}),
	);

	let keep = 0;
	let defer = 0;
	let reject = 0;
	const shortlistSites = snapshotCandidates.map((candidate) => {
		const action = resolveShortlistAction(candidate);
		if (action === "keep") keep += 1;
		else if (action === "reject") reject += 1;
		else defer += 1;
		return Object.freeze({
			siteId: candidate.siteId,
			label: candidate.label ? sanitizePublicText(candidate.label) : null,
			action,
			reconsiderCondition: candidate.reconsiderCondition
				? sanitizePublicText(candidate.reconsiderCondition)
				: null,
		});
	});

	const shortlistSummary: ReportShortlistSummary = Object.freeze({
		keep,
		defer,
		reject,
		deferAll: Boolean(
			(!input.currentCandidates && input.afterSnapshot?.deferAll) ||
				(snapshotCandidates.length > 0 && keep === 0),
		),
		sites: Object.freeze(shortlistSites),
	});

	const verificationSummary: ReportVerificationSummary = Object.freeze({
		verifiedCount: input.verificationSummary?.verifiedCount ?? 0,
		pendingCount: input.verificationSummary?.pendingCount ?? 0,
		disputedCount: input.verificationSummary?.disputedCount ?? 0,
		note: input.verificationSummary?.note
			? sanitizePublicText(input.verificationSummary.note)
			: locale === "en"
				? "Not verified yet"
				: "Chưa xác minh",
	});

	const outcomes = input.outcomes ?? [];
	const outcomeItems = outcomes.map((record) => {
		const compared = compareOutcomeVsExpected(record);
		return Object.freeze({
			outcomeId: record.outcomeId,
			siteId: record.siteId,
			period: record.period,
			status: record.status,
			zeroOrderRecorded: compared.zeroOrderRecorded,
			comparisons: input.includeFinance
				? compared.comparisons
				: compared.comparisons.filter((item) => item.metric === "orders"),
			assumptionsToReview: compared.assumptionsToReview,
		});
	});
	const hasOperating = outcomeItems.some((item) => item.status === "operating");
	const outcomeSummary: ReportOutcomeSummary = Object.freeze({
		count: outcomeItems.length,
		mode: hasOperating ? "compared" : "measurement_plan_only",
		items: Object.freeze(outcomeItems),
	});

	const latestWeightVersion = input.weightVersions?.at(-1) ?? null;
	const weightVersionNote = latestWeightVersion
		? sanitizePublicText(
				locale === "en"
					? `Version ${latestWeightVersion.versionId}`
					: `Phiên bản ${latestWeightVersion.versionId}`,
			)
		: null;

	const defaultLimitations =
		locale === "en" ? DEFAULT_LIMITATIONS_EN : DEFAULT_LIMITATIONS_VI;

	const financeIncluded = input.includeFinance === true;
	const financeSummary =
		financeIncluded && input.financeSummary
			? Object.freeze({
					monthlyRentVnd: input.financeSummary.monthlyRentVnd ?? null,
					fixedCostVnd: input.financeSummary.fixedCostVnd ?? null,
					variableCostPerOrderVnd:
						input.financeSummary.variableCostPerOrderVnd ?? null,
					breakEvenOrdersPerDay:
						input.financeSummary.breakEvenOrdersPerDay ?? null,
				})
			: null;

	return Object.freeze({
		locale,
		sixQuestions: Object.freeze(questions),
		evidenceTable: Object.freeze(evidenceTable),
		candidateDecisions: Object.freeze(candidates),
		limitations: Object.freeze([
			...new Set([
				...defaultLimitations,
				...(input.limitations ?? []).map(sanitizePublicText),
			]),
		]),
		historyDiff:
			input.beforeSnapshot && input.afterSnapshot
				? diffDecisionSnapshots(input.beforeSnapshot, input.afterSnapshot)
				: null,
		shortlistSummary,
		verificationSummary,
		outcomeSummary,
		weightVersionNote,
		dataDates: Object.freeze({ ...(input.dataDates ?? {}) }),
		financeIncluded,
		siteFinance: financeIncluded ? input.siteFinance : undefined,
		financeSummary,
	});
}
