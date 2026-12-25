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
import { deriveShortlistDecision } from "./decision-state";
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
	priceVnd?: number | null;
	label: string;
	breakEvenOrdersPerMonth: number | null;
	demand: number | null;
	tamVnd: number | null;
	samVnd: number | null;
	somVnd: number | null;
	sellableOrdersPerMonth: number | null;
	surplus: number | null;
	sensitivity?: readonly {
		field: string;
		lowerDeltaVnd: number | null;
		upperDeltaVnd: number | null;
		impact: number;
	}[];
	sensitivityShockPct?: number;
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
	spatialScope?: string | null;
	period?: string | null;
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
	"Cơ sở mẫu chưa xác minh",
	"Vòng khảo sát cắt sông",
	"Chỉ lưu trên thiết bị này",
] as const;

const DEFAULT_LIMITATIONS_EN = [
	"Thin sample",
	"Sample businesses are unverified",
	"Survey circle crosses river",
	"Local-only storage",
] as const;

function sanitizePublicText(value: string, locale: Locale = "en"): string {
	return value
		.replace(/\bGPS\b/gi, locale === "vi" ? "[đã ẩn]" : "[redacted]")
		.replace(
			/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,
			locale === "vi" ? "[đã ẩn email]" : "[redacted-email]",
		)
		.replace(
			/\b(?:\+84|0)\d{8,10}\b/g,
			locale === "vi" ? "[đã ẩn SĐT]" : "[redacted-phone]",
		)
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

export function publicEvidenceRow(row: { code?: string }) {
	return (
		row.code !== "price_assumed" &&
		row.code !== "op_rent" &&
		row.code !== "op_capacity"
	);
}

// Question IDs are the canonical VI keys, never matched against formatted answers.
export function publicAnswers(
	answers: Readonly<Record<string, string>>,
	locale: Locale,
	rows: readonly ReportEvidenceRow[],
) {
	const safe = { ...answers };
	for (const key of ["Mức giá nào?", "Rủi ro nào?"] as const) {
		const label = locale === "en" ? QUESTIONS_EN_MAP[key] : key;
		if (
			safe[label] &&
			safe[label] !== (locale === "en" ? "No data yet" : "Chưa có dữ liệu")
		)
			safe[label] =
				key === "Mức giá nào?"
					? locale === "en"
						? "Verify comparable market prices separately."
						: "Đối chiếu giá thị trường cùng quy cách."
					: locale === "en"
						? "Check coverage and field evidence before deciding."
						: "Kiểm tra độ phủ và bằng chứng thực địa trước khi quyết định.";
	}
	const observed = rows.find(
		(row) => row.code === "price_observed" && typeof row.value === "number",
	);
	if (observed && typeof observed.value === "number")
		safe[locale === "en" ? QUESTIONS_EN_MAP["Mức giá nào?"] : "Mức giá nào?"] =
			(locale === "en" ? "Observed price: " : "Giá quan sát: ") +
			observed.value.toLocaleString(locale === "en" ? "en-US" : "vi-VN") +
			" ₫";
	return safe;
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

	const scopeRows = new Set<string>();
	const evidenceTable = Object.values(
		input.evidenceSummary?.sites ?? {},
	).flatMap((site) =>
		site.rows
			.filter((row) => {
				if (!input.includeFinance && !publicEvidenceRow(row)) return false;
				if (row.siteId !== "scope") return true;
				if (scopeRows.has(row.code)) return false;
				scopeRows.add(row.code);
				return true;
			})
			.map((row) => ({
				code: row.code,
				siteId: row.siteId,
				spatialScope: row.spatialScope
					? sanitizePublicText(row.spatialScope)
					: null,
				period: row.period ? sanitizePublicText(row.period) : null,
				group: row.group,
				label: sanitizePublicText(row.label),
				value:
					typeof row.value === "string"
						? sanitizePublicText(row.value)
						: row.value,
				unit: row.unit,
				status: row.status,
				source:
					row.code === "pop_yearbook_2025"
						? locale === "vi"
							? "Niên giám thống kê Huế"
							: "Huế statistical yearbook"
						: row.code === "pop_arrangement_2025" ||
								row.code === "pop_ward_profile"
							? locale === "vi"
								? "Hồ sơ sắp xếp đơn vị hành chính"
								: "Administrative reorganisation profiles"
							: row.code === "price_observed"
								? locale === "vi"
									? "Đối chiếu giá thực địa"
									: "Field price check"
								: sanitizePublicText(row.source),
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

	const {
		counts: { keep, defer, reject },
		phase,
	} = deriveShortlistDecision(snapshotCandidates, locale);
	const shortlistSites = snapshotCandidates.map((candidate) => {
		const action = resolveShortlistAction(candidate);

		return Object.freeze({
			siteId: candidate.siteId,
			label: candidate.label ? sanitizePublicText(candidate.label) : null,
			action,
			reconsiderCondition: null,
		});
	});

	const shortlistSummary: ReportShortlistSummary = Object.freeze({
		keep,
		defer,
		reject,
		deferAll:
			snapshotCandidates.length >= 2 &&
			Boolean(
				(!input.currentCandidates && input.afterSnapshot?.deferAll) ||
					(keep === 0 && phase === "defer_all"),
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
			assumptionsToReview: input.includeFinance
				? compared.assumptionsToReview
				: [],
		});
	});
	const hasOperating = outcomeItems.some((item) => item.status === "operating");
	const outcomeSummary: ReportOutcomeSummary = Object.freeze({
		count: outcomeItems.length,
		mode: hasOperating ? "compared" : "measurement_plan_only",
		items: Object.freeze(outcomeItems),
	});

	const latestWeightVersion = input.weightVersions?.at(-1) ?? null;
	const latestWeightDate = latestWeightVersion?.savedAt
		? latestWeightVersion.savedAt.slice(0, 10)
		: null;
	const weightVersionNote = latestWeightVersion
		? sanitizePublicText(
				latestWeightDate
					? locale === "en"
						? `Weights saved ${latestWeightDate}`
						: `Trọng số lưu ngày ${latestWeightDate}`
					: locale === "en"
						? "Saved weight configuration"
						: "Cấu hình trọng số đã lưu",
				locale,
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
		sixQuestions: Object.freeze(
			financeIncluded
				? questions
				: publicAnswers(questions, locale, evidenceTable),
		),
		evidenceTable: Object.freeze(evidenceTable),
		candidateDecisions: Object.freeze(candidates),
		limitations: Object.freeze([
			...new Set([
				...defaultLimitations,
				...(input.limitations ?? []).map((item) =>
					sanitizePublicText(item, locale),
				),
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
