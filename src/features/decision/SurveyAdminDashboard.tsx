"use client";

import { useCallback, useEffect, useState } from "react";
import { formalPlaceName } from "../../lib/i18n/data-labels";
import { useI18n } from "../../lib/i18n/provider";
import type { SectorId } from "./model";
import { SurveyQualityPanel } from "./SurveyQualityPanel";
import type { PublishedSurveyStudy } from "./survey-evidence-repository";
import { parseSurveyAggregateImport } from "./survey-import";
import { surveyEvidenceStatus } from "./survey-policy";
import type { SurveyQualityReport } from "./survey-quality";

type ProvinceOption = { id: string; code: string; displayName: string };

export function SurveyAdminDashboard({
	provinces,
}: {
	provinces: ProvinceOption[];
}) {
	const { t, locale } = useI18n();
	const [token, setToken] = useState("");
	const [sessionActor, setSessionActor] = useState<string | null>(null);
	const [studies, setStudies] = useState<PublishedSurveyStudy[]>([]);
	const [statusMsg, setStatusMsg] = useState("");
	const [busy, setBusy] = useState(false);
	const [quality, setQuality] = useState<SurveyQualityReport | null>(null);

	const [role, setRole] = useState<"steward" | "reviewer">();
	const [verification, setVerification] = useState<Record<string, string>>({});
	const [code, setCode] = useState("");
	const [sector, setSector] = useState<SectorId>("retail");
	const [titleVi, setTitleVi] = useState("");
	const [titleEn, setTitleEn] = useState("");
	const [segment, setSegment] = useState("");
	const [method, setMethod] = useState("");
	const [sampleSize, setSampleSize] = useState("");
	const [periodStart, setPeriodStart] = useState("");
	const [periodEnd, setPeriodEnd] = useState("");
	const [periodLabel, setPeriodLabel] = useState("");
	const [sourceName, setSourceName] = useState("");
	const [sourceUrl, setSourceUrl] = useState("");
	const [isDemo, setIsDemo] = useState(false);
	const [questionCode, setQuestionCode] = useState("UNMET_NEEDS_RATE");
	const [promptVi, setPromptVi] = useState("");
	const [promptEn, setPromptEn] = useState("");
	const [aggregateText, setAggregateText] = useState("");
	const [importError, setImportError] = useState("");

	const authHeaders = useCallback(() => {
		const headers: Record<string, string> = {
			"content-type": "application/json",
		};
		if (token.trim()) headers.authorization = `Bearer ${token.trim()}`;
		return headers;
	}, [token]);

	const loadStudies = useCallback(async () => {
		setBusy(true);
		setQuality(null);
		try {
			const response = await fetch("/api/internal/surveys", {
				headers: authHeaders(),
			});
			const body = await response.json();
			if (!response.ok) {
				setStatusMsg(body.error ?? t("surveys.loadFailed"));
				return;
			}
			setStudies(body.data ?? []);
			setRole(body.meta?.role);
			setStatusMsg(
				t("surveys.loadedCount", { count: (body.data ?? []).length }),
			);
		} catch {
			setStatusMsg(t("surveys.loadFailed"));
		} finally {
			setBusy(false);
		}
	}, [authHeaders, t]);

	async function loadQuality(studyId: string) {
		setBusy(true);
		setQuality(null);
		try {
			const response = await fetch(
				`/api/internal/surveys?studyId=${encodeURIComponent(studyId)}`,
				{
					headers: authHeaders(),
				},
			);
			const body = await response.json();
			if (!response.ok) {
				setStatusMsg(body.error ?? t("surveys.quality.loadFailed"));
				return;
			}
			setQuality(body.data);
			setStatusMsg("");
		} catch {
			setStatusMsg(t("surveys.quality.loadFailed"));
		} finally {
			setBusy(false);
		}
	}

	useEffect(() => {
		void fetch("/api/internal/session")
			.then((res) => res.json())
			.then((body) => {
				if (body.authenticated) {
					setSessionActor(body.actor);
					setRole(body.role);
				}
			})
			.catch(() => {});
	}, []);

	async function signInSession() {
		if (!token.trim()) return;
		setBusy(true);
		try {
			const res = await fetch("/api/internal/session", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ token: token.trim() }),
			});
			const body = await res.json();
			if (res.ok && body.authenticated) {
				setSessionActor(body.actor);
				setToken("");
				setRole(body.role);
				setStatusMsg(t("admin.sessionSignedIn"));
				await loadStudies();
			} else {
				setStatusMsg(t("admin.sessionFailed"));
			}
		} catch {
			setStatusMsg(t("admin.sessionFailed"));
		} finally {
			setBusy(false);
		}
	}

	async function createStudy() {
		setBusy(true);
		setImportError("");
		try {
			if (!aggregateText.trim()) {
				setImportError(t("surveys.csvRequired"));
				return;
			}
			const importedAggregates = parseSurveyAggregateImport(aggregateText);
			const response = await fetch("/api/internal/surveys", {
				method: "POST",
				headers: authHeaders(),
				body: JSON.stringify({
					code: code.trim(),
					sector,
					titleVi: titleVi.trim(),
					titleEn: titleEn.trim(),
					segment: segment.trim(),
					method: method.trim(),
					sampleSize: Number(sampleSize),
					periodStart,
					periodEnd,
					periodLabel: periodLabel.trim(),
					sourceName: sourceName.trim(),
					sourceUrl: sourceUrl.trim() || undefined,
					isDemo,
					publicationStatus: "draft",
					questionCode: questionCode.trim(),
					promptVi: promptVi.trim(),
					promptEn: promptEn.trim(),
					aggregates: importedAggregates,
				}),
			});
			const body = await response.json();
			if (!response.ok) {
				setStatusMsg(body.error ?? t("surveys.saveFailed"));
				return;
			}
			await loadStudies();
			setStatusMsg(t("surveys.saved"));
		} catch (error) {
			setImportError(
				error instanceof Error ? error.message : "Invalid aggregate import.",
			);
		} finally {
			setBusy(false);
		}
	}

	async function changeStatus(
		studyId: string,
		publicationStatus: "draft" | "published" | "retired",
		verificationReference?: string,
		expectedRevision?: string,
	) {
		setBusy(true);
		try {
			const response = await fetch("/api/internal/surveys", {
				method: "PATCH",
				headers: authHeaders(),
				body: JSON.stringify({
					studyId,
					publicationStatus,
					verificationReference,
					expectedRevision,
				}),
			});
			if (response.ok) {
				await loadStudies();
			} else {
				setStatusMsg((await response.json()).error ?? t("surveys.saveFailed"));
				if (response.status === 409 && expectedRevision) setQuality(null);
			}
		} catch {
			setStatusMsg(t("surveys.saveFailed"));
		} finally {
			setBusy(false);
		}
	}

	return (
		<div className="decision-flow">
			<section aria-labelledby="survey-auth-title">
				<h2 id="survey-auth-title">{t("surveys.authTitle")}</h2>
				<div className="layer-filter-row">
					<label>
						{t("surveys.operatorToken")}
						<input
							type="password"
							value={token}
							disabled={busy}
							onChange={(event) => {
								setToken(event.target.value);
								setQuality(null);
							}}
							placeholder="ECOM_ADMIN_TOKEN"
						/>
					</label>
					<div className="inquiry-report-actions">
						<button
							type="button"
							disabled={busy || !token.trim()}
							onClick={() => void signInSession()}
						>
							{t("admin.sessionSignIn")}
						</button>
						<button
							type="button"
							disabled={busy || (!token.trim() && !sessionActor)}
							onClick={() => void loadStudies()}
						>
							{t("surveys.loadButton")}
						</button>
					</div>
				</div>
				{sessionActor && (
					<p className="muted">
						{t("admin.sessionActive", {
							actor: sessionActor,
							role: role ?? "",
						})}
					</p>
				)}
				{statusMsg && <p role="status">{statusMsg}</p>}
			</section>

			{role !== "reviewer" && (
				<section aria-labelledby="survey-create-title">
					<h2 id="survey-create-title">{t("surveys.createTitle")}</h2>
					<div className="decision-filters">
						<label>
							{t("surveys.code")}
							<input
								value={code}
								onChange={(event) => setCode(event.target.value)}
							/>
						</label>
						<label>
							{t("retail.sector")}
							<select
								value={sector}
								onChange={(event) => setSector(event.target.value as SectorId)}
							>
								<option value="retail">{t("retail.retail")}</option>
								<option value="manufacturing">
									{t("retail.manufacturing")}
								</option>
								<option value="logistics">{t("retail.logistics")}</option>
								<option value="enterprise">{t("retail.enterprise")}</option>
							</select>
						</label>
						<label>
							{t("surveys.titleVi")}
							<input
								value={titleVi}
								onChange={(event) => setTitleVi(event.target.value)}
							/>
						</label>
						<label>
							{t("surveys.titleEn")}
							<input
								value={titleEn}
								onChange={(event) => setTitleEn(event.target.value)}
							/>
						</label>
						<label>
							{t("retail.evidenceSegment")}
							<input
								value={segment}
								onChange={(event) => setSegment(event.target.value)}
							/>
						</label>
						<label>
							{t("retail.evidenceMethod")}
							<input
								value={method}
								onChange={(event) => setMethod(event.target.value)}
							/>
						</label>
						<label>
							{t("retail.evidenceSample")}
							<input
								type="number"
								min="1"
								value={sampleSize}
								onChange={(event) => setSampleSize(event.target.value)}
							/>
						</label>
						<label>
							{t("retail.evidencePeriod")}
							<input
								value={periodLabel}
								onChange={(event) => setPeriodLabel(event.target.value)}
							/>
						</label>
						<label>
							{t("surveys.periodStart")}
							<input
								type="date"
								value={periodStart}
								onChange={(event) => setPeriodStart(event.target.value)}
							/>
						</label>
						<label>
							{t("surveys.periodEnd")}
							<input
								type="date"
								value={periodEnd}
								onChange={(event) => setPeriodEnd(event.target.value)}
							/>
						</label>
						<label>
							{t("retail.evidenceSourceInput")}
							<input
								value={sourceName}
								onChange={(event) => setSourceName(event.target.value)}
							/>
						</label>
						<label>
							{t("retail.evidenceSourceUrl")}
							<input
								type="url"
								value={sourceUrl}
								onChange={(event) => setSourceUrl(event.target.value)}
							/>
						</label>
						<label>
							{t("decision.questionId")}
							<input
								value={questionCode}
								onChange={(event) => setQuestionCode(event.target.value)}
							/>
						</label>
						<label>
							{t("surveys.promptVi")}
							<input
								value={promptVi}
								onChange={(event) => setPromptVi(event.target.value)}
							/>
						</label>
						<label>
							{t("surveys.promptEn")}
							<input
								value={promptEn}
								onChange={(event) => setPromptEn(event.target.value)}
							/>
						</label>
						<label>
							<input
								type="checkbox"
								checked={isDemo}
								onChange={(event) => setIsDemo(event.target.checked)}
							/>{" "}
							{t("surveys.isDemoLabel")}
						</label>
					</div>

					<details>
						<summary>{t("surveys.provinceIds")}</summary>
						<ul>
							{provinces.map((province) => (
								<li key={province.id}>
									{formalPlaceName(locale, province)} ·{" "}
									<code>{province.id}</code>
								</li>
							))}
						</ul>
					</details>
					<label className="form-field">
						{t("surveys.csvLabel")}
						<textarea
							value={aggregateText}
							onChange={(event) => {
								setAggregateText(event.target.value);
								setImportError("");
							}}
							rows={5}
							placeholder="geoId,sampleSize,optionLabel,valuePercent"
						/>
					</label>
					<label className="form-field">
						{t("surveys.csvFile")}
						<input
							type="file"
							accept=".csv,.tsv,text/csv,text/tab-separated-values"
							onChange={async (event) => {
								const file = event.target.files?.[0];
								if (!file) return;
								setAggregateText(await file.text());
								setImportError("");
							}}
						/>
					</label>
					{importError && (
						<p className="field-error" role="alert">
							{importError}
						</p>
					)}

					<div className="inquiry-report-actions">
						<button
							type="button"
							disabled={busy || (!token.trim() && !sessionActor)}
							onClick={() => void createStudy()}
						>
							{t("surveys.saveDraft")}
						</button>
					</div>
				</section>
			)}

			<section aria-labelledby="survey-list-title">
				<h2 id="survey-list-title">{t("surveys.listTitle")}</h2>
				{studies.length === 0 ? (
					<p className="muted">{t("surveys.empty")}</p>
				) : (
					<ul className="legal-checklist">
						{studies.map((study) => (
							<li key={study.studyId} className="legal-checklist-item">
								<div className="legal-item-header">
									<span className="legal-item-title">
										{locale === "vi" ? study.title.vi : study.title.en} (
										{study.code})
									</span>
									<span
										className="legal-review-badge"
										data-status={
											study.verifiedAt
												? "verified_by_counsel"
												: "needs_specialist_review"
										}
									>
										{study.publicationStatus ?? "published"}·{" "}
										{t(
											`decision.evidenceStatus.${surveyEvidenceStatus(study)}`,
										)}
									</span>
								</div>
								<p className="legal-item-note">
									{study.sector} · {study.segment} · n={study.sampleSize} ·{" "}
									{study.periodLabel} ({study.periodStart} → {study.periodEnd})
									· {study.sourceName}
								</p>
								{study.review && (
									<p className="muted">
										{t("surveys.reviewDetails", {
											actor: study.review.actor,
											reference: study.review.reference,
										})}
									</p>
								)}
								<div className="inquiry-report-actions">
									<button
										type="button"
										className="text-button"
										disabled={busy}
										aria-expanded={quality?.studyId === study.studyId}
										onClick={() =>
											quality?.studyId === study.studyId
												? setQuality(null)
												: void loadQuality(study.studyId)
										}
									>
										{t(
											quality?.studyId === study.studyId
												? "surveys.quality.close"
												: "surveys.quality.open",
										)}
									</button>
									{role === "steward" &&
										study.publicationStatus !== "draft" && (
											<button
												type="button"
												className="text-button"
												disabled={busy}
												onClick={() =>
													void changeStatus(study.studyId, "draft")
												}
											>
												{t("surveys.reopen")}
											</button>
										)}
									{role === "steward" &&
										study.publicationStatus !== "retired" && (
											<button
												type="button"
												className="text-button"
												disabled={busy}
												onClick={() =>
													void changeStatus(study.studyId, "retired")
												}
											>
												{t("surveys.actionRetire")}
											</button>
										)}
								</div>
								{quality?.studyId === study.studyId && (
									<SurveyQualityPanel
										report={quality}
										busy={busy}
										onPublish={
											role === "steward" &&
											quality.publicationStatus === "draft"
												? () =>
														void changeStatus(
															study.studyId,
															"published",
															undefined,
															quality.revision,
														)
												: undefined
										}
									/>
								)}
								{role === "reviewer" &&
									study.publicationStatus === "published" &&
									!study.isDemo &&
									!study.verifiedAt && (
										<div className="form-stack">
											<p>{t("surveys.verifyHint")}</p>
											<label className="form-field">
												{t("surveys.reviewReference")}
												<input
													maxLength={240}
													value={verification[study.studyId] ?? ""}
													onChange={(event) =>
														setVerification((current) => ({
															...current,
															[study.studyId]: event.target.value,
														}))
													}
												/>
											</label>
											<button
												type="button"
												className="btn btn-secondary"
												disabled={
													busy ||
													(verification[study.studyId]?.trim().length ?? 0) < 3
												}
												onClick={() =>
													void changeStatus(
														study.studyId,
														"published",
														verification[study.studyId],
													)
												}
											>
												{t("surveys.verify")}
											</button>
										</div>
									)}
							</li>
						))}
					</ul>
				)}
			</section>
		</div>
	);
}
