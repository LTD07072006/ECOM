"use client";

import type { MessageKey } from "../../lib/i18n";
import { useI18n } from "../../lib/i18n/provider";
import {
	type Evidence,
	type SectorId,
	validateCustomerEvidence,
} from "./model";
import { type EvidenceDraft, emptyEvidenceDraft } from "./scenario-evidence";
import {
	SegmentProfileSummary,
	StudyIndicatorTags,
	SurveyDisclosuresBox,
} from "./SurveyQualityPanel";
import type { PublishedSurveyStudy } from "./survey-evidence-repository";
import { getStudyDisclosures } from "./survey-framework";
import { surveyEvidenceStatus } from "./survey-policy";

const fields = [
	{ key: "segment", label: "retail.evidenceSegment", maxLength: 160 },
	{ key: "sampleSize", label: "retail.evidenceSample", check: "sampleSize" },
	{ key: "method", label: "retail.evidenceMethod", maxLength: 200 },
	{ key: "period", label: "retail.evidencePeriod", maxLength: 80 },
	{ key: "questionId", label: "decision.questionId", maxLength: 60 },
	{ key: "source", label: "retail.evidenceSourceInput", maxLength: 240 },
	{ key: "sourceUrl", label: "retail.evidenceSourceUrl", maxLength: 300 },
] as const satisfies ReadonlyArray<{
	key: keyof EvidenceDraft;
	label: MessageKey;
	maxLength?: number;
	check?: string;
}>;

export function ScenarioEvidencePanel({
	evidence,
	draft,
	draftEvidence,
	matchingStudies,
	selectedIds,
	sector,
	targetSegment,
	minimumSampleSize,
	onChange,
}: {
	evidence: Evidence;
	draft: EvidenceDraft;
	draftEvidence: Evidence;
	matchingStudies: PublishedSurveyStudy[];
	selectedIds: string[];
	sector?: SectorId;
	targetSegment: string;
	minimumSampleSize: number;
	onChange: (draft: EvidenceDraft) => void;
}) {
	const { t, locale, formatNumber } = useI18n();
	const { checks } = validateCustomerEvidence(draftEvidence, selectedIds, {
		sector,
		segment: targetSegment,
		minimumSampleSize,
	});
	const checklist = [
		["retail.evidenceSegment", checks.segment],
		["retail.evidenceSample", checks.sampleSize],
		["retail.evidenceMethod", checks.method],
		["retail.evidencePeriod", checks.period],
		["retail.evidenceSourceInput", checks.source],
		["retail.evidenceCoversSelected", checks.coverage],
	] as const;
	const status =
		evidence.status === "available" ? "self_reported" : evidence.status;

	return (
		<section aria-labelledby="evidence-title">
			<h2 id="evidence-title">{t("retail.evidenceTitle")}</h2>
			<p>
				{t("retail.evidenceContext")}{" "}
				<a href="https://www.nso.gov.vn/en/data-and-statistics/2026/03/results-of-the-viet-nam-household-living-standards-survey-2024/">
					{t("retail.evidenceSource")}
				</a>
			</p>
			<p className="banner banner--info" role="status">
				{status === "unavailable"
					? t("retail.evidenceNone")
					: t("decision.evidenceMetaSummary", {
							segment: evidence.segment ?? "",
							sample:
								evidence.sampleSize === undefined
									? "—"
									: formatNumber(evidence.sampleSize),
							method: evidence.method ?? "",
							period: evidence.period ?? "",
							source: evidence.source ?? "",
						})}
			</p>
			<p className="muted">{t(`decision.evidenceStatus.${status}`)}</p>
			{matchingStudies.length > 0 && (
				<div className="published-studies">
					<h3>{t("decision.publishedStudiesTitle")}</h3>
					<ul>
						{matchingStudies.map((study) => {
							const disclosures = getStudyDisclosures(
								study.questions.map((question) => question.questionCode),
								study.segmentProfile,
							);
							return (
								<li key={study.studyId}>
									<strong>{study.title[locale]}</strong>{" "}
									<span className="status-badge">
										{t(
											`decision.evidenceStatus.${surveyEvidenceStatus(study)}`,
										)}
									</span>{" "}
									{study.segmentProfile && (
										<span className="status-badge">
											{study.segmentProfile.customerType.toUpperCase()}
										</span>
									)}
									<StudyIndicatorTags
										questionCodes={study.questions.map(
											(question) => question.questionCode,
										)}
									/>
									<p className="muted">
										{t("decision.evidenceMetaSummary", {
											segment: study.segment,
											sample: formatNumber(study.sampleSize),
											method: study.method,
											period: `${study.periodLabel} (${study.periodStart} → ${study.periodEnd})`,
											source: study.sourceName,
										})}
										{study.questions.length > 0 &&
											` · ${study.questions.map((question) => question.questionCode).join(", ")}`}
									</p>
									{study.segmentProfile ? (
										<SegmentProfileSummary profile={study.segmentProfile} />
									) : (
										<p className="muted">
											{t("surveys.segmentFramework.notStructured")}
										</p>
									)}
									<SurveyDisclosuresBox disclosures={disclosures} />
									{study.sourceUrl && (
										<a href={study.sourceUrl}>{study.sourceName}</a>
									)}
									<ul>
										{study.aggregates
											.filter((row) => selectedIds.includes(row.geoId))
											.map((row) => (
												<li key={row.aggregateId}>
													{row.optionLabel} ·{" "}
													{row.valuePercent === null
														? "—"
														: `${formatNumber(row.valuePercent)}%`}{" "}
													· n={formatNumber(row.sampleSize)}
												</li>
											))}
									</ul>
								</li>
							);
						})}
					</ul>
				</div>
			)}
			<p className="muted">{t("retail.evidenceRequirement")}</p>
			<details>
				<summary>{t("retail.evidenceProvide")}</summary>
				<div className="form-stack">
					<div className="decision-filters">
						{fields.map((field) => (
							<label key={field.key} className="form-field">
								{t(field.label)}
								<input
									className="control-input"
									type={
										field.key === "sampleSize"
											? "number"
											: field.key === "sourceUrl"
												? "url"
												: "text"
									}
									min={
										field.key === "sampleSize" ? minimumSampleSize : undefined
									}
									maxLength={"maxLength" in field ? field.maxLength : undefined}
									value={draft[field.key]}
									onChange={(event) =>
										onChange({ ...draft, [field.key]: event.target.value })
									}
								/>
							</label>
						))}
					</div>
					{draft.sourceUrl.trim() && !checks.sourceUrlValid && (
						<p className="field-error" role="alert">
							{t("retail.evidenceUrlInvalid")}
						</p>
					)}
					<label className="checkbox-field">
						<input
							type="checkbox"
							checked={draft.coversSelected}
							onChange={(event) =>
								onChange({ ...draft, coversSelected: event.target.checked })
							}
						/>
						<span>{t("retail.evidenceCoversSelected")}</span>
					</label>
					<p className="muted">
						<strong>{t("retail.evidenceChecklist")}</strong>
					</p>
					<ul className="evidence-checklist">
						{checklist.map(([label, ready]) => (
							<li data-ready={ready} key={label}>
								{t(label)} ·{" "}
								{t(ready ? "retail.checkReady" : "retail.checkMissing")}
							</li>
						))}
					</ul>
					{draftEvidence.status === "self_reported" && (
						<div>
							<button
								type="button"
								className="btn btn-quiet btn-sm"
								onClick={() => onChange(emptyEvidenceDraft)}
							>
								{t("retail.evidenceClear")}
							</button>
						</div>
					)}
				</div>
			</details>
		</section>
	);
}
