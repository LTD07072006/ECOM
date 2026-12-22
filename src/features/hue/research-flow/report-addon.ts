import {
	type DecisionSnapshot,
	diffDecisionSnapshots,
	type SnapshotDiff,
} from "./decision-log";
import type { EvidenceSummary } from "./evidence";

export type ReportAddonInput = {
	evidenceSummary?: EvidenceSummary | null;
	beforeSnapshot?: DecisionSnapshot | null;
	afterSnapshot?: DecisionSnapshot | null;
	includeFinance?: boolean;
	sixQuestions?: Partial<
		Record<
			| "Khảo sát đâu trước?"
			| "Phục vụ ai?"
			| "Mức giá nào?"
			| "Đối thủ nào?"
			| "Rủi ro nào?"
			| "Cần xác minh gì?",
			string
		>
	>;
	limitations?: readonly string[];
};

export type ResearchReportAddon = {
	sixQuestions: Readonly<Record<string, string>>;
	evidenceTable: readonly ReportEvidenceRow[];
	candidateDecisions: readonly ReportCandidateDecision[];
	limitations: readonly string[];
	historyDiff: SnapshotDiff | null;
};

type ReportEvidenceRow = {
	siteId: string;
	group: string;
	label: string;
	value: number | string | null;
	unit: string;
	status: string;
	source: string;
};
type ReportCandidateDecision = {
	siteId: string;
	label: string | null;
	geographicRank: number | null;
	scenarioConclusion: string;
	nextAction: string;
	reasonCodes: readonly string[];
};

const QUESTIONS = [
	"Khảo sát đâu trước?",
	"Phục vụ ai?",
	"Mức giá nào?",
	"Đối thủ nào?",
	"Rủi ro nào?",
	"Cần xác minh gì?",
] as const;

export function buildResearchReportAddon(
	input: ReportAddonInput,
): ResearchReportAddon {
	const questions = Object.fromEntries(
		QUESTIONS.map((question) => [
			question,
			input.sixQuestions?.[question]?.trim() || "Chưa có dữ liệu",
		]),
	);
	const evidenceTable = Object.values(
		input.evidenceSummary?.sites ?? {},
	).flatMap((site) =>
		site.rows.map((row) => ({
			siteId: site.siteId,
			group: row.group,
			label: row.label,
			value: row.value,
			unit: row.unit,
			status: row.status,
			source: row.source,
		})),
	);
	const candidates = [...(input.afterSnapshot?.candidates ?? [])].map(
		(candidate, index) => ({
			siteId: candidate.siteId,
			label: candidate.label,
			geographicRank: candidate.gisScoreRaw == null ? null : index + 1,
			scenarioConclusion: candidate.recommendation,
			nextAction: candidate.nextAction,
			reasonCodes: [...candidate.reasonCodes],
		}),
	);
	const defaultLimitations = [
		"Mẫu mỏng",
		"968 cơ sở mẫu chưa xác minh",
		"Chênh lệch dân số 1.432.986 vs 1.190.336",
		"Cắt sông",
		"Lưu cục bộ",
	];
	return Object.freeze({
		sixQuestions: Object.freeze(questions),
		evidenceTable: Object.freeze(evidenceTable),
		candidateDecisions: Object.freeze(candidates),
		limitations: Object.freeze([
			...new Set([...defaultLimitations, ...(input.limitations ?? [])]),
		]),
		historyDiff:
			input.beforeSnapshot && input.afterSnapshot
				? diffDecisionSnapshots(input.beforeSnapshot, input.afterSnapshot)
				: null,
	});
}
