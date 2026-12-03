"use client";

import { useI18n } from "../../lib/i18n/provider";
import {
	resolveNeedsWantsIndicator,
	type SegmentProfile,
	type SurveyDisclosure,
} from "./survey-framework";
import type { SurveyQualityReport } from "./survey-quality";

export function StudyIndicatorTags({
	questionCodes,
}: {
	questionCodes: readonly string[];
}) {
	const { t } = useI18n();
	const specs = questionCodes.flatMap((code) => {
		const spec = resolveNeedsWantsIndicator(code);
		return spec ? [spec] : [];
	});
	if (!specs.length) return null;
	return (
		<div className="inquiry-report-actions">
			{specs.map((spec) => (
				<span key={spec.code} className="status-badge">
					{t(spec.labelKey)} ·{" "}
					{t(
						spec.scoreEligible
							? "surveys.indicatorScoringTag"
							: "surveys.indicatorContextTag",
					)}
				</span>
			))}
		</div>
	);
}

export function SegmentProfileSummary({
	profile,
}: {
	profile: SegmentProfile;
}) {
	const { t } = useI18n();
	return (
		<dl className="decision-filters">
			<div>
				<dt>{t("surveys.segmentFramework.customerType")}</dt>
				<dd>
					{t(
						profile.customerType === "b2b"
							? "surveys.segmentFramework.b2b"
							: "surveys.segmentFramework.b2c",
					)}
				</dd>
			</div>
			<div>
				<dt>{t("surveys.segmentFramework.geography")}</dt>
				<dd>{profile.geography}</dd>
			</div>
			<div>
				<dt>
					{t(
						profile.customerType === "b2b"
							? "surveys.segmentFramework.orgB2b"
							: "surveys.segmentFramework.demographicsB2c",
					)}
				</dt>
				<dd>{profile.demographicsOrOrg}</dd>
			</div>
			<div>
				<dt>{t("surveys.segmentFramework.behavior")}</dt>
				<dd>{profile.behavior}</dd>
			</div>
			<div>
				<dt>{t("surveys.segmentFramework.needsWants")}</dt>
				<dd>{profile.needsWants}</dd>
			</div>
			{profile.recallPeriod && (
				<div>
					<dt>{t("surveys.segmentFramework.recallPeriod")}</dt>
					<dd>{profile.recallPeriod}</dd>
				</div>
			)}
			{profile.buyerRole && (
				<div>
					<dt>{t("surveys.segmentFramework.buyerRole")}</dt>
					<dd>{profile.buyerRole}</dd>
				</div>
			)}
		</dl>
	);
}

export function SurveyDisclosuresBox({
	disclosures,
}: {
	disclosures: readonly SurveyDisclosure[];
}) {
	const { t } = useI18n();
	if (!disclosures.length) return null;
	const hasWarning = disclosures.some((item) => item.severity === "warning");
	return (
		<div
			className={hasWarning ? "banner banner--warning" : "banner banner--info"}
		>
			<strong>{t("surveys.disclosure.title")}</strong>
			<ul>
				{disclosures.map((item) => (
					<li key={`${item.indicatorCode}-${item.missingField ?? "base"}`}>
						<code>{item.questionCode}</code>: {t(item.disclosureKey)}
					</li>
				))}
			</ul>
		</div>
	);
}

export function SurveyQualityPanel({
	report,
	busy,
	onPublish,
}: {
	report: SurveyQualityReport;
	busy: boolean;
	onPublish?: () => void;
}) {
	const { t, formatNumber, formatDate } = useI18n();
	const provinces = new Map(
		report.provinces.map((province) => [province.geoId, province]),
	);
	const sampled = new Set(report.rows.map((row) => row.geoId));
	const missing = report.provinces.filter(
		(province) => province.active && !sampled.has(province.geoId),
	);
	const issues = [
		...new Set([...report.scoringIssues, ...report.reviewIssues]),
	];
	const canPublish =
		report.publicationStatus === "draft" &&
		report.publicationIssues.length === 0;
	const provinceList = (ids: string[]) =>
		ids.map((id) => provinces.get(id)?.name ?? id).join(", ");
	return (
		<section aria-labelledby="survey-quality-title" className="form-stack">
			<h3 id="survey-quality-title">{t("surveys.quality.title")}</h3>
			<dl className="decision-filters">
				<div>
					<dt>{t("retail.evidencePeriod")}</dt>
					<dd>
						{report.periodLabel} ({report.periodStart} – {report.periodEnd})
					</dd>
				</div>
				<div>
					<dt>{t("retail.evidenceSourceInput")}</dt>
					<dd>
						{report.sourceUrl ? (
							<a href={report.sourceUrl}>{report.sourceName}</a>
						) : (
							report.sourceName || "—"
						)}
					</dd>
				</div>
				<div>
					<dt>{t("retail.evidenceMethod")}</dt>
					<dd>{report.method || "—"}</dd>
				</div>
				<div>
					<dt>{t("retail.evidenceSample")}</dt>
					<dd>
						{t("surveys.quality.sampleSummary", {
							actual: formatNumber(report.sampleSize),
							minimum: formatNumber(report.minimumSample),
						})}
					</dd>
				</div>
				<div>
					<dt>{t("surveys.quality.verification")}</dt>
					<dd>
						{t(`decision.evidenceStatus.${report.evidenceStatus}`)}
						{report.verifiedAt && ` · ${formatDate(report.verifiedAt)}`}
					</dd>
				</div>
			</dl>
			{report.segmentProfile && (
				<div>
					<h4>{t("surveys.segmentFramework.title")}</h4>
					<SegmentProfileSummary profile={report.segmentProfile} />
				</div>
			)}
			<SurveyDisclosuresBox disclosures={report.disclosures} />
			<div className="banner banner--info">
				<strong>{t("surveys.quality.publication")}</strong>
				<p>
					{report.publicationStatus === "draft"
						? t(
								canPublish
									? "surveys.quality.canPublish"
									: "surveys.quality.cannotPublish",
							)
						: t(`surveys.quality.status.${report.publicationStatus}`)}
				</p>
				{report.publicationIssues.length > 0 && (
					<ul>
						{report.publicationIssues.map((issue) => (
							<li key={issue}>{t(`surveys.quality.issue.${issue}`)}</li>
						))}
					</ul>
				)}
			</div>
			<div className="banner banner--info">
				<strong>{t("surveys.quality.scoring")}</strong>
				<p>
					{t(
						issues.length
							? "surveys.quality.scoringBlocked"
							: "surveys.quality.scoringReady",
					)}
				</p>
				{issues.length > 0 && (
					<ul>
						{issues.map((issue) => (
							<li key={issue}>{t(`surveys.quality.issue.${issue}`)}</li>
						))}
					</ul>
				)}
			</div>
			<h4>{t("surveys.quality.coverage")}</h4>
			<p>
				{report.coverage.version
					? t("surveys.quality.coverageSummary", {
							covered: report.coverage.covered,
							total: report.coverage.total,
							compatible: report.coverage.referenceCovered,
							version: report.coverage.version,
						})
					: t("surveys.quality.issue.catalogUnavailable")}
			</p>
			{missing.length > 0 && (
				<details>
					<summary>
						{t("surveys.quality.unsampled", { count: missing.length })}
					</summary>
					<ul>
						{missing.map((province) => (
							<li key={province.geoId}>{province.name}</li>
						))}
					</ul>
				</details>
			)}
			{report.rows.length > 0 && (
				<div className="data-table-wrap">
					<table className="data-table" aria-label={t("surveys.quality.rows")}>
						<thead>
							<tr>
								<th scope="col">{t("surveys.quality.province")}</th>
								<th scope="col">{t("surveys.quality.question")}</th>
								<th scope="col">{t("retail.evidenceSample")}</th>
								<th scope="col">{t("surveys.quality.value")}</th>
								<th scope="col">{t("surveys.quality.findings")}</th>
							</tr>
						</thead>
						<tbody>
							{report.rows.map((row) => (
								<tr key={row.id}>
									<th scope="row">
										{provinces.get(row.geoId)?.name ?? row.geoId}
									</th>
									<td>
										{row.questionCode ?? "—"} · {row.optionLabel}
									</td>
									<td>{formatNumber(row.sampleSize)}</td>
									<td>
										{row.valuePercent === null ||
										row.qualityStatus === "unavailable"
											? "—"
											: `${formatNumber(row.valuePercent)}%`}
									</td>
									<td>
										{report.coverage.version &&
											!provinces.get(row.geoId)?.active && (
												<p>{t("surveys.quality.outsideRelease")}</p>
											)}
										{row.issues.length > 0 ? (
											<ul>
												{row.issues.map((issue) => (
													<li key={issue}>
														{t(`surveys.quality.issue.${issue}`)}
													</li>
												))}
											</ul>
										) : (
											<span>—</span>
										)}
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}
			{report.coverage.covered > 0 && (
				<div className="data-table-wrap">
					<table
						className="data-table"
						aria-label={t("surveys.quality.macroCriteria")}
					>
						<thead>
							<tr>
								<th scope="col">{t("retail.indicatorCol")}</th>
								<th scope="col">{t("surveys.quality.findings")}</th>
							</tr>
						</thead>
						<tbody>
							{report.criteria.map((criterion) => (
								<tr key={criterion.code}>
									<th scope="row">{t(criterion.label)}</th>
									<td>
										{criterion.missing.length > 0 && (
											<p>
												{t("surveys.quality.macroMissing", {
													provinces: provinceList(criterion.missing),
												})}
											</p>
										)}
										{criterion.unapproved.length > 0 && (
											<p>
												{t("surveys.quality.macroUnapproved", {
													provinces: provinceList(criterion.unapproved),
												})}
											</p>
										)}
										{criterion.incompatible.length > 0 && (
											<p>
												{t("surveys.quality.macroIncompatible", {
													provinces: provinceList(criterion.incompatible),
												})}
											</p>
										)}
										{criterion.periodMismatch.length > 0 && (
											<p>
												{t("surveys.quality.macroPeriodMismatch", {
													provinces: provinceList(criterion.periodMismatch),
													year: report.periodStart.slice(0, 4),
												})}
											</p>
										)}
										{!criterion.missing.length &&
											!criterion.unapproved.length &&
											!criterion.periodMismatch.length &&
											!criterion.incompatible.length &&
											"—"}
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}
			{onPublish && (
				<div className="inquiry-report-actions">
					<button
						type="button"
						className="btn btn-primary"
						disabled={busy || !canPublish}
						onClick={onPublish}
					>
						{t("surveys.actionPublish")}
					</button>
				</div>
			)}
		</section>
	);
}
