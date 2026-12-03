"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { formalPlaceName } from "../../lib/i18n/data-labels";
import { useI18n } from "../../lib/i18n/provider";
import type { SectorId } from "./model";
import {
	StudyIndicatorTags,
	SurveyDisclosuresBox,
	SurveyQualityPanel,
} from "./SurveyQualityPanel";
import type { PublishedSurveyStudy } from "./survey-evidence-repository";
import {
	CANONICAL_NEEDS_WANTS_CODES,
	type CustomerType,
	formatSegmentSummary,
	getStudyDisclosures,
	NEEDS_WANTS_INDICATOR_SPECS,
	resolveNeedsWantsIndicator,
	type SegmentProfile,
} from "./survey-framework";
import {
	parseSurveyAggregateImport,
	surveyImportMaxBytes,
} from "./survey-import";
import { surveySampleIssue } from "./survey-policy";
import type { SurveyQualityReport } from "./survey-quality";

type ProvinceOption = { id: string; code: string; displayName: string };
type OperatorRole = "reviewer" | "steward";

export function SurveyAdminDashboard({
	provinces,
}: {
	provinces: ProvinceOption[];
}) {
	const { t, locale, formatNumber } = useI18n();
	const requestEpochRef = useRef(0);
	const [token, setToken] = useState("");
	const [sessionActor, setSessionActor] = useState<string | null>(null);
	const [studies, setStudies] = useState<PublishedSurveyStudy[]>([]);
	const [statusMsg, setStatusMsg] = useState("");
	const [busy, setBusy] = useState(false);
	const [role, setRole] = useState<OperatorRole | null>(null);
	const [report, setReport] = useState<SurveyQualityReport | null>(null);
	const [reference, setReference] = useState("");

	const [code, setCode] = useState("DEMO-RETAIL-2025");
	const [sector, setSector] = useState<SectorId>("retail");
	const [titleVi, setTitleVi] = useState(
		"Khảo sát mẫu nhu cầu tiêu dùng bán lẻ đa kênh 2025",
	);
	const [titleEn, setTitleEn] = useState(
		"Demo Omnichannel Retail Consumer Needs Study 2025",
	);
	const [segment, setSegment] = useState(
		"Hộ gia đình đô thị / Urban households",
	);
	const [useStructuredSegment, setUseStructuredSegment] = useState(false);
	const [customerType, setCustomerType] = useState<CustomerType>("b2c");
	const [segGeo, setSegGeo] = useState("");
	const [segDemoOrg, setSegDemoOrg] = useState("");
	const [segBehavior, setSegBehavior] = useState("");
	const [segNeedsWants, setSegNeedsWants] = useState("");
	const [recallPeriod, setRecallPeriod] = useState("");
	const [buyerRole, setBuyerRole] = useState("");
	const [method, setMethod] = useState("CATI phân tầng / Stratified CATI");
	const [sampleSize, setSampleSize] = useState("1200");
	const [periodStart, setPeriodStart] = useState("2025-01-01");
	const [periodEnd, setPeriodEnd] = useState("2025-06-30");
	const [periodLabel, setPeriodLabel] = useState("H1 2025");
	const [sourceName, setSourceName] = useState(
		"Viện Nghiên cứu Thị trường (DEMO)",
	);
	const [sourceUrl, setSourceUrl] = useState("");
	const [isDemo, setIsDemo] = useState(true);
	const [questionCode, setQuestionCode] = useState("UNMET_NEEDS_RATE");
	const [promptVi, setPromptVi] = useState(
		"Tỷ lệ khách hàng có nhu cầu chưa được đáp ứng (%)",
	);
	const [promptEn, setPromptEn] = useState(
		"Share of customers with unmet needs (%)",
	);
	const [aggregateText, setAggregateText] = useState("");
	const [fileError, setFileError] = useState("");
	const [selectedGeoIds, setSelectedGeoIds] = useState<string[]>(() =>
		provinces.slice(0, 2).map((p) => p.id),
	);
	const structuredProfile: SegmentProfile | undefined = useStructuredSegment
		? {
				customerType,
				geography: segGeo.trim(),
				demographicsOrOrg: segDemoOrg.trim(),
				behavior: segBehavior.trim(),
				needsWants: segNeedsWants.trim(),
				...(recallPeriod.trim() ? { recallPeriod: recallPeriod.trim() } : {}),
				...(buyerRole.trim() ? { buyerRole: buyerRole.trim() } : {}),
			}
		: undefined;
	const structuredValid =
		!structuredProfile ||
		(structuredProfile.geography.length >= 2 &&
			structuredProfile.demographicsOrOrg.length >= 2 &&
			structuredProfile.behavior.length >= 2 &&
			structuredProfile.needsWants.length >= 2);
	const b2bMismatch =
		resolveNeedsWantsIndicator(questionCode)?.code ===
			"B2B_SUPPLIER_CRITERIA" && structuredProfile?.customerType === "b2c";
	const draftDisclosures = getStudyDisclosures(
		[questionCode],
		structuredProfile,
	);
	const n = Number(sampleSize);
	const sampleValid = Number.isInteger(n) && n >= 1 && n <= 1_000_000;
	const perProvinceN = Math.floor(n / Math.max(selectedGeoIds.length, 1));
	let imported: ReturnType<typeof parseSurveyAggregateImport> = [];
	let importError: string | null = null;
	if (!isDemo && aggregateText.trim()) {
		try {
			imported = parseSurveyAggregateImport(aggregateText, provinces);
			if (sampleValid)
				importError = surveySampleIssue(imported, n, questionCode.trim());
		} catch (error) {
			importError =
				error instanceof Error ? error.message : t("surveys.importFailed");
		}
	}
	const canSave =
		!busy &&
		role !== "reviewer" &&
		Boolean(token.trim() || sessionActor) &&
		sampleValid &&
		structuredValid &&
		!b2bMismatch &&
		(isDemo
			? selectedGeoIds.length > 0 && perProvinceN >= 1
			: Boolean(sourceUrl.trim()) &&
				imported.length > 0 &&
				!importError &&
				!fileError);

	const authHeaders = useCallback(() => {
		const headers: Record<string, string> = {
			"content-type": "application/json",
		};
		if (token.trim()) headers.authorization = `Bearer ${token.trim()}`;
		return headers;
	}, [token]);

	const loadStudies = useCallback(async () => {
		const epoch = requestEpochRef.current;
		setBusy(true);
		try {
			const response = await fetch("/api/internal/surveys", {
				headers: authHeaders(),
			});
			const body = await response.json();
			if (epoch !== requestEpochRef.current) return;
			if (!response.ok) {
				setStatusMsg(body.error ?? t("surveys.loadFailed"));
				return;
			}
			setStudies(body.data ?? []);
			setRole(body.meta?.role ?? null);
			setStatusMsg(
				t("surveys.loadedCount", { count: (body.data ?? []).length }),
			);
		} catch {
			if (epoch === requestEpochRef.current) {
				setStatusMsg(t("surveys.loadFailed"));
			}
		} finally {
			if (epoch === requestEpochRef.current) setBusy(false);
		}
	}, [authHeaders, t]);

	useEffect(() => {
		const epoch = requestEpochRef.current;
		void fetch("/api/internal/session")
			.then((res) => res.json())
			.then((body) => {
				if (epoch === requestEpochRef.current && body.authenticated) {
					setSessionActor(body.actor);
					setRole(body.role);
				}
			})
			.catch(() => {});
	}, []);

	async function signInSession() {
		if (!token.trim()) return;
		const epoch = requestEpochRef.current;
		setBusy(true);
		try {
			const res = await fetch("/api/internal/session", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ token: token.trim() }),
			});
			const body = await res.json();
			if (epoch !== requestEpochRef.current) return;
			if (res.ok && body.authenticated) {
				setSessionActor(body.actor);
				setRole(body.role);
				setToken("");
				setStatusMsg(t("admin.sessionSignedIn"));
			} else {
				setStatusMsg(t("admin.sessionFailed"));
			}
		} finally {
			if (epoch === requestEpochRef.current) setBusy(false);
		}
	}

	async function createStudy() {
		if (!canSave) return;
		const epoch = requestEpochRef.current;
		setBusy(true);
		try {
			const response = await fetch("/api/internal/surveys", {
				method: "POST",
				headers: authHeaders(),
				body: JSON.stringify({
					code: code.trim(),
					sector,
					titleVi: titleVi.trim(),
					titleEn: titleEn.trim(),
					segment: segment.trim(),
					...(structuredProfile ? { segmentProfile: structuredProfile } : {}),
					method: method.trim(),
					sampleSize: n,
					periodStart,
					periodEnd,
					periodLabel: periodLabel.trim(),
					sourceName: sourceName.trim(),
					sourceUrl: sourceUrl.trim() || undefined,
					isDemo,
					questionCode: questionCode.trim(),
					promptVi: promptVi.trim(),
					promptEn: promptEn.trim(),
					aggregates: isDemo
						? selectedGeoIds.map((geoId, idx) => ({
								geoId,
								sampleSize: perProvinceN,
								optionLabel: "Demo response",
								valuePercent: Math.min(62 + idx * 6, 95),
							}))
						: imported,
				}),
			});
			const body = await response.json();
			if (epoch !== requestEpochRef.current) return;
			if (!response.ok) {
				setStatusMsg(body.error ?? t("surveys.saveFailed"));
				return;
			}
			await loadStudies();
			if (epoch === requestEpochRef.current) setStatusMsg(t("surveys.saved"));
		} catch {
			if (epoch === requestEpochRef.current) {
				setStatusMsg(t("surveys.saveFailed"));
			}
		} finally {
			if (epoch === requestEpochRef.current) setBusy(false);
		}
	}

	async function openQuality(studyId: string) {
		const epoch = requestEpochRef.current;
		setBusy(true);
		setReport(null);
		setReference("");
		try {
			const response = await fetch(
				`/api/internal/surveys?studyId=${encodeURIComponent(studyId)}`,
				{
					headers: authHeaders(),
				},
			);
			if (epoch !== requestEpochRef.current) return;
			if (!response.ok) throw new Error();
			const payload = await response.json();
			if (epoch !== requestEpochRef.current) return;
			setReport(payload.data);
			setStatusMsg("");
		} catch {
			if (epoch === requestEpochRef.current) {
				setStatusMsg(t("surveys.quality.loadFailed"));
			}
		} finally {
			if (epoch === requestEpochRef.current) setBusy(false);
		}
	}

	async function changeStatus(
		studyId: string,
		publicationStatus: "draft" | "published" | "retired",
		expectedRevision?: string,
		verificationReference?: string,
	) {
		const epoch = requestEpochRef.current;
		const shouldRefreshQuality = report?.studyId === studyId;
		setBusy(true);
		try {
			const response = await fetch("/api/internal/surveys", {
				method: "PATCH",
				headers: authHeaders(),
				body: JSON.stringify({
					studyId,
					publicationStatus,
					expectedRevision,
					verificationReference,
				}),
			});
			if (epoch !== requestEpochRef.current) return;
			if (!response.ok) {
				setStatusMsg((await response.json()).error ?? t("surveys.saveFailed"));
				return;
			}
			await loadStudies();
			if (shouldRefreshQuality && epoch === requestEpochRef.current) {
				await openQuality(studyId);
			}
		} catch {
			if (epoch === requestEpochRef.current) {
				setStatusMsg(t("surveys.saveFailed"));
			}
		} finally {
			if (epoch === requestEpochRef.current) setBusy(false);
		}
	}

	return (
		<div className="decision-flow">
			<section aria-labelledby="survey-auth-title">
				<h2 id="survey-auth-title">{t("surveys.authTitle")}</h2>
				<div className="layer-filter-row">
					<label>
						{t("admin.token")}
						<input
							type="password"
							value={token}
							onChange={(event) => {
								requestEpochRef.current += 1;
								setBusy(false);
								setToken(event.target.value);
								setRole(null);
								setReport(null);
								setStudies([]);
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
							role: role ?? "—",
						})}
					</p>
				)}
				{statusMsg && <p role="status">{statusMsg}</p>}
			</section>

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
							<option value="manufacturing">{t("retail.manufacturing")}</option>
							<option value="logistics">{t("retail.logistics")}</option>
							<option value="enterprise">{t("retail.enterprise")}</option>
							<option value="data_center">{t("retail.dataCenter")}</option>
							<option value="semiconductor">{t("retail.semiconductor")}</option>
							<option value="agritech_coldchain">
								{t("retail.agritechColdchain")}
							</option>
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

				<div className="form-stack">
					<div>
						<p className="muted">{t("surveys.indicatorPresetLabel")}</p>
						<div className="inquiry-report-actions">
							{CANONICAL_NEEDS_WANTS_CODES.map((presetCode) => {
								const spec = NEEDS_WANTS_INDICATOR_SPECS[presetCode];
								return (
									<button
										key={presetCode}
										type="button"
										className="text-button"
										onClick={() => {
											setQuestionCode(spec.code);
											setPromptVi(spec.defaultPrompt.vi);
											setPromptEn(spec.defaultPrompt.en);
											if (spec.allowedCustomerTypes === "b2b") {
												setCustomerType("b2b");
											}
										}}
									>
										{t(spec.labelKey)} ({spec.code})
									</button>
								);
							})}
						</div>
					</div>
					<SurveyDisclosuresBox disclosures={draftDisclosures} />
					<label>
						<input
							type="checkbox"
							checked={useStructuredSegment}
							onChange={(event) =>
								setUseStructuredSegment(event.target.checked)
							}
						/>{" "}
						{t("surveys.segmentFramework.toggle")}
					</label>
					{useStructuredSegment && (
						<fieldset className="form-stack">
							<legend>{t("surveys.segmentFramework.title")}</legend>
							<div className="decision-filters">
								<label>
									{t("surveys.segmentFramework.customerType")}
									<select
										value={customerType}
										onChange={(event) =>
											setCustomerType(event.target.value as CustomerType)
										}
									>
										<option value="b2c">
											{t("surveys.segmentFramework.b2c")}
										</option>
										<option value="b2b">
											{t("surveys.segmentFramework.b2b")}
										</option>
									</select>
								</label>
								<label>
									{t("surveys.segmentFramework.geography")}
									<input
										value={segGeo}
										maxLength={240}
										placeholder={t(
											customerType === "b2b"
												? "surveys.segmentFramework.geographyB2bHint"
												: "surveys.segmentFramework.geographyB2cHint",
										)}
										onChange={(event) => setSegGeo(event.target.value)}
									/>
								</label>
								<label>
									{t(
										customerType === "b2b"
											? "surveys.segmentFramework.orgB2b"
											: "surveys.segmentFramework.demographicsB2c",
									)}
									<input
										value={segDemoOrg}
										maxLength={240}
										onChange={(event) => setSegDemoOrg(event.target.value)}
									/>
								</label>
								<label>
									{t("surveys.segmentFramework.behavior")}
									<input
										value={segBehavior}
										maxLength={240}
										onChange={(event) => setSegBehavior(event.target.value)}
									/>
								</label>
								<label>
									{t("surveys.segmentFramework.needsWants")}
									<input
										value={segNeedsWants}
										maxLength={240}
										onChange={(event) => setSegNeedsWants(event.target.value)}
									/>
								</label>
								<label>
									{t("surveys.segmentFramework.recallPeriod")}
									<input
										value={recallPeriod}
										maxLength={120}
										onChange={(event) => setRecallPeriod(event.target.value)}
									/>
								</label>
								<label>
									{t("surveys.segmentFramework.buyerRole")}
									<input
										value={buyerRole}
										maxLength={160}
										onChange={(event) => setBuyerRole(event.target.value)}
									/>
								</label>
							</div>
							{b2bMismatch && (
								<p className="field-error" role="alert">
									{t("surveys.quality.issue.b2bMetricOnB2cSegment")}
								</p>
							)}
							{structuredValid && structuredProfile && (
								<div>
									<button
										type="button"
										className="text-button"
										onClick={() =>
											setSegment(formatSegmentSummary(structuredProfile))
										}
									>
										{t("surveys.segmentFramework.applySummary")}
									</button>
								</div>
							)}
						</fieldset>
					)}
				</div>

				{isDemo ? (
					<fieldset className="province-choices">
						<legend>{t("surveys.coveredProvinces")}</legend>
						{provinces.map((prov) => (
							<label key={prov.id}>
								<input
									type="checkbox"
									checked={selectedGeoIds.includes(prov.id)}
									onChange={() =>
										setSelectedGeoIds((curr) =>
											curr.includes(prov.id)
												? curr.filter((id) => id !== prov.id)
												: [...curr, prov.id],
										)
									}
								/>{" "}
								{formalPlaceName(locale, prov)}
							</label>
						))}
					</fieldset>
				) : (
					<div className="form-stack">
						<p className="muted">{t("surveys.importHelp")}</p>
						<label>
							{t("surveys.csvFile")}
							<input
								type="file"
								accept=".csv,.tsv,text/csv,text/tab-separated-values"
								onChange={async (event) => {
									const file = event.target.files?.[0];
									event.target.value = "";
									if (!file) return;
									setFileError("");
									setAggregateText("");
									try {
										if (file.size > surveyImportMaxBytes) throw new Error();
										setAggregateText(await file.text());
									} catch {
										setFileError(t("surveys.importFailed"));
									}
								}}
							/>
						</label>
						<label>
							{t("surveys.importPaste")}
							<textarea
								rows={5}
								maxLength={surveyImportMaxBytes}
								value={aggregateText}
								placeholder="provinceCode,sampleSize,optionLabel,valuePercent"
								onChange={(event) => {
									setFileError("");
									setAggregateText(event.target.value);
								}}
							/>
						</label>
						{(importError || fileError) && (
							<p className="field-error" role="alert">
								{importError ?? fileError}
							</p>
						)}
						{imported.length > 0 && (
							<div className="data-table-wrap">
								<table className="data-table">
									<caption>{t("surveys.importPreview")}</caption>
									<thead>
										<tr>
											<th scope="col">{t("surveys.quality.province")}</th>
											<th scope="col">{t("retail.evidenceSample")}</th>
											<th scope="col">{t("surveys.quality.question")}</th>
											<th scope="col">{t("surveys.quality.value")}</th>
										</tr>
									</thead>
									<tbody>
										{imported.map((row, index) => {
											const province = provinces.find(
												({ id }) =>
													id.toLowerCase() === row.geoId.toLowerCase(),
											);
											return (
												<tr key={`${row.geoId}-${index}`}>
													<th scope="row">
														{province
															? formalPlaceName(locale, province)
															: row.geoId}
													</th>
													<td>{formatNumber(row.sampleSize)}</td>
													<td>{row.optionLabel}</td>
													<td>{formatNumber(row.valuePercent)}%</td>
												</tr>
											);
										})}
									</tbody>
								</table>
							</div>
						)}
					</div>
				)}

				<div className="inquiry-report-actions">
					<button
						type="button"
						disabled={!canSave}
						onClick={() => void createStudy()}
					>
						{t("surveys.publishNew")}
					</button>
				</div>
			</section>

			<section aria-labelledby="survey-list-title">
				<h2 id="survey-list-title">{t("surveys.listTitle")}</h2>
				{studies.length === 0 ? (
					<p className="muted">{t("surveys.empty")}</p>
				) : (
					<ul className="legal-checklist">
						{studies.map((study) => {
							const studyDisclosures = getStudyDisclosures(
								study.questions.map((q) => q.questionCode),
								study.segmentProfile,
							);
							return (
								<li key={study.studyId} className="legal-checklist-item">
									<div className="legal-item-header">
										<span className="legal-item-title">
											{locale === "vi" ? study.title.vi : study.title.en} (
											{study.code})
										</span>
										<span
											className="legal-review-badge"
											data-status={
												study.verifiedAt &&
												study.publicationStatus === "published"
													? "verified_by_counsel"
													: "needs_specialist_review"
											}
										>
											{study.publicationStatus ?? "published"}
											{study.isDemo ? " · DEMO" : ""}
											{study.segmentProfile
												? ` · ${study.segmentProfile.customerType.toUpperCase()}`
												: ""}
											{study.verifiedAt &&
											study.publicationStatus === "published"
												? ` · ${t("decision.evidenceStatus.verified")}`
												: ""}
										</span>
									</div>
									<StudyIndicatorTags
										questionCodes={study.questions.map((q) => q.questionCode)}
									/>
									<p className="legal-item-note">
										{study.sector} · {study.segment} · n={study.sampleSize} ·{" "}
										{study.periodLabel} ({study.periodStart} → {study.periodEnd}
										) · {study.sourceName}
									</p>
									<SurveyDisclosuresBox disclosures={studyDisclosures} />
									<div className="inquiry-report-actions">
										<button
											type="button"
											className="text-button"
											disabled={busy}
											onClick={() =>
												report?.studyId === study.studyId
													? setReport(null)
													: void openQuality(study.studyId)
											}
										>
											{t(
												report?.studyId === study.studyId
													? "surveys.quality.close"
													: "surveys.quality.open",
											)}
										</button>
										{role === "steward" &&
											study.publicationStatus === "retired" && (
												<button
													type="button"
													className="text-button"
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
													onClick={() =>
														void changeStatus(study.studyId, "retired")
													}
												>
													{t("surveys.actionRetire")}
												</button>
											)}
									</div>
									{report?.studyId === study.studyId && (
										<>
											<SurveyQualityPanel
												report={report}
												busy={busy}
												onPublish={
													role === "steward" &&
													report.publicationStatus === "draft"
														? () =>
																void changeStatus(
																	study.studyId,
																	"published",
																	report.revision,
																)
														: undefined
												}
											/>
											{role === "reviewer" &&
												report.publicationStatus === "published" &&
												!report.verifiedAt &&
												report.reviewIssues.length === 0 && (
													<div className="form-stack">
														<label>
															{t("surveys.reviewReference")}
															<input
																maxLength={240}
																value={reference}
																onChange={(event) =>
																	setReference(event.target.value)
																}
															/>
														</label>
														<div className="inquiry-report-actions">
															<button
																type="button"
																disabled={busy || reference.trim().length < 3}
																onClick={() =>
																	void changeStatus(
																		study.studyId,
																		"published",
																		report.revision,
																		reference.trim(),
																	)
																}
															>
																{t("surveys.verify")}
															</button>
														</div>
													</div>
												)}
										</>
									)}
								</li>
							);
						})}
					</ul>
				)}
			</section>
		</div>
	);
}
