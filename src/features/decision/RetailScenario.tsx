"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { usePrintDetails } from "../../components/usePrintDetails";
import type { MessageKey } from "../../lib/i18n";
import {
	formalPlaceName,
	qualityLabel,
	unitLabel,
} from "../../lib/i18n/data-labels";
import { useI18n } from "../../lib/i18n/provider";
import { safeSourceUrl } from "../../lib/source-url";
import {
	loadStoredCustomerRecords,
	SEED_CUSTOMER_RECORDS,
} from "../customer-research/data";
import type { CustomerResearchRecord } from "../customer-research/types";
import {
	compareProfiles,
	normalizeSearch,
	searchTerms,
} from "../geography/domain";
import type { Profile } from "../geography/types";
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
import { BtlDemoPresetBar } from "./BtlDemoPresetBar";
import { buildBtlDemoPreset, ECOM_OPEN_CHAT_EVENT } from "./btl-demo-preset";
import { ExecutivePdfReport } from "./ExecutivePdfReport";
import { buildExecutiveBriefMarkdown } from "./executive-brief";
import {
	canonicalInvestmentIncentives,
	type InvestmentIncentiveItem,
} from "./investment-incentives";
import {
	canonicalInvestmentOpportunities,
	type InvestmentOpportunityItem,
} from "./investment-opportunities";
import {
	defaultLegalChecklistBySector,
	type LegalChecklistBySector,
} from "./legal-readiness";
import { MarketOpportunityMatrix } from "./MarketOpportunityMatrix";
import { MarketWhitespacePanel } from "./MarketWhitespacePanel";
import type { PublicMarketActor } from "./market-actors";
import {
	buildUnifiedMarketEntryDossier,
	formatMarketEntryDossierMarkdown,
} from "./market-entry-dossier";
import { computeMarketWhitespaceRows } from "./market-whitespace";
import {
	type CustomerEvidencePolicy,
	calculateContextualRanking,
	calculateSensitivityGrid,
	type SectorId,
	sectorScenarios,
	twoWayShare,
	validateCustomerEvidence,
} from "./model";
import {
	SegmentProfileSummary,
	StudyIndicatorTags,
	SurveyDisclosuresBox,
} from "./SurveyQualityPanel";
import {
	assessScenario,
	type EvidenceDraft,
	emptyEvidenceDraft,
} from "./scenario-evidence";
import {
	buildDecisionScenarioExport,
	decisionScenarioToCsv,
} from "./scenario-export";
import { parseScenarioParams, type ScenarioParams } from "./scenario-url";
import type { PublishedSurveyRead } from "./survey-evidence-repository";
import { type CustomerType, getStudyDisclosures } from "./survey-framework";

function DynamicSectionFallback() {
	return (
		<div
			className="panel skeleton skeleton-panel"
			aria-busy="true"
			data-testid="decision-dynamic-fallback"
		/>
	);
}

const CapexOpexSimulator = dynamic(
	() => import("./CapexOpexSimulator").then((mod) => mod.CapexOpexSimulator),
	{ loading: DynamicSectionFallback },
);
const SiteScreeningWizard = dynamic(
	() => import("./SiteScreeningWizard").then((mod) => mod.SiteScreeningWizard),
	{ loading: DynamicSectionFallback },
);
const ScenarioSensitivityPanel = dynamic(
	() =>
		import("./ScenarioSensitivityPanel").then(
			(mod) => mod.ScenarioSensitivityPanel,
		),
	{ loading: DynamicSectionFallback },
);
const InvestmentIncentivesPanel = dynamic(
	() =>
		import("./InvestmentIncentivesPanel").then(
			(mod) => mod.InvestmentIncentivesPanel,
		),
	{ loading: DynamicSectionFallback },
);
const InvestmentOpportunitiesPanel = dynamic(
	() =>
		import("./InvestmentOpportunitiesPanel").then(
			(mod) => mod.InvestmentOpportunitiesPanel,
		),
	{ loading: DynamicSectionFallback },
);
const VerticalPackPanel = dynamic(
	() => import("./VerticalPackPanel").then((mod) => mod.VerticalPackPanel),
	{ loading: DynamicSectionFallback },
);
const MarketActorsPanel = dynamic(
	() => import("./MarketActorsPanel").then((mod) => mod.MarketActorsPanel),
	{ loading: DynamicSectionFallback },
);
const ProvinceComparisonCharts = dynamic(
	() =>
		import("./ProvinceComparisonCharts").then(
			(mod) => mod.ProvinceComparisonCharts,
		),
	{ loading: DynamicSectionFallback },
);
const SurveyDistributionChart = dynamic(
	() =>
		import("./SurveyDistributionChart").then(
			(mod) => mod.SurveyDistributionChart,
		),
	{ loading: DynamicSectionFallback },
);
const LegalReadinessChecklist = dynamic(
	() =>
		import("./LegalReadinessChecklist").then(
			(mod) => mod.LegalReadinessChecklist,
		),
	{ loading: DynamicSectionFallback },
);
const InquiryForm = dynamic(
	() => import("../inquiries/InquiryForm").then((mod) => mod.InquiryForm),
	{ loading: DynamicSectionFallback },
);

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

function scrollSectionIntoView(id: string) {
	document.getElementById(id)?.scrollIntoView({
		behavior: "instant",
		block: "start",
	});
}

export function RetailScenario({
	provinces,
	legalChecklistBySector = defaultLegalChecklistBySector,
	surveyRead = { status: "ok", studies: [] },
	investmentIncentives = canonicalInvestmentIncentives,
	investmentOpportunities = canonicalInvestmentOpportunities,
	marketActors = [],
}: {
	provinces: Profile[];
	legalChecklistBySector?: LegalChecklistBySector;
	surveyRead?: PublishedSurveyRead;
	investmentIncentives?: readonly InvestmentIncentiveItem[];
	investmentOpportunities?: readonly InvestmentOpportunityItem[];
	marketActors?: readonly PublicMarketActor[];
}) {
	const { t, tc, locale, uiLocale, formatNumber } = useI18n();
	const [sector, setSector] = useState<"" | SectorId>("");
	const [customerTypeFilter, setCustomerTypeFilter] = useState<
		"" | CustomerType
	>("");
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
	const [demoLoaded, setDemoLoaded] = useState(false);
	const [demoGuideOpen, setDemoGuideOpen] = useState(false);
	const [presetSyncVersion, setPresetSyncVersion] = useState(0);
	const [activeStep, setActiveStep] = useState<string>("#sector-title");
	const [pdfOpen, setPdfOpen] = useState(false);
	const [pdfCustomerRecords, setPdfCustomerRecords] = useState<
		CustomerResearchRecord[]
	>([]);
	const initializedRef = useRef(false);
	const flowRef = useRef<HTMLDivElement>(null);
	const stepsRef = useRef<HTMLElement>(null);
	const scrollFrameRef = useRef<number | null>(null);
	const printScenario = usePrintDetails(flowRef);

	useEffect(() => {
		if (initializedRef.current) return;
		initializedRef.current = true;
		let savedSector: SectorId | undefined;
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
					savedSector = saved.sector;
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
		if (scenario.sector && scenario.sector !== savedSector) {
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
		if (!hydrated) return;
		try {
			window.localStorage.setItem(
				SCENARIO_STORAGE_KEY,
				JSON.stringify({
					sector,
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

	function updateSector(value: "" | SectorId) {
		const url = new URL(window.location.href);
		if (value) url.searchParams.set("sector", value);
		else url.searchParams.delete("sector");
		url.hash = "";
		url.searchParams.delete("geos");
		url.searchParams.delete("provinces");
		window.history.replaceState(window.history.state, "", url);
		setActiveStep("#sector-title");
		setSector(value);
	}
	function jumpToSection(id: string) {
		// Scoring belongs to the evidence step in the five-step navigation.
		setActiveStep(id === "score-title" ? "#evidence-title" : `#${id}`);
		window.history.replaceState(window.history.state, "", `#${id}`);
		if (scrollFrameRef.current !== null) {
			cancelAnimationFrame(scrollFrameRef.current);
		}
		scrollFrameRef.current = requestAnimationFrame(() => {
			scrollFrameRef.current = null;
			scrollSectionIntoView(id);
		});
	}
	function handleSectorChange(value: "" | SectorId) {
		updateSector(value);
		setSelected([]);
		setBenchmarkId("");
		setCustomerTypeFilter("");
		setProximityKind("");
		setProvinceFilter("");
		setShowResult(false);
		setShowWhatIf(false);
		setSetChangedNotice(false);
		setScenarioExportStatus("");
		setConfirmReset(false);
		setDemoLoaded(false);
		setDemoGuideOpen(false);
		if (value) {
			const next = sectorScenarios[value];
			setMinimums(next.criteria.map(() => ""));
			setWeights([...next.defaultWeights]);
		} else {
			setMinimums([]);
			setWeights([]);
		}
	}

	const btlPreset = buildBtlDemoPreset(
		provinces,
		locale === "vi" ? "vi" : "en",
	);

	function loadBtlDemoScenario() {
		updateSector(btlPreset.sector);
		setSelected(btlPreset.selectedGeoIds);
		setTargetSegment(btlPreset.targetSegment);
		setHypotheses(btlPreset.hypotheses);
		setMinimums(btlPreset.minimums);
		setWeights(btlPreset.weights);
		setCustomerTypeFilter("");
		setProximityKind("");
		setProvinceFilter("");
		setBenchmarkId("");
		setEvidenceDraft(emptyEvidenceDraft);
		setShowResult(false);
		setShowWhatIf(false);
		setSetChangedNotice(false);
		setConfirmReset(false);
		setDemoLoaded(true);
		setDemoGuideOpen(true);
		setPresetSyncVersion((v) => v + 1);
		setScenarioExportStatus(
			locale === "vi"
				? `Đã nạp kịch bản mẫu (${btlPreset.selectedProvinceNames.join(" · ")}).`
				: `Loaded the demo scenario (${btlPreset.selectedProvinceNames.join(" · ")}).`,
		);
	}

	function resetScenario() {
		updateSector("");
		setCustomerTypeFilter("");
		setProximityKind("");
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
		setDemoLoaded(false);
		setDemoGuideOpen(false);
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
	const comparison = chosen.length >= 2 ? compareProfiles(chosen) : null;
	const benchmarkIndex = chosen.findIndex(
		(profile) => profile.id === benchmarkId,
	);
	const excluded = provinces.filter((profile) => !candidates.includes(profile));
	const numericWeights = weights.map((weight) =>
		weight.trim() === "" ? Number.NaN : Number(weight),
	);
	const chosenIds = chosen.map((profile) => profile.id);
	const activePolicy: CustomerEvidencePolicy | undefined = activeScenario
		? { ...activeScenario.evidencePolicy, sector: sector || undefined }
		: undefined;
	const {
		readStatus,
		evidence,
		draftEvidence,
		matchingStudies,
		officialResult: result,
	} = assessScenario({
		read: surveyRead,
		draft: evidenceDraft,
		sector: sector || undefined,
		customerType: customerTypeFilter || undefined,
		criteria: activeCriteria,
		profiles: chosen,
		weights: numericWeights,
		policy: activePolicy,
	});
	const evidenceValidation = validateCustomerEvidence(
		{ ...draftEvidence, status: "self_reported" },
		chosenIds,
		activePolicy,
	);
	const whatIfResult = showWhatIf
		? calculateContextualRanking(activeCriteria, chosen, numericWeights)
		: null;
	const sensitivityCriteria = activeCriteria.map((criterion) => ({
		code: criterion.code,
		label: t(criterion.labelKey),
	}));
	const sensitivityScores = whatIfResult?.ok
		? whatIfResult.results
		: result.ok
			? result.results
			: [];
	const sensitivityGrid = calculateSensitivityGrid(
		sensitivityScores.map((item) => ({
			id: item.id,
			name: item.name,
			parts: activeCriteria.map((criterion, index) => ({
				code: criterion.code,
				score: item.parts[index]?.normalized ?? Number.NaN,
			})),
		})),
		activeCriteria.map((criterion) => criterion.code),
		5,
		numericWeights,
	);
	const exploratorySensitivity = whatIfResult?.ok === true && !result.ok;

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
			evidenceReadStatus: readStatus,
			officialResult: result,
			whatIfResult,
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

	function exportExecutiveBrief() {
		if (!activeScenario || !sector || chosen.length === 0) return;
		const md = buildExecutiveBriefMarkdown({
			locale,
			uiLocale,
			sector,
			sectorLabel: t(activeScenario.labelKey),
			targetSegment,
			hypotheses,
			criteria: activeCriteria,
			weights: numericWeights,
			profiles: chosen,
			evidence,
			evidenceReadStatus: readStatus,
			officialResult: result,
			whatIfResult,
			incentives: investmentIncentives,
			opportunities: investmentOpportunities,
			legalChecklist: legalChecklistBySector[sector] ?? [],
		});
		const stamp = new Date().toISOString().slice(0, 10);
		downloadScenarioFile(
			md,
			`executive-location-brief-${sector}-${stamp}.md`,
			"text/markdown;charset=utf-8",
		);
		setScenarioExportStatus(t("brief.exported"));
	}

	function exportUnifiedDossier(format: "md" | "json") {
		if (!activeScenario || !sector || chosen.length === 0) return;
		const dossier = buildUnifiedMarketEntryDossier({
			sector,
			sectorLabel: t(activeScenario.labelKey),
			targetSegment,
			hypotheses,
			criteria: activeCriteria,
			weights: numericWeights,
			profiles: chosen,
			evidence,
			evidenceReadStatus: readStatus,
			officialResult: result,
			whatIfResult,
			surveyStudies: surveyRead.status === "ok" ? surveyRead.studies : [],
			marketActors,
			legalChecklist: legalChecklistBySector[sector] ?? [],
			incentives: investmentIncentives,
		});
		const stamp = dossier.generatedAt.slice(0, 10);
		if (format === "json") {
			downloadScenarioFile(
				`${JSON.stringify(dossier, null, 2)}\n`,
				`market-entry-dossier-${sector}-${stamp}.json`,
				"application/json;charset=utf-8",
			);
			setScenarioExportStatus(
				locale === "vi"
					? "Đã xuất hồ sơ thâm nhập (.json)."
					: "Exported the market entry dossier (.json).",
			);
			return;
		}
		downloadScenarioFile(
			formatMarketEntryDossierMarkdown(dossier, locale === "vi" ? "vi" : "en"),
			`market-entry-dossier-${sector}-${stamp}.md`,
			"text/markdown;charset=utf-8",
		);
		setScenarioExportStatus(
			locale === "vi"
				? "Đã xuất hồ sơ thâm nhập (.md)."
				: "Exported the market entry dossier (.md).",
		);
	}

	const whitespaceRows = useMemo(
		() => computeMarketWhitespaceRows(provinces, marketActors),
		[provinces, marketActors],
	);

	function openPdfReport() {
		const local = loadStoredCustomerRecords();
		const merged = new Map<string, CustomerResearchRecord>();
		for (const item of SEED_CUSTOMER_RECORDS) merged.set(item.id, item);
		for (const item of local) merged.set(item.id, item);
		setPdfCustomerRecords(Array.from(merged.values()));
		setPdfOpen(true);
	}

	useEffect(() => {
		if (!pdfOpen) return;
		const controller = new AbortController();
		void fetch("/api/customer-research/surveys", {
			signal: controller.signal,
		})
			.then(async (res) => {
				if (!res.ok) return;
				const body = (await res.json()) as {
					data?: { records?: CustomerResearchRecord[] };
				};
				const db = body.data?.records ?? [];
				if (controller.signal.aborted || db.length === 0) return;
				const combined = new Map<string, CustomerResearchRecord>();
				for (const item of SEED_CUSTOMER_RECORDS) combined.set(item.id, item);
				for (const item of db) combined.set(item.id, item);
				for (const item of loadStoredCustomerRecords()) {
					combined.set(item.id, item);
				}
				setPdfCustomerRecords(Array.from(combined.values()));
			})
			.catch(() => {});
		return () => controller.abort();
	}, [pdfOpen]);

	const hasActiveScenario = Boolean(activeScenario);
	const hasChosenProvinces = chosen.length > 0;
	const currentStep =
		!hasChosenProvinces &&
		(activeStep === "#compare-title" || activeStep === "#contact-title")
			? "#filters-title"
			: activeStep;
	useEffect(() => {
		const flow = flowRef.current;
		if (!flow) return;
		const updateStickyOffsets = () => {
			const headerEl = document.querySelector(".site-header");
			const headerHeight = headerEl
				? Math.ceil(headerEl.getBoundingClientRect().height)
				: 98;
			const stepsHeight =
				hasActiveScenario && stepsRef.current
					? Math.ceil(stepsRef.current.getBoundingClientRect().height)
					: hasChosenProvinces
						? 48
						: 0;
			flow.style.setProperty("--decision-header-height", `${headerHeight}px`);
			flow.style.setProperty("--decision-steps-height", `${stepsHeight}px`);
		};
		updateStickyOffsets();
		const observer =
			typeof ResizeObserver !== "undefined"
				? new ResizeObserver(updateStickyOffsets)
				: null;
		const headerEl = document.querySelector(".site-header");
		if (headerEl) observer?.observe(headerEl);
		if (stepsRef.current) observer?.observe(stepsRef.current);
		window.addEventListener("resize", updateStickyOffsets);
		return () => {
			observer?.disconnect();
			window.removeEventListener("resize", updateStickyOffsets);
			if (scrollFrameRef.current !== null) {
				cancelAnimationFrame(scrollFrameRef.current);
				scrollFrameRef.current = null;
			}
		};
	}, [hasActiveScenario, hasChosenProvinces]);

	const eligibleShortlistCount = shortlistIds.filter((id) =>
		candidates.some((profile) => profile.id === id),
	).length;

	return (
		<div ref={flowRef} className="decision-flow">
			<BtlDemoPresetBar
				steps={btlPreset.walkthroughSteps}
				loaded={demoLoaded}
				hydrated={hydrated}
				guideOpen={demoGuideOpen}
				selectedProvinceNames={btlPreset.selectedProvinceNames}
				canExport={Boolean(activeScenario && sector && chosen.length >= 2)}
				onLoadPreset={loadBtlDemoScenario}
				onToggleGuide={() => setDemoGuideOpen((prev) => !prev)}
				onJumpCompare={() => {
					jumpToSection("compare-title");
				}}
				onTriggerOfficialScore={() => {
					setShowResult(true);
					jumpToSection("score-title");
				}}
				onTriggerWhatIf={() => {
					setShowWhatIf(true);
					jumpToSection("score-title");
				}}
				onOpenAiChat={() => {
					window.dispatchEvent(
						new CustomEvent(ECOM_OPEN_CHAT_EVENT, {
							detail: { prompt: btlPreset.aiDemoPrompt },
						}),
					);
				}}
				onExportDossierMd={() => exportUnifiedDossier("md")}
				onExportDossierJson={() => exportUnifiedDossier("json")}
				onOpenPdfReport={openPdfReport}
			/>
			<SiteScreeningWizard
				provinces={provinces}
				scenarioSector={sector}
				presetSyncVersion={presetSyncVersion}
				onCompare={(next, ids) => {
					handleSectorChange(next);
					setProximityKind("");
					setSelected(ids);
					if (ids.length) jumpToSection("compare-title");
				}}
			/>
			{activeScenario && (
				<nav
					ref={stepsRef}
					aria-label={t("retail.stepsAria")}
					className="decision-steps"
				>
					{[
						{ href: "#sector-title", label: t("retail.sector"), visible: true },
						{
							href: "#filters-title",
							label: t("retail.stepFilter"),
							visible: true,
						},
						{
							href: "#compare-title",
							label: t("retail.stepCompare"),
							visible: chosen.length > 0,
						},
						{
							href: "#evidence-title",
							label: t("retail.stepEvidence"),
							visible: true,
						},
						{
							href: "#contact-title",
							label: t("retail.stepContact"),
							visible: chosen.length > 0,
						},
					]
						.filter((step) => step.visible)
						.map((step) => (
							<a
								key={step.href}
								href={step.href}
								aria-current={currentStep === step.href ? "step" : undefined}
								onClick={(event) => {
									event.preventDefault();
									if (scrollFrameRef.current !== null) {
										cancelAnimationFrame(scrollFrameRef.current);
										scrollFrameRef.current = null;
									}
									setActiveStep(step.href);
									window.history.replaceState(
										window.history.state,
										"",
										step.href,
									);
									scrollSectionIntoView(step.href.slice(1));
								}}
							>
								{step.label}
							</a>
						))}
				</nav>
			)}
			<section aria-labelledby="sector-title" aria-busy={!hydrated}>
				<h2 id="sector-title">{t("retail.sectorTitle")}</h2>
				<div className="decision-filters">
					<label className="form-field">
						{t("retail.sector")}
						<select
							className="control-select"
							disabled={!hydrated}
							value={sector}
							onChange={(event) =>
								handleSectorChange(event.target.value as "" | SectorId)
							}
						>
							<option value="">
								{t(hydrated ? "retail.selectSector" : "common.loading")}
							</option>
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
					<label className="form-field">
						{t("decision.targetSegment")}
						<input
							className="control-input"
							type="text"
							maxLength={160}
							disabled={!hydrated}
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
						disabled={!hydrated}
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
			</section>
			{sector && <VerticalPackPanel sector={sector} />}
			{activeScenario && (
				<>
					<section aria-labelledby="filters-title">
						<h2 id="filters-title">{t("retail.filterTitle")}</h2>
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
										min="1"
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
									{excluded.map((profile) => {
										const reasons = activeCriteria.flatMap(
											(criterion, index) => {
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
											},
										);
										if (
											proximityAllowedSet &&
											!proximityAllowedSet.has(profile.id) &&
											proximityKind &&
											proximityMaxKm !== null
										) {
											reasons.push(
												locale === "vi"
													? `Khoảng cách tới ${proximityKind} vượt ${formatNumber(proximityMaxKm)} km`
													: `Distance to ${proximityKind} exceeds ${formatNumber(proximityMaxKm)} km`,
											);
										}
										return (
											<li key={profile.id}>
												<strong>{profile.displayName}:</strong>{" "}
												{reasons.join("; ")}
											</li>
										);
									})}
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
										<div key={profile.id}>
											<input
												id={`decision-province-${profile.id}`}
												data-profile-id={profile.id}
												type="checkbox"
												checked={selected.includes(profile.id)}
												disabled={
													selected.length >= 3 && !selected.includes(profile.id)
												}
												onChange={() => {
													setSelected((current) =>
														current.includes(profile.id)
															? current.filter((value) => value !== profile.id)
															: [...current, profile.id].slice(0, 3),
													);
												}}
											/>
											<label htmlFor={`decision-province-${profile.id}`}>
												{formalPlaceName(locale, profile)}
											</label>
										</div>
									))}
								</fieldset>
							</>
						)}
					</section>
					{chosen.length > 0 && (
						<section aria-labelledby="compare-title">
							<h2 id="compare-title">{t("retail.compareTitle")}</h2>
							{chosen.length >= 2 && (
								<label className="form-field">
									{t("retail.baseline")}
									<select
										className="control-select"
										value={benchmarkIndex >= 0 ? benchmarkId : ""}
										onChange={(event) => setBenchmarkId(event.target.value)}
									>
										<option value="">{t("retail.baselinePlaceholder")}</option>
										{chosen.map((profile) => (
											<option key={profile.id} value={profile.id}>
												{formalPlaceName(locale, profile)}
											</option>
										))}
									</select>
								</label>
							)}
							{benchmarkIndex >= 0 && (
								<p className="muted">{t("retail.differencesNote")}</p>
							)}
							<div className="data-table-wrap">
								<table className="data-table">
									<thead>
										<tr>
											<th scope="col">{t("retail.indicatorCol")}</th>
											{chosen.map((profile) => (
												<th scope="col" className="num" key={profile.id}>
													{formalPlaceName(locale, profile)}
												</th>
											))}
										</tr>
									</thead>
									<tbody>
										{activeCriteria.map((criterion) => (
											<tr key={criterion.code}>
												<th scope="row">
													{t(criterion.labelKey)}
													{comparison?.rows.find(
														(row) => row.indicator === criterion.code,
													)?.reason && (
														<small className="decision-mismatch">
															{tc(
																comparison.rows.find(
																	(row) => row.indicator === criterion.code,
																)?.reasonCode,
																comparison.rows.find(
																	(row) => row.indicator === criterion.code,
																)?.reason,
															)}
														</small>
													)}
												</th>
												{chosen.map((profile, profileIndex) => {
													const item = profile.observations.find(
														(observation) =>
															observation.indicator === criterion.code,
													);
													const matches =
														comparison?.rows.find(
															(row) => row.indicator === criterion.code,
														)?.metadataMatches ?? true;
													const baseline =
														benchmarkIndex >= 0
															? comparison?.rows.find(
																	(row) => row.indicator === criterion.code,
																)?.values[benchmarkIndex]
															: null;
													const value = comparison?.rows.find(
														(row) => row.indicator === criterion.code,
													)?.values[profileIndex];
													return (
														<td className="num" key={profile.id}>
															{!matches ? (
																<span>{t("retail.notComparable")}</span>
															) : !item ||
																item.value === null ||
																item.quality === "unavailable" ? (
																<span>
																	{t("common.unavailable")}
																	{item?.missingReason
																		? ` · ${item.missingReason}`
																		: ""}
																</span>
															) : (
																<>
																	<strong>
																		{formatNumber(item.value)}{" "}
																		{unitLabel(locale, item.unit)}
																	</strong>
																	<br />
																	<span className="muted">
																		{item.period} ·{" "}
																		{qualityLabel(locale, item.quality)}
																	</span>
																	<br />
																	{safeSourceUrl(item.source.url) ? (
																		<a
																			href={
																				safeSourceUrl(item.source.url) ??
																				undefined
																			}
																		>
																			{item.source.publisher}
																		</a>
																	) : (
																		item.source.publisher
																	)}
																	<br />
																	<span className="muted">
																		{item.datasetVersion} ·{" "}
																		{item.source.license}
																	</span>
																	{benchmarkIndex >= 0 &&
																		profileIndex !== benchmarkIndex &&
																		baseline != null &&
																		value != null && (
																			<>
																				<br />
																				<small>
																					{t("retail.difference", {
																						name: chosen[benchmarkIndex]
																							.displayName,
																						delta: formatNumber(
																							value - baseline,
																						),
																						unit: unitLabel(locale, item.unit),
																					})}
																					{baseline !== 0
																						? t("retail.percentage", {
																								percent: formatNumber(
																									((value - baseline) /
																										baseline) *
																										100,
																								),
																							})
																						: t("retail.percentageUnavailable")}
																				</small>
																			</>
																		)}
																</>
															)}
														</td>
													);
												})}
											</tr>
										))}
									</tbody>
								</table>
							</div>
							{chosen.length >= 2 && (
								<ProvinceComparisonCharts
									profiles={chosen}
									criteria={activeCriteria}
									weights={numericWeights}
									sectorLabel={t(activeScenario.labelKey)}
								/>
							)}
						</section>
					)}
					<MarketOpportunityMatrix
						provinces={provinces}
						selectedIds={selected}
						sector={sector || "retail"}
						targetSegment={targetSegment}
						onToggleProvince={toggle}
					/>
					<MarketWhitespacePanel
						rows={whitespaceRows}
						selectedIds={selected}
						sector={sector || "retail"}
						targetSegment={targetSegment}
						onToggleProvince={toggle}
					/>
					<section aria-labelledby="evidence-title">
						<h2 id="evidence-title">{t("retail.evidenceTitle")}</h2>
						<p>
							{t("retail.evidenceContext")}{" "}
							<a href="https://www.nso.gov.vn/tin-tuc-thong-ke/2026/07/thong-cao-bao-chi-ket-qua-khao-sat-muc-song-dan-cu-2025/">
								{t("retail.evidenceSource")}
							</a>
						</p>
						<div className="decision-filters">
							<label className="form-field">
								{t("surveys.segmentFramework.filterLabel")}
								<select
									className="control-select"
									value={customerTypeFilter}
									onChange={(event) => {
										setCustomerTypeFilter(
											event.target.value as "" | CustomerType,
										);
										setShowResult(false);
									}}
								>
									<option value="">
										{t("surveys.segmentFramework.allTypes")}
									</option>
									<option value="b2c">
										{t("surveys.segmentFramework.b2c")}
									</option>
									<option value="b2b">
										{t("surveys.segmentFramework.b2b")}
									</option>
								</select>
							</label>
						</div>
						{readStatus === "unavailable" && (
							<p className="banner banner--warning" role="status">
								{t("decision.evidenceReadUnavailable")}
							</p>
						)}
						{readStatus !== "unavailable" && (
							<p className="banner banner--info" role="status">
								{evidence.status === "verified" ||
								evidence.status === "self_reported"
									? t("decision.evidenceMetaSummary", {
											segment: evidence.segment ?? "",
											sample: formatNumber(evidence.sampleSize ?? 0),
											method: evidence.method ?? "",
											period: evidence.period ?? "",
											source: evidence.source ?? "",
										})
									: evidence.status === "synthetic"
										? `${t("decision.demoBadge")}: ${t(
												"decision.evidenceMetaSummary",
												{
													segment: evidence.segment ?? "",
													sample: formatNumber(evidence.sampleSize ?? 0),
													method: evidence.method ?? "",
													period: evidence.period ?? "",
													source: evidence.source ?? "",
												},
											)}`
										: t("retail.evidenceNone")}
							</p>
						)}
						{matchingStudies.length > 0 && (
							<div className="published-studies">
								<h3>{t("decision.publishedStudiesTitle")}</h3>
								<ul>
									{matchingStudies.map((study) => {
										const disclosures = getStudyDisclosures(
											study.questions.map((q) => q.questionCode),
											study.segmentProfile,
										);
										return (
											<li key={study.studyId}>
												<strong>
													{locale === "vi" ? study.title.vi : study.title.en}
												</strong>{" "}
												{study.isDemo && (
													<span className="status-badge status-badge--warning">
														{t("decision.demoBadge")}
													</span>
												)}{" "}
												{study.segmentProfile && (
													<span className="status-badge">
														{study.segmentProfile.customerType.toUpperCase()}
													</span>
												)}
												<StudyIndicatorTags
													questionCodes={study.questions.map(
														(q) => q.questionCode,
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
													{study.questions.length > 0
														? ` · ${study.questions.map((q) => q.questionCode).join(", ")}`
														: ""}
												</p>
												{study.segmentProfile ? (
													<SegmentProfileSummary
														profile={study.segmentProfile}
													/>
												) : (
													<p className="muted">
														{t("surveys.segmentFramework.notStructured")}
													</p>
												)}
												<SurveyDisclosuresBox disclosures={disclosures} />
											</li>
										);
									})}
								</ul>
							</div>
						)}
						<SurveyDistributionChart
							studies={matchingStudies}
							selectedProvinces={chosen.map((profile) => ({
								id: profile.id,
								code: profile.code,
								displayName: profile.displayName,
							}))}
						/>
						<p className="muted">{t("retail.evidenceRequirement")}</p>
						<details>
							<summary>{t("retail.evidenceProvide")}</summary>
							<div className="form-stack">
								<div className="decision-filters">
									<label className="form-field">
										{t("retail.evidenceSegment")}
										<input
											className="control-input"
											value={evidenceDraft.segment}
											maxLength={160}
											onChange={(event) => {
												setEvidenceDraft((prev) => ({
													...prev,
													segment: event.target.value,
												}));
												setShowResult(false);
											}}
										/>
									</label>
									<label className="form-field">
										{t("retail.evidenceSample")}
										<input
											className="control-input"
											type="number"
											min="1"
											value={evidenceDraft.sampleSize}
											onChange={(event) => {
												setEvidenceDraft((prev) => ({
													...prev,
													sampleSize: event.target.value,
												}));
												setShowResult(false);
											}}
										/>
									</label>
									<label className="form-field">
										{t("retail.evidenceMethod")}
										<input
											className="control-input"
											value={evidenceDraft.method}
											maxLength={200}
											onChange={(event) => {
												setEvidenceDraft((prev) => ({
													...prev,
													method: event.target.value,
												}));
												setShowResult(false);
											}}
										/>
									</label>
									<label className="form-field">
										{t("retail.evidencePeriod")}
										<input
											className="control-input"
											value={evidenceDraft.period}
											maxLength={80}
											onChange={(event) => {
												setEvidenceDraft((prev) => ({
													...prev,
													period: event.target.value,
												}));
												setShowResult(false);
											}}
										/>
									</label>
									<label className="form-field">
										{t("decision.questionId")}
										<input
											className="control-input"
											value={evidenceDraft.questionId}
											maxLength={60}
											onChange={(event) => {
												setEvidenceDraft((prev) => ({
													...prev,
													questionId: event.target.value,
												}));
												setShowResult(false);
											}}
										/>
									</label>
									<label className="form-field">
										{t("retail.evidenceSourceInput")}
										<input
											className="control-input"
											value={evidenceDraft.source}
											maxLength={240}
											onChange={(event) => {
												setEvidenceDraft((prev) => ({
													...prev,
													source: event.target.value,
												}));
												setShowResult(false);
											}}
										/>
									</label>
									<label className="form-field">
										{t("retail.evidenceSourceUrl")}
										<input
											className="control-input"
											type="url"
											value={evidenceDraft.sourceUrl}
											maxLength={300}
											placeholder="https://example.org/survey.csv"
											onChange={(event) => {
												setEvidenceDraft((prev) => ({
													...prev,
													sourceUrl: event.target.value,
												}));
												setShowResult(false);
											}}
										/>
									</label>
								</div>
								{evidenceDraft.sourceUrl.trim() &&
									!evidenceValidation.checks.sourceUrlValid && (
										<p className="field-error" role="alert">
											{t("retail.evidenceUrlInvalid")}
										</p>
									)}
								<label className="checkbox-field">
									<input
										type="checkbox"
										checked={evidenceDraft.coversSelected}
										onChange={(event) => {
											setEvidenceDraft((prev) => ({
												...prev,
												coversSelected: event.target.checked,
											}));
											setShowResult(false);
										}}
									/>
									<span>{t("retail.evidenceCoversSelected")}</span>
								</label>
								<p className="muted">
									<strong>{t("retail.evidenceChecklist")}:</strong>
								</p>
								<ul className="evidence-checklist">
									<li data-ready={evidenceValidation.checks.segment}>
										{t("retail.evidenceSegment")}:{" "}
										{t(
											evidenceValidation.checks.segment
												? "retail.checkReady"
												: "retail.checkMissing",
										)}
									</li>
									<li data-ready={evidenceValidation.checks.sampleSize}>
										{t("retail.evidenceSample")}:{" "}
										{t(
											evidenceValidation.checks.sampleSize
												? "retail.checkReady"
												: "retail.checkMissing",
										)}
									</li>
									<li data-ready={evidenceValidation.checks.method}>
										{t("retail.evidenceMethod")}:{" "}
										{t(
											evidenceValidation.checks.method
												? "retail.checkReady"
												: "retail.checkMissing",
										)}
									</li>
									<li data-ready={evidenceValidation.checks.period}>
										{t("retail.evidencePeriod")}:{" "}
										{t(
											evidenceValidation.checks.period
												? "retail.checkReady"
												: "retail.checkMissing",
										)}
									</li>
									<li data-ready={evidenceValidation.checks.source}>
										{t("retail.evidenceSourceInput")}:{" "}
										{t(
											evidenceValidation.checks.source
												? "retail.checkReady"
												: "retail.checkMissing",
										)}
									</li>
									<li data-ready={evidenceValidation.checks.coverage}>
										{t("retail.evidenceCoversSelected")}:{" "}
										{t(
											evidenceValidation.checks.coverage
												? "retail.checkReady"
												: "retail.checkMissing",
										)}
									</li>
								</ul>
								{draftEvidence.status !== "unavailable" && (
									<div>
										<button
											type="button"
											className="btn btn-quiet btn-sm"
											onClick={() => {
												setEvidenceDraft(emptyEvidenceDraft);
												setShowResult(false);
											}}
										>
											{t("retail.evidenceClear")}
										</button>
									</div>
								)}
							</div>
						</details>
					</section>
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
						<ScenarioSensitivityPanel
							grid={sensitivityGrid}
							criteria={sensitivityCriteria}
							provinceNames={Object.fromEntries(
								chosen.map((profile) => [profile.id, profile.displayName]),
							)}
							exploratory={exploratorySensitivity}
						/>
						{!result.ok && (
							<div role="status" className="decision-result">
								<strong>{t("retail.assessUnavailable")}</strong>
								<ul>
									{readStatus === "unavailable" && (
										<li>{t("decision.evidenceReadUnavailable")}</li>
									)}
									{result.reasons.map((reason) => (
										<li
											key={`${reason.code}-${"criterion" in reason ? reason.criterion : "code"}`}
										>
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
								disabled={!result.ok}
								onClick={() => {
									setShowResult(true);
									setSetChangedNotice(false);
								}}
							>
								{t("retail.assess")}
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
							{chosen.length > 0 && (
								<button
									type="button"
									className="btn btn-secondary"
									onClick={() => {
										window.dispatchEvent(
											new CustomEvent(ECOM_OPEN_CHAT_EVENT, {
												detail: {
													prompt:
														locale === "vi"
															? `Phân tích STP cho các tỉnh ${chosen.map((p) => p.displayName).join(", ")} trong ngành ${sector || "retail"} và phân khúc ${targetSegment}. Hãy đưa ra Segmentation–Targeting–Positioning, trích dẫn dữ liệu đã công bố và nêu rõ các khoảng trống dữ liệu cần kiểm chứng.`
															: `Analyze segmentation, targeting and positioning (STP) for ${chosen.map((p) => p.displayName).join(", ")} in the ${sector || "retail"} sector${targetSegment ? ` for the segment “${targetSegment}”` : ""}. Cite published data and identify gaps that need verification.`,
												},
											}),
										);
									}}
								>
									{locale === "vi"
										? "Hỏi trợ lý về STP"
										: "Ask assistant about STP"}
								</button>
							)}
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
										onClick={exportExecutiveBrief}
									>
										{t("brief.exportMarkdown")}
									</button>
									<button
										type="button"
										className="text-button"
										onClick={printScenario}
									>
										{t("brief.printA4")}
									</button>
									<button
										type="button"
										className="text-button"
										onClick={() => exportUnifiedDossier("md")}
									>
										{locale === "vi"
											? "Xuất hồ sơ (.md)"
											: "Export dossier (.md)"}
									</button>
									<button
										type="button"
										className="btn btn-quiet btn-sm"
										onClick={() => exportUnifiedDossier("json")}
									>
										{locale === "vi"
											? "Xuất hồ sơ (.json)"
											: "Export dossier (.json)"}
									</button>
									<button
										type="button"
										className="btn btn-primary btn-sm"
										onClick={openPdfReport}
									>
										{locale === "vi" ? "Xuất báo cáo PDF" : "Export PDF report"}
									</button>
								</>
							)}
						</div>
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
						{showResult && result.ok && (
							<div role="status" className="decision-result">
								<p>{t("retail.scoreRelative")}</p>
								<p className="whatif-warning">
									{t("decision.sensitivityWarning")}
								</p>
								{result.results.map((item) => (
									<article key={item.id}>
										<h3>
											{t("retail.scoreHeading", {
												name: item.name,
												score: formatNumber(item.score),
											})}
										</h3>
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
												</li>
											))}
										</ul>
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
										{whatIfResult.reasons.map((reason) => (
											<li
												key={`${reason.code}-${"criterion" in reason ? reason.criterion : "code"}`}
											>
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
										jumpToSection("contact-title");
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
							<MarketActorsPanel
								sector={sector}
								sectorLabel={t(activeScenario.labelKey)}
								selectedProvinces={chosen.map((profile) => ({
									id: profile.id,
									code: profile.code,
									displayName: profile.displayName,
								}))}
								actors={marketActors}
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
			<ExecutivePdfReport
				open={pdfOpen}
				onClose={() => setPdfOpen(false)}
				sector={sector || "retail"}
				targetSegment={targetSegment}
				provinces={provinces}
				chosenProvinces={chosen}
				whitespaceRows={whitespaceRows}
				surveyStudies={surveyRead.status === "ok" ? surveyRead.studies : []}
				customerRecords={pdfCustomerRecords}
			/>
		</div>
	);
}
