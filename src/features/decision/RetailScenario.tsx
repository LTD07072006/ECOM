"use client";

import { SaveToProject } from "../projects/SaveToProject";

import { useEffect, useState } from "react";
import type { MessageKey } from "../../lib/i18n";
import { formalPlaceName, unitLabel } from "../../lib/i18n/data-labels";
import { useI18n } from "../../lib/i18n/provider";
import { markClientJourneyStage } from "../../lib/journey-client";
import { normalizeSearch, searchTerms } from "../geography/domain";
import type { Profile } from "../geography/types";
import { InquiryForm } from "../inquiries/InquiryForm";
import { resolveIpaContactsForInquiry } from "../inquiries/ipa-directory";
import type { ScenarioSnapshot } from "../inquiries/validation";
import {
	type InfrastructureKind,
	infrastructureKindOrder,
} from "../map/layers";
import {
	canonicalInfrastructurePois,
	computeProximityForProvinces,
} from "../map/proximity";
import { readShortlist } from "../shortlist/store";
import { CapexOpexSimulator } from "./CapexOpexSimulator";
import { parseDecisionScenarioSnapshot } from "./decision-snapshot";
import { buildDecisionSnapshotDraft } from "./decision-snapshot-export";
import { buildExecutiveBriefMarkdown } from "./executive-brief";
import { InvestmentIncentivesPanel } from "./InvestmentIncentivesPanel";
import { InvestmentOpportunitiesPanel } from "./InvestmentOpportunitiesPanel";
import {
	canonicalInvestmentIncentives,
	type InvestmentIncentiveItem,
} from "./investment-incentives";
import {
	canonicalInvestmentOpportunities,
	type InvestmentOpportunityItem,
} from "./investment-opportunities";
import { LegalReadinessChecklist } from "./LegalReadinessChecklist";
import {
	defaultLegalChecklistBySector,
	type LegalChecklistBySector,
} from "./legal-readiness";
import {
	calculateContextualRanking,
	calculateMarketEntryScore,
	calculateSectorMacroScore,
	calculateSensitivityGrid,
	type SectorId,
	sectorScenarios,
	twoWayShare,
	validateDecisionEvidenceAlignment,
} from "./model";
import { ScenarioComparison } from "./ScenarioComparison";
import { ScenarioEvidencePanel } from "./ScenarioEvidencePanel";
import { ScenarioSensitivityPanel } from "./ScenarioSensitivityPanel";
import { SiteScreeningWizard } from "./SiteScreeningWizard";
import {
	type EvidenceDraft,
	emptyEvidenceDraft,
	scenarioSurveyEvidence,
} from "./scenario-evidence";
import {
	buildDecisionScenarioExport,
	decisionScenarioToCsv,
} from "./scenario-export";
import { parseScenarioParams, type ScenarioParams } from "./scenario-url";
import type { PublishedSurveyStudy } from "./survey-evidence-repository";

const SCENARIO_STORAGE_KEY = "ecom:decision-scenario:v1";

function downloadScenarioFile(content: string, filename: string, mime: string) {
	const blob = new Blob([content], { type: mime });
	const url = URL.createObjectURL(blob);
	const link = document.createElement("a");
	link.href = url;
	link.download = filename;
	document.body.appendChild(link);
	link.click();
	link.remove();
	URL.revokeObjectURL(url);
}

export function RetailScenario({
	provinces,
	legalChecklistBySector = defaultLegalChecklistBySector,
	surveyStudies = [],
	investmentIncentives = canonicalInvestmentIncentives,
	investmentOpportunities = canonicalInvestmentOpportunities,
}: {
	provinces: Profile[];
	legalChecklistBySector?: LegalChecklistBySector;
	surveyStudies?: PublishedSurveyStudy[];
	investmentIncentives?: readonly InvestmentIncentiveItem[];
	investmentOpportunities?: readonly InvestmentOpportunityItem[];
}) {
	const { t, locale, formatNumber } = useI18n();
	const [sector, setSector] = useState<"" | SectorId>("");
	const [targetSegment, setTargetSegment] = useState("");
	const [hypotheses, setHypotheses] = useState("");
	const [minimums, setMinimums] = useState<string[]>(["", ""]);
	const [proximityKind, setProximityKind] = useState<"" | InfrastructureKind>(
		"",
	);
	const [proximityKm, setProximityKm] = useState("100");
	const [selected, setSelected] = useState<string[]>([]);
	const [provinceFilter, setProvinceFilter] = useState("");
	const [shortlistIds, setShortlistIds] = useState<string[]>([]);
	const [confirmReset, setConfirmReset] = useState(false);
	const [weights, setWeights] = useState<string[]>(["60", "40"]);
	const [showResult, setShowResult] = useState(false);
	const [showWhatIf, setShowWhatIf] = useState(false);
	const [setChangedNotice, setSetChangedNotice] = useState(false);
	const [benchmarkId, setBenchmarkId] = useState("");
	const [evidenceDraft, setEvidenceDraft] =
		useState<EvidenceDraft>(emptyEvidenceDraft);
	const [scenarioExportStatus, setScenarioExportStatus] = useState("");
	const [hydrated, setHydrated] = useState(false);
	const [shared, setShared] = useState<ScenarioParams>({});
	const [attachment, setAttachment] = useState<ScenarioSnapshot>();
	const [storedScenario, setStoredScenario] =
		useState<ReturnType<typeof parseDecisionScenarioSnapshot>>();
	const [snapshotSaving, setSnapshotSaving] = useState(false);
	const [activeSnapshot, setActiveSnapshot] =
		useState<ReturnType<typeof parseDecisionScenarioSnapshot>>();

	useEffect(() => {
		const validIds = new Set(provinces.map((profile) => profile.id));
		try {
			const storedShortlist = readShortlist(
				window.localStorage.getItem("investor-shortlist"),
			).filter((id) => validIds.has(id));
			setShortlistIds(storedShortlist);
		} catch {
			setShortlistIds([]);
		}
		try {
			const savedRaw = window.localStorage.getItem(SCENARIO_STORAGE_KEY);
			if (savedRaw) {
				const saved = JSON.parse(savedRaw) as {
					sector?: "" | SectorId;
					targetSegment?: string;
					hypotheses?: string;
					minimums?: string[];
					selected?: string[];
					weights?: string[];
					evidenceDraft?: Partial<EvidenceDraft>;
				};
				if (saved.sector && saved.sector in sectorScenarios) {
					const preset = sectorScenarios[saved.sector];
					setSector(saved.sector);
					setMinimums(
						Array.isArray(saved.minimums) &&
							saved.minimums.length === preset.criteria.length
							? saved.minimums
							: preset.criteria.map(() => ""),
					);
					setWeights(
						Array.isArray(saved.weights) &&
							saved.weights.length === preset.criteria.length
							? saved.weights
							: [...preset.defaultWeights],
					);
				}
				if (typeof saved.targetSegment === "string")
					setTargetSegment(saved.targetSegment);
				if (typeof saved.hypotheses === "string")
					setHypotheses(saved.hypotheses);
				if (Array.isArray(saved.selected)) {
					setSelected(
						saved.selected.filter((id) => validIds.has(id)).slice(0, 3),
					);
				}
				if (saved.evidenceDraft && typeof saved.evidenceDraft === "object") {
					setEvidenceDraft({ ...emptyEvidenceDraft, ...saved.evidenceDraft });
				}
			}
		} catch {
			// Ignore malformed browser storage
		}
		const params = new URLSearchParams(window.location.search);
		const scenario = parseScenarioParams(params);
		setShared(scenario);
		if (scenario.snapshotId) {
			fetch(
				`/api/decision/snapshots?snapshotId=${encodeURIComponent(scenario.snapshotId)}`,
			)
				.then((response) => (response.ok ? response.json() : null))
				.then((body: { snapshot?: unknown } | null) => {
					if (body?.snapshot) {
						const parsed = parseDecisionScenarioSnapshot(
							JSON.stringify(body.snapshot),
						);
						if (parsed) setStoredScenario(parsed);
					}
				})
				.catch(() => undefined);
		}
		if (scenario.sector) {
			const preset = sectorScenarios[scenario.sector];
			setSector(scenario.sector);
			setMinimums(preset.criteria.map(() => ""));
			setWeights([...preset.defaultWeights]);
		}
		if (scenario.geos) {
			const ids = [
				...new Set(
					scenario.geos.flatMap((geo) => {
						const province = provinces.find(
							(p) => p.id === geo || p.code === geo,
						);
						return province ? [province.id] : [];
					}),
				),
			];
			if (ids.length >= 2) setSelected(ids);
		}
		const fromQuery = (params.get("provinces") ?? "")
			.split(",")
			.map((id) => id.trim())
			.filter((id) => validIds.has(id))
			.slice(0, 3);
		if (!scenario.geos && fromQuery.length > 0) {
			setSelected(fromQuery);
		}
		setHydrated(true);
	}, [provinces]);

	useEffect(() => {
		if (!storedScenario) return;
		setActiveSnapshot(storedScenario);
		setSector(storedScenario.sector);
		setTargetSegment(String(storedScenario.filters.targetSegment ?? ""));
		setWeights(
			sectorScenarios[storedScenario.sector].criteria.map((criterion) =>
				String(storedScenario.weights[criterion.code] ?? ""),
			),
		);
		setShowResult(true);
	}, [storedScenario]);

	useEffect(() => {
		if (!hydrated) return;
		try {
			window.localStorage.setItem(
				SCENARIO_STORAGE_KEY,
				JSON.stringify({
					sector: sector || undefined,
					targetSegment,
					hypotheses,
					minimums,
					selected,
					weights,
					evidenceDraft,
				}),
			);
		} catch {
			// Storage may be unavailable in private browsing
		}
	}, [
		hydrated,
		sector,
		targetSegment,
		hypotheses,
		minimums,
		selected,
		weights,
		evidenceDraft,
	]);

	const activeScenario = sector ? sectorScenarios[sector] : null;
	const activeCriteria = activeScenario?.criteria ?? [];

	function handleSectorChange(value: "" | SectorId) {
		setSector(value);
		setSelected([]);
		setBenchmarkId("");
		setShowResult(false);
		setShowWhatIf(false);
		setSetChangedNotice(false);
		setScenarioExportStatus("");
		setConfirmReset(false);
		if (value) {
			const next = sectorScenarios[value];
			setMinimums(next.criteria.map(() => ""));
			setWeights([...next.defaultWeights]);
		} else {
			setMinimums([]);
			setWeights([]);
		}
	}

	function resetScenario() {
		setSector("");
		setTargetSegment("");
		setHypotheses("");
		setMinimums(["", ""]);
		setSelected([]);
		setProvinceFilter("");
		setWeights(["60", "40"]);
		setShowResult(false);
		setShowWhatIf(false);
		setSetChangedNotice(false);
		setBenchmarkId("");
		setEvidenceDraft(emptyEvidenceDraft);
		setScenarioExportStatus("");
		setConfirmReset(false);
		try {
			window.localStorage.removeItem(SCENARIO_STORAGE_KEY);
		} catch {
			// Ignore storage errors
		}
	}

	const thresholds = activeCriteria.map((_, index) => {
		const raw = minimums[index] ?? "";
		return raw.trim() === "" ? null : Number(raw);
	});
	const proximityMaxKm =
		proximityKind && proximityKm.trim() !== "" ? Number(proximityKm) : null;
	const invalid =
		thresholds.some(
			(value) => value !== null && (!Number.isFinite(value) || value < 0),
		) ||
		(proximityMaxKm !== null &&
			(!Number.isFinite(proximityMaxKm) ||
				proximityMaxKm < 1 ||
				proximityMaxKm > 1500));
	const proximityEval =
		proximityKind &&
		proximityMaxKm !== null &&
		Number.isFinite(proximityMaxKm) &&
		proximityMaxKm >= 1
			? computeProximityForProvinces(
					provinces,
					canonicalInfrastructurePois,
					proximityKind,
					proximityMaxKm,
				)
			: null;
	const proximityAllowedSet = proximityEval
		? new Set(proximityEval.matchedProvinceIds)
		: null;
	const candidates = provinces.filter(
		(profile) =>
			(!proximityAllowedSet || proximityAllowedSet.has(profile.id)) &&
			activeCriteria.every((criterion, index) => {
				const threshold = thresholds[index];
				if (threshold === null) return true;
				const item = profile.observations.find(
					(row) => row.indicator === criterion.code,
				);
				return (
					item &&
					item.quality !== "unavailable" &&
					item.value !== null &&
					item.value >= threshold
				);
			}),
	);
	const filterTerms = provinceFilter.trim() ? searchTerms(provinceFilter) : [];
	const visibleCandidates =
		filterTerms.length > 0
			? candidates.filter((profile) => {
					const haystack = normalizeSearch(
						`${profile.displayName} ${profile.name} ${profile.code}`,
					);
					const compactHaystack = haystack.replace(/\s+/g, "");
					return filterTerms.some(
						(term) =>
							haystack.includes(term) ||
							compactHaystack.includes(term.replace(/\s+/g, "")),
					);
				})
			: candidates;

	const chosen = candidates.filter((profile) => selected.includes(profile.id));
	const scenarioSnapshot =
		attachment?.sector === sector &&
		attachment.provinceCodes.length === chosen.length &&
		chosen.every((item) => attachment.provinceCodes.includes(item.code))
			? attachment
			: undefined;
	const excluded = provinces.filter((profile) => !candidates.includes(profile));
	const numericWeights = weights.map((weight) =>
		weight.trim() === "" ? Number.NaN : Number(weight),
	);
	const chosenIds = chosen.map((profile) => profile.id);
	const { evidence, draftEvidence, matchingStudies, demandAssessment } =
		scenarioSurveyEvidence(
			surveyStudies,
			evidenceDraft,
			chosenIds,
			sector || undefined,
			targetSegment,
		);
	const demandReference = demandAssessment.reference;
	const result = calculateSectorMacroScore(
		activeCriteria,
		chosen,
		numericWeights,
	);
	const macroPeriods = chosen.flatMap((profile) =>
		profile.observations
			.filter((observation) =>
				activeCriteria.some(
					(criterion) => criterion.code === observation.indicator,
				),
			)
			.map((observation) => observation.period),
	);
	const approvedMacroPeriod = macroPeriods[0];
	const macroAlignment = validateDecisionEvidenceAlignment({
		selectedGeoIds: chosenIds,
		demand:
			demandAssessment.status === "ready" &&
			demandAssessment.reference.status === "ready"
				? {
						status: "ready",
						studyId: demandAssessment.reference.studyId,
						questionId: demandAssessment.reference.questionId,
						segment: demandAssessment.reference.segment,
						method: demandAssessment.reference.method,
						periodStart: demandAssessment.reference.periodStart,
						periodEnd: demandAssessment.reference.periodEnd,
						coveredGeoIds: demandAssessment.reference.referenceGeoIds,
					}
				: {
						status: "insufficient_evidence",
						studyId: "",
						questionId: "",
						segment: targetSegment,
						method: "",
						periodStart: "",
						periodEnd: "",
						coveredGeoIds: [],
					},
		macro: {
			period: approvedMacroPeriod ?? "",
			approvedPeriod:
				demandAssessment.status === "ready" &&
				demandAssessment.reference.status === "ready"
					? demandAssessment.reference.periodStart.slice(0, 4)
					: undefined,
			allScoreEligible: result.ok,
		},
	});
	const calculatedMarketEntryResult = calculateMarketEntryScore(
		result,
		demandAssessment,
		{
			macroWeight: 70,
			demandWeight: 30,
			allowMacroScreening: true,
		},
	);
	const marketEntryResult =
		macroAlignment.status === "ready"
			? calculatedMarketEntryResult
			: {
					status: "insufficient_evidence" as const,
					results: [],
					refusalReasons: macroAlignment.reasons,
				};
	const officialResult =
		marketEntryResult.status === "official"
			? { ok: true as const, results: marketEntryResult.results }
			: {
					ok: false as const,
					reasons: [
						...(result.ok ? [] : result.reasons),
						...(demandAssessment.status === "insufficient_evidence"
							? [{ code: "retail.reasonEvidence" as const }]
							: []),
					],
				};
	const displayReasons = officialResult.ok ? [] : officialResult.reasons;
	const whatIfResult = showWhatIf
		? calculateContextualRanking(activeCriteria, chosen, numericWeights)
		: null;
	const exploratorySensitivity =
		marketEntryResult.status === "insufficient_evidence" &&
		whatIfResult?.ok === true;
	const sensitivityItems =
		exploratorySensitivity && whatIfResult.ok
			? whatIfResult.results.map((item) => ({ ...item, demandScore: null }))
			: marketEntryResult.results;
	const hasDemand = marketEntryResult.status === "official";
	const sensitivityCriteria = [
		...activeCriteria.map((criterion) => ({
			code: criterion.code,
			label: t(criterion.labelKey),
		})),
		...(hasDemand
			? [{ code: "unmet_needs_rate", label: t("decision.demandCriterion") }]
			: []),
	];
	const sensitivityResult = calculateSensitivityGrid(
		sensitivityItems.map((item) => ({
			id: item.id,
			name: item.name,
			parts: [
				...item.parts.map((part, index) => ({
					code: activeCriteria[index].code,
					score: part.normalized,
				})),
				...(item.demandScore !== null
					? [{ code: "unmet_needs_rate", score: item.demandScore }]
					: []),
			],
		})),
		sensitivityCriteria.map((criterion) => criterion.code),
		5,
		hasDemand
			? [...numericWeights.map((weight) => weight * 0.7), 30]
			: numericWeights,
	);
	function toggle(id: string) {
		if (showResult || showWhatIf) setSetChangedNotice(true);
		setSelected((current) =>
			current.includes(id)
				? current.filter((value) => value !== id)
				: current.length < 3
					? [...current, id]
					: current,
		);
		setShowResult(false);
		setShowWhatIf(false);
	}

	function loadFromShortlist() {
		const candidateIds = new Set(candidates.map((profile) => profile.id));
		const matching = shortlistIds
			.filter((id) => candidateIds.has(id))
			.slice(0, 3);
		if (matching.length > 0) {
			setSelected(matching);
			setShowResult(false);
			setShowWhatIf(false);
		}
	}

	function exportScenario(format: "json" | "csv") {
		if (!activeScenario || !sector) return;
		const payload = buildDecisionScenarioExport({
			sector,
			sectorLabel: t(activeScenario.labelKey),
			criteria: activeCriteria,
			weights: numericWeights,
			profiles: chosen,
			targetSegment,
			hypotheses,
			evidence,
			officialResult,
			whatIfResult,
			marketEntryResult,
			demandAssessment,
			sensitivityResult,
		});
		const stamp = payload.exportedAt.slice(0, 10);
		if (format === "json") {
			downloadScenarioFile(
				`${JSON.stringify(payload, null, 2)}\n`,
				`decision-scenario-${sector}-${stamp}.json`,
				"application/json;charset=utf-8",
			);
		} else {
			downloadScenarioFile(
				decisionScenarioToCsv(payload),
				`decision-scenario-${sector}-${stamp}.csv`,
				"text/csv;charset=utf-8",
			);
		}
		setScenarioExportStatus(
			t("decision.scenarioExported", { format: format.toUpperCase() }),
		);
	}

	function buildCurrentSnapshotDraft() {
		if (!sector) return null;
		const allGeographyVersions = chosen.map(
			(profile) => profile.geographyVersion,
		);
		const allDatasetVersions = chosen.flatMap((profile) =>
			profile.observations
				.filter((observation) =>
					activeCriteria.some(
						(criterion) => criterion.code === observation.indicator,
					),
				)
				.map((observation) => observation.datasetVersion),
		);
		const surveyRelease =
			demandAssessment.reference.status === "ready"
				? demandAssessment.reference.studyId
				: (evidence.source ?? "survey-unavailable");
		return buildDecisionSnapshotDraft({
			snapshotId: crypto.randomUUID(),
			createdAt: new Date(),
			sector,
			provinceCodes: chosen.map((profile) => profile.code),
			geographyVersions: allGeographyVersions,
			datasetVersions: allDatasetVersions,
			surveyRelease,
			targetSegment,
			weights: numericWeights,
			resultStatus: marketEntryResult.status,
			scores: marketEntryResult.results,
		});
	}

	async function ensureSnapshot() {
		if (activeSnapshot) return activeSnapshot;
		const draft = buildCurrentSnapshotDraft();
		if (!draft) return null;
		setSnapshotSaving(true);
		try {
			const response = await fetch("/api/decision/snapshots", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ snapshot: draft, createdBy: "browser" }),
			});
			if (!response.ok) return null;
			const body = (await response.json()) as { snapshot?: unknown };
			const snapshot = body.snapshot
				? parseDecisionScenarioSnapshot(JSON.stringify(body.snapshot))
				: null;
			if (snapshot) setActiveSnapshot(snapshot);
			return snapshot;
		} finally {
			setSnapshotSaving(false);
		}
	}

	async function exportExecutiveBrief() {
		if (!activeScenario || !sector || chosen.length === 0) return;
		const snapshot = await ensureSnapshot();
		if (!snapshot) {
			setScenarioExportStatus("The saved scenario could not be created.");
			return;
		}
		const md = buildExecutiveBriefMarkdown({
			locale,
			sector,
			sectorLabel: t(activeScenario.labelKey),
			targetSegment,
			hypotheses,
			criteria: activeCriteria,
			weights: numericWeights,
			profiles: chosen,
			evidence,
			officialResult,
			whatIfResult,
			incentives: investmentIncentives,
			opportunities: investmentOpportunities,
			legalChecklist: legalChecklistBySector[sector] ?? [],
			snapshot: {
				snapshotId: snapshot.snapshotId,
				formulaVersion: snapshot.formulaVersion,
				datasetRelease: snapshot.datasetRelease,
				geographyRelease: snapshot.geographyRelease,
				surveyRelease: snapshot.surveyRelease,
			},
		});
		const stamp = new Date().toISOString().slice(0, 10);
		downloadScenarioFile(
			md,
			`executive-location-brief-${sector}-${stamp}.md`,
			"text/markdown;charset=utf-8",
		);
		setScenarioExportStatus(t("brief.exported"));
		markClientJourneyStage("report");
	}

	async function printExecutiveBrief() {
		if (!activeScenario || !sector || chosen.length === 0) return;
		const snapshot = await ensureSnapshot();
		if (!snapshot) {
			setScenarioExportStatus("The saved scenario could not be created.");
			return;
		}
		await new Promise<void>((resolve) =>
			requestAnimationFrame(() => resolve()),
		);
		window.print();
		markClientJourneyStage("report");
	}

	const eligibleShortlistCount = shortlistIds.filter((id) =>
		candidates.some((profile) => profile.id === id),
	).length;

	return (
		<div className="decision-flow">
			<SiteScreeningWizard
				provinces={provinces}
				onCompare={(next, ids) => {
					handleSectorChange(next);
					setProximityKind("");
					setSelected(ids);
				}}
			/>
			{activeScenario && (
				<nav aria-label={t("retail.stepsAria")} className="decision-steps">
					<a href="#sector-title">{t("retail.sector")}</a>
					<a href="#filters-title">{t("retail.stepFilter")}</a>
					{chosen.length > 0 && (
						<a href="#compare-title">{t("retail.stepCompare")}</a>
					)}
					<a href="#evidence-title">{t("retail.stepEvidence")}</a>
					{chosen.length > 0 && (
						<a href="#contact-title">{t("retail.stepContact")}</a>
					)}
				</nav>
			)}
			<section aria-labelledby="sector-title">
				<h2 id="sector-title">{t("retail.sectorTitle")}</h2>
				<div className="decision-filters">
					<label className="form-field">
						{t("retail.sector")}
						<select
							className="control-select"
							value={sector}
							onChange={(event) =>
								handleSectorChange(event.target.value as "" | SectorId)
							}
						>
							<option value="">{t("retail.selectSector")}</option>
							<option value="retail">{t("retail.retail")}</option>
							<option value="manufacturing">{t("retail.manufacturing")}</option>
							<option value="logistics">{t("retail.logistics")}</option>
							<option value="enterprise">{t("retail.enterprise")}</option>
						</select>
					</label>
					<label className="form-field">
						{t("decision.targetSegment")}
						<input
							className="control-input"
							type="text"
							maxLength={160}
							value={targetSegment}
							placeholder={t("decision.targetSegmentPlaceholder")}
							onChange={(event) => setTargetSegment(event.target.value)}
						/>
					</label>
				</div>
				<label className="form-field">
					<span>{t("decision.hypotheses")}</span>
					<textarea
						className="control-textarea"
						rows={2}
						maxLength={600}
						value={hypotheses}
						placeholder={t("decision.hypothesesPlaceholder")}
						onChange={(event) => setHypotheses(event.target.value)}
					/>
				</label>
				{(sector || targetSegment || hypotheses || selected.length > 0) && (
					<div className="action-row">
						{confirmReset ? (
							<>
								<button
									type="button"
									className="btn btn-destructive btn-sm"
									onClick={resetScenario}
								>
									{t("decision.confirmReset")}
								</button>
								<button
									type="button"
									className="btn btn-quiet btn-sm"
									onClick={() => setConfirmReset(false)}
								>
									{t("common.cancel")}
								</button>
							</>
						) : (
							<button
								type="button"
								className="btn btn-destructive btn-sm"
								onClick={() => setConfirmReset(true)}
							>
								{t("decision.resetScenario")}
							</button>
						)}
					</div>
				)}
				{activeScenario && (
					<ScenarioSensitivityPanel
						grid={sensitivityResult}
						criteria={sensitivityCriteria}
						exploratory={exploratorySensitivity}
						provinceNames={Object.fromEntries(
							chosen.map((profile) => [profile.id, profile.displayName]),
						)}
					/>
				)}
			</section>
			{activeScenario && (
				<>
					<section aria-labelledby="filters-title">
						<h2 id="filters-title">{t("retail.filterTitle")}</h2>
						<p className="muted">{t("retail.filterNote")}</p>
						<div className="decision-filters">
							{activeCriteria.map((criterion, index) => (
								<label key={criterion.code} className="form-field">
									{criterion.minimumLabelKey
										? t(criterion.minimumLabelKey)
										: t("retail.minimumCriterion", {
												label: t(criterion.labelKey),
												unit: unitLabel(locale, criterion.unit),
											})}
									<input
										className="control-input"
										type="number"
										min="0"
										value={minimums[index] ?? ""}
										onChange={(event) => {
											const nextValue = event.target.value;
											setMinimums((current) =>
												current.map((val, i) =>
													i === index ? nextValue : val,
												),
											);
											setSelected([]);
											setShowResult(false);
											setShowWhatIf(false);
										}}
									/>
								</label>
							))}
							<label>
								{t("proximity.kindLabel")}
								<select
									value={proximityKind}
									onChange={(event) => {
										setProximityKind(
											event.target.value as "" | InfrastructureKind,
										);
										setSelected([]);
										setShowResult(false);
										setShowWhatIf(false);
									}}
								>
									<option value="">{t("proximity.none")}</option>
									{infrastructureKindOrder.map((kind) => (
										<option key={kind} value={kind}>
											{t(`infra.${kind}` as MessageKey)}
										</option>
									))}
								</select>
							</label>
							{proximityKind && (
								<label>
									{t("proximity.radiusKm")}
									<input
										type="number"
										min={String(
											activeScenario?.evidencePolicy.minimumSampleSize ?? 2,
										)}
										max="1500"
										value={proximityKm}
										onChange={(event) => {
											setProximityKm(event.target.value);
											setSelected([]);
											setShowResult(false);
											setShowWhatIf(false);
										}}
									/>
								</label>
							)}
						</div>
						{proximityKind && proximityEval && (
							<p className="muted" role="status">
								{t("proximity.summary", {
									matched: proximityEval.matchedCount,
									total: proximityEval.totalProvinces,
									km: proximityKm,
									kind: t(`infra.${proximityKind}` as MessageKey),
								})}
							</p>
						)}
						{activeSnapshot && (
							<section aria-label="Stored historical result">
								<p className="muted">
									Snapshot {activeSnapshot.snapshotId} · dataset{" "}
									{activeSnapshot.datasetRelease} · geography{" "}
									{activeSnapshot.geographyRelease} · survey{" "}
									{activeSnapshot.surveyRelease} · formula{" "}
									{activeSnapshot.formulaVersion}
								</p>
								<strong>Stored result: {activeSnapshot.result.status}</strong>
								<ul>
									{activeSnapshot.result.scores.map((score) => (
										<li key={score.id} className="tabular-nums">
											{score.id}: {formatNumber(score.score)}
										</li>
									))}
								</ul>
							</section>
						)}
						<p className="muted">{t("retail.missingExcluded")}</p>
						{invalid ? (
							<p className="field-error" role="alert">
								{t("retail.invalid")}
							</p>
						) : (
							<p className="muted" role="status">
								{t("retail.matchCount", { count: candidates.length })}
							</p>
						)}
						{!invalid && excluded.length > 0 && (
							<details>
								<summary>
									{t("retail.excludedTitle", { count: excluded.length })}
								</summary>
								<ul>
									{excluded.map((profile) => (
										<li key={profile.id}>
											<strong>{profile.displayName}:</strong>{" "}
											{activeCriteria
												.flatMap((criterion, index) => {
													const minimum = thresholds[index];
													if (minimum === null) return [];
													const item = profile.observations.find(
														(row) => row.indicator === criterion.code,
													);
													const label = t(criterion.labelKey);
													return !item ||
														item.value === null ||
														item.quality === "unavailable"
														? [t("retail.excludedMissing", { label })]
														: item.value < minimum
															? [
																	t("retail.excludedBelow", {
																		label,
																		value: formatNumber(item.value),
																		unit: unitLabel(locale, item.unit),
																		minimum: formatNumber(minimum),
																	}),
																]
															: [];
												})
												.join("; ")}
										</li>
									))}
								</ul>
							</details>
						)}
						{!invalid && (
							<>
								<div className="decision-picker-toolbar">
									<label className="form-field decision-picker-search">
										{t("decision.filterProvinces")}
										<input
											className="control-input"
											type="text"
											value={provinceFilter}
											placeholder={t("search.placeholder")}
											onChange={(event) =>
												setProvinceFilter(event.target.value)
											}
										/>
									</label>
									{eligibleShortlistCount > 0 && (
										<button
											type="button"
											className="btn btn-secondary btn-sm"
											onClick={loadFromShortlist}
										>
											{t("decision.loadShortlist", {
												count: Math.min(eligibleShortlistCount, 3),
											})}
										</button>
									)}
								</div>
								<fieldset className="decision-places">
									<legend>{t("retail.provinces")}</legend>
									{visibleCandidates.map((profile) => (
										<label key={profile.id}>
											<input
												type="checkbox"
												checked={selected.includes(profile.id)}
												disabled={
													selected.length >= 3 && !selected.includes(profile.id)
												}
												onChange={() => toggle(profile.id)}
											/>
											<span>{formalPlaceName(locale, profile)}</span>
										</label>
									))}
								</fieldset>
							</>
						)}
					</section>
					{chosen.length > 0 && (
						<ScenarioComparison
							provinces={chosen}
							criteria={activeCriteria}
							benchmarkId={benchmarkId}
							onBenchmarkChange={setBenchmarkId}
						/>
					)}
					<ScenarioEvidencePanel
						evidence={evidence}
						draft={evidenceDraft}
						draftEvidence={draftEvidence}
						matchingStudies={matchingStudies}
						selectedIds={chosenIds}
						sector={sector || undefined}
						targetSegment={targetSegment}
						minimumSampleSize={activeScenario.evidencePolicy.minimumSampleSize}
						onChange={(draft) => {
							setEvidenceDraft(draft);
							setShowResult(false);
						}}
					/>
					<section aria-labelledby="score-title">
						<h2 id="score-title">{t("retail.scoreTitle")}</h2>
						<p className="muted">{t("retail.scoreNote")}</p>
						<div className="decision-filters">
							{activeCriteria.map((criterion, index) => (
								<label key={criterion.code} className="form-field">
									{t("retail.weight", { label: t(criterion.labelKey) })}
									<input
										className="control-input"
										type="number"
										min="0"
										max="100"
										value={weights[index] ?? ""}
										onChange={(event) => {
											setWeights((current) =>
												current.map((value, i) =>
													i === index ? event.target.value : value,
												),
											);
											setShowResult(false);
											setShowWhatIf(false);
										}}
									/>
								</label>
							))}
						</div>
						{marketEntryResult.status === "insufficient_evidence" && (
							<div role="status" className="decision-result">
								<strong>{t("retail.assessUnavailable")}</strong>
								<ul>
									{displayReasons.map((reason, index) => (
										<li key={`${reason.code}-${index}`}>
											{t(
												reason.code,
												"criterion" in reason
													? { label: t(reason.criterion) }
													: undefined,
											)}
										</li>
									))}
								</ul>
							</div>
						)}
						<div className="action-row">
							<button
								type="button"
								className="btn btn-primary"
								disabled={marketEntryResult.status === "insufficient_evidence"}
								onClick={() => {
									setShowResult(true);
									setSetChangedNotice(false);
								}}
							>
								{t(
									marketEntryResult.status === "macro_screening"
										? "decision.runMacroScreening"
										: "retail.assess",
								)}
							</button>
							<button
								type="button"
								className="btn btn-secondary"
								onClick={() => {
									setShowWhatIf((value) => !value);
									setSetChangedNotice(false);
								}}
							>
								{t("retail.whatIfAction")}
							</button>
							{chosen.length >= 2 && (
								<>
									<button
										type="button"
										className="btn btn-quiet btn-sm"
										onClick={() => exportScenario("json")}
									>
										{t("decision.exportScenarioJson")}
									</button>
									<button
										type="button"
										className="btn btn-quiet btn-sm"
										onClick={() => exportScenario("csv")}
									>
										{t("decision.exportScenarioCsv")}
									</button>
									<button
										type="button"
										className="text-button"
										disabled={snapshotSaving}
										onClick={exportExecutiveBrief}
									>
										{t("brief.exportMarkdown")}
									</button>
									<button
										type="button"
										className="text-button"
										disabled={snapshotSaving}
										onClick={() => void printExecutiveBrief()}
									>
										{t("brief.printA4")}
									</button>
								</>
							)}
						</div>
						{(activeSnapshot || chosen.length >= 2) && (
							<SaveToProject
								label="projects.saveSnapshot"
								makeChange={async () => {
									const snapshot = await ensureSnapshot();
									return snapshot
										? { kind: "snapshot", snapshotId: snapshot.snapshotId }
										: null;
								}}
							/>
						)}
						{scenarioExportStatus && (
							<p role="status" className="muted">
								{scenarioExportStatus}
							</p>
						)}
						{setChangedNotice && (
							<p role="alert" className="whatif-warning">
								{t("decision.sensitivityWarning")}
							</p>
						)}
						{showResult &&
							marketEntryResult.status !== "insufficient_evidence" && (
								<div role="status" className="decision-result">
									{activeSnapshot && (
										<p className="muted">
											Historical snapshot · dataset{" "}
											{activeSnapshot.datasetRelease} · geography{" "}
											{activeSnapshot.geographyRelease} · survey{" "}
											{activeSnapshot.surveyRelease} · formula{" "}
											{activeSnapshot.formulaVersion}
										</p>
									)}
									<p className="muted">
										{marketEntryResult.status === "official"
											? t("decision.officialMarketEntry")
											: t("decision.macroScreeningOnly")}
									</p>
									<p>{t("retail.scoreRelative")}</p>
									<p className="whatif-warning">
										{t("decision.sensitivityWarning")}
									</p>
									{marketEntryResult.results.map((item) => (
										<article key={item.id}>
											<h3>
												{t("retail.scoreHeading", {
													name: item.name,
													score: formatNumber(item.score),
												})}
											</h3>
											{item.demandScore === null && (
												<p className="muted">
													Customer demand component unavailable; this is macro
													screening only.
												</p>
											)}
											<ul>
												{item.parts.map((part) => (
													<li key={part.label} className="tabular-nums">
														{t("retail.partLine", {
															label: t(part.labelKey),
															value: formatNumber(part.value),
															normalized: formatNumber(part.normalized),
															weight: formatNumber(part.weight),
															contribution: formatNumber(part.contribution),
														})}
														<details>
															<summary>Inspect macro evidence</summary>
															<p className="muted">
																Period:{" "}
																{part.provenance.period ?? "unavailable"} —
																quality: {part.provenance.quality} — source:{" "}
																{part.provenance.source ?? "unavailable"}
															</p>
															{part.provenance.sourceUrl && (
																<a
																	href={part.provenance.sourceUrl}
																	target="_blank"
																	rel="noreferrer"
																>
																	Open official source
																</a>
															)}
														</details>
													</li>
												))}
											</ul>
											{item.demandScore !== null && (
												<>
													<p className="tabular-nums">
														Demand score D(g): {formatNumber(item.demandScore)}{" "}
														/ 100 · fixed reference cohort (
														{formatNumber(demandReference.minimum ?? 0)}–
														{formatNumber(demandReference.maximum ?? 0)})
													</p>
													<details>
														<summary>Inspect demand evidence</summary>
														<ul>
															{demandAssessment.parts.map((part) => (
																<li key={part.geoId} className="muted">
																	{part.geoId}: {formatNumber(part.rawValue)} →{" "}
																	{formatNumber(part.normalizedValue)}; weight{" "}
																	{formatNumber(part.weight)}%; contribution{" "}
																	{formatNumber(part.contribution)}; period{" "}
																	{part.provenance.periodStart}–
																	{part.provenance.periodEnd}; quality{" "}
																	{part.provenance.evidenceStatus}; source{" "}
																	{part.provenance.source}
																	{part.provenance.sourceUrl && (
																		<a
																			href={part.provenance.sourceUrl}
																			target="_blank"
																			rel="noreferrer"
																		>
																			{" "}
																			source
																		</a>
																	)}
																</li>
															))}
														</ul>
													</details>
												</>
											)}
										</article>
									))}
								</div>
							)}
						{whatIfResult && (
							<div
								role="region"
								aria-label={t("retail.whatIfHeading")}
								className="whatif-result"
							>
								<strong>{t("retail.whatIfHeading")}</strong>
								<p className="whatif-warning">{t("retail.whatIfDisclaimer")}</p>
								{!whatIfResult.ok ? (
									<ul>
										{whatIfResult.reasons.map((reason, index) => (
											<li key={`${reason.code}-${index}`}>
												{t(
													reason.code,
													"criterion" in reason
														? { label: t(reason.criterion) }
														: undefined,
												)}
											</li>
										))}
									</ul>
								) : (
									<>
										{whatIfResult.ineligibleIndicators.length > 0 && (
											<p className="muted">
												{t("retail.whatIfIneligible", {
													labels: whatIfResult.ineligibleIndicators
														.map((key) => t(key))
														.join(", "),
												})}
											</p>
										)}
										{chosen.length === 2 ? (
											<>
												<p className="whatif-warning">
													{t("retail.whatIfTwoProvinceNote")}
												</p>
												<div className="ratio-table-wrap">
													<table className="data-table">
														<thead>
															<tr>
																<th scope="col">{t("retail.indicatorCol")}</th>
																<th scope="col" className="num">
																	{chosen[0].displayName}
																</th>
																<th scope="col" className="num">
																	{chosen[1].displayName}
																</th>
																<th scope="col" className="num">
																	{t("retail.whatIfRatioCol")}
																</th>
															</tr>
														</thead>
														<tbody>
															{activeCriteria.map((criterion, idx) => {
																const v0 = whatIfResult.results.find(
																	(r) => r.id === chosen[0].id,
																)?.parts[idx]?.value;
																const v1 = whatIfResult.results.find(
																	(r) => r.id === chosen[1].id,
																)?.parts[idx]?.value;
																const share =
																	v0 !== undefined && v1 !== undefined
																		? twoWayShare(v0, v1)
																		: null;
																return (
																	<tr key={criterion.code}>
																		<th scope="row">
																			{t(criterion.labelKey)}
																			{criterion.polarity === "lower" && (
																				<span className="muted">
																					{" "}
																					({t("retail.lowerIsBetter")})
																				</span>
																			)}
																		</th>
																		<td className="num">
																			{v0 !== undefined
																				? formatNumber(v0)
																				: "—"}
																		</td>
																		<td className="num">
																			{v1 !== undefined
																				? formatNumber(v1)
																				: "—"}
																		</td>
																		<td className="num">
																			{share
																				? `${share[0]}% : ${share[1]}%`
																				: "—"}
																		</td>
																	</tr>
																);
															})}
														</tbody>
													</table>
												</div>
											</>
										) : (
											<>
												<p>{t("retail.scoreRelative")}</p>
												{whatIfResult.results.map((item) => (
													<article key={item.id}>
														<h3>
															{t("retail.scoreHeading", {
																name: item.name,
																score: formatNumber(
																	Number(item.score.toFixed(1)),
																),
															})}
														</h3>
														<ul>
															{item.parts.map((part) => (
																<li key={part.label} className="tabular-nums">
																	{t("retail.partLine", {
																		label: t(part.labelKey),
																		value: formatNumber(part.value),
																		normalized: formatNumber(
																			Number(part.normalized.toFixed(1)),
																		),
																		weight: formatNumber(part.weight),
																		contribution: formatNumber(
																			Number(part.contribution.toFixed(1)),
																		),
																	})}
																</li>
															))}
														</ul>
													</article>
												))}
											</>
										)}
									</>
								)}
							</div>
						)}
					</section>
					{chosen.length > 0 && (
						<section aria-labelledby="contact-title">
							<h2 id="contact-title">{t("retail.contactTitle")}</h2>
							<p>{t("retail.contactBody")}</p>
							<div className="ipa-routing-box">
								<h3>{t("ipa.title")}</h3>
								<p className="muted">{t("ipa.note")}</p>
								<ul>
									{resolveIpaContactsForInquiry({
										provinceCodes: chosen.map((profile) => profile.code),
										provinceNames: chosen.map((profile) => profile.displayName),
										sector: sector || undefined,
									}).map((contact) => (
										<li key={contact.code}>
											<strong>{contact.organization[locale]}</strong> (
											{contact.department[locale]}) ·{" "}
											<a
												href={contact.officialUrl}
												target="_blank"
												rel="noreferrer"
											>
												{contact.publicEmail}
											</a>
										</li>
									))}
								</ul>
							</div>
							<InquiryForm
								key={`${sector}-${chosen.map((profile) => profile.id).join(",")}`}
								geographyIds={chosen.map((profile) => profile.id)}
								geographyLabels={chosen.map((profile) => profile.displayName)}
								defaultSector={t(activeScenario.labelKey)}
								scenarioSnapshot={scenarioSnapshot}
							/>
						</section>
					)}
					{sector && (
						<>
							<InvestmentOpportunitiesPanel
								sector={sector}
								provinceCodes={chosen.map((profile) => profile.code)}
								opportunities={investmentOpportunities}
							/>
							{chosen.length >= 2 && chosen.length <= 3 && (
								<CapexOpexSimulator
									key={sector}
									provinces={chosen}
									sector={sector}
									incentives={investmentIncentives}
									initialScenario={shared}
									onAttach={(snapshot) => {
										setAttachment(snapshot);
										document.getElementById("contact-title")?.scrollIntoView();
									}}
								/>
							)}
							<InvestmentIncentivesPanel
								sector={sector}
								selectedProvinces={chosen.map((profile) => ({
									id: profile.id,
									code: profile.code,
									displayName: profile.displayName,
								}))}
								incentives={investmentIncentives}
							/>
							<LegalReadinessChecklist
								sector={sector}
								sectorLabel={t(activeScenario.labelKey)}
								items={legalChecklistBySector[sector] ?? []}
								selectedProvinces={chosen.map((profile) => ({
									id: profile.id,
									name: profile.displayName,
								}))}
							/>
						</>
					)}
				</>
			)}
		</div>
	);
}
