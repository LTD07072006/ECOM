/**
 * So sánh mặt bằng — một mô hình phân tích thống nhất cho kết luận đầu trang
 * (P0.4), ma trận 4×5 & biểu đồ đa bán kính (P1.1), bố cục gọn với tab theo
 * nhóm, chọn cặp A/B/C và chuyển khung mobile (P1.2), ngưỡng tài chính & dòng
 * tiền tích lũy 12/24/36 tháng (P1.3), cùng vùng đi bộ 5/10/15 phút nghiêm ngặt
 * và chuyển Thực địa không lộ chi phí (P1.4).
 *
 * Every number on this page is either counted from the published layers or typed
 * by the reader. The page never supplies a rent, a price, an order count or a
 * revenue forecast, and it never turns a missing input into a zero: a gap reads
 * as a named gap.
 */

"use client";

import Image from "next/image";
import {
	type ComponentType,
	type KeyboardEvent,
	useCallback,
	useEffect,
	useMemo,
	useReducer,
	useRef,
	useState,
} from "react";

import { formatNumber } from "../../../lib/i18n";
import {
	buildCompareAnalysis,
	type CompareAnalysis,
	type CompareSiteFinanceSummary,
	type CompareSiteInput,
	type MatrixCell,
	type SiteLetter,
} from "../compare-analysis";
import {
	blankFinance,
	buildCumulativeCashFlow,
	buildRentOrdersMatrix,
	type CapexBreakdown,
	type CashFlowHorizon,
	type CompareFinance,
	cashFlowHorizons,
	compareFinanceSensitivity,
	computeInvestmentMetrics,
	draftGaps,
	evaluateOrderScenarios,
	type FinanceDraft,
	type FinanceField,
	type FinanceReadout,
	financeFields,
	financeReadout,
	HUE_DEFAULT_FLOOD_CLOSURE_DAYS,
	HUE_RAMP_UP_PRESET,
	HUE_SEASONALITY_NOTE,
	HUE_SEASONALITY_PRESET,
	maxDaysPerMonth,
	ordersToMatchOrBeat,
	parseFinanceDraft,
	rankFinance,
	reversalBetween,
	type ScenarioEvaluationCell,
	SURPLUS_BASIS_NOTE,
	summarizeCapexBreakdown,
} from "../compare-finance";
import {
	CANNIBALIZATION_DISCLAIMER,
	circleOverlap,
	estimateCannibalization,
	sharedPoints,
} from "../compare-geometry";
import {
	checkWalkingIsochroneAvailability,
	computeIsochroneOverlap,
	countFeaturesInIsochrone,
	createWalkingIsochroneSession,
	type IsochroneFeatureCounts,
	WALKING_ISOCHRONE_MINUTES,
	WALKING_SCORING_NOTE,
	type WalkingIsochroneAvailability,
	type WalkingIsochroneFetchResult,
	type WalkingIsochroneMinutes,
} from "../compare-isochrone";
import {
	competitorSampleMinimum,
	type Industry,
	industries,
	industryLabel,
	matchesIndustry,
} from "../competition";
import {
	DASYMETRIC_PREVIEW_VERSION,
	estimateDasymetricCirclePopulation,
} from "../dasymetric-population";
import compareCasesBundle from "../demo-cases/compare-cases.json";
import { DemoCaseBar } from "../demo-cases/DemoCaseBar";
import {
	type CompareChannelDemoState,
	type CompareDemoState,
	type HueDemoCase,
	parseDemoCaseJson,
	validateCompareDemoState,
} from "../demo-cases/schema";
import { useMasterDemoAutoApply } from "../demo-cases/storage";
import {
	type ComparePaneCamera,
	formatMeasureArea,
	formatMeasureDistance,
	nudgeByMeters,
	type OpenLayersBasemap,
	OpenLayersCompareMap,
	type PaneMeasurement,
} from "../engines/OpenLayersCompareMap";
import {
	CumulativeCashFlowChart,
	type CumulativeCashFlowSiteSeries,
	SiteMultiRadiusChart,
	SiteRadarChart,
	TornadoSensitivityChart,
} from "../HueCharts";
import { opportunityPoints } from "../hue-analytics";
import type { HueMapMode } from "../hue-basemap";
import { campusesForWards } from "../hue-ward-context";
import {
	computeLocalRoadWalkingIsochrone,
	type LocalWalkingIsochroneResult,
} from "../local-walking-isochrone";
import {
	geometryDeficit,
	profileTotals,
	publishedGeometryKm2,
	yearbookFigures,
} from "../market-report";
import type { Data, Layer, MapEngine, MapProps, PointMode } from "../model";
import {
	businessCounts,
	type Coordinates,
	coordinatesOf,
	distanceKm,
	osmSnapshot,
	poiGroup,
	pointProperties,
} from "../points";
import {
	ACCESS_V3_FORMULA_VERSION,
	compareAccessV3,
} from "../site-access-sensitivity";
import {
	compareDemandNormalization,
	DEMAND_NORM_FORMULA_VERSION,
	DEMAND_SUB_WEIGHT_PRESETS,
	type DemandSubWeights,
} from "../site-demand-sensitivity";
import { precomputedSamples, SITE_REFERENCE_COVERAGE } from "../site-index";
import { type TopRun, topRunKey } from "../site-ranking";
import {
	compareSiteRadii,
	defaultSiteWeights,
	type PillarKey,
	type Pillars,
	ROAD_DISTANCE_NOTE,
	SITE_REFERENCE_UNIT_DESCRIPTION,
} from "../site-score";
import { sensitivityLabel, sensitivityWeights } from "../site-sensitivity";
import type { WemapMap } from "../wemap-map";
import "./compare.css";
import { CASE_STUDY_CENTERS, CASE_STUDY_META } from "../case-study-data";
import { buildTopOnlyResearchAddon } from "../report/compare-snapshot";
import { ExportPdf } from "../report/ExportPdf";
import {
	buildExecutiveSummary,
	buildResearchReportAddon,
	buildScopeKey,
	buildSixQuestions,
	competitorMeasure,
	competitorOverlap,
	createDefaultBrief,
	createWeightVersion,
	type DecisionCandidate,
	DecisionHistoryPanel,
	type DecisionSnapshot,
	EvidenceDrawer,
	type EvidenceGroupKey,
	ExecutiveSummaryCard,
	evaluateCandidate,
	filterObservationsByScope,
	getSiteEvidence,
	loadResearchConsent,
	MarketDepthPanel,
	type OutcomeRecord,
	type ResearchBrief,
	ResearchBriefCard,
	type ResearchScope,
	type ShortlistAction,
	type SummaryEvidenceRef,
	saveResearchConsent,
	selectObservationMetrics,
	selectResearchEvidenceSummary,
	selectSiteEvaluationInput,
	useResearchFlowState,
	VerificationPanel,
	type WeightVersionRecord,
} from "../research-flow";
import {
	hasUpdatedEvidence,
	snapshotEvidence,
} from "../research-flow/decision-log";
import {
	deriveSummaryDecision,
	resolveDeferBothReason,
} from "../research-flow/ExecutiveSummaryCard";
import { SiteMarkets } from "../research-flow/SiteMarkets";
import {
	importFinance,
	resolveSiteScenario,
	scenarioSensitivity,
} from "../research-flow/scenario";
import type { PrimaryObservation } from "../research-flow/surveys";
import {
	buildTopThreeExplainability,
	type TopThreeCandidateItem,
} from "../top-three-explainability";
import { CaseStudyEvidenceSection } from "./CaseStudyEvidenceSection";
import { ChannelFinancePanel } from "./ChannelFinancePanel";
import { allSources, sourceBucket } from "./customers-analysis";
import {
	compareFieldworkAction,
	customStopId,
	defaultSiteChecklist,
} from "./fieldwork-plan";
import { formatPointDDCompact, placeDetail } from "./point-readout";
import { StudyPointReadout } from "./StudyPointReadout";
import { demoCenters, type StudyProps } from "./study";
import { TopSitesPanel } from "./TopSitesPanel";
import { TopThreeVerdictCard } from "./TopThreeVerdictCard";

function siteHeading(site: CompareAnalysis["sites"][number]) {
	return `${site.letter} · ${site.name} · ${formatPointDDCompact(site.coords)}`;
}

const letters: readonly SiteLetter[] = ["A", "B", "C"];
const maxSites = 3;
/** One shared empty circle list, so an empty pane keeps one prop identity. */
const noCenter: Coordinates[] = [];
/** The four comparison radii in km: 250 / 500 / 750 / 1,000 m. */
const radiusOptions = compareSiteRadii;
/** The demo journey's one-time budget, in đồng (demo framing only). */
const demoBudgetVnd = 500_000_000;
/** Step sizes in metres for fine N/S/E/W site nudging. */
const nudgeMeterOptions = [5, 20, 50, 100] as const;
export type PaneEngine = "openlayers" | "maplibre" | "wemap";
const modeChoices = ["light", "dark", "3d"] as const;
/** Rent shocks the sensitivity grid draws, in percent. */
const rentShocks = [0, 10, 20, 30] as const;
const amenityGroups = ["education", "lodging", "tourism"] as const;
const pairOptions: readonly (readonly [number, number])[] = [
	[0, 1],
	[0, 2],
	[1, 2],
];

type CompareTabId =
	| "overview"
	| "market"
	| "access"
	| "finance"
	| "risks"
	| "report";

const sectionTabs: Partial<Record<string, CompareTabId>> = {
	"compare-map-stage": "overview",
	"top-sites-panel": "overview",
	"study-compare-table": "overview",
	"compare-why-score": "overview",
	"compare-matrix": "overview",
	"study-compare-radar": "market",
	"study-compare-overlap": "market",
	"compare-walking-heading": "access",
	"study-compare-finance": "finance",
	"channel-finance-title": "finance",
	"compare-cashflow-heading": "finance",
	"hue-compare-report": "report",
};
function revealSection(id: string) {
	requestAnimationFrame(() => {
		const target = document.getElementById(id);
		if (!target) return;
		for (let el: HTMLElement | null = target; el; el = el.parentElement) {
			if (el instanceof HTMLDetailsElement) el.open = true;
		}
		target.tabIndex = -1;
		target.focus({ preventScroll: true });
		target.scrollIntoView({ block: "start" });
	});
}

const compareTabIds: readonly CompareTabId[] = [
	"overview",
	"market",
	"access",
	"finance",
	"risks",
	"report",
];

type AppliedConfigBackup = {
	localRadiusOverride: number | null;
	weightsDraft: Record<keyof Pillars, string> | null;
	appliedRadiusKm: number;
	appliedWeightsLabel: string;
	source: "reversal" | "matrix";
};

/**
 * The published sources and licences the printable report cites. Labels are
 * proper names, so both locales print the same line; the licence is what
 * decides whether the layer may be republished at all.
 */
const reportSources = [
	{
		label: "NQ 1675/NQ-UBTVQH15 — 40 units at ward level",
		url: "https://xaydungchinhsach.chinhphu.vn/toan-van-nghi-quyet-so-1675-nq-ubtvqh15-sap-xep-cac-dvhc-cap-xa-cua-thanh-pho-hue-nam-2025-119250616195617897.htm",
		license: "public document",
	},
	{
		label: "Huế city portal — statistical yearbook",
		url: "https://hue.gov.vn/",
		license: "portal figures",
	},
	{
		label: "GSO PX-Web — PL.V02.01, PL.V05.01, PL.V08.01",
		url: "https://www.nso.gov.vn/px-web-2/?pxid=PLV0201",
		license: "statistics office tables",
	},
	{
		label: "OCHA COD-AB Việt Nam — published boundaries",
		url: "https://data.humdata.org/dataset/cod-ab-vnm",
		license: "CC BY 3.0 IGO",
	},
	{
		label: "Overture Maps — places theme",
		url: "https://docs.overturemaps.org/guides/places/",
		license: "CDLA-Permissive-2.0 / Apache-2.0",
	},
	{
		label: "OpenStreetMap",
		url: "https://www.openstreetmap.org/copyright",
		license: "ODbL",
	},
	{
		label: "GIS Huế layer 191 metadata — not released",
		url: "https://gishue.hue.gov.vn/server/rest/services/BanDoNenHC_2026/BanDoNenHanhChinh_TPHue_2026_Final/MapServer/191?f=json",
		license: "no redistribution licence found",
	},
] as const;

const unusableReadout = financeReadout(blankFinance);

type FieldRow = { field: FinanceField; kind: "money" | "count"; max?: number };
const fieldRows: readonly FieldRow[] = [
	{ field: "rent", kind: "money" },
	{ field: "fitOut", kind: "money" },
	{ field: "payroll", kind: "money" },
	{ field: "utilities", kind: "money" },
	{ field: "operations", kind: "money" },
	{ field: "price", kind: "money" },
	{ field: "variableCost", kind: "money" },
	{ field: "days", kind: "count", max: maxDaysPerMonth },
	{ field: "orders", kind: "count" },
];

const copy = {
	vi: {
		/* P0.4 verdict */
		verdictKicker: "Kết luận sàng lọc nhanh",
		verdictBadge: {
			empty: "Chưa chọn điểm",
			single: "Một điểm",
			"roads-unloaded": "Cần tải lớp đường",
			"invalid-weights": "Trọng số chưa hợp lệ",
			uncomparable: "Chưa đủ dữ liệu so hạng",
			tie: "Đồng hạng",
			lead: "Gợi ý khảo sát trước",
		},
		verdictDemoCaveat:
			"Lưu ý mốc mẫu: A (Cà phê Chân Cầu) và B (Mọt) là điểm công cộng tham chiếu, chưa có bằng chứng đang cho thuê.",
		verdictGeneralCaveat:
			"Các điểm chỉ để tham khảo, không xác nhận có mặt bằng cho thuê hay giá thuê thực tế.",
		verdictWhyBtn: "Xem nguyên nhân",
		verdictTryReversalBtn: "Thử đổi thứ hạng",
		verdictFieldworkBtn: "Chuyển sang Thực địa",
		verdictLoadRoadsBtn: "Tải lớp đường",
		thinSampleTitle: "Cảnh báo mẫu mỏng:",
		thinSampleSites:
			"{sites} — dưới {min} điểm cùng ngành trong vòng, chưa đủ để kết luận cạnh tranh thấp.",
		thinSampleHint: "Cần kiểm tra thêm đối thủ tại chỗ trước khi chốt.",
		verdictNextSlotAdd: "Ghim tiếp theo sẽ thêm điểm {slot}.",
		verdictNextSlotReplaceC:
			"Đã đủ 3 điểm A/B/C — ghim mới sẽ thay điểm C (có thể hoàn tác).",
		verdictUndoReplaceC: "Hoàn tác thay điểm C",
		verdictUndoConfigBar:
			"Đang thử cấu hình {radius} · trọng số {weights} (chưa ghi đè bán kính dùng chung và giữ nguyên số tài chính).",
		verdictUndoBtn: "Hoàn tác",
		verdictRestorePrevBtn: "Khôi phục thiết lập trước",

		/* P1.2 tabs & layout */
		tabsAria: "Nhóm phân tích so sánh mặt bằng",
		tabs: {
			overview: "Tổng quan",
			market: "Thị trường",
			access: "Tiếp cận",
			finance: "Tài chính",
			risks: "Rủi ro",
			report: "Báo cáo",
		} as Record<CompareTabId, string>,
		pairSelectorLabel: "Cặp khung hiển thị trên bản đồ đôi",
		mobilePaneLabel: "Chọn khung điểm hiển thị",
		mobileSummaryTitle: "Tóm tắt chênh lệch nhanh",
		toolbarTitle: "Ngành, vùng đếm và điểm so sánh",
		layersAndSitesToggle: "Lớp bản đồ & chỉnh tọa độ A/B/C",

		/* P0.1 / P0.2 explainability */
		whyTitle: "Vì sao có điểm này?",
		whyExpand: "Mở giải thích điểm số",
		whyCollapse: "Thu gọn giải thích điểm số",
		whyHint:
			"Mọi điểm số đều truy được về giá trị gốc, đơn vị, phạm vi không gian, công thức, cỡ mẫu, phiên bản tham chiếu và đóng góp theo trọng số.",
		whyAxis: "Trục",
		whyRaw: "Giá trị gốc & đơn vị",
		whyScope: "Phạm vi & công thức",
		whySample: "Cỡ mẫu & tham chiếu",
		whyPercentile: "Bách phân vị (trước / sau làm tròn)",
		whyContribution: "Đóng góp vào tổng",
		whyInvertedNote:
			"Càng ít điểm cùng ngành được ghi nhận, điểm cạnh tranh càng cao.",
		whyWardComparisonTitle:
			"Phân bổ theo phường (phần dùng chung vs. phần khác nhau)",
		whySharedWards: "Phường dùng chung giữa các điểm",
		whySharedWardsNone: "Không có phường giao chung giữa các vòng đang so.",
		whySharedWardsHint:
			"Các điểm chung một phường chia sẻ cùng mật độ dân cư cấp phường; chênh lệch thực tế đến từ phần giao phường khác (nếu có), cơ sở kinh doanh mẫu, đối thủ và hạ tầng đường trong vòng.",
		whyWardShareLine:
			"{name} ({code}): {share}% diện tích vòng · mật độ {density}/km²",
		whyOutsideShare: "Ngoài ranh phường công bố: {share}% (không cộng dân cư)",
		whyAnchorToggle: "Loại mốc “{name}” khỏi số đối thủ tính điểm",
		whyAnchorExcludedStatus:
			"Đã loại {excluded} mốc khỏi số tính điểm: ghi nhận {matched}, đưa vào tính {counted} (lý do: thay thế cơ sở hiện hữu).",
		whyBroadGroupRef: "Nhóm rộng tham khảo ({group}): {count}",
		whyReferenceMeta:
			"Đơn vị tham chiếu: vòng quanh tâm đại diện của {refSize} phường, xã.",
		demandNormTitle: "So sánh chuẩn hóa độc lập nhu cầu (thử nghiệm)",
		demandNormMeta:
			"So sánh trên n={refSize} phường tham chiếu · tỷ trọng dân cư / cơ sở mẫu.",
		demandNormNote:
			"Chế độ mặc định (gộp dân cư và cơ sở mẫu) vẫn được giữ nguyên. Chế độ thử nghiệm xếp hạng riêng bách phân vị dân cư và cơ sở mẫu trên cùng tập phường tham chiếu. Điểm chỉ phản ánh thứ hạng tương đối trong dữ liệu công bố; không phải doanh thu hay lưu lượng người qua lại.",
		demandNormPresetLabel: "Tỷ trọng dân cư / cơ sở mẫu",
		demandNormColSite: "Điểm",
		demandNormColPPop: "Bách phân vị dân cư",
		demandNormColPSites: "Bách phân vị cơ sở mẫu",
		demandNormColDemandV2: "Nhu cầu (mặc định)",
		demandNormColDemandNorm: "Nhu cầu độc lập",
		demandNormColScoreV2: "Điểm mặc định",
		demandNormColScoreNorm: "Điểm chuẩn hóa",
		demandNormColDelta: "Chênh Δ",
		demandNormSummary:
			"Mặc định: {v2Leader} ({v2Margin}) · Chuẩn hóa độc lập: {normLeader} ({normMargin})",
		demandNormRankChanged: "Đảo hạng giữa mặc định và chuẩn hóa độc lập",
		demandNormRankSame: "Giữ nguyên thứ hạng",
		demandNormSmallMargin:
			"Chênh nhỏ dưới 1 điểm. Nên khảo sát thực địa cả hai điểm đầu bảng trước khi chốt.",
		demandNormNoLeader: "Đồng hạng / chưa đủ điểm",
		demandNormInvalidWeights:
			"Chỉnh ba trọng số chính về đúng tổng 100% để xem so sánh chuẩn hóa độc lập.",

		/* P1.1 4x5 matrix */
		matrixTitle: "Ma trận độ nhạy 4 bán kính × 5 bộ trọng số",
		matrixHint:
			"Bấm một ô hợp lệ để áp dụng ngay bán kính và trọng số lên bản đồ, bảng, radar, kết luận và bản in mà không đổi ngành hay mất số tài chính.",
		matrixRadiusCol: "Bán kính (phường chuẩn)",
		matrixSummaryWins: "{letter} dẫn riêng: {wins}",
		matrixSummaryTies: "Đồng hạng: {ties}",
		matrixSummaryValid: "Cấu hình hợp lệ: {valid}/{total}",
		matrixTie: "Hòa ({letters})",
		matrixMissing: "Thiếu",
		matrixUncomparable: "Không so",
		matrixCellLead: "{letter} +{margin}",
		matrixCellAria:
			"Áp dụng bán kính {radius} với trọng số {weights}: {outcome}",

		/* P1.4 walking isochrone */
		catchmentModeLabel: "Chế độ vùng đếm",
		catchmentRadius: "Bán kính (m/km)",
		catchmentWalking: "Đi bộ 5/10/15 phút",
		walkingMinutesLabel: "Thời gian đi bộ",
		walkingMinuteOption: "{min} phút",
		walkingUnconfiguredNote:
			"Khách hàng chỉ ước tính khoảng cách cục bộ. Mặt bằng cần Valhalla để tính vùng đi bộ theo mạng đường. Bạn vẫn có thể so sánh theo bán kính; không vẽ vòng tròn thay thế.",
		walkingSectionTitle: "Vùng đi bộ theo mạng đường (5 / 10 / 15 phút)",
		walkingLoading: "Đang tải vùng đi bộ {min} phút từ Valhalla…",
		walkingArea: "Diện tích vùng đi bộ",
		walkingOverlapTitle: "Phần giao diện tích vùng đi bộ",
		walkingOverlapShareA: "Tỉ lệ trên vùng {a}",
		walkingOverlapShareB: "Tỉ lệ trên vùng {b}",
		walkingSwitchBack: "Quay lại chế độ bán kính",
		walkingRetry: "Thử tải lại vùng đi bộ",
		walkingStatusOk: "Đa giác thực từ Valhalla (đi bộ)",
		walkingStatusUnconfigured: "Chưa cấu hình Valhalla",
		localWalkingToggle: "Đi bộ theo mạng đường cục bộ (OSM)",
		localWalkingStatusOk: "Mạng đường cục bộ OSM (đi bộ 4,5 km/h)",
		localWalkingNote:
			"Tính trực tiếp trên mạng lưới đường phố nội bộ (tốc độ đi bộ 4,5 km/h), đi theo đường và cầu chứ không băng ngang sông Hương. Chỉ dùng tham khảo, không thay thế chỉ số sàng lọc theo bán kính.",
		localWalkingRoadKm: "Đường tiếp cận",
		localWalkingBridges: "Cầu đã qua",
		localWalkingFailed: "Không tạo được vùng đi bộ cục bộ",
		accessV3Title: "Kiểm tra độ nhạy trục Tiếp cận theo chiều dài đường (km)",
		accessV3Hint:
			"So sánh cách đếm đoạn đường mặc định với cách tính theo chiều dài đường (km) trong vòng, có trọng số theo cấp đường. Chỉ dùng kiểm tra độ nhạy, không thay thế điểm mặc định.",
		accessV3VersionNote: "Tham chiếu {count} tâm phường.",
		accessV3AccessV2: "Tiếp cận mặc định (%)",
		accessV3AccessV3: "Theo chiều dài đường (%)",
		accessV3ClippedKm: "Km trong vòng",
		accessV3ExcludedKm: "Km ngoài mặc định",
		accessV3ScoreDelta: "Δ điểm tổng",
		accessV3RankChanged:
			"Đổi thứ hạng dẫn đầu (mặc định: {v2} → theo km: {v3})",
		accessV3RankSame: "Giữ nguyên thứ hạng dẫn đầu ({leader})",
		dasymetricTitle: "Tham khảo phân bổ dân số theo mật độ đường và địa điểm",
		dasymetricHint:
			"Giữ nguyên tổng dân số từng phường nhưng dồn trọng số vào các ô có đường và địa điểm thay vì trải đều theo diện tích. Chỉ để tham khảo, không thay thế điểm mặc định.",
		dasymetricVersionNote: "Trạng thái dữ liệu đường: {roads}",
		dasymetricRoadsLoaded: "đã nạp đường OSM",
		dasymetricRoadsMissing: "chưa nạp đường (tạm dùng phân bổ đều)",
		dasymetricUniform: "Phân bổ đều (người)",
		dasymetricWeighted: "Theo mật độ đường & POI (người)",
		dasymetricDelta: "Chênh lệch",
		dasymetricActiveShare: "Tỉ lệ ô hoạt động",
		campusCalloutTitle: "Cụm Đại học Huế lân cận (bối cảnh vĩ mô)",
		walkingFieldworkTitle: "Khảo sát thực địa từ kết quả so sánh",
		walkingFieldworkHint:
			"Mang các điểm A/B/C kèm tọa độ, ngành, bán kính và danh mục kiểm chứng mặt tiền sang Thực địa. Mọi số liệu tài chính riêng tư KHÔNG bao giờ được gửi qua URL hay bộ nhớ chuyển tiếp.",

		/* Controls & map */
		controls: "Điều khiển so sánh",
		loadDemo: "Nạp A/B mẫu",
		demoNote:
			"Hai mốc công cộng trong dữ liệu: A – Cà phê Chân Cầu (107,5616013; 16,4539007) và B – Mọt (107,5983449; 16,4695754). Đây là mốc so sánh, không phải mặt bằng đang cho thuê.",
		startPick: "Bấm bản đồ để thêm điểm",
		stopPick: "Đang chọn điểm: bấm để tắt",
		pickNote:
			"Khi bật, mỗi lần bấm trên khung bản đồ thêm điểm tiếp theo (A → B → C); đủ ba điểm thì thay điểm C.",
		frame: "Căn lại A/B",
		frameHint:
			"Hai khung giữ cùng mức phóng và cùng bán kính, còn khung nhìn dịch theo nhau.",
		zoomIn: "Phóng to",
		zoomOut: "Thu nhỏ",
		radius: "Bán kính vòng",
		radiusShared:
			"Chọn bán kính ở thanh này sẽ đồng bộ với các trang nghiên cứu khác trong cùng phiên.",
		industry: "Ngành so sánh",
		tableScope: "Dòng “{term}” đếm đúng ngành {industry} trong vòng {radius}.",
		broadScopeNote:
			"Nhóm rộng tham khảo đếm cả nhóm {sector} trong cùng bán kính {radius}; điểm tổng hợp và radar dùng riêng ngành {industry} (không dùng thay thế).",
		roadsGate:
			"Cần nạp mạng đường phố Huế (1 lần) để chấm điểm Tiếp cận và vẽ Biểu đồ Radar 3 trục.",
		roadsGateAction: "Tải lớp đường ngay",
		layers: "Lớp trên bản đồ",
		competition: "Cùng ngành (đối thủ)",
		amenities: "Tiện ích: trường, lưu trú, tham quan",
		companies: "Cơ sở kinh doanh mẫu",
		roads: "Đường phố (hiển thị nét đường)",
		loadRoads: "Tải lớp đường",
		roadsNote: "Lớp đường gồm 30.444 đoạn, chỉ tải khi cần để trang mở nhanh.",
		roadsHiddenKeepScore:
			"Ẩn nét đường sau khi đã tải chỉ thay đổi hiển thị bản đồ, không làm mất điểm đã tính.",
		heat: "Nền nhiệt mật độ",
		mode: "Nền và góc nhìn (MapLibre, WeMap)",
		light: "Sáng",
		dark: "Tối",
		"3d": "3D",
		sites: "Điểm so sánh (tối đa ba)",
		site: "Điểm",
		addSecond:
			"Chưa có điểm thứ hai. Nạp A/B mẫu, hoặc bấm bản đồ khi đã bật chế độ chọn điểm.",
		remove: "Bỏ điểm",
		lat: "Vĩ độ",
		lon: "Kinh độ",
		nudgeUp: "Dịch lên bắc",
		nudgeDown: "Dịch xuống nam",
		nudgeLeft: "Dịch sang tây",
		nudgeRight: "Dịch sang đông",
		panePrefix: "Khung",
		engineToggle: "Động cơ bản đồ",
		engineOpenLayers: "OpenLayers Vệ tinh",
		engineOpenLayersName: "OpenLayers",
		engineMapLibre: "MapLibre",
		engineWeMap: "WeMap",
		engineWemapUnavailable: "Thiếu cấu hình WeMap trên máy chủ.",
		engineFailure: "Không tải được {engine}. Đã quay lại {fallback}.",
		engineRetry: "Thử lại",
		engineLoading: "Đang tải bản đồ…",
		linkPanes: "Đồng bộ hai khung",
		nudgeMeters: "Bước dịch",
		utm48n: "UTM 48N",
		modeHint: "Áp dụng cho khung MapLibre và WeMap.",

		/* Table */
		tableTitle: "Bảng so sánh song song",
		tableHint:
			"Mỗi cột là một điểm, cùng bán kính và cùng ngành. Số đếm lấy từ các lớp đã công bố; dấu — là thiếu dữ liệu, khác với số 0.",
		tableColumn: "Chỉ tiêu",
		competitorsRow: "Đối thủ cùng ngành trong vòng",
		sameCategoryRow: "Điểm cùng loại trong vòng",
		broadGroupRow: "Nhóm rộng tham khảo ({group})",
		density: "Điểm ghi nhận mỗi km²",
		poiSample: "POI mọi nhóm",
		companySample: "Cơ sở kinh doanh mẫu trong vòng",
		companyReview: "Cơ sở cần duyệt",
		supportEducation: "Trường học",
		supportLodging: "Lưu trú",
		supportTourism: "Tham quan",
		majorRoad: "Đường chính gần nhất",
		roadSegments: "Đoạn đường chính / nội bộ",
		wardShareRow: "Phường giao vòng",
		wardOtherLabel: "Phường khác: {share}%",
		wardMoreToggle: "Xem thêm (+{count} phường)",
		wardRoundingResidual: "Sai số làm tròn: ±{share}%",
		wardOutsideBoundary:
			"Ngoài ranh phường công bố: {share}% (không cộng dân cư)",
		clearance: "Cách biên thành phố",
		beyond: "Vòng vượt ra ngoài ranh thành phố",
		score: "Chỉ số sàng lọc",
		notScored: "Chưa chấm điểm",
		gapMissing: "Thiếu lớp dữ liệu",
		gapOutside: "Ngoài ranh thành phố",
		gapSparse: "Mẫu tham chiếu quá mỏng",
		gapRadius: "Bán kính chưa có bộ tham chiếu",
		gapWeights: "Trọng số chưa đủ 100%",
		sparseNote:
			"Dưới 10 điểm cùng ngành ghi nhận: đọc là mẫu mỏng, không phải thị trường trống.",

		/* Overlap & radar */
		intersectionTitle: "Phần giao của hai vòng",
		intersectionHint:
			"Diện tích giao tính trên cùng bán kính. Điểm chung là số điểm nằm trong cả hai vòng, mỗi điểm đếm một lần; đây là hình học, không phải vùng khách chung.",
		intersectionPair: "Cặp",
		intersectionDistance: "Khoảng cách hai tâm",
		intersectionArea: "Diện tích giao",
		intersectionShare: "Tỉ lệ của một vòng",
		intersectionPoints: "Điểm chung",
		intersectionNone: "Chưa đủ hai điểm để tính phần giao.",
		radarTitle: "Trọng số và radar ba trục",
		radarHint:
			"Đổi trọng số tận dụng số thô hiện có (không tải lại đường hay dựng lại bản đồ). Radar vẽ bách phân vị theo đúng ngành đang chọn.",
		percentileCaveat:
			"Lưu ý: bách phân vị chỉ xếp hạng tương đối trong tập phường tham chiếu của bộ dữ liệu này, KHÔNG phải dự báo doanh thu, lưu lượng khách hay xác suất thành công.",
		demandPopLabel: "Dân cư ước tính",
		demandPopUnit: "người",
		demandSitesLabel: "Cơ sở mẫu",
		demandSitesUnit: "cơ sở mẫu",
		demandReviewExcluded: "loại {count} cần duyệt",
		demandMeta: "So với {refSize} phường tham chiếu · trọng số {weight}%",
		matrixCoverageNote:
			"Số phường tham chiếu theo bán kính: 500 m–2 km có {r500} phường ({total} phường công bố, loại {noPoiCount} phường không có POI: {noPoiNames}). Riêng 250 m còn {r250} phường (loại thêm {noRoadCount} phường không có đoạn đường trong vòng 250 m: {noRoadNames}).",
		matrixCoverageFallback:
			"Số phường tham chiếu theo bán kính: 500 m–2 km có {r500} phường ({total} phường công bố, loại {noPoiCount} phường do không có POI trong phường). Riêng 250 m còn {r250} phường (loại thêm {noRoadCount} phường do không có đoạn đường trong vòng 250 m).",
		weights: "Trọng số nhu cầu / cạnh tranh / tiếp cận",
		demand: "Chỉ báo nhu cầu",
		competitionShort: "Cạnh tranh",
		access: "Tiếp cận",
		weightsSum: "Tổng trọng số phải đúng 100% (hệ thống không tự chia lại).",
		weightsInvalidWarning:
			"Trọng số hiện tại không hợp lệ: cần ba số không âm có tổng đúng 100%.",
		accessTitle: "Hạ tầng đường và tiếp cận",
		accessHint:
			"Tách biệt khoảng cách hình học tới tim đường chính gần nhất với số đoạn đường công bố trong vòng.",

		/* P1.3 Finance */
		financeTitle: "Hòa vốn trên số bạn nhập",
		financeHint:
			"Chi phí cố định tháng gồm thuê, lương, điện nước và vận hành khác. Fit-out là khoản một lần nên không cộng vào chi phí tháng. Đơn hòa vốn mỗi ngày làm tròn lên; thiếu đầu vào thì dừng, không đoán số.",
		budgetNote:
			"Chế độ minh họa ngân sách 500.000.000 ₫ (chỉ dùng tham khảo, không tự điền vào dữ liệu thật): fit-out A chiếm {share}.",
		fieldLabels: {
			rent: "Thuê mặt bằng mỗi tháng",
			fitOut: "Fit-out một lần",
			payroll: "Lương mỗi tháng",
			utilities: "Điện nước mỗi tháng",
			operations: "Vận hành khác mỗi tháng",
			price: "Giá bình quân mỗi đơn",
			variableCost: "Chi phí biến đổi mỗi đơn",
			days: "Ngày mở mỗi tháng",
			orders: "Đơn mỗi ngày",
		} as Record<FinanceField, string>,
		depositLabel: "Tiền cọc thuê (hoàn lại — tách khỏi vận hành)",
		depositRefundToggle: "Giả định hoàn cọc ở tháng cuối kỳ",
		scenarioLow: "Đơn mỗi ngày — kịch bản thấp (bỏ trống = chưa nhập)",
		scenarioHigh: "Đơn mỗi ngày — kịch bản cao (bỏ trống = chưa nhập)",
		derivedTitle: "Kết quả tính từ đầu vào trên",
		monthlyFixed: "Chi phí cố định mỗi tháng",
		contribution: "Biên đóng góp mỗi đơn",
		breakEvenPerDay: "Đơn hòa vốn mỗi ngày",
		breakEvenMonth: "Đơn hòa vốn mỗi tháng",
		surplusMonth: "Thặng dư mỗi tháng (theo chi phí đã nhập)",
		maxRent: "Thuê tối đa còn hòa vốn",
		rentHeadroom: "Khoản dư thuê mỗi tháng",
		paybackMonths: "Số tháng trả lại fit-out",
		leader: "Đứng đầu theo khoản dư thuê",
		leaderNeedTwo:
			"Cần ít nhất hai điểm đủ đầu vào để xếp hạng; một điểm không phải người dẫn.",
		leaderTie: "Đồng hạng theo khoản dư thuê",
		problems: {
			finite: "Có ô không phải số.",
			negative: "Có ô âm.",
			price: "Chưa nhập giá bình quân mỗi đơn.",
			contribution:
				"Biên đóng góp không dương: giá không lớn hơn chi phí biến đổi.",
			days: "Ngày mở mỗi tháng phải là số nguyên từ 1 đến 31.",
		} as Record<string, string>,
		gaps: "Còn thiếu ô: {fields}",
		thresholdTitle:
			"Ngưỡng đơn đối chiếu: B phải bán bao nhiêu đơn/ngày để vượt A nếu A giữ nguyên?",
		thresholdHint:
			"Giữ nguyên thặng dư tháng của điểm mốc (A) và tìm số đơn/ngày tối thiểu của điểm đối chiếu (B). Phép tính này khác với thay đổi đồng thời cả hai điểm.",
		thresholdPairHeading:
			"{target} so với mốc {baseline} (giữ nguyên {baseline})",
		thresholdExactMatch:
			"Đạt {orders} đơn/ngày để bằng chính xác {baseline} (thặng dư tháng: {surplus}).",
		thresholdFractionalMatch:
			"Đạt {orders} đơn/ngày để không thấp hơn {baseline} (ngưỡng chính xác {exact} là số phân số nên không đồng hạng; thặng dư: {surplus}).",
		thresholdBeat:
			"Đạt {orders} đơn/ngày để vượt hẳn {baseline} (thặng dư tháng: {surplus}; chênh {delta} đơn/ngày so với mức hiện nhập).",
		thresholdBothLosing:
			"Cảnh báo: cả {baseline} và {target} đều đang lỗ ở ngưỡng này — vượt điểm mốc KHÔNG có nghĩa là có lãi.",
		thresholdTargetLosingBeat:
			"Lưu ý: ngay tại mức vượt {baseline}, thặng dư tháng của {target} vẫn âm ({surplus}).",
		cashFlowSectionTitle: "Dòng tiền tích lũy 12 / 24 / 36 tháng",
		cashFlowHorizonLabel: "Kỳ theo dõi dòng tiền",
		cashFlowHorizonOption: "{months} tháng",
		cashFlowUnmodeledNote:
			"Các khoản chưa mô hình hóa trừ khi tự cộng vào chi phí vận hành: thuế (GTGT/TNDN/khoán), khấu hao tài sản, lãi vay, hao hụt nguyên liệu, biến động mùa vụ.",
		scenarioTitle: "Ba kịch bản số đơn mỗi ngày",
		scenarioHint:
			"Kịch bản thấp và cao chỉ tính khi bạn nhập số hợp lệ; ô bỏ trống hiển thị “Chưa nhập”, tuyệt đối không tự coi là 0.",
		scenarioRow: { low: "Thấp", base: "Cơ sở", high: "Cao" },
		scenarioPass: "Đạt hòa vốn",
		scenarioFail: "Thiếu {orders} đơn/ngày",
		scenarioBlank: "Chưa nhập",
		scenarioInvalid: "Số không hợp lệ",
		sensitivityTitle: "Độ nhạy theo mức thuê",
		sensitivityHint:
			"Mỗi dòng áp cùng một mức tăng thuê cho các điểm, giữ nguyên mọi đầu vào khác. Ô in đậm là điểm cần ít đơn hòa vốn nhất ở dòng đó.",
		sensitivityCell: "{orders} đơn/ngày",
		rentShocks: "Mức thuê",
		problemLabel: "Đầu vào",
		inputsOk: "Đủ đầu vào",
		reversalTitle: "Điều kiện đảo thứ hạng (biến động đồng thời)",
		reversalHint:
			"Tính từ chính các ô đã nhập: mức tăng/giảm thuê chung, hoặc mức đơn mỗi ngày chung, tại đó hai điểm bằng nhau.",
		reversalRent: "Đảo khi thuê {value}",
		reversalRentNone: "Không đảo trong khoảng thuê ≥ 0",
		reversalOrders: "Đảo khi cả hai cùng bán {value} đơn/ngày",
		reversalOrdersNone: "Không đảo theo số đơn: biên mỗi ngày bằng nhau",
		reversalGap: "Chưa đủ đầu vào cho cả hai điểm.",

		/* Risks */
		risksTitle: "Cảnh báo phiên hiện tại theo từng điểm",
		risksNone:
			"Không có cảnh báo chặn nào ngoài các giới hạn phương pháp bên dưới.",

		/* Report */
		reportTitle: "Bản in bằng chứng",
		reportHint: "Tải PDF hoặc in kết quả kèm số liệu, nguồn và giới hạn.",
		print: "In bản bằng chứng",
		reportVerdict: "Kết luận đầu trang (đồng bộ)",
		reportScope: "Phạm vi đã dùng",
		reportVersions: "Phiên bản mô hình & đơn vị tham chiếu",
		reportInputs: "Đầu vào tài chính đã nhập",
		reportCashFlowHorizon: "Kỳ dòng tiền & các khoản chưa tính",
		reportGeometry: "Hình học được phép công bố",
		reportNoGeometry:
			"Chưa tải lớp ranh giới nên chưa đo được hình học đã công bố.",
		reportGeometryValue:
			"{geometry} km² đo trên ranh giới OCHA COD-AB (CC BY 3.0 IGO), niên giám ({yearbook} km²) trừ diện tích đo: {deficit} km² ({percent}%). Đây là chỉ dấu trên hình đã lược điểm, không phải diện tích địa chính. Lớp GIS Huế 191 không được phát hành: chưa tìm thấy giấy phép tái phân phối và chưa xác minh đơn vị nào.",
		reportPopulation: "Dân số — hai nguồn, không quy đổi",
		reportNoPopulation:
			"Chưa tải hồ sơ phường, xã nên chưa cộng được số dân cư.",
		reportPopulationValue:
			"Niên giám thống kê dẫn trên cổng thành phố: {yearbook} người. Hồ sơ sắp xếp đơn vị hành chính cộng {wards} đơn vị: {population} người, {area} km². Hai số đo hai khái niệm khác nhau; bản in không cộng, không đổi và không chia tỉ lệ giữa chúng.",
		reportCompetition: "Cạnh tranh đã ghi nhận",
		reportCompetitionValue:
			"Số điểm cùng ngành, POI trong vòng và cơ sở kinh doanh mẫu nằm ở bảng so sánh phía trên. Đó là số điểm trong ảnh chụp, không phải pháp nhân, không phải số cơ sở đang mở và không phải doanh thu.",
		reportFinance: "Tài chính",
		reportFinanceAssumption:
			"Mọi số tài chính là giả định người xem tự nhập, không phải bằng chứng thị trường.",
		reportSensitivity: "Độ nhạy thứ hạng theo trọng số",
		reportSensitivityHint:
			"Chấm lại cùng dữ liệu và bán kính dưới năm bộ trọng số cố định. Hạng chỉ so trong từng bộ; điểm không chấm được ghi thiếu chứ không xếp cuối; điểm bằng nhau chia cùng hạng.",
		reportWins: "Số bộ dẫn đầu",
		reportRange: "Khoảng hạng",
		reportStable: "Ổn định",
		reportTies: "Bộ đồng hạng",
		reportMissing: "Bộ thiếu điểm",
		reportCell: "{score} · hạng {rank}",
		reportRankRange: "{best}–{worst}",
		reportYes: "Có",
		reportNo: "Không",
		reportNoCompare:
			"Chưa đủ dữ liệu tham chiếu cùng bán kính và cùng ngành để so hạng.",
		scoreNote: "Hai thang điểm khác nhau, không so trực tiếp",
		scoreNoteValue:
			"Điểm địa bàn dùng sáu tiêu chí mật độ, chuẩn hóa Min–Max trên các địa bàn được xếp thành 0–100. Điểm mặt bằng trên trang này dùng ba trục bách phân vị so với các phường tham chiếu cùng bán kính, cùng ngành. Cả hai chỉ xếp hạng tương đối từ dữ liệu đã công bố, không phải dự báo doanh thu.",
		reportFormulas: "Công thức đã dùng",
		formulas: [
			"Điểm ba trục = (bách phân vị nhu cầu × w₁ + bách phân vị cạnh tranh × w₂ + bách phân vị tiếp cận × w₃) ÷ 100; bách phân vị là hạng giữa của bộ phường tham chiếu cùng bán kính và đúng ngành đang chọn.",
			"Điểm sáu tiêu chí = Σ (giá trị chuẩn hóa Min–Max 0–100 × trọng số) ÷ 100, chỉ trên các địa bàn được xếp.",
			"Đơn hòa vốn mỗi ngày = làm tròn lên [chi phí cố định ÷ (giá − chi phí biến đổi) ÷ ngày mở].",
			"Ngưỡng vượt A: số đơn/ngày của B để hòa với A được tính từ (thặng dư của A + chi phí cố định của B) ÷ (ngày mở × biên lợi nhuận mỗi đơn của B), làm tròn lên; để vượt A thì cộng thêm 1 đơn.",
			"Dòng tiền tích lũy: Tháng 0 = −fit-out; Tháng t = −fit-out + t × thặng dư tháng; tiền cọc theo dõi tách riêng.",
		],
		reportField: "Việc phải kiểm tại thực địa",
		fieldChecks: [
			"Hợp đồng thuê: giá, thời hạn, tăng giá, tiền cọc, phí quản lý và điều kiện trả mặt bằng.",
			"Mặt bằng thật: diện tích sử dụng, mặt tiền, chỗ đậu xe, hướng tiếp cận, lối vào và giới hạn giờ mở cửa.",
			"Lưu lượng khách đếm tại chỗ theo giờ, không suy từ số điểm dữ liệu.",
			"Đối thủ gần nhất: giờ mở, thực đơn, giá và khuyến mãi đang áp dụng.",
			"Tình trạng ngập mưa lớn / lũ, tư cách pháp lý bên thuê và giấy phép kinh doanh.",
		],
		reportSources: "Nguồn và giấy phép",
		reportNoBasemap:
			"Bản in không chứa bản đồ nền: khung bản đồ bị ẩn khi in, chỉ còn số, nguồn và giới hạn.",
		reportLimits: "Giới hạn phải đọc kèm",
		reportDataset: "Phiên bản dữ liệu",
		reportSnapshot: "Toàn TP Huế · OSM {osm}, Overture {overture}",
		reportCounts:
			"{pois} POI, trong đó {named} điểm có tên; {sample} điểm kinh doanh mẫu và {review} điểm cần duyệt. Đây là số dòng của mẫu, không phải tổng cơ sở đang kinh doanh.",
		reportWards: "{count} phường, xã trong phạm vi chọn của phiên",
		limitPoi:
			"Số đếm là điểm đã ghi nhận trong ảnh chụp, không phải số cơ sở thực tế ngoài đường.",
		limitNamed:
			"Bản đồ chỉ vẽ điểm có tên; bảng đếm cả điểm không tên nên hai số có thể khác nhau.",
		limitSample:
			"Các điểm kinh doanh mẫu và điểm cần duyệt là điểm dữ liệu, không phải pháp nhân.",
		limitCircle:
			"Vòng tròn là khung đếm, không phải thời gian đi lại, vùng hấp dẫn hay ranh pháp lý.",
		limitFitOut:
			"Fit-out là khoản một lần, không nằm trong chi phí cố định tháng; số tháng trả lại chỉ dùng thặng dư bạn nhập.",
		limitForecast:
			"Không có dự báo doanh thu: đơn hòa vốn và thuê tối đa chỉ là phép chia từ các ô đã nhập.",
		limitUnverified:
			"Điểm đại diện chưa xác minh; phần giao nhau không phải vùng khách chung.",
		limitPrice:
			"Giá thuê, giá bán và số đơn là giả định của bạn, không phải giá thị trường do trang cung cấp.",
		limitRoads:
			"Trục tiếp cận chỉ đếm đoạn đường đã công bố trong vòng; khoảng cách đo tới tim đường hoặc cầu, không phải thời gian đi bộ hay lối vào.",
		noPois:
			"Chưa tải được lớp POI, nên bảng chỉ báo thiếu dữ liệu thay vì đếm 0.",
		money: "₫",
		months: "tháng",
		km: "km",
		km2: "km²",
		openDays: "ngày",
	},
	en: {
		/* P0.4 verdict */
		verdictKicker: "Executive screening summary",
		verdictBadge: {
			empty: "No sites selected",
			single: "Single site",
			"roads-unloaded": "Road layer required",
			"invalid-weights": "Invalid weights",
			uncomparable: "Not comparable yet",
			tie: "Tie",
			lead: "Prioritize site survey",
		},
		verdictDemoCaveat:
			"Demo benchmark note: A (Chân Cầu café) and B (Mọt) are public reference landmarks, not confirmed rental listings.",
		verdictGeneralCaveat:
			"Pins are for reference only. They don’t confirm availability or rent.",
		verdictWhyBtn: "Why this score",
		verdictTryReversalBtn: "Test a ranking change",
		verdictFieldworkBtn: "Send to Fieldwork",
		verdictLoadRoadsBtn: "Load road layer",
		thinSampleTitle: "Thin-sample warning:",
		thinSampleSites:
			"{sites} — fewer than {min} same-industry points inside the circle, not enough to call competition low.",
		thinSampleHint: "Verify competitors on site before deciding.",
		verdictNextSlotAdd: "Next pin will fill site {slot}.",
		verdictNextSlotReplaceC:
			"Three sites (A/B/C) active — adding a pin replaces site C (undo available).",
		verdictUndoReplaceC: "Undo replacing C",
		verdictUndoConfigBar:
			"Previewing {radius} · weights {weights} (shared session radius unchanged; financial inputs preserved).",
		verdictUndoBtn: "Undo",
		verdictRestorePrevBtn: "Restore previous setup",

		/* P1.2 tabs & layout */
		tabsAria: "Site comparison analysis tabs",
		tabs: {
			overview: "Overview",
			market: "Market",
			access: "Access",
			finance: "Finance",
			risks: "Risks & Limits",
			report: "Print Report",
		} as Record<CompareTabId, string>,
		pairSelectorLabel: "Site pair shown on dual map",
		mobilePaneLabel: "Select active map pane",
		mobileSummaryTitle: "Quick site differences",
		toolbarTitle: "Industry, catchment & sites",
		layersAndSitesToggle: "Map layers & A/B/C coordinates",

		/* P0.1 / P0.2 explainability */
		whyTitle: "Why this score?",
		whyExpand: "Expand score explanation",
		whyCollapse: "Collapse score explanation",
		whyHint:
			"Every score traces back to its raw value, unit, spatial scope, formula, sample size, reference version, unrounded rank, and weighted contribution.",
		whyAxis: "Axis",
		whyRaw: "Raw value & unit",
		whyScope: "Scope & formula",
		whySample: "Sample & reference",
		whyPercentile: "Percentile (unrounded / display)",
		whyContribution: "Weighted contribution",
		whyInvertedNote:
			"Fewer recorded places in the same industry mean a higher competition percentile.",
		whyWardComparisonTitle: "Ward coverage (shared vs. differing components)",
		whySharedWards: "Wards shared by compared sites",
		whySharedWardsNone:
			"No intersecting ward is shared across compared circles.",
		whySharedWardsHint:
			"Sites inside the same ward inherit the same ward-level resident density; actual differences come from other intersecting wards, sampled businesses, local competitors, and road access.",
		whyWardShareLine:
			"{name} ({code}): {share}% of circle area · density {density}/km²",
		whyOutsideShare:
			"Outside published ward boundaries: {share}% (clamped to 0 residents)",
		whyAnchorToggle: "Exclude anchor “{name}” from counted competitors",
		whyAnchorExcludedStatus:
			"Excluded {excluded} explicit anchor from counted competitors: {matched} matched, {counted} counted (reason: evaluating replacing existing place).",
		whyBroadGroupRef: "Broad-group reference ({group}): {count}",
		whyReferenceMeta:
			"Reference unit: circles around the representative centre of {refSize} wards.",
		demandNormTitle: "Independent demand normalization check (preview)",
		demandNormMeta:
			"Compared across n={refSize} reference wards · resident proxy / sampled sites split.",
		demandNormNote:
			"The default mode (combined residents + sampled sites) remains unchanged. This preview ranks the resident density percentile and sampled sites percentile separately over the same reference wards. Scores reflect relative ranking within the published data only; they never estimate revenue or foot traffic.",
		demandNormPresetLabel: "Resident / sampled-sites split",
		demandNormColSite: "Site",
		demandNormColPPop: "Resident pct.",
		demandNormColPSites: "Sampled-sites pct.",
		demandNormColDemandV2: "Demand (default)",
		demandNormColDemandNorm: "Demand norm",
		demandNormColScoreV2: "Default score",
		demandNormColScoreNorm: "Normalized score",
		demandNormColDelta: "Delta Δ",
		demandNormSummary:
			"Default: {v2Leader} ({v2Margin}) · Independent norm: {normLeader} ({normMargin})",
		demandNormRankChanged: "Rank flips vs default",
		demandNormRankSame: "Rank unchanged",
		demandNormSmallMargin:
			"Small margin under 1 pt. Field-survey both leading sites before deciding.",
		demandNormNoLeader: "Tie / insufficient score",
		demandNormInvalidWeights:
			"Set the three primary weights to sum to exactly 100% to preview independent normalization.",

		/* P1.1 4x5 matrix */
		matrixTitle: "4-radius × 5-weight sensitivity matrix",
		matrixHint:
			"Click any valid cell to apply that radius and weight preset to the map, table, radar, verdict, and print report without changing industry or losing financial inputs. Viewing the matrix never overwrites the shared session radius.",
		matrixRadiusCol: "Radius (ref. wards)",
		matrixSummaryWins: "{letter} solo wins: {wins}",
		matrixSummaryTies: "Ties: {ties}",
		matrixSummaryValid: "Valid configs: {valid}/{total}",
		matrixTie: "Tie ({letters})",
		matrixMissing: "Missing",
		matrixUncomparable: "N/A",
		matrixCellLead: "{letter} +{margin}",
		matrixCellAria: "Apply radius {radius} with weights {weights}: {outcome}",

		/* P1.4 walking isochrone */
		catchmentModeLabel: "Catchment mode",
		catchmentRadius: "Radius (m/km)",
		catchmentWalking: "Walking 5/10/15 min",
		walkingMinutesLabel: "Walking time",
		walkingMinuteOption: "{min} min",
		walkingUnconfiguredNote:
			"Customers shows local distance estimates only. Site comparison requires Valhalla for street-network walking times. Radius mode remains available; no substitute circles are drawn.",
		walkingSectionTitle: "Street-network walking catchment (5 / 10 / 15 min)",
		walkingLoading: "Loading {min}-min walking polygon from Valhalla…",
		walkingArea: "Walking catchment area",
		walkingOverlapTitle: "Walking polygon area overlap",
		walkingOverlapShareA: "Share of {a}",
		walkingOverlapShareB: "Share of {b}",
		walkingSwitchBack: "Back to radius mode",
		walkingRetry: "Retry walking isochrone",
		walkingStatusOk: "Real Valhalla pedestrian polygon",
		walkingStatusUnconfigured: "Valhalla unconfigured",
		localWalkingToggle: "Local OSM road-graph walk",
		localWalkingStatusOk: "Local OSM road-graph (4.5 km/h walk)",
		localWalkingNote:
			"Computed directly on the local street network (4.5 km/h walking speed), following streets and bridges rather than crossing the Hương River. Reference only; does not replace the radius screening score.",
		localWalkingRoadKm: "Reached road",
		localWalkingBridges: "Bridges crossed",
		localWalkingFailed: "Local walking polygon unavailable",
		accessV3Title: "Road-length Access sensitivity check (km)",
		accessV3Hint:
			"Compares the default road-segment count with circle-clipped road length (km) weighted by road class. Sensitivity check only; does NOT replace the default score.",
		accessV3VersionNote: "Reference: {count} ward centres.",
		accessV3AccessV2: "Default access (%)",
		accessV3AccessV3: "Road-length access (%)",
		accessV3ClippedKm: "Clipped km",
		accessV3ExcludedKm: "Outside default km",
		accessV3ScoreDelta: "Δ total score",
		accessV3RankChanged:
			"Leader changed (default: {v2} → length-weighted: {v3})",
		accessV3RankSame: "Leader unchanged ({leader})",
		dasymetricTitle: "Population distribution preview by roads & POIs",
		dasymetricHint:
			"Conserves each ward's published population while placing weight on cells with roads and POIs instead of uniform area spreading. Reference only; does NOT replace the default score.",
		dasymetricVersionNote: "Road layer status: {roads}",
		dasymetricRoadsLoaded: "OSM roads loaded",
		dasymetricRoadsMissing: "roads unloaded (using uniform spread)",
		dasymetricUniform: "Uniform (people)",
		dasymetricWeighted: "Road & POI weighted (people)",
		dasymetricDelta: "Delta",
		dasymetricActiveShare: "Active cell share",
		campusCalloutTitle: "Nearby Hue University clusters (macro context)",
		walkingFieldworkTitle: "Fieldwork handoff from Compare",
		walkingFieldworkHint:
			"Carry A/B/C coordinates, industry, radius, and site-verification checklist to Fieldwork. Private financial inputs are NEVER placed in the URL or handoff storage.",

		/* Controls & map */
		controls: "Comparison controls",
		loadDemo: "Load sample A/B",
		demoNote:
			"Two public marks in the data: A – Chân Cầu café (107.5616013, 16.4539007) and B – Mọt (107.5983449, 16.4695754). These are comparison marks, not premises for rent.",
		startPick: "Click the map to add a site",
		stopPick: "Picking a site: click to stop",
		pickNote:
			"While on, each click on a map frame adds the next slot (A → B → C); once three exist it replaces site C.",
		frame: "Reframe A/B",
		frameHint: "Both frames keep one zoom and one radius, and pan together.",
		zoomIn: "Zoom in",
		zoomOut: "Zoom out",
		radius: "Circle radius",
		radiusShared:
			"Changing the radius here updates the shared study radius for this session.",
		industry: "Industry compared",
		tableScope: "The “{term}” row counts exactly {industry} within {radius}.",
		broadScopeNote:
			"The broad-group reference counts the whole {sector} sector at the same {radius}; composite scores and radar use {industry} only (never substituted).",
		roadsGate:
			"The Huế street network has to load once before the access pillar can score and the three-axis radar can draw.",
		roadsGateAction: "Load the road layer now",
		layers: "Layers on the map",
		competition: "Same industry (competitors)",
		amenities: "Amenities: schools, lodging, sights",
		companies: "Sample business sites",
		roads: "Streets (map stroke visibility)",
		loadRoads: "Load the road layer",
		roadsNote:
			"The road layer holds 30,444 segments; it loads only when asked so the page opens fast.",
		roadsHiddenKeepScore:
			"Hiding road strokes after loading only toggles map visibility; computed scores stay intact.",
		heat: "Density heat layer",
		mode: "Basemap and camera (MapLibre, WeMap)",
		light: "Light",
		dark: "Dark",
		"3d": "3D",
		sites: "Compared sites (up to three)",
		site: "Site",
		addSecond:
			"No second site yet. Load sample A/B, or click a map frame with site picking on.",
		remove: "Remove site",
		lat: "Latitude",
		lon: "Longitude",
		nudgeUp: "Nudge north",
		nudgeDown: "Nudge south",
		nudgeLeft: "Nudge west",
		nudgeRight: "Nudge east",
		panePrefix: "Frame",
		engineToggle: "Map engine",
		engineOpenLayers: "OpenLayers Satellite",
		engineOpenLayersName: "OpenLayers",
		engineMapLibre: "MapLibre",
		engineWeMap: "WeMap",
		engineWemapUnavailable: "WeMap is not configured on this server.",
		engineFailure: "Could not load {engine}. Returned to {fallback}.",
		engineRetry: "Retry",
		engineLoading: "Loading map…",
		linkPanes: "Sync panes",
		nudgeMeters: "Nudge step",
		utm48n: "UTM 48N",
		modeHint: "Applies to MapLibre and WeMap panes.",

		/* Table */
		tableTitle: "Side-by-side comparison",
		tableHint:
			"Each column is one site at the same radius and industry. Counts come from the published layers; a dash is missing data, not zero.",
		tableColumn: "Metric",
		competitorsRow: "Same-industry competitors in the circle",
		sameCategoryRow: "Same-category places in the circle",
		broadGroupRow: "Broad-group reference ({group})",
		density: "Recorded points per km²",
		poiSample: "POIs, all groups",
		companySample: "Sample business sites in the circle",
		companyReview: "Sites needing review",
		supportEducation: "Schools",
		supportLodging: "Lodging",
		supportTourism: "Sights",
		majorRoad: "Nearest main road",
		roadSegments: "Main / local road segments",
		wardShareRow: "Intersecting wards",
		wardOtherLabel: "Other wards: {share}%",
		wardMoreToggle: "Show more (+{count} wards)",
		wardRoundingResidual: "Rounding residual: ±{share}%",
		wardOutsideBoundary:
			"Outside published ward boundaries: {share}% (not assigned residents)",
		clearance: "Distance to the city edge",
		beyond: "Circle extends beyond the city boundary",
		score: "Screening score",
		notScored: "Not scored",
		gapMissing: "A data layer is missing",
		gapOutside: "Outside the city boundary",
		gapSparse: "Reference sample too thin",
		gapRadius: "No reference set at this radius",
		gapWeights: "Weights do not add up to 100%",
		sparseNote:
			"Fewer than 10 recorded same-industry places: read as a thin sample, not an empty market.",

		/* Overlap & radar */
		intersectionTitle: "Where the two circles meet",
		intersectionHint:
			"The overlap is geometry at one radius. A shared point sits inside both circles and is counted once; it is not a shared catchment.",
		intersectionPair: "Pair",
		intersectionDistance: "Distance between centres",
		intersectionArea: "Overlap area",
		intersectionShare: "Share of one circle",
		intersectionPoints: "Shared points",
		intersectionNone: "Two sites are needed to measure an overlap.",
		radarTitle: "Weights and the three-axis radar",
		radarHint:
			"Changing weights reuses cached raw pillars without reloading roads or recreating maps. The radar plots percentiles for the exact selected industry.",
		percentileCaveat:
			"Caveat: percentiles are relative ranks within this dataset's reference wards, NOT a revenue, footfall, or success-probability forecast.",
		demandPopLabel: "Estimated residents",
		demandPopUnit: "residents",
		demandSitesLabel: "Sampled sites",
		demandSitesUnit: "sampled sites",
		demandReviewExcluded: "{count} review excluded",
		demandMeta: "Vs {refSize} reference wards · weight {weight}%",
		matrixCoverageNote:
			"Reference wards by radius: 500 m–2 km include {r500} wards ({total} published, excluding {noPoiCount} with no POI in ward: {noPoiNames}). At 250 m, {r250} wards remain (additionally excluding {noRoadCount} with no road segment inside the 250 m circle: {noRoadNames}).",
		matrixCoverageFallback:
			"Reference wards by radius: 500 m–2 km include {r500} wards ({total} published, excluding {noPoiCount} with no POI in ward). At 250 m, {r250} wards remain (additionally excluding {noRoadCount} with no road segment inside the 250 m circle).",
		weights: "Demand / competition / access weights",
		demand: "Demand proxy",
		competitionShort: "Competition",
		access: "Access",
		weightsSum:
			"The weights must add up to exactly 100% (never silently renormalized).",
		weightsInvalidWarning:
			"Current weights are invalid: enter three non-negative numbers summing to 100%.",
		accessTitle: "Road access and connectivity",
		accessHint:
			"Separates geometric distance to the nearest major road centerline from published road segment counts inside the circle.",

		/* P1.3 Finance */
		financeTitle: "Break-even on your own numbers",
		financeHint:
			"Monthly fixed costs are rent, payroll, utilities and other operations. Fit-out is one-time, so it stays out of the month. Break-even orders a day are rounded up; a missing input stops the arithmetic instead of guessing.",
		budgetNote:
			"Illustrative 500,000,000 ₫ demo budget only (never auto-filled into real inputs): site A fit-out is {share} of that reference.",
		fieldLabels: {
			rent: "Rent a month",
			fitOut: "One-time fit-out",
			payroll: "Payroll a month",
			utilities: "Utilities a month",
			operations: "Other operations a month",
			price: "Average price an order",
			variableCost: "Variable cost an order",
			days: "Open days a month",
			orders: "Orders a day",
		} as Record<FinanceField, string>,
		depositLabel: "Refundable deposit (held separately from ops)",
		depositRefundToggle: "Assume deposit refunded at horizon end",
		scenarioLow: "Orders a day — low scenario (blank = not entered)",
		scenarioHigh: "Orders a day — high scenario (blank = not entered)",
		derivedTitle: "What the inputs above produce",
		monthlyFixed: "Fixed cost a month",
		contribution: "Contribution an order",
		breakEvenPerDay: "Break-even orders a day",
		breakEvenMonth: "Break-even orders a month",
		surplusMonth: "Monthly surplus (entered-cost basis)",
		maxRent: "Maximum rent that still breaks even",
		rentHeadroom: "Rent headroom a month",
		paybackMonths: "Months to repay the fit-out",
		leader: "Leads on rent headroom",
		leaderNeedTwo:
			"At least two sites with complete inputs are needed to rank; one site alone is not a leader.",
		leaderTie: "Tied on rent headroom",
		problems: {
			finite: "A box is not a number.",
			negative: "A box is negative.",
			price: "The average price an order is missing.",
			contribution:
				"The contribution is not positive: the price does not exceed the variable cost.",
			days: "Open days a month must be a whole number from 1 to 31.",
		} as Record<string, string>,
		gaps: "Still missing: {fields}",
		thresholdTitle:
			"Order threshold: how many orders/day must B sell to beat A if A stays unchanged?",
		thresholdHint:
			"Holds the baseline site's (A) monthly surplus fixed and computes the minimum daily orders required for the target site (B). Distinct from moving both sites' orders together.",
		thresholdPairHeading:
			"{target} vs. baseline {baseline} (holding {baseline} fixed)",
		thresholdExactMatch:
			"Needs {orders} orders/day for an exact tie with {baseline} (monthly surplus: {surplus}).",
		thresholdFractionalMatch:
			"Needs {orders} orders/day not to fall below {baseline} (exact threshold {exact} is fractional, so not an exact tie; surplus: {surplus}).",
		thresholdBeat:
			"Needs {orders} orders/day to strictly beat {baseline} (monthly surplus: {surplus}; {delta} orders/day vs. current input).",
		thresholdBothLosing:
			"Warning: both {baseline} and {target} are still losing money here — beating the baseline does NOT mean profitable.",
		thresholdTargetLosingBeat:
			"Note: even at the orders needed to beat {baseline}, {target}'s monthly surplus remains negative ({surplus}).",
		cashFlowSectionTitle: "12 / 24 / 36-month cumulative cash flow",
		cashFlowHorizonLabel: "Cash flow horizon",
		cashFlowHorizonOption: "{months} months",
		cashFlowUnmodeledNote:
			"Unmodeled items unless entered under operations: taxes (VAT/CIT/flat tax), depreciation, loan interest, shrinkage, and seasonality.",
		scenarioTitle: "Three order scenarios",
		scenarioHint:
			"Low and high scenarios evaluate only when you enter a valid number; blank cells read as “Not entered” and are never treated as 0.",
		scenarioRow: { low: "Low", base: "Base", high: "High" },
		scenarioPass: "Breaks even",
		scenarioFail: "{orders} orders/day short",
		scenarioBlank: "Not entered",
		scenarioInvalid: "Invalid number",
		sensitivityTitle: "Sensitivity to rent",
		sensitivityHint:
			"Each row applies one rent increase to all sites and keeps every other input. The bold cell needs the fewest break-even orders on that row.",
		sensitivityCell: "{orders} orders/day",
		rentShocks: "Rent level",
		problemLabel: "Inputs",
		inputsOk: "Inputs complete",
		reversalTitle: "When the order flips (simultaneous change)",
		reversalHint:
			"Computed from the boxes you filled: the shared rent change, or the shared order level, at which two sites tie.",
		reversalRent: "Flips when rent changes {value}",
		reversalRentNone: "No flip while rent stays at or above zero",
		reversalOrders: "Flips when both sell {value} orders/day",
		reversalOrdersNone: "No flip on orders: the daily contribution is equal",
		reversalGap: "Both sites need complete inputs.",

		/* Risks */
		risksTitle: "Active session warnings per site",
		risksNone: "No blocking warnings beyond the methodological limits below.",

		/* Report */
		reportTitle: "Printable evidence report",
		reportHint:
			"Download a PDF or print the results with figures, sources and limitations.",
		print: "Print the evidence report",
		reportVerdict: "Executive summary (synced)",
		reportScope: "Scope used",
		reportVersions: "Model version & reference unit",
		reportInputs: "Financial inputs entered",
		reportCashFlowHorizon: "Cash flow horizon & unmodeled costs",
		reportGeometry: "Geometry that may be published",
		reportNoGeometry:
			"The boundary layer did not load, so the published geometry could not be measured.",
		reportGeometryValue:
			"{geometry} km² measured on the OCHA COD-AB rings (CC BY 3.0 IGO), yearbook ({yearbook} km²) minus measured area: {deficit} km² ({percent}%). That is an indicator on simplified geometry, not a cadastral measurement. Huế GIS layer 191 is not released: no redistribution licence was found and no entity is verified.",
		reportPopulation: "Population — two sources, no conversion",
		reportNoPopulation:
			"The ward profiles did not load, so the population could not be summed.",
		reportPopulationValue:
			"The statistical yearbook cited by the city portal: {yearbook} people. The administrative reorganisation profiles over {wards} units: {population} people and {area} km². The two count different things; this report never adds, converts or ratio-links them.",
		reportCompetition: "Recorded competition",
		reportCompetitionValue:
			"Same-industry places, POIs in the circle and sample business sites sit in the comparison table above. They are points in the snapshot, not legal entities, not the number of open businesses and not revenue.",
		reportFinance: "Finance",
		reportFinanceAssumption:
			"Every financial figure is the reader's own assumption, not market evidence.",
		reportSensitivity: "Rank sensitivity to the weights",
		reportSensitivityHint:
			"The same data and radius are re-scored under five fixed weight sets. Ranks compare inside one set only; an unplaced site reads as missing rather than last, and equal scores share a rank.",
		reportWins: "Sets led",
		reportRange: "Rank range",
		reportStable: "Stable",
		reportTies: "Sets tied",
		reportMissing: "Sets missing",
		reportCell: "{score} · rank {rank}",
		reportRankRange: "{best}–{worst}",
		reportYes: "Yes",
		reportNo: "No",
		reportNoCompare:
			"No reference at this radius and industry, so no ranks can be compared.",
		scoreNote: "Two different scales, never compared directly",
		scoreNoteValue:
			"The area score uses six density criteria normalised Min–Max across ranked areas to 0–100. The site score on this page uses three percentile axes against reference wards at the same radius and the same industry. Both rank published data relatively and neither forecasts revenue.",
		reportFormulas: "Formulas used",
		formulas: [
			"Score = (demand percentile × w₁ + competition percentile × w₂ + access percentile × w₃) ÷ 100; a percentile is the midrank within the reference wards at the same radius and selected industry.",
			"The six-criterion area score = Σ (Min–Max normalised value 0–100 × weight) ÷ 100, over ranked areas only.",
			"Break-even orders a day = ceil [fixed cost ÷ (price − variable cost) ÷ open days].",
			"Orders to match or beat A: B matches A's monthly surplus at (A's surplus + B's fixed cost) ÷ (B's open days × B's margin per order), rounded up; B beats A with one additional order.",
			"Cumulative cash flow: Month 0 = −fit-out; Month t = −fit-out + t × monthly surplus; refundable deposit tracked separately.",
		],
		reportField: "What fieldwork must check",
		fieldChecks: [
			"Lease contract: rent, term, escalations, deposit, management fees and hand-back terms.",
			"The premises themselves: usable area, frontage, parking, approach direction, entrance visibility and opening hours.",
			"Footfall counted on site by hour; never inferred from the number of data points.",
			"Nearest competitors: opening hours, menu, prices and promotions actually running.",
			"Localized/seasonal flood history, tenant legal identity and business registration.",
		],
		reportSources: "Sources and licences",
		reportNoBasemap:
			"The printout carries no basemap: the map frames are hidden when printing, leaving only figures, sources and limits.",
		reportLimits: "Limits to read alongside",
		reportDataset: "Dataset version",
		reportSnapshot: "Huế city-wide · OSM {osm}, Overture {overture}",
		reportCounts:
			"{pois} POIs, of which {named} carry a name; {sample} sample business sites and {review} needing review. These are the sample's rows, not every operating business.",
		reportWards: "{count} wards or communes selected in this session",
		limitPoi:
			"The counts are points recorded in the snapshot, not businesses on the street.",
		limitNamed:
			"The map draws named points only; the table includes unnamed points, so totals can differ.",
		limitSample:
			"Sample business sites and review points are data points, never legal entities.",
		limitCircle:
			"A circle is a counting frame, not a travel time, a catchment or a legal boundary.",
		limitFitOut:
			"Fit-out is one-time and excluded from monthly fixed costs; the payback months use only the surplus you entered.",
		limitForecast:
			"No revenue forecast: break-even and the maximum rent are divisions over the boxes you typed.",
		limitUnverified:
			"Representative points are unverified, and an overlap is not a shared catchment.",
		limitPrice:
			"Rent, price and orders are your assumptions, not market prices supplied by the page.",
		limitRoads:
			"The access axis only counts published road segments inside the circle; distance is measured to the road centerline or bridge, not walking time or entrance distance.",
		noPois:
			"The POI layer did not load, so the table reports missing data instead of counting zero.",
		money: "₫",
		months: "months",
		km: "km",
		km2: "km²",
		openDays: "days",
	},
} as const;

function blankDraft(): FinanceDraft {
	return Object.fromEntries(
		financeFields.map((field) => [field, ""]),
	) as FinanceDraft;
}

function draftRows(
	finance: readonly CompareFinance[] | undefined,
	count: number,
): FinanceDraft[] {
	const rows: FinanceDraft[] = [];
	for (let index = 0; index < count; index += 1) {
		const input = finance?.[index];
		rows.push(
			input
				? (Object.fromEntries(
						financeFields.map((field) => [field, String(input[field])]),
					) as FinanceDraft)
				: blankDraft(),
		);
	}
	return rows;
}

function siteIdentity({ lon, lat }: Coordinates) {
	return `${lon.toFixed(6)},${lat.toFixed(6)}`;
}

// Rounded study IDs can collide. Only reattach cloned points on an unambiguous exact match.
function remapSites<T>(
	previous: Coordinates[],
	sites: Coordinates[],
	rows: T[],
	blank: T,
): T[] {
	return sites.map((site) => {
		const retained = previous.indexOf(site);
		if (retained >= 0) return rows[retained] ?? blank;
		const samePoint = (other: Coordinates) =>
			other.lon === site.lon && other.lat === site.lat;
		const match = previous.findIndex(samePoint);
		if (
			match < 0 ||
			previous.filter(samePoint).length !== 1 ||
			sites.filter(samePoint).length !== 1
		)
			return blank;
		return rows[match] ?? blank;
	});
}

function finitePoint(point: Coordinates): boolean {
	return (
		Number.isFinite(point.lon) &&
		Number.isFinite(point.lat) &&
		Math.abs(point.lat) <= 90 &&
		Math.abs(point.lon) <= 180
	);
}

/**
 * Matches a site coordinate to ANY published POI sitting directly on it (≤ 5 m),
 * without filtering by `industry`. Switching Cafe -> Restaurant therefore keeps
 * the real site name (e.g. "Cà phê Chân Cầu", "Mọt") instead of falling back to
 * "Điểm A/B". Competitor-role checks use `matchesIndustry(source.feature, industry)`.
 */
export function findExactSitePoi(
	data: Data,
	center: Coordinates,
): { id: string; name: string; feature: GeoJSON.Feature } | null {
	const candidates: {
		id: string;
		name: string;
		feature: GeoJSON.Feature;
		coords: Coordinates;
		dist: number;
	}[] = [];
	for (const feature of data.pois?.features ?? []) {
		const coords = coordinatesOf(feature);
		if (!coords) continue;
		const dist = distanceKm(center, coords);
		if (dist > 0.005) continue;
		const props = pointProperties(feature);
		if (!props.id) continue;
		candidates.push({
			id: props.id,
			name: props.name || props.id,
			feature,
			coords,
			dist,
		});
	}
	if (!candidates.length) return null;
	let best = candidates[0];
	for (let i = 1; i < candidates.length; i += 1) {
		if (candidates[i].dist < best.dist) best = candidates[i];
	}
	// If > 1 distinct POI IDs tie at the minimum distance (within 1e-6 deg / ~0.16 m),
	// return null instead of silently picking the first array entry.
	const tiedIds = new Set<string>();
	for (const candidate of candidates) {
		const withinDeg =
			Math.abs(candidate.coords.lon - best.coords.lon) <= 1e-6 &&
			Math.abs(candidate.coords.lat - best.coords.lat) <= 1e-6;
		if (Math.abs(candidate.dist - best.dist) <= 0.00016 || withinDeg) {
			tiedIds.add(candidate.id);
		}
	}
	if (tiedIds.size > 1) return null;
	return { id: best.id, name: best.name, feature: best.feature };
}

/** Key for opt-in per-POI + industry anchor exclusion (never a numeric slot index). */
export function anchorExclusionKey(industry: Industry, poiId: string): string {
	return `${industry}:${poiId}`;
}

function isDemoCenterPair(sites: readonly Coordinates[]): boolean {
	if (sites.length < 2) return false;
	return (
		distanceKm(sites[0], demoCenters[0]) < 0.01 &&
		distanceKm(sites[1], demoCenters[1]) < 0.01
	);
}

export const COMPARE_MIN_ZOOM = 8;
export const COMPARE_MAX_ZOOM = 19;
const DEFAULT_COMPARE_ZOOM = 15;

/**
 * OpenLayers uses 256px web-mercator zoom levels while MapLibre/WeMap use the
 * 512px convention, one level lower for the same ground scale.
 */
export function compareZoomToMapZoom(zoom: number): number {
	return zoom - 1;
}

export function mapZoomToCompareZoom(zoom: number): number {
	return zoom + 1;
}

export function clampCompareZoom(zoom: number): number {
	if (!Number.isFinite(zoom)) return DEFAULT_COMPARE_ZOOM;
	return Math.max(COMPARE_MIN_ZOOM, Math.min(COMPARE_MAX_ZOOM, zoom));
}

export function wrapWemapCamera(map: WemapMap): ComparePaneCamera {
	return {
		getCenter: () => map.getCenter(),
		getZoom: () => mapZoomToCompareZoom(map.getZoom()),
		jumpTo: (options) => {
			const patch: { center?: [number, number]; zoom?: number } = {};
			if (options.center) patch.center = options.center;
			if (typeof options.zoom === "number" && Number.isFinite(options.zoom)) {
				patch.zoom = compareZoomToMapZoom(clampCompareZoom(options.zoom));
			}
			map.jumpTo(patch);
		},
		onMove: (listener) => {
			map.on("move", listener);
			return () => map.off("move", listener);
		},
		onMoveEnd: (listener) => {
			map.on("moveend", listener);
			return () => map.off("moveend", listener);
		},
	};
}

export type ComparePaneView = {
	center: Coordinates;
	zoom: number;
};

export type CompareEngineFailure = {
	engine: MapEngine;
	fallback: PaneEngine;
};

export type CompareEngineState = {
	engines: [PaneEngine, PaneEngine];
	runs: [number, number];
	lastGood: [PaneEngine, PaneEngine];
	fallback: [PaneEngine, PaneEngine];
	failures: [CompareEngineFailure | null, CompareEngineFailure | null];
};

export type CompareEngineAction =
	| { type: "select"; slot: 0 | 1; engine: PaneEngine }
	| { type: "fail"; slot: 0 | 1; run: number; engine: PaneEngine }
	| { type: "ready"; slot: 0 | 1; run: number; engine: PaneEngine }
	| { type: "retry"; slot: 0 | 1 };

export function createInitialCompareEngineState(
	onlineBasemap = false,
): CompareEngineState {
	const initial: PaneEngine = onlineBasemap ? "wemap" : "openlayers";
	return {
		engines: [initial, initial],
		runs: [0, 0],
		lastGood: [initial, initial],
		fallback: ["openlayers", "openlayers"],
		failures: [null, null],
	};
}

function replaceSlot<T>(pair: readonly [T, T], slot: 0 | 1, value: T): [T, T] {
	return slot === 0 ? [value, pair[1]] : [pair[0], value];
}

export function compareEngineReducer(
	state: CompareEngineState,
	action: CompareEngineAction,
): CompareEngineState {
	const { slot } = action;
	if (action.type === "select") {
		if (state.engines[slot] === action.engine) return state;
		const current = state.engines[slot];
		const nextFallback =
			current === state.lastGood[slot] ? current : state.fallback[slot];
		return {
			...state,
			engines: replaceSlot(state.engines, slot, action.engine),
			runs: replaceSlot(state.runs, slot, state.runs[slot] + 1),
			fallback: replaceSlot(state.fallback, slot, nextFallback),
			failures: replaceSlot(state.failures, slot, null),
		};
	}
	if (action.type === "ready") {
		if (
			state.runs[slot] !== action.run ||
			state.engines[slot] !== action.engine
		) {
			return state;
		}
		const failure = state.failures[slot];
		const nextFailure = failure?.engine === action.engine ? null : failure;
		if (state.lastGood[slot] === action.engine && nextFailure === failure) {
			return state;
		}
		return {
			...state,
			lastGood: replaceSlot(state.lastGood, slot, action.engine),
			failures: replaceSlot(state.failures, slot, nextFailure),
		};
	}
	if (action.type === "fail") {
		if (action.engine === "openlayers") return state;
		if (
			state.runs[slot] !== action.run ||
			state.engines[slot] !== action.engine
		) {
			return state;
		}
		const recorded = state.fallback[slot];
		const fallback: PaneEngine =
			recorded !== action.engine ? recorded : "openlayers";
		return {
			...state,
			engines: replaceSlot(state.engines, slot, fallback),
			runs: replaceSlot(state.runs, slot, state.runs[slot] + 1),
			lastGood: replaceSlot(state.lastGood, slot, fallback),
			fallback: replaceSlot(state.fallback, slot, fallback),
			failures: replaceSlot(state.failures, slot, {
				engine: action.engine,
				fallback,
			}),
		};
	}
	const failure = state.failures[slot];
	if (!failure) return state;
	return {
		...state,
		engines: replaceSlot(state.engines, slot, failure.engine),
		runs: replaceSlot(state.runs, slot, state.runs[slot] + 1),
		failures: replaceSlot(state.failures, slot, null),
	};
}

export function linkedPaneTarget(
	fromCenter: { lng: number; lat: number },
	fromBase: Coordinates,
	toBase: Coordinates,
): [number, number] {
	return [
		toBase.lon + fromCenter.lng - fromBase.lon,
		toBase.lat + fromCenter.lat - fromBase.lat,
	];
}

export function resolvePaneReadyView(options: {
	linked: boolean;
	other: {
		center: { lng: number; lat: number };
		zoom: number;
		base: Coordinates;
	} | null;
	base: Coordinates | null;
	restore: ComparePaneView | null;
	fallbackZoom: number;
}): { center: [number, number]; zoom: number } | null {
	if (options.linked && options.other && options.base) {
		return {
			center: linkedPaneTarget(
				options.other.center,
				options.other.base,
				options.base,
			),
			zoom: clampCompareZoom(options.other.zoom),
		};
	}
	if (options.restore) {
		return {
			center: [options.restore.center.lon, options.restore.center.lat],
			zoom: clampCompareZoom(options.restore.zoom),
		};
	}
	if (options.base) {
		return {
			center: [options.base.lon, options.base.lat],
			zoom: clampCompareZoom(options.fallbackZoom),
		};
	}
	return null;
}

/**
 * Linked panes: one zoom, one pan offset. Each frame keeps its own site centred,
 * so the same circle is the same size in both and a drag on one moves the other
 * by the same offset instead of showing the same view twice. All camera handles
 * speak canonical OpenLayers zoom levels, so mixed engines stay on one scale.
 */
export function linkPanes(
	a: ComparePaneCamera,
	b: ComparePaneCamera,
	baseA: Coordinates,
	baseB: Coordinates,
	onSettle: (zoom: number) => void,
): () => void {
	let busy = false;
	const same = (left: number, right: number) => Math.abs(left - right) < 1e-9;
	const follower = (
		from: ComparePaneCamera,
		fromBase: Coordinates,
		to: ComparePaneCamera,
		toBase: Coordinates,
	) => {
		return () => {
			if (busy) return;
			const center = from.getCenter();
			const zoom = from.getZoom();
			const target = linkedPaneTarget(center, fromBase, toBase);
			const current = to.getCenter();
			if (
				same(current.lng, target[0]) &&
				same(current.lat, target[1]) &&
				same(to.getZoom(), zoom)
			)
				return;
			busy = true;
			to.jumpTo({ center: target, zoom });
			busy = false;
		};
	};
	const followA = follower(a, baseA, b, baseB);
	const followB = follower(b, baseB, a, baseA);
	const settle = () => onSettle(a.getZoom());
	const offMoveA = a.onMove(followA);
	const offMoveB = b.onMove(followB);
	const offEndA = a.onMoveEnd(settle);
	const offEndB = b.onMoveEnd(settle);
	return () => {
		offMoveA();
		offMoveB();
		offEndA();
		offEndB();
	};
}

type CompareStudyMapProps = {
	data: Data;
	onlineBasemap: boolean;
	googleMaps?: MapProps["googleMaps"];
	centers: Coordinates[];
	radiusKm: number;
	isochroneGeoJson?: GeoJSON.FeatureCollection | null;
	zoom?: number;
	mapMode?: HueMapMode;
	onMapModeChange?: (mode: HueMapMode) => void;
	pinOffset: number;
	pointMode: PointMode;
	visible: Partial<Record<Layer, boolean>>;
	label?: string;
	onMapReady?: (map: WemapMap | null) => void;
	onMovePin?: (index: number, point: Coordinates) => void;
	onPick?: (point: Coordinates) => void;
	requestedEngine: MapEngine;
	onEngineFailure: () => void;
};

type StudyMapComponent = ComponentType<CompareStudyMapProps>;
let studyMapComponentPromise: Promise<StudyMapComponent> | null = null;
let studyMapLoadedComponent: StudyMapComponent | null = null;

function loadStudyMapComponent(): Promise<StudyMapComponent> {
	if (!studyMapComponentPromise) {
		studyMapComponentPromise = import("./StudyMap")
			.then((module) => module.StudyMap)
			.then((component) => {
				studyMapLoadedComponent = component;
				return component;
			})
			.catch((error: unknown) => {
				studyMapComponentPromise = null;
				throw error;
			});
	}
	return studyMapComponentPromise;
}

/**
 * The StudyMap chunk (and the SDK CSS it owns) stays out of Compare until a
 * pane actually asks for MapLibre or WeMap; OpenLayers is the default.
 */
function LazyStudyMap({
	loadingLabel,
	...props
}: CompareStudyMapProps & { loadingLabel: string }) {
	const [Component, setComponent] = useState<StudyMapComponent | null>(
		() => studyMapLoadedComponent,
	);
	const failureRef = useRef(props.onEngineFailure);
	failureRef.current = props.onEngineFailure;
	useEffect(() => {
		let active = true;
		void loadStudyMapComponent().then(
			(loaded) => {
				if (active) setComponent(() => loaded);
			},
			() => {
				if (active) failureRef.current();
			},
		);
		return () => {
			active = false;
		};
	}, []);
	if (!Component) {
		return (
			<p className="study-compare-map-loading" role="status" aria-live="polite">
				{loadingLabel}
			</p>
		);
	}
	const StudyMapComponent = Component;
	return <StudyMapComponent {...props} />;
}

export type CompareProps = StudyProps & {
	/** Optional initial availability override for deterministic tests. */
	initialIsochroneAvailability?: WalkingIsochroneAvailability;
};

const BUILT_IN_COMPARE_CASES: readonly HueDemoCase<CompareDemoState>[] =
	(() => {
		const parsed = parseDemoCaseJson(
			JSON.stringify(compareCasesBundle),
			"compare",
			validateCompareDemoState,
		);
		return parsed.ok ? parsed.cases : [];
	})();

type DemoFinancePreset = {
	nonce: number;
	cashFlowHorizon?: CashFlowHorizon;
	rampUpEnabled?: boolean;
	seasonalityEnabled?: boolean;
	floodClosureDays?: number;
	channelScenario?: CompareChannelDemoState;
};

export function Compare({
	locale,
	onlineBasemap,
	onlineWalking,
	googleMaps,
	data,
	scope,
	update,
	loadRoads,
	roadState,
	reportNextAction,
	initialIsochroneAvailability,
}: CompareProps) {
	const text = copy[locale];
	const vi = locale === "vi";
	const sites = useMemo(
		() => scope.centers.slice(0, maxSites),
		[scope.centers],
	);
	const mobileOpportunityPoints = useMemo(
		() => opportunityPoints(data, "sector", scope.industry),
		[data, scope.industry],
	);
	const [localRadiusOverride, setLocalRadiusOverride] = useState<number | null>(
		null,
	);
	const effectiveRadiusKm = localRadiusOverride ?? scope.radiusKm;
	const researchScope: ResearchScope = useMemo(
		() => ({
			industry: scope.industry,
			radiusKm: effectiveRadiusKm,
			wardCodes: scope.wards,
			centerIds: scope.centers.map(siteIdentity),
			datasetVersion: data.version ?? "unknown",
		}),
		[
			data.version,
			scope.centers,
			scope.industry,
			effectiveRadiusKm,
			scope.wards,
		],
	);
	const researchScopeKey = useMemo(
		() => buildScopeKey(researchScope),
		[researchScope],
	);
	const [researchConsent, setResearchConsent] = useState(() =>
		typeof window === "undefined"
			? false
			: loadResearchConsent(window.localStorage),
	);
	const handleResearchConsentChange = useCallback((next: boolean) => {
		setResearchConsent(next);
		if (typeof window !== "undefined") {
			saveResearchConsent(window.localStorage, next);
		}
	}, []);
	const defaultBrief = useMemo(
		() => createDefaultBrief(researchScope),
		[researchScope],
	);
	const flowState = useResearchFlowState({
		scopeKey: researchScopeKey,
		brief: defaultBrief,
		consent: researchConsent,
		storage: typeof window === "undefined" ? null : window.localStorage,
	});
	const researchBrief: ResearchBrief = useMemo(() => {
		const candidate = flowState.state.brief;
		if (candidate && candidate.scopeKey === researchScopeKey) return candidate;
		return {
			...defaultBrief,
			researchId: flowState.researchId,
			scopeKey: researchScopeKey,
		};
	}, [
		defaultBrief,
		flowState.researchId,
		flowState.state.brief,
		researchScopeKey,
	]);
	const setResearchBrief = useCallback(
		(next: ResearchBrief) => {
			flowState.update({ brief: next, researchId: next.researchId });
		},
		[flowState],
	);
	const researchObservations: readonly PrimaryObservation[] =
		flowState.state.observations;
	const decisionSnapshots: readonly DecisionSnapshot[] =
		flowState.state.snapshots ?? [];
	const researchOutcomes: readonly OutcomeRecord[] =
		flowState.state.outcomes ?? [];
	const weightVersions: readonly WeightVersionRecord[] =
		flowState.state.weightVersions ?? [];
	const shortlistActions = flowState.state.shortlistActions;
	const [returningFromFieldwork, setReturningFromFieldwork] = useState(false);
	const [focusedEvidenceDrawer, setFocusedEvidenceDrawer] = useState<{
		siteId: string;
		open: boolean;
		focusCode: string | null;
		focusGroup: EvidenceGroupKey | null;
	} | null>(null);
	const [initialFloodScenario, setInitialFloodScenario] = useState<{
		disruptionDays: number;
		orderDeltaPct: number;
	} | null>(null);
	const [demoFinancePreset, setDemoFinancePreset] =
		useState<DemoFinancePreset | null>(null);
	useEffect(() => {
		if (typeof window === "undefined") return;
		const params = new URLSearchParams(window.location.search);
		if (params.get("returned") === "fieldwork") {
			setReturningFromFieldwork(true);
		}
		const requestedTab = compareTabIds.find((id) => id === params.get("tab"));
		if (requestedTab) setActiveTab(requestedTab);
		const rawFloodDays = params.get("floodDays");
		const rawOrderDelta = params.get("floodOrderDeltaPct");
		if (rawFloodDays !== null || rawOrderDelta !== null) {
			setActiveTab("finance");
			revealSection("channel-finance-title");
			const parsedDays = rawFloodDays !== null ? Number(rawFloodDays) : 0;
			const parsedDelta = rawOrderDelta !== null ? Number(rawOrderDelta) : 0;
			setInitialFloodScenario({
				disruptionDays: Number.isFinite(parsedDays)
					? Math.max(0, Math.min(15, Math.trunc(parsedDays)))
					: 0,
				orderDeltaPct: Number.isFinite(parsedDelta)
					? Math.max(-50, Math.min(20, Math.round(parsedDelta)))
					: 0,
			});
		}
	}, []);
	const maxDensity = Math.max(
		...mobileOpportunityPoints.map((point) => point.density ?? 0),
		1,
	);
	const maxPer10k = Math.max(
		...mobileOpportunityPoints.map((point) => point.per10k ?? 0),
		1,
	);
	const mobileLayerStats = useMemo(() => {
		const sampleCount =
			data.companies?.features.filter(
				(feature) => pointProperties(feature).sample,
			).length ?? null;
		const population = mobileOpportunityPoints.reduce(
			(total, ward) => total + (ward.population ?? 0),
			0,
		);
		return [
			[
				vi ? "1 vùng" : "1 area",
				data.city ? 1 : null,
				vi ? "Địa giới TP. Huế" : "Huế boundary",
			],
			[
				formatNumber(locale, mobileOpportunityPoints.length),
				data.wards ? mobileOpportunityPoints.length : null,
				vi ? "Xã và phường" : "Communes and wards",
			],
			[
				formatNumber(locale, data.roads?.features.length ?? 0),
				data.roads ? data.roads.features.length : null,
				vi ? "Đường và kiệt, ngõ" : "Roads and alleys",
			],
			[
				formatNumber(locale, data.pois?.features.length ?? 0),
				data.pois ? data.pois.features.length : null,
				vi ? "Điểm POI địa bàn" : "Local POIs",
			],
			[
				formatNumber(locale, population),
				data.wards &&
				mobileOpportunityPoints.every((ward) => ward.population !== null)
					? population
					: null,
				vi ? "Dân số hồ sơ hành chính" : "Administrative population",
			],
			[
				formatNumber(locale, sampleCount ?? 0),
				sampleCount,
				vi ? "Cơ sở mẫu có tọa độ" : "Geocoded sample sites",
			],
		] as const;
	}, [data, locale, mobileOpportunityPoints, vi]);

	const [financeSites, setFinanceSites] = useState(sites);
	const [financeSummaries, setFinanceSummaries] = useState<
		((CompareSiteFinanceSummary & { input: CompareFinance }) | null)[]
	>(() =>
		scope.centers.slice(0, maxSites).map((_, idx) => {
			const input = scope.finance?.[idx];
			if (!input) return null;
			const ro = financeReadout(input);
			return {
				input: ro.input,
				usable: ro.usable,
				surplusMonth: ro.surplusMonth,
				rentHeadroom: ro.rentHeadroom,
			};
		}),
	);

	if (financeSites !== sites) {
		setFinanceSites(sites);
		setFinanceSummaries(
			remapSites(financeSites, sites, financeSummaries, null),
		);
	}
	const [cannibalizationTransferPct, setCannibalizationTransferPct] =
		useState("25");

	/* ------------------------------------------- local config & undo state */

	const [weightsDraft, setWeightsDraft] = useState<Record<
		keyof Pillars,
		string
	> | null>(null);
	const [configBackup, setConfigBackup] = useState<AppliedConfigBackup | null>(
		null,
	);
	const [previousSiteC, setPreviousSiteC] = useState<Coordinates | null>(null);
	const [excludedAnchors, setExcludedAnchors] = useState<
		Record<string, boolean>
	>({});
	const [topOpen, setTopOpen] = useState(false);

	const [rawTopRun, setTopRun] = useState<TopRun | null>(null);
	/** Bumped on every A/B/C replacement, so finance drafts remount empty. */
	const [financeEpoch, setFinanceEpoch] = useState(0);
	const [hasFinanceDraft, setHasFinanceDraft] = useState(false);

	const weights: Pillars = useMemo(() => {
		if (weightsDraft) {
			const parseWeight = (raw: string) =>
				raw.trim() === "" ? Number.NaN : Number(raw);
			return {
				demand: parseWeight(weightsDraft.demand),
				competition: parseWeight(weightsDraft.competition),
				access: parseWeight(weightsDraft.access),
			};
		}
		return defaultSiteWeights(scope.industry);
	}, [weightsDraft, scope.industry]);

	/* ------------------------------------------- tabs, layout & mobile */

	const [activeTab, setActiveTab] = useState<CompareTabId>("overview");
	const [fullTable, setFullTable] = useState(false);
	const [whyExpanded, setWhyExpanded] = useState(false);
	const [demandSubWeights, setDemandSubWeights] = useState<DemandSubWeights>(
		DEMAND_SUB_WEIGHT_PRESETS[1],
	);
	const [desktopPair, setDesktopPair] = useState<readonly [number, number]>([
		0, 1,
	]);
	const [mobileSiteIndex, setMobileSiteIndex] = useState(0);
	const [isMobile, setIsMobile] = useState(false);

	useEffect(() => {
		if (typeof window === "undefined" || !window.matchMedia) return;
		const mq = window.matchMedia("(max-width: 55.99rem)");
		const sync = () => setIsMobile(mq.matches);
		sync();
		mq.addEventListener("change", sync);
		return () => mq.removeEventListener("change", sync);
	}, []);

	// Keep desktopPair and mobileSiteIndex within current site bounds.
	const activeDesktopPair: readonly [number, number] = useMemo(() => {
		if (sites.length < 3) return [0, 1];
		const [left, right] = desktopPair;
		if (left < sites.length && right < sites.length && left !== right) {
			return [left, right];
		}
		return [0, 1];
	}, [sites.length, desktopPair]);

	const activeMobileIndex =
		mobileSiteIndex < sites.length ? mobileSiteIndex : 0;

	/* ------------------------------------------- map controls & engines */

	const [showCompetition, setShowCompetition] = useState(true);
	const [showAmenities, setShowAmenities] = useState(true);
	const [showCompanies, setShowCompanies] = useState(true);
	const [showRoads, setShowRoads] = useState(false);
	useEffect(() => {
		if (data.roads) setShowRoads(true);
	}, [data.roads]);
	const [heat, setHeat] = useState(false);
	const [mapMode, setMapMode] = useState<HueMapMode>("light");
	const measurementA = useRef<PaneMeasurement | null>(null);
	const measurementB = useRef<PaneMeasurement | null>(null);
	const [engineState, dispatchEngine] = useReducer(
		compareEngineReducer,
		onlineBasemap,
		createInitialCompareEngineState,
	);
	const [linked, setLinked] = useState(true);
	const [nudgeMeters, setNudgeMeters] = useState<number>(20);
	const [zoom, setZoomState] = useState(15);
	const [olBasemaps, setOlBasemaps] = useState<
		[OpenLayersBasemap, OpenLayersBasemap]
	>(["satellite", "satellite"]);
	const [picking, setPicking] = useState(false);
	const [cameras, setCameras] = useState<
		[ComparePaneCamera | null, ComparePaneCamera | null]
	>([null, null]);

	const engineStateRef = useRef(engineState);
	engineStateRef.current = engineState;
	const camerasRef = useRef<
		[ComparePaneCamera | null, ComparePaneCamera | null]
	>([null, null]);
	const restoreViewsRef = useRef<
		[ComparePaneView | null, ComparePaneView | null]
	>([null, null]);
	const zoomRef = useRef(15);
	zoomRef.current = zoom;
	const linkedRef = useRef(linked);
	linkedRef.current = linked;
	const isMobileRef = useRef(isMobile);
	isMobileRef.current = isMobile;
	const onlineBasemapRef = useRef(onlineBasemap);
	onlineBasemapRef.current = onlineBasemap;
	const paneBasesRef = useRef<[Coordinates | null, Coordinates | null]>([
		null,
		null,
	]);
	const paneSiteIndicesRef = useRef<[number | null, number | null]>([
		null,
		null,
	]);
	const lastPaneCenterKeysRef = useRef<[string, string]>(["", ""]);

	const updateRef = useRef(update);
	updateRef.current = update;

	/* ------------------------------------------- P1.4 walking isochrone */

	const resolvedInitialIsochrone: WalkingIsochroneAvailability | undefined =
		initialIsochroneAvailability ??
		(onlineWalking !== undefined
			? {
					configured: onlineWalking,
					provider: onlineWalking ? "valhalla" : "none",
					source: onlineWalking ? "valhalla" : "none",
					reachable: onlineWalking,
				}
			: undefined);

	const [isochroneAvailability, setIsochroneAvailability] =
		useState<WalkingIsochroneAvailability | null>(
			resolvedInitialIsochrone ?? null,
		);
	const [catchmentMode, setCatchmentMode] = useState<"radius" | "walking">(
		"radius",
	);
	const [walkingMinutes, setWalkingMinutes] =
		useState<WalkingIsochroneMinutes>(10);
	const [walkingReloadNonce, setWalkingReloadNonce] = useState(0);
	const [walkingState, setWalkingState] = useState<
		Record<
			number,
			{
				loading: boolean;
				result:
					| WalkingIsochroneFetchResult
					| LocalWalkingIsochroneResult
					| null;
			}
		>
	>({});
	const [accessV3Open, setAccessV3Open] = useState(false);
	const [dasymetricOpen, setDasymetricOpen] = useState(false);

	const isochroneSessionsRef = useRef([
		createWalkingIsochroneSession(),
		createWalkingIsochroneSession(),
		createWalkingIsochroneSession(),
	]);

	useEffect(() => {
		if (resolvedInitialIsochrone !== undefined) return;
		const controller = new AbortController();
		let mounted = true;
		checkWalkingIsochroneAvailability({ signal: controller.signal }).then(
			(availability) => {
				if (mounted) setIsochroneAvailability(availability);
			},
		);
		return () => {
			mounted = false;
			controller.abort();
		};
	}, [resolvedInitialIsochrone]);

	const walkingConfigured = isochroneAvailability?.configured === true;
	const localWalkingAvailable =
		!walkingConfigured && Boolean(data.roads?.features?.length);

	useEffect(() => {
		const sessions = isochroneSessionsRef.current;
		if (
			walkingReloadNonce < 0 ||
			catchmentMode !== "walking" ||
			sites.length === 0
		) {
			for (const session of sessions) {
				session.switchToRadiusMode(effectiveRadiusKm);
			}
			setWalkingState({});
			return;
		}

		if (!walkingConfigured) {
			for (const session of sessions) {
				session.switchToRadiusMode(effectiveRadiusKm);
			}
			if (!localWalkingAvailable) {
				setWalkingState({});
				return;
			}
			const nextLocal: Record<
				number,
				{ loading: boolean; result: LocalWalkingIsochroneResult | null }
			> = {};
			sites.forEach((site, idx) => {
				nextLocal[idx] = {
					loading: false,
					result: computeLocalRoadWalkingIsochrone(data, site, walkingMinutes),
				};
			});
			setWalkingState(nextLocal);
			return;
		}

		let cancelled = false;
		const nextLoading: Record<
			number,
			{ loading: boolean; result: WalkingIsochroneFetchResult | null }
		> = {};
		sites.forEach((_, idx) => {
			nextLoading[idx] = { loading: true, result: null };
		});
		setWalkingState(nextLoading);

		sites.forEach((site, idx) => {
			const session = sessions[idx];
			if (!session) return;
			session.fetchWalking(site, walkingMinutes).then((outcome) => {
				if (cancelled || outcome.stale) return;
				setWalkingState((prev) => ({
					...prev,
					[idx]: { loading: false, result: outcome.result },
				}));
			});
		});

		return () => {
			cancelled = true;
			for (const session of sessions) session.cancel();
		};
	}, [
		catchmentMode,
		walkingConfigured,
		localWalkingAvailable,
		data,
		walkingMinutes,
		sites,
		effectiveRadiusKm,
		walkingReloadNonce,
	]);

	/* ---------------------------------------- anchor POI & unified analysis */

	const sourcePois = useMemo(
		() => sites.map((site) => findExactSitePoi(data, site)),
		[data, sites],
	);

	const matchedAnchors = useMemo(
		() =>
			sourcePois.map((source) =>
				source && matchesIndustry(source.feature, scope.industry)
					? { id: source.id, name: source.name }
					: null,
			),
		[sourcePois, scope.industry],
	);

	const siteInputs: CompareSiteInput[] = useMemo(
		() =>
			sites.map((center, index) => {
				const letter = letters[index] ?? "A";
				const sourcePoi = sourcePois[index];
				const anchor = matchedAnchors[index];
				const excludeKey = anchor
					? anchorExclusionKey(scope.industry, anchor.id)
					: null;
				const excludeActive = Boolean(
					excludeKey && excludedAnchors[excludeKey],
				);
				return {
					letter,
					name: sourcePoi?.name || `${text.site} ${letter}`,
					lon: center.lon,
					lat: center.lat,
					anchorId: excludeActive && anchor ? anchor.id : undefined,
					finance: financeSummaries[index] ?? null,
				};
			}),
		[
			sites,
			sourcePois,
			matchedAnchors,
			excludedAnchors,
			scope.industry,
			financeSummaries,
			text.site,
		],
	);

	/**
	 * ONE unified analysis model driving verdict, table, radar, 4×5 matrix,
	 * multi-radius chart, explainability breakdown, warnings, and print report.
	 */
	const analysis: CompareAnalysis = useMemo(
		() =>
			buildCompareAnalysis({
				data,
				sites: siteInputs,
				industry: scope.industry,
				radiusKm: effectiveRadiusKm,
				weights,
				excludeReason: "user-selected-anchor-replacement",
			}),
		[data, siteInputs, scope.industry, effectiveRadiusKm, weights],
	);
	const scopedObservations = useMemo(
		() =>
			filterObservationsByScope(researchObservations, {
				researchId: researchBrief.researchId,
			}),
		[researchBrief.researchId, researchObservations],
	);

	const siteCompetitorStats = useMemo(() => {
		const map = new Map<
			string,
			{
				customersFourGroupPoiCount: number | null;
				mapPoiIds: string[] | undefined;
				fourGroupIds: string[];
				allPoiIds: string[];
				discoveredOutsideMapCount: number;
				metrics: ReturnType<typeof selectObservationMetrics>;
			}
		>();
		const hasPoiLayer = analysis.poisLoaded && Boolean(data.pois);
		for (const site of analysis.sites) {
			const siteId = `${site.coords.lon.toFixed(6)},${site.coords.lat.toFixed(6)}`;
			const observations = filterObservationsByScope(scopedObservations, {
				siteId,
			});
			const mapPoiIds: string[] = [];
			const allPoiIds: string[] = [];
			const seen = new Set<string>();
			let fourGroupCount: number | null = null;
			if (hasPoiLayer && data.pois) {
				let unnamedCount = 0;
				for (const feature of data.pois.features) {
					const coords = coordinatesOf(feature);
					if (!coords) continue;
					if (!(distanceKm(site.coords, coords) <= effectiveRadiusKm)) continue;
					const id = pointProperties(feature).id;
					if (id) {
						allPoiIds.push(id);
						if (matchesIndustry(feature, scope.industry)) mapPoiIds.push(id);
					}
					if (sourceBucket(feature, scope.industry, allSources) === null)
						continue;
					if (id) {
						seen.add(id);
					} else {
						unnamedCount += 1;
					}
				}
				fourGroupCount = seen.size + unnamedCount;
			}
			const ids = hasPoiLayer ? mapPoiIds : undefined;
			const metrics = selectObservationMetrics(observations, {
				minSample: 5,
				mapPoiIds: ids,
				productSpec: researchBrief.productSpec,
			});
			map.set(siteId, {
				mapPoiIds: ids,
				metrics,
				customersFourGroupPoiCount: fourGroupCount,
				fourGroupIds: [...seen],
				allPoiIds,
				discoveredOutsideMapCount: metrics.discoveredOutsideMapCount,
			});
		}
		return map;
	}, [
		analysis.poisLoaded,
		analysis.sites,
		data.pois,
		effectiveRadiusKm,
		researchBrief.productSpec,
		scope.industry,
		scopedObservations,
	]);
	const scenarioSites = useMemo(
		() =>
			analysis.sites.map((site) => {
				const siteId =
					site.coords.lon.toFixed(6) + "," + site.coords.lat.toFixed(6);
				return {
					siteId,
					label: site.letter,
					legacy: financeSummaries[site.index]?.input ?? null,
					site,
					metrics: siteCompetitorStats.get(siteId)?.metrics,
				};
			}),
		[analysis.sites, financeSummaries, siteCompetitorStats],
	);
	const leaderId = (
		scenarioSites.find((row) => row.site.isLeader) ?? scenarioSites[0]
	)?.siteId;
	const sharedFinancials = resolveSiteScenario(researchBrief, leaderId ?? "");
	const primaryMetrics = leaderId
		? siteCompetitorStats.get(leaderId)?.metrics
		: undefined;
	const compareEvidenceSummary = useMemo(() => {
		const hasPoiLayer = analysis.poisLoaded && Boolean(data.pois);
		return selectResearchEvidenceSummary({
			locale,
			scope: {
				...researchScope,
				wardCodes: [...researchScope.wardCodes],
				researchId: researchBrief.researchId,
			},
			sites: analysis.sites.map((site) => {
				const siteId = `${site.coords.lon.toFixed(6)},${site.coords.lat.toFixed(6)}`;
				const observations = filterObservationsByScope(scopedObservations, {
					siteId,
				});
				const financials = resolveSiteScenario(researchBrief, siteId);
				const compStats = siteCompetitorStats.get(siteId);
				const topWard = site.scoreResult.wardShares?.[0] ?? null;
				return {
					siteId,
					slotLabel: site.letter,
					name: site.name,
					scopeKey: researchBrief.scopeKey,
					observations,
					minSample: 5,
					mapPoiIds: hasPoiLayer ? compStats?.mapPoiIds : undefined,
					brief: researchBrief,
					territory: {
						wardCode: topWard?.code ?? null,
						wardName: topWard?.name ?? null,
						profilePopulation: topWard?.population ?? null,
						profileAreaKm2: topWard?.areaKm2 ?? null,
						estimatedRadiusPopulation:
							site.scoreResult.residentProxy?.value != null
								? Math.round(site.scoreResult.residentProxy.value)
								: null,
						layersLoaded: {
							wards: Boolean(data.wards),
							pois: analysis.poisLoaded,
							roads: analysis.roadsLoaded,
							companies: Boolean(data.companies),
						},
					},
					competitorPrice: {
						osmSnapshotDate: osmSnapshot,
						customersFourGroupPoiCount:
							compStats?.customersFourGroupPoiCount ?? null,
						compareAllGroupPoiCount: site.scoreResult.sampleSize,
						sameIndustryCount: site.scoreResult.matchedPoiCount,
						thinSample:
							site.scoreResult.matchedPoiCount != null &&
							site.scoreResult.matchedPoiCount < competitorSampleMinimum,
						sampleBusinessesCount: site.scoreResult.companies,
						reviewBusinessesCount:
							site.scoreResult.activityAttractors?.reviewCompanies,
					},
					siteOperations: {
						scoreRaw: site.scoreResult.scoreRaw,
						rentVndMonth: financials.rentVndMonth,
						rentObserved:
							researchBrief.siteChecks?.[siteId]?.rent === "verified",
						accessChecked:
							researchBrief.siteChecks?.[siteId]?.access === "verified",
						maxOrdersPerDay: financials.maxOrdersPerDay,
						capacityOrdersPerDay: financials.maxOrdersPerDay,
						breakEvenOrdersPerDay: financials.breakEvenOrdersPerDay,
						matrixWins:
							analysis.matrix.winsBySite.find(
								(entry) => entry.letter === site.letter,
							)?.wins ?? null,
						matrixValidConfigs: analysis.matrix.validConfigs,
						matrixTies: analysis.matrix.ties,
					},
				};
			}),
		});
	}, [
		analysis,
		data.companies,
		data.pois,
		data.wards,
		locale,
		researchBrief,
		researchScope,
		scopedObservations,
		siteCompetitorStats,
	]);
	const siteEvaluations = useMemo(() => {
		const map = new Map<string, ReturnType<typeof evaluateCandidate>>();
		const hasPoiLayer = analysis.poisLoaded && Boolean(data.pois);
		for (const site of analysis.sites) {
			const siteId = `${site.coords.lon.toFixed(6)},${site.coords.lat.toFixed(6)}`;
			const observations = filterObservationsByScope(scopedObservations, {
				siteId,
			});
			const financials = resolveSiteScenario(researchBrief, siteId);
			const compStats = siteCompetitorStats.get(siteId);
			const siteChecks = researchBrief.siteChecks?.[siteId];
			const evalInput = selectSiteEvaluationInput({
				siteId,
				slotLabel: site.letter,
				name: site.name,
				scopeKey: researchBrief.scopeKey,
				activeScopeKey: researchBrief.scopeKey,
				observations,
				minSample: 5,
				mapPoiIds: hasPoiLayer ? compStats?.mapPoiIds : undefined,
				brief: researchBrief,
				gisScoreRaw: site.scoreResult.scoreRaw,
				priceVnd: financials.effectivePriceVnd,
				variableCostPerOrderVnd: financials.variableCostPerOrderVnd,
				fixedCostVnd: financials.effectiveFixedCostVnd,
				openDaysPerMonth: financials.openDaysPerMonth,
				maxOrdersPerDay: financials.maxOrdersPerDay,
				capacityOrdersPerDay: financials.maxOrdersPerDay,
				rentConfirmedByUser: siteChecks?.rent === "verified",
				rentVndMonth:
					financials.effectiveFixedCostVnd == null
						? null
						: financials.rentVndMonth,
				fixedCostIncludesRent: true,
				verificationChecks: siteChecks
					? {
							presence: siteChecks.presence,
							rent: siteChecks.rent,
							access: siteChecks.access,
							legal: siteChecks.legal,
							...(siteChecks.price ? { price: siteChecks.price } : {}),
						}
					: undefined,
				evidence: {
					thinSample:
						site.scoreResult.matchedPoiCount != null &&
						site.scoreResult.matchedPoiCount < competitorSampleMinimum,
				},
				territory: {
					wardCode: site.scoreResult.wardShares?.[0]?.code ?? null,
					wardName: site.scoreResult.wardShares?.[0]?.name ?? null,
					profilePopulation:
						site.scoreResult.wardShares?.[0]?.population ?? null,
					profileAreaKm2: site.scoreResult.wardShares?.[0]?.areaKm2 ?? null,
					estimatedRadiusPopulation:
						site.scoreResult.residentProxy?.value != null
							? Math.round(site.scoreResult.residentProxy.value)
							: null,
					layersLoaded: {
						wards: Boolean(data.wards),
						pois: analysis.poisLoaded,
						roads: analysis.roadsLoaded,
						companies: Boolean(data.companies),
					},
				},
				competitorPrice: {
					osmSnapshotDate: osmSnapshot,
					customersFourGroupPoiCount:
						compStats?.customersFourGroupPoiCount ?? null,
					compareAllGroupPoiCount: site.scoreResult.sampleSize,
					sameIndustryCount: site.scoreResult.matchedPoiCount,
					thinSample:
						site.scoreResult.matchedPoiCount != null &&
						site.scoreResult.matchedPoiCount < competitorSampleMinimum,
					sampleBusinessesCount: site.scoreResult.companies,
					reviewBusinessesCount:
						site.scoreResult.activityAttractors?.reviewCompanies,
				},
				siteOperations: {
					scoreRaw: site.scoreResult.scoreRaw,
					maxOrdersPerDay: financials.maxOrdersPerDay,
					capacityOrdersPerDay: financials.maxOrdersPerDay,
					breakEvenOrdersPerDay: financials.breakEvenOrdersPerDay,
					matrixWins:
						analysis.matrix.winsBySite.find(
							(entry) => entry.letter === site.letter,
						)?.wins ?? null,
					matrixValidConfigs: analysis.matrix.validConfigs,
					matrixTies: analysis.matrix.ties,
				},
			});
			map.set(
				siteId,
				evaluateCandidate({
					...evalInput,
					invalidScenario: financials.invalid,
					demandOrdersPerMonth: financials.demandOrdersPerMonth,
				}),
			);
		}
		return map;
	}, [
		analysis,
		data.companies,
		data.pois,
		data.wards,
		researchBrief,
		scopedObservations,
		siteCompetitorStats,
	]);
	const decisionCandidates: DecisionCandidate[] = useMemo(
		() =>
			analysis.sites.map((site) => {
				const siteId = `${site.coords.lon.toFixed(6)},${site.coords.lat.toFixed(6)}`;
				const ev = siteEvaluations.get(siteId);
				const metrics = siteCompetitorStats.get(siteId)?.metrics;
				const f = resolveSiteScenario(researchBrief, siteId);
				const defaultAction: ShortlistAction =
					ev?.feasibilityStatus === "shortlisted" ? "keep" : "defer";
				return {
					siteId,
					label: `${site.letter} · ${site.name}`,
					gisScoreRaw: site.scoreResult.scoreRaw,
					rank: site.rank,
					risks: ev?.warnings,
					evidence: metrics ? snapshotEvidence(metrics, ev) : undefined,
					effectiveInputs: {
						priceSource: f.priceSource,
						costMode: f.costMode,
						linked: f.linked,
						totalTargetCustomers: f.marketInput.totalTargetCustomers,
						serviceableTargetCustomers:
							f.marketInput.serviceableTargetCustomers,
						monthlyFrequency: f.marketInput.monthlyFrequency,
						avgTicketVnd: f.marketInput.avgTicketVnd,
						expectedShareRatio: f.marketInput.expectedShareRatio,
						itemName: researchBrief.productSpec.itemName,
						servingSize: researchBrief.productSpec.servingSize,
						channel: researchBrief.productSpec.channel,
						priceVnd: f.effectivePriceVnd,
						fixedCostVnd: f.effectiveFixedCostVnd,
						variableCostPerOrderVnd: f.variableCostPerOrderVnd,
						openDaysPerMonth: f.openDaysPerMonth,
						maxOrdersPerDay: f.maxOrdersPerDay,
						rentVndMonth: f.rentVndMonth,
						otherFixedCostVndMonth: f.otherFixedCostVndMonth,
						demandOrdersPerMonth: f.demandOrdersPerMonth,
						breakEvenOrdersPerDay: f.breakEvenOrdersPerDay,
					},
					reconsiderCondition: ev?.missingItems[0] ?? null,
					feasibilityStatus: ev?.feasibilityStatus ?? "undetermined",
					recommendation: ev?.statusLabel ?? "Chưa đánh giá được",
					nextAction: ev?.missingItems[0] ?? "Xác minh thực địa",
					reasonCodes: ev?.reasonCodes ?? [],
					ownerAlias: null,
					todoStatus: "todo",
					shortlistAction: shortlistActions?.[siteId] ?? defaultAction,
					missingEvidence: ev?.missingItems ?? [],
				};
			}),
		[
			analysis.sites,
			shortlistActions,
			siteEvaluations,
			siteCompetitorStats,
			researchBrief,
		],
	);
	const primarySiteEvidence = useMemo(() => {
		const leaderLetter = analysis.verdict.leader?.letter ?? null;
		const leaderSite =
			(leaderLetter
				? analysis.sites.find((site) => site.letter === leaderLetter)
				: undefined) ?? analysis.sites[0];
		if (!leaderSite) return null;
		const siteId = `${leaderSite.coords.lon.toFixed(6)},${leaderSite.coords.lat.toFixed(6)}`;
		return getSiteEvidence(compareEvidenceSummary, siteId);
	}, [analysis.sites, analysis.verdict.leader, compareEvidenceSummary]);
	const siteEvaluationList = useMemo(
		() => [...siteEvaluations.values()],
		[siteEvaluations],
	);
	const topRun = useMemo(() => {
		if (!rawTopRun) return null;
		if (catchmentMode === "walking") return null;
		if (rawTopRun.industry !== scope.industry) return null;
		if (Math.abs(rawTopRun.radiusKm - effectiveRadiusKm) > 1e-9) return null;
		if (
			rawTopRun.weights.demand !== weights.demand ||
			rawTopRun.weights.competition !== weights.competition ||
			rawTopRun.weights.access !== weights.access
		)
			return null;
		if (rawTopRun.dataVersion !== (data.version ?? "unknown")) return null;
		const excludedIds = siteInputs.flatMap((site) =>
			site.anchorId ? [site.anchorId] : [],
		);
		const options = {
			data,
			industry: scope.industry,
			radiusKm: effectiveRadiusKm,
			weights,
			wardCode: rawTopRun.wardCode,
			excludedIds,
			candidateMode: rawTopRun.candidateMode,
		};
		const matchesDiverse =
			topRunKey({ ...options, diverse: true }) === rawTopRun.key ||
			topRunKey({ ...options, diverse: false }) === rawTopRun.key;
		if (!matchesDiverse) return null;
		return rawTopRun;
	}, [
		catchmentMode,
		data,
		data.version,
		effectiveRadiusKm,
		rawTopRun,
		scope.industry,
		siteInputs,
		weights,
	]);
	const decisionInput = useMemo(
		() => ({
			locale,
			brief: researchBrief,
			siteEvidence: primarySiteEvidence,
			siteEvaluations: siteEvaluationList,
			siteCount: analysis.sites.length,
			roadsLoaded: analysis.roadsLoaded,
			poisLoaded: analysis.poisLoaded,
			weightsValid: analysis.weightsValid,
			verdictState: analysis.verdict.state,
			topLeaderName: topRun?.sites[0]?.name ?? null,
			datasetVersion: analysis.dataVersion,
			dataDate: analysis.poisLoaded ? osmSnapshot : null,
			industry: scope.industry,
			radiusKm: effectiveRadiusKm,
		}),
		[
			topRun,
			analysis.dataVersion,
			analysis.poisLoaded,
			analysis.roadsLoaded,
			analysis.sites.length,
			analysis.verdict.state,
			analysis.weightsValid,
			effectiveRadiusKm,
			locale,
			primarySiteEvidence,
			researchBrief,
			scope.industry,
			siteEvaluationList,
		],
	);
	const summaryDecision = useMemo(
		() => deriveSummaryDecision(decisionInput),
		[decisionInput],
	);
	const selecting =
		summaryDecision.phase === "empty" || summaryDecision.phase === "single";
	const needRoads = !selecting && !data.roads;
	const saveNext =
		researchConsent &&
		!selecting &&
		!needRoads &&
		(hasUpdatedEvidence(decisionSnapshots.at(-1), decisionCandidates) ||
			(!decisionSnapshots.length && researchObservations.length > 0));
	const compareNext =
		!saveNext && !selecting && !needRoads && decisionSnapshots.length >= 2;
	const surveyNext = !selecting && !needRoads && !saveNext && !compareNext;
	const allSitesDeferred =
		summaryDecision.phase === "defer_all"
			? resolveDeferBothReason(siteEvaluationList, locale)
			: null;
	const executiveSummaryData = useMemo(() => {
		return {
			summary: buildExecutiveSummary(decisionInput),
			questions: buildSixQuestions(decisionInput),
		};
	}, [decisionInput]);
	const handleInspectEvidence = useCallback((ref: SummaryEvidenceRef) => {
		setFocusedEvidenceDrawer({
			siteId: ref.siteId,
			open: true,
			focusCode: ref.code,
			focusGroup: ref.group,
		});
	}, []);
	const handleSummaryNavigateTab = useCallback(
		(target: "compare" | "customers" | "fieldwork") => {
			if (target === "customers") {
				if (typeof window !== "undefined") {
					window.location.assign("/hue/customers");
				}
				return;
			}

			if (typeof document !== "undefined") {
				document
					.getElementById("research-evidence-title")
					?.scrollIntoView({ behavior: "smooth", block: "start" });
			}
		},
		[],
	);
	const researchReportAddon = useMemo(() => {
		// Build public answers from the same evaluation without private decision notes.
		const publicQuestions = buildSixQuestions({
			...decisionInput,
			publicReport: true,
			brief: { ...researchBrief, switchCondition: "" },
		});
		const sixQuestionsViMap = {
			"Khảo sát đâu trước?": publicQuestions[0]?.answer,
			"Phục vụ ai?": publicQuestions[1]?.answer,
			"Mức giá nào?": publicQuestions[2]?.answer,
			"Đối thủ nào?": publicQuestions[3]?.answer,
			"Rủi ro nào?": publicQuestions[4]?.answer,
			"Cần xác minh gì?": publicQuestions[5]?.answer,
		};
		let verifiedCount = 0;
		let pendingCount = 0;
		let disputedCount = 0;
		for (const ev of siteEvaluations.values()) {
			for (const status of Object.values(ev.verificationChecks)) {
				if (status === "verified") verifiedCount += 1;
				else if (status === "conflict") disputedCount += 1;
				else if (status === "not_checked") pendingCount += 1;
			}
		}
		return buildResearchReportAddon({
			locale,
			evidenceSummary: compareEvidenceSummary,
			currentCandidates: decisionCandidates.map((c) => ({
				...c,
				recommendation: vi
					? c.recommendation
					: (new Map([
							["unranked_missing_data", "Required data missing"],
							["priority_survey", "Prioritise survey"],
							["deferred_capacity", "Deferred: capacity"],
							["deferred_constraint", "Deferred: required conditions"],
							["shortlisted", "Shortlisted"],
						]).get(c.feasibilityStatus) ?? "Not yet assessed"),
				nextAction: c.reasonCodes.includes("capacity_below_break_even")
					? vi
						? "Xác minh công suất trước khi xem xét lại"
						: "Check capacity before reconsidering"
					: vi
						? c.nextAction
						: c.reasonCodes.includes("missing_capacity_or_confirmed_rent")
							? "Confirm capacity and rent on site"
							: "Verify on site",
				reconsiderCondition: null,
			})),
			siteFinance: decisionCandidates.flatMap((c) => {
				const f = resolveSiteScenario(researchBrief, c.siteId);
				if (f.breakEvenOrdersPerDay == null) return [];
				const market = f.market?.status === "ok" ? f.market : null;
				return [
					{
						label: c.label ?? c.siteId,
						priceVnd: f.effectivePriceVnd,
						monthlyRentVnd: f.rentVndMonth,
						fixedCostVnd: f.effectiveFixedCostVnd,
						variableCostPerOrderVnd: f.variableCostPerOrderVnd,
						breakEvenOrdersPerDay: f.breakEvenOrdersPerDay,
						breakEvenOrdersPerMonth: f.breakEvenOrdersPerMonth,
						demand: f.demandOrdersPerMonth,
						tamVnd: market?.tamVnd ?? null,
						samVnd: market?.samVnd ?? null,
						somVnd: market?.somVnd ?? null,
						sellableOrdersPerMonth: market?.sellableOrdersPerMonth ?? null,
						surplus: market?.netMonthlySurplusVnd ?? null,
						sensitivity: market
							? scenarioSensitivity(f.marketInput, 0.1)
							: undefined,
						sensitivityShockPct: market ? 10 : undefined,
					},
				];
			}),
			beforeSnapshot: decisionSnapshots.at(-2) ?? null,
			afterSnapshot: decisionSnapshots.at(-1) ?? null,
			sixQuestions: sixQuestionsViMap,
			limitations: publicQuestions[4] ? [publicQuestions[4].answer] : [],
			outcomes: researchOutcomes,
			weightVersions,
			dataDates: { OpenStreetMap: executiveSummaryData.summary.dataDate },
			verificationSummary: {
				verifiedCount,
				pendingCount,
				disputedCount,
			},
			includeFinance: true,
		});
	}, [
		compareEvidenceSummary,
		decisionCandidates,
		decisionInput,
		decisionSnapshots,
		executiveSummaryData,
		researchBrief,
		vi,
		locale,
		researchOutcomes,
		siteEvaluations,
		weightVersions,
	]);
	const topResearchReportAddon = useMemo(
		() =>
			topRun?.sites.length ? buildTopOnlyResearchAddon(topRun, locale) : null,
		[locale, topRun],
	);
	const radarResults = useMemo(() => {
		const list = analysis.sites.map((site) => site.scoreResult);
		return list.some((result) => result.percentiles !== null) ? list : null;
	}, [analysis.sites]);

	const demandNormComparison = useMemo(() => {
		if (!analysis.weightsValid || analysis.sites.length === 0) return null;
		return compareDemandNormalization({
			data,
			results: analysis.sites.map((site) => ({
				...site.scoreResult,
				siteId: site.letter,
				label: `${site.letter} · ${site.name}`,
			})),
			target: scope.industry,
			radiusKm: effectiveRadiusKm,
			weights,
			subWeights: demandSubWeights,
		});
	}, [
		analysis.weightsValid,
		analysis.sites,
		data,
		scope.industry,
		effectiveRadiusKm,
		weights,
		demandSubWeights,
	]);

	const accessV3Comparison = useMemo(() => {
		if (
			!accessV3Open ||
			!analysis.weightsValid ||
			!data.roads ||
			analysis.sites.length === 0
		)
			return null;
		return compareAccessV3({
			data,
			results: analysis.sites.map((site) => ({
				...site.scoreResult,
				siteId: site.letter,
				label: `${site.letter} · ${site.name}`,
			})),
			target: scope.industry,
			radiusKm: effectiveRadiusKm,
			weights,
		});
	}, [
		accessV3Open,
		analysis.weightsValid,
		analysis.sites,
		data,
		scope.industry,
		effectiveRadiusKm,
		weights,
	]);

	const dasymetricEstimates = useMemo(() => {
		if (!dasymetricOpen || analysis.sites.length === 0) return null;
		return analysis.sites.map((site) => ({
			letter: site.letter,
			name: site.name,
			estimate: estimateDasymetricCirclePopulation(
				data,
				site.coords,
				effectiveRadiusKm,
			),
		}));
	}, [dasymetricOpen, analysis.sites, data, effectiveRadiusKm]);

	const nearbyCampuses = useMemo(() => {
		const wardCodes = new Set<string>();
		for (const site of analysis.sites) {
			for (const ws of site.scoreResult.wardShares) {
				if (ws.code) wardCodes.add(ws.code);
			}
		}
		return campusesForWards([...wardCodes]);
	}, [analysis.sites]);

	const hasPois = analysis.poisLoaded;
	const poiPoints = useMemo(
		() =>
			(data.pois?.features ?? [])
				.map(coordinatesOf)
				.filter((point): point is Coordinates => point !== null),
		[data.pois],
	);

	const pairs = useMemo(() => {
		const rows: {
			from: number;
			to: number;
			distanceKm: number;
			overlapKm2: number;
			share: number;
			shared: number;
		}[] = [];
		for (let from = 0; from < sites.length; from += 1) {
			for (let to = from + 1; to < sites.length; to += 1) {
				const overlap = circleOverlap(
					sites[from],
					sites[to],
					effectiveRadiusKm,
				);
				rows.push({
					from,
					to,
					distanceKm: overlap.distanceKm,
					overlapKm2: overlap.overlapKm2,
					share: overlap.shareOfSmaller,
					shared: sharedPoints(
						sites[from],
						sites[to],
						effectiveRadiusKm,
						poiPoints,
					),
				});
			}
		}
		return rows;
	}, [sites, effectiveRadiusKm, poiPoints]);

	/** Shared wards appearing in ≥ 2 compared circles (P0.2 explainability). */
	const sharedWards = useMemo(() => {
		const counts = new Map<
			string,
			{ code: string; name: string; sites: SiteLetter[] }
		>();
		for (const site of analysis.sites) {
			for (const ws of site.scoreResult.wardShares) {
				const existing = counts.get(ws.code);
				if (existing) {
					if (!existing.sites.includes(site.letter)) {
						existing.sites.push(site.letter);
					}
				} else {
					counts.set(ws.code, {
						code: ws.code,
						name: ws.name,
						sites: [site.letter],
					});
				}
			}
		}
		return [...counts.values()].filter((entry) => entry.sites.length >= 2);
	}, [analysis.sites]);

	/** Walking isochrone raw counts & pairwise overlaps (P1.4). */
	const walkingCountsBySite = useMemo(() => {
		const map: Record<number, IsochroneFeatureCounts | null> = {};
		sites.forEach((_, idx) => {
			const result = walkingState[idx]?.result;
			if (!result || !result.ok) {
				map[idx] = null;
				return;
			}
			const anchor = matchedAnchors[idx];
			const excludeKey = anchor
				? anchorExclusionKey(scope.industry, anchor.id)
				: null;
			const excludeIds =
				anchor && excludeKey && excludedAnchors[excludeKey]
					? [anchor.id]
					: undefined;
			map[idx] = countFeaturesInIsochrone(
				{
					pois: data.pois,
					companies: data.companies,
					industry: scope.industry,
					excludeIds,
				},
				result.geometry,
			);
		});
		return map;
	}, [
		sites,
		walkingState,
		data.pois,
		data.companies,
		scope.industry,
		matchedAnchors,
		excludedAnchors,
	]);

	const walkingOverlaps = useMemo(() => {
		const rows: Array<{
			from: number;
			to: number;
			result: ReturnType<typeof computeIsochroneOverlap>;
		}> = [];
		for (let from = 0; from < sites.length; from += 1) {
			for (let to = from + 1; to < sites.length; to += 1) {
				const resA = walkingState[from]?.result;
				const resB = walkingState[to]?.result;
				if (resA?.ok && resB?.ok) {
					rows.push({
						from,
						to,
						result: computeIsochroneOverlap(resA.geometry, resB.geometry),
					});
				}
			}
		}
		return rows;
	}, [sites, walkingState]);

	/* ------------------------------------------------------------------ maps */

	const mapData = useMemo(() => {
		if ((!showCompetition && !showAmenities) || !data.pois) return data;
		const features = data.pois.features.filter((feature) => {
			if (showCompetition && matchesIndustry(feature, scope.industry))
				return true;
			if (
				showAmenities &&
				(amenityGroups as readonly string[]).includes(
					poiGroup(pointProperties(feature).kind),
				)
			)
				return true;
			return false;
		});
		return { ...data, pois: { ...data.pois, features } };
	}, [data, showCompetition, showAmenities, scope.industry]);

	const visible: Partial<Record<Layer, boolean>> = useMemo(
		() => ({
			city: true,
			wards: true,
			roads: showRoads && Boolean(data.roads),
			pois: true,
			companies: showCompanies,
			population: false,
		}),
		[showRoads, data.roads, showCompanies],
	);
	const pointMode: PointMode = heat ? "heat" : "points";

	const capturePaneView = useCallback(
		(slot: 0 | 1, override?: ComparePaneCamera | null) => {
			const camera =
				override === undefined ? camerasRef.current[slot] : override;
			if (!camera) return;
			const center = camera.getCenter();
			const nextZoom = camera.getZoom();
			if (
				!Number.isFinite(center.lng) ||
				!Number.isFinite(center.lat) ||
				!Number.isFinite(nextZoom)
			) {
				return;
			}
			restoreViewsRef.current[slot] = {
				center: { lon: center.lng, lat: center.lat },
				zoom: clampCompareZoom(nextZoom),
			};
		},
		[],
	);

	const updateCamera = useCallback(
		(slot: 0 | 1, camera: ComparePaneCamera | null) => {
			const current = camerasRef.current;
			if (current[slot] === camera) return;
			const next: [ComparePaneCamera | null, ComparePaneCamera | null] =
				slot === 0 ? [camera, current[1]] : [current[0], camera];
			camerasRef.current = next;
			setCameras(next);
		},
		[],
	);

	const setCanonicalZoom = useCallback((next: number) => {
		const clamped = clampCompareZoom(next);
		zoomRef.current = clamped;
		setZoomState(clamped);
	}, []);

	const applyEngineAction = useCallback((action: CompareEngineAction) => {
		const current = engineStateRef.current;
		const next = compareEngineReducer(current, action);
		if (next === current) return current;
		engineStateRef.current = next;
		dispatchEngine(action);
		return next;
	}, []);

	const setOlBasemap = useCallback((slot: 0 | 1, next: OpenLayersBasemap) => {
		setOlBasemaps((current) => {
			if (current[slot] === next) return current;
			return slot === 0 ? [next, current[1]] : [current[0], next];
		});
	}, []);

	const selectPaneEngine = useCallback(
		(slot: 0 | 1, next: PaneEngine) => {
			const current = engineStateRef.current;
			if (current.engines[slot] === next) return;
			if (next === "wemap" && !onlineBasemapRef.current) return;
			capturePaneView(slot);
			updateCamera(slot, null);
			applyEngineAction({ type: "select", slot, engine: next });
		},
		[applyEngineAction, capturePaneView, updateCamera],
	);

	const retryPaneEngine = useCallback(
		(slot: 0 | 1) => {
			const failure = engineStateRef.current.failures[slot];
			if (!failure) return;
			if (failure.engine === "wemap" && !onlineBasemapRef.current) return;
			capturePaneView(slot);
			updateCamera(slot, null);
			applyEngineAction({ type: "retry", slot });
		},
		[applyEngineAction, capturePaneView, updateCamera],
	);

	const handleEngineFailure = useCallback(
		(slot: 0 | 1, run: number, engine: MapEngine) => {
			const state = engineStateRef.current;
			if (state.runs[slot] !== run || state.engines[slot] !== engine) return;
			capturePaneView(slot);
			updateCamera(slot, null);
			applyEngineAction({ type: "fail", slot, run, engine });
		},
		[applyEngineAction, capturePaneView, updateCamera],
	);

	const handleCameraReady = useCallback(
		(
			slot: 0 | 1,
			run: number,
			engine: PaneEngine,
			camera: ComparePaneCamera | null,
		) => {
			const state = engineStateRef.current;
			if (state.runs[slot] !== run || state.engines[slot] !== engine) return;
			if (!camera) {
				const existing = camerasRef.current[slot];
				if (existing) capturePaneView(slot, existing);
				updateCamera(slot, null);
				return;
			}
			updateCamera(slot, camera);
			applyEngineAction({ type: "ready", slot, run, engine });
			const bases = paneBasesRef.current;
			const base = bases[slot];
			if (base) {
				lastPaneCenterKeysRef.current[slot] = `${base.lon},${base.lat}`;
			}
			const otherSlot: 0 | 1 = slot === 0 ? 1 : 0;
			const otherCamera = camerasRef.current[otherSlot];
			const otherBase = bases[otherSlot];
			const canLink = !isMobileRef.current && linkedRef.current;
			const restore = restoreViewsRef.current[slot];
			restoreViewsRef.current[slot] = null;
			const view = resolvePaneReadyView({
				linked: canLink,
				other:
					canLink && otherCamera && otherBase && base
						? {
								center: otherCamera.getCenter(),
								zoom: otherCamera.getZoom(),
								base: otherBase,
							}
						: null,
				base,
				restore,
				fallbackZoom: zoomRef.current,
			});
			if (!view) return;
			camera.jumpTo({ center: view.center, zoom: view.zoom });
			setCanonicalZoom(view.zoom);
		},
		[applyEngineAction, capturePaneView, setCanonicalZoom, updateCamera],
	);

	const handleStudyMapReady = useCallback(
		(slot: 0 | 1, run: number, engine: MapEngine, map: WemapMap | null) => {
			handleCameraReady(slot, run, engine, map ? wrapWemapCamera(map) : null);
		},
		[handleCameraReady],
	);

	const leftSiteIndex = activeDesktopPair[0];
	const rightSiteIndex = activeDesktopPair[1];
	paneBasesRef.current = isMobile
		? [sites[activeMobileIndex] ?? null, null]
		: [sites[leftSiteIndex] ?? null, sites[rightSiteIndex] ?? null];
	paneSiteIndicesRef.current = isMobile
		? [activeMobileIndex, null]
		: [leftSiteIndex, rightSiteIndex];

	const engine0 = engineState.engines[0];
	const run0 = engineState.runs[0];
	const engine1 = engineState.engines[1];
	const run1 = engineState.runs[1];
	const olCameraReady0 = useCallback(
		(camera: ComparePaneCamera | null) => {
			if (engine0 !== "openlayers") return;
			handleCameraReady(0, run0, "openlayers", camera);
		},
		[engine0, run0, handleCameraReady],
	);
	const olCameraReady1 = useCallback(
		(camera: ComparePaneCamera | null) => {
			if (engine1 !== "openlayers") return;
			handleCameraReady(1, run1, "openlayers", camera);
		},
		[engine1, run1, handleCameraReady],
	);
	const studyFailure0 = useCallback(() => {
		if (engine0 === "openlayers") return;
		handleEngineFailure(0, run0, engine0);
	}, [engine0, run0, handleEngineFailure]);
	const studyFailure1 = useCallback(() => {
		if (engine1 === "openlayers") return;
		handleEngineFailure(1, run1, engine1);
	}, [engine1, run1, handleEngineFailure]);
	const studyReady0 = useCallback(
		(map: WemapMap | null) => {
			if (engine0 === "openlayers") return;
			handleStudyMapReady(0, run0, engine0, map);
		},
		[engine0, run0, handleStudyMapReady],
	);
	const studyReady1 = useCallback(
		(map: WemapMap | null) => {
			if (engine1 === "openlayers") return;
			handleStudyMapReady(1, run1, engine1, map);
		},
		[engine1, run1, handleStudyMapReady],
	);
	const olBasemapChange0 = useCallback(
		(next: OpenLayersBasemap) => setOlBasemap(0, next),
		[setOlBasemap],
	);
	const olBasemapChange1 = useCallback(
		(next: OpenLayersBasemap) => setOlBasemap(1, next),
		[setOlBasemap],
	);

	useEffect(() => {
		if (isMobile) return;
		const [a, b] = cameras;
		const leftCenter = sites[leftSiteIndex];
		const rightCenter = sites[rightSiteIndex];
		if (!linked || !a || !b || !leftCenter || !rightCenter) return;
		return linkPanes(a, b, leftCenter, rightCenter, setCanonicalZoom);
	}, [
		isMobile,
		linked,
		cameras,
		sites,
		leftSiteIndex,
		rightSiteIndex,
		setCanonicalZoom,
	]);

	const zoomBothBy = useCallback(
		(delta: number) => {
			const [left, right] = camerasRef.current;
			if (!isMobileRef.current && linkedRef.current && left && right) {
				const targetZoom = clampCompareZoom(left.getZoom() + delta);
				left.jumpTo({ zoom: targetZoom });
				right.jumpTo({ zoom: targetZoom });
				setCanonicalZoom(targetZoom);
				return;
			}
			let known: number | null = null;
			for (const camera of camerasRef.current) {
				if (!camera) continue;
				const nextZoom = clampCompareZoom(camera.getZoom() + delta);
				camera.jumpTo({ zoom: nextZoom });
				known = nextZoom;
			}
			if (known !== null) setCanonicalZoom(known);
		},
		[setCanonicalZoom],
	);

	const reframe = useCallback(() => {
		const targetIndices = isMobile
			? [activeMobileIndex]
			: [leftSiteIndex, rightSiteIndex];
		targetIndices.forEach((siteIdx, paneIdx) => {
			const camera = camerasRef.current[paneIdx];
			const center = sites[siteIdx];
			if (camera && center) {
				const liveZoom = camera.getZoom();
				const targetZoom = Number.isFinite(liveZoom)
					? clampCompareZoom(liveZoom)
					: clampCompareZoom(zoomRef.current);
				camera.jumpTo({
					center: [center.lon, center.lat],
					zoom: targetZoom,
				});
			}
		});
	}, [sites, isMobile, activeMobileIndex, leftSiteIndex, rightSiteIndex]);

	useEffect(() => {
		const targets: Array<[0 | 1, Coordinates | undefined]> = isMobile
			? [[0, sites[activeMobileIndex]]]
			: [
					[0, sites[leftSiteIndex]],
					[1, sites[rightSiteIndex]],
				];
		for (const [slot, center] of targets) {
			const key = center ? `${center.lon},${center.lat}` : "";
			if (lastPaneCenterKeysRef.current[slot] === key) continue;
			lastPaneCenterKeysRef.current[slot] = key;
			const camera = camerasRef.current[slot];
			if (camera && center) {
				camera.jumpTo({
					center: [center.lon, center.lat],
					zoom: clampCompareZoom(camera.getZoom()),
				});
			}
		}
	}, [isMobile, activeMobileIndex, leftSiteIndex, rightSiteIndex, sites]);

	/* ----------------------------------------------------------- site edits */

	const hasAssumptions = Boolean(
		decisionSnapshots.length ||
			researchObservations.length ||
			researchOutcomes.length ||
			weightVersions.length ||
			Object.keys(shortlistActions ?? {}).length ||
			researchBrief.decision !== "defer_both" ||
			researchBrief.siteScenarios ||
			researchBrief.siteChecks ||
			researchBrief.targetCustomer.description ||
			researchBrief.switchCondition ||
			Object.values(researchBrief.productSpec).some(
				(value) => value != null && value !== "",
			) ||
			Object.values(researchBrief.constraints).some((value) => value != null),
	);
	const scopeWarning = hasAssumptions
		? vi
			? "Giả định nghiên cứu và lịch sử đã lưu không chuyển sang phạm vi mới. Quay lại đúng ngành, phường, bán kính và tập điểm để xem lại dữ liệu đã lưu."
			: "Research assumptions and saved history do not carry over to the new scope. Return to the same industry, wards, radius and set of sites to see saved data."
		: undefined;
	const confirmScopeChange = useCallback(
		() => !scopeWarning || window.confirm(scopeWarning),
		[scopeWarning],
	);

	const moveSite = useCallback(
		(index: number, point: Coordinates, preserveCamera = false) => {
			if (!finitePoint(point)) return;
			if (!confirmScopeChange()) {
				// A dragged marker has already moved in the map engine.
				if (preserveCamera) updateRef.current({ centers: [...sites] });
				return;
			}
			if (preserveCamera) {
				const key = `${point.lon},${point.lat}`;
				for (const slot of [0, 1] as const) {
					if (paneSiteIndicesRef.current[slot] === index) {
						lastPaneCenterKeysRef.current[slot] = key;
					}
				}
			}
			const next = sites.map((site, at) => (at === index ? point : site));
			updateRef.current({ centers: next });
		},
		[sites, confirmScopeChange],
	);

	const addSite = useCallback(
		(point: Coordinates) => {
			if (!finitePoint(point) || !confirmScopeChange()) return;
			const targetIndex = Math.min(sites.length, maxSites - 1);
			const key = `${point.lon},${point.lat}`;
			for (const slot of [0, 1] as const) {
				if (paneSiteIndicesRef.current[slot] === targetIndex) {
					lastPaneCenterKeysRef.current[slot] = key;
				}
			}
			if (sites.length >= maxSites) {
				setPreviousSiteC(sites[maxSites - 1] ?? null);
				const next = [...sites.slice(0, maxSites - 1), point];
				updateRef.current({ centers: next });
			} else {
				setPreviousSiteC(null);
				updateRef.current({ centers: [...sites, point] });
			}
		},
		[sites, confirmScopeChange],
	);

	const undoReplaceC = useCallback(() => {
		if (!previousSiteC || sites.length < maxSites || !confirmScopeChange())
			return;
		const next = [...sites.slice(0, maxSites - 1), previousSiteC];
		setPreviousSiteC(null);
		updateRef.current({ centers: next });
	}, [previousSiteC, sites, confirmScopeChange]);

	const removeSite = useCallback(
		(index: number) => {
			if (!confirmScopeChange()) return;
			setPreviousSiteC(null);
			setExcludedAnchors({});
			updateRef.current({
				centers: sites.filter((_, at) => at !== index),
			});
		},
		[sites, confirmScopeChange],
	);

	/**
	 * Stable memoized props for both frames so finance keystrokes never rebuild
	 * map arrays or recreate map instances (QA-09b).
	 */
	const paneCenters = useMemo(
		() => [
			sites[leftSiteIndex] ? [sites[leftSiteIndex]] : noCenter,
			sites[rightSiteIndex] ? [sites[rightSiteIndex]] : noCenter,
		],
		[sites, leftSiteIndex, rightSiteIndex],
	);
	const mobilePaneCenters = useMemo(
		() => (sites[activeMobileIndex] ? [sites[activeMobileIndex]] : noCenter),
		[sites, activeMobileIndex],
	);
	const pinMovers = useMemo(
		() =>
			sites.map(
				(_, index) => (_pin: number, point: Coordinates) =>
					moveSite(index, point, true),
			),
		[sites, moveSite],
	);
	const otherCentersBySite = useMemo(
		() =>
			sites.map((_, siteIndex) =>
				sites
					.map((site, idx) =>
						idx === siteIndex
							? null
							: {
									label: (letters[idx] ?? "A") as "A" | "B" | "C",
									lat: site.lat,
									lon: site.lon,
								},
					)
					.filter(
						(
							item,
						): item is {
							label: "A" | "B" | "C";
							lat: number;
							lon: number;
						} => item !== null,
					),
			),
		[sites],
	);

	/* ------------------------------------ apply matrix / rank-reversal config */

	const applyConfigTemporarily = useCallback(
		(
			targetRadiusKm: number,
			targetWeights: Pillars,
			source: "reversal" | "matrix",
		) => {
			if (targetRadiusKm !== effectiveRadiusKm && !confirmScopeChange()) return;
			setConfigBackup((existing) => ({
				localRadiusOverride: existing
					? existing.localRadiusOverride
					: localRadiusOverride,
				weightsDraft: existing ? existing.weightsDraft : weightsDraft,
				appliedRadiusKm: targetRadiusKm,
				appliedWeightsLabel: sensitivityLabel(targetWeights),
				source,
			}));
			setLocalRadiusOverride(targetRadiusKm);
			setWeightsDraft({
				demand: String(targetWeights.demand),
				competition: String(targetWeights.competition),
				access: String(targetWeights.access),
			});
			setCatchmentMode("radius");
		},
		[localRadiusOverride, weightsDraft, effectiveRadiusKm, confirmScopeChange],
	);

	const restorePreviousConfig = useCallback(() => {
		if (!configBackup) return;
		if (
			(configBackup.localRadiusOverride ?? scope.radiusKm) !==
				effectiveRadiusKm &&
			!confirmScopeChange()
		)
			return;
		setLocalRadiusOverride(configBackup.localRadiusOverride);
		setWeightsDraft(configBackup.weightsDraft);
		setConfigBackup(null);
	}, [configBackup, scope.radiusKm, effectiveRadiusKm, confirmScopeChange]);

	/* ------------------------------------------ Compare -> Fieldwork handoff */

	const fieldworkPayload = useMemo(() => {
		const checklist = defaultSiteChecklist(locale);
		const leader =
			analysis.verdict.state === "lead" ? analysis.verdict.leader : null;
		const leaderSite = leader
			? analysis.sites.find((site) => site.index === leader.index)
			: null;
		const preferredSlot = leader?.letter;
		const preferredSiteId = leaderSite
			? (sourcePois[leaderSite.index]?.id ??
				customStopId(leaderSite.letter, leaderSite.coords))
			: undefined;
		return {
			industry: scope.industry,
			radiusKm: effectiveRadiusKm,
			wards: scope.wards,
			...(preferredSlot ? { preferredSlot } : {}),
			...(preferredSiteId ? { preferredSiteId } : {}),
			sites: analysis.sites.map((site) => ({
				slot: site.letter,
				poiId: sourcePois[site.index]?.id ?? null,
				name: site.name,
				coordinates: site.coords,
				ward: site.scoreResult.ward || undefined,
				wardName: site.scoreResult.wardName || undefined,
				checklist,
			})),
		};
	}, [
		locale,
		scope.industry,
		effectiveRadiusKm,
		scope.wards,
		analysis.sites,
		analysis.verdict,
		sourcePois,
	]);

	const fieldworkAction = useMemo(
		() => compareFieldworkAction(fieldworkPayload),
		[fieldworkPayload],
	);
	const fieldworkHref = fieldworkAction.href;

	const topThreeModel = useMemo(
		() =>
			buildTopThreeExplainability({
				analysis,
				topRun,
				locale,
			}),
		[analysis, topRun, locale],
	);

	const buildTopThreeFieldworkAction = useCallback(
		(item: TopThreeCandidateItem) => {
			const checklist = defaultSiteChecklist(locale);
			if (topThreeModel?.scope === "compared-sites" && item.letter) {
				const matchedSite =
					item.siteIndex !== undefined
						? analysis.sites.find((site) => site.index === item.siteIndex)
						: analysis.sites.find((site) => site.letter === item.letter);
				const preferredSiteId = matchedSite
					? (sourcePois[matchedSite.index]?.id ??
						customStopId(matchedSite.letter, matchedSite.coords))
					: item.id;
				return compareFieldworkAction({
					industry: scope.industry,
					radiusKm: effectiveRadiusKm,
					wards: scope.wards,
					preferredSlot: item.letter,
					preferredSiteId,
					sites: analysis.sites.map((site) => ({
						slot: site.letter,
						poiId: sourcePois[site.index]?.id ?? null,
						name: site.name,
						coordinates: site.coords,
						ward: site.scoreResult.ward || undefined,
						wardName: site.scoreResult.wardName || undefined,
						checklist,
					})),
				});
			}

			const topItems = topThreeModel?.items ?? [];
			const slotIdx = topItems.findIndex(
				(candidate) => candidate.id === item.id,
			);
			const preferredSlot = slotIdx >= 0 ? letters[slotIdx] : undefined;
			const sourceItems = slotIdx >= 0 ? topItems : [item];
			return compareFieldworkAction({
				industry: scope.industry,
				radiusKm: effectiveRadiusKm,
				wards: topRun?.wardCode ? [topRun.wardCode] : scope.wards,
				...(preferredSlot ? { preferredSlot } : {}),
				preferredSiteId: item.id,
				sites: sourceItems.map((candidate, idx) => ({
					slot: letters[idx] ?? "A",
					poiId: candidate.id,
					name: candidate.name,
					coordinates: candidate.coords,
					wardName: candidate.wardName || undefined,
					checklist,
				})),
			});
		},
		[
			analysis.sites,
			effectiveRadiusKm,
			locale,
			scope.industry,
			scope.wards,
			sourcePois,
			topRun,
			topThreeModel,
		],
	);

	const handleSendToFieldwork = useCallback(() => {
		fieldworkAction.send();
	}, [fieldworkAction]);

	// The header's next button used to link the bare route, so it lost the names,
	// checklist and preferred slot this page already knows. Report the same
	// handoff the conclusion buttons use; it only prepares a preview, nothing is
	// created until the reader confirms it on Fieldwork.
	useEffect(() => {
		if (!reportNextAction) return;
		reportNextAction({
			href: fieldworkHref,
			onClick: handleSendToFieldwork,
		});
		return () => reportNextAction(null);
	}, [reportNextAction, fieldworkHref, handleSendToFieldwork]);

	/* -------------------------------------------------------- tab navigation */

	const handleTabKeyDown = useCallback(
		(event: KeyboardEvent<HTMLButtonElement>, currentIdx: number) => {
			let nextIdx: number | null = null;
			if (event.key === "ArrowRight") {
				nextIdx = (currentIdx + 1) % compareTabIds.length;
			} else if (event.key === "ArrowLeft") {
				nextIdx =
					(currentIdx - 1 + compareTabIds.length) % compareTabIds.length;
			} else if (event.key === "Home") {
				nextIdx = 0;
			} else if (event.key === "End") {
				nextIdx = compareTabIds.length - 1;
			}
			if (nextIdx === null) return;
			event.preventDefault();
			const nextId = compareTabIds[nextIdx];
			setActiveTab(nextId);
			if (typeof document !== "undefined") {
				document.getElementById(`compare-tab-${nextId}`)?.focus();
			}
		},
		[],
	);

	const handleJumpToWhy = useCallback(() => {
		setActiveTab("overview");
		setWhyExpanded(true);
		if (typeof document !== "undefined") {
			requestAnimationFrame(() => {
				document
					.getElementById("compare-why-score")
					?.scrollIntoView({ behavior: "smooth", block: "start" });
			});
		}
	}, []);

	/* ------------------------------------------------------------ formatting */

	const number = useCallback(
		(value: number | null, digits = 0) =>
			value === null || !Number.isFinite(value)
				? "—"
				: formatNumber(locale, value, { maximumFractionDigits: digits }),
		[locale],
	);
	const count = useCallback(
		(value: number | null, digits = 0) =>
			hasPois ? number(value, digits) : "—",
		[hasPois, number],
	);
	const km = useCallback(
		(value: number | null, digits = 2) =>
			value === null ? "—" : `${number(value, digits)} ${text.km}`,
		[number, text.km],
	);
	const formatRadius = useCallback(
		(radiusKm: number) => {
			const meters = Math.round(radiusKm * 1000);
			if (meters < 1000) return `${meters} m`;
			return km(radiusKm);
		},
		[km],
	);
	const fill = useCallback(
		(template: string, values: Record<string, string>) =>
			template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? ""),
		[],
	);

	const radiusChoices = useMemo(() => {
		const choices: number[] = [...radiusOptions];
		if (!choices.includes(effectiveRadiusKm)) choices.push(effectiveRadiusKm);
		return choices.sort((left, right) => left - right);
	}, [effectiveRadiusKm]);

	const handleFinanceSummaryChange = useCallback(
		(
			summaries: (
				| (CompareSiteFinanceSummary & { input: CompareFinance })
				| null
			)[],
		) => {
			setFinanceSummaries(summaries);
		},
		[],
	);

	/**
	 * Top 5 → A/B/C in one update. `addSite` three times would overwrite C and
	 * keep the old site's finance rows, so this replaces the centres at once,
	 * clears the rank undo, the anchor exclusions and the finance drafts.
	 */
	const applyTopSelection = useCallback((picked: Coordinates[]) => {
		if (picked.length < 2 || picked.length > maxSites) return;
		setPreviousSiteC(null);
		setExcludedAnchors({});
		setFinanceSummaries(picked.map(() => null));
		setFinanceEpoch((value) => value + 1);
		updateRef.current({
			centers: picked.slice(0, maxSites),
			finance: undefined,
		});
	}, []);

	const handleTopThreeCompare = useCallback(
		(item: TopThreeCandidateItem) => {
			if (topThreeModel?.scope === "compared-sites") {
				if (item.siteIndex !== undefined && analysis.sites.length >= 3) {
					const otherIdx = item.siteIndex === 0 ? 1 : 0;
					const pair: [number, number] =
						item.siteIndex < otherIdx
							? [item.siteIndex, otherIdx]
							: [otherIdx, item.siteIndex];
					setDesktopPair(pair);
				}
				if (typeof document !== "undefined") {
					document
						.getElementById("study-compare-table")
						?.scrollIntoView({ behavior: "smooth", block: "start" });
				}
				return;
			}
			const picked = (topThreeModel?.items ?? [])
				.slice(0, maxSites)
				.map((candidate) => candidate.coords);
			if (picked.length >= 2) {
				applyTopSelection(picked);
			}
		},
		[analysis.sites.length, applyTopSelection, topThreeModel],
	);

	/* ---------------------------------------------------- desktop map panes */

	const desktopPaneIndices = sites.length
		? [leftSiteIndex, rightSiteIndex]
		: [leftSiteIndex];

	const renderMapPane = (
		siteIndex: number,
		paneSlot: 0 | 1,
		centersProp: Coordinates[],
	) => {
		const center = sites[siteIndex];
		const letter = letters[siteIndex] ?? "A";
		const engine = engineState.engines[paneSlot];
		const engineRun = engineState.runs[paneSlot];
		const engineFailure = engineState.failures[paneSlot];
		const measurementRef = paneSlot === 0 ? measurementA : measurementB;
		const savedMeasurement =
			engine === "openlayers" ? null : measurementRef.current?.reading;
		const walkingRes =
			catchmentMode === "walking" ? walkingState[siteIndex]?.result : null;
		const walkingGeoJson: GeoJSON.FeatureCollection | null =
			catchmentMode === "walking" && walkingRes?.ok
				? {
						type: "FeatureCollection",
						features: [
							{
								type: "Feature",
								properties: { contour: walkingMinutes, mode: "pedestrian" },
								geometry: walkingRes.geometry,
							},
						],
					}
				: null;
		const paneRadiusLabel =
			catchmentMode === "walking"
				? walkingRes?.ok
					? fill(text.walkingMinuteOption, { min: String(walkingMinutes) })
					: "—"
				: km(effectiveRadiusKm);
		const mapRadiusKm = catchmentMode === "walking" ? 0 : effectiveRadiusKm;

		return (
			<div
				className="study-compare-pane"
				key={isMobile ? "mobile-pane" : `pane-${paneSlot}`}
			>
				<div className="study-compare-pane-head">
					<span className="study-compare-pane-label">
						{text.panePrefix} {letter} · {letter} · {paneRadiusLabel}
					</span>
					<div
						className="study-compare-engine-toggle"
						role="group"
						aria-label={`${text.engineToggle} ${letter}`}
					>
						<button
							type="button"
							aria-pressed={engine === "openlayers"}
							onClick={() => selectPaneEngine(paneSlot, "openlayers")}
						>
							{text.engineOpenLayers}
						</button>
						<button
							type="button"
							aria-pressed={engine === "maplibre"}
							onClick={() => selectPaneEngine(paneSlot, "maplibre")}
						>
							{text.engineMapLibre}
						</button>
						<button
							type="button"
							aria-pressed={engine === "wemap"}
							disabled={!onlineBasemap}
							aria-disabled={!onlineBasemap ? "true" : undefined}
							aria-label={
								onlineBasemap
									? undefined
									: `${text.engineWeMap}: ${text.engineWemapUnavailable}`
							}
							title={onlineBasemap ? undefined : text.engineWemapUnavailable}
							onClick={() => selectPaneEngine(paneSlot, "wemap")}
						>
							{text.engineWeMap}
						</button>
					</div>
					{!onlineBasemap ? (
						<span className="study-compare-engine-reason">
							{text.engineWemapUnavailable}
						</span>
					) : null}
				</div>
				{savedMeasurement && (
					<p className="study-compare-engine-reason">
						{savedMeasurement.kind === "distance"
							? formatMeasureDistance(savedMeasurement.value, locale)
							: formatMeasureArea(savedMeasurement.value, locale)}{" "}
						·{" "}
						{locale === "vi"
							? "Về OpenLayers để sửa phép đo"
							: "Return to OpenLayers to edit this measurement"}
					</p>
				)}
				{engineFailure ? (
					<div className="study-compare-engine-error" role="alert">
						<span>
							{fill(text.engineFailure, {
								engine:
									engineFailure.engine === "wemap"
										? text.engineWeMap
										: text.engineMapLibre,
								fallback:
									engineFailure.fallback === "openlayers"
										? text.engineOpenLayersName
										: engineFailure.fallback === "wemap"
											? text.engineWeMap
											: text.engineMapLibre,
							})}
						</span>
						<button type="button" onClick={() => retryPaneEngine(paneSlot)}>
							{text.engineRetry}
						</button>
					</div>
				) : null}
				{center ? (
					<StudyPointReadout
						locale={locale}
						point={center}
						data={data}
						pin={letter}
						place={analysis.sites[siteIndex]?.name}
						compact
					/>
				) : null}
				{center || paneSlot === 0 ? (
					<div className="study-compare-map">
						{engine === "openlayers" ? (
							<OpenLayersCompareMap
								locale={locale}
								data={mapData}
								centers={centersProp}
								radiusKm={mapRadiusKm}
								zoom={zoom}
								pinOffset={siteIndex}
								siteLabel={letter as "A" | "B" | "C"}
								otherCenters={otherCentersBySite[siteIndex]}
								isochroneGeometry={walkingRes?.ok ? walkingRes.geometry : null}
								pointMode={pointMode}
								visible={visible}
								measurementRef={measurementRef}
								initialBasemap={olBasemaps[paneSlot]}
								onBasemapChange={
									paneSlot === 0 ? olBasemapChange0 : olBasemapChange1
								}
								onCameraReady={paneSlot === 0 ? olCameraReady0 : olCameraReady1}
								onMovePin={center ? pinMovers[siteIndex] : undefined}
								onPick={picking ? addSite : undefined}
								label={placeDetail(
									locale,
									`${text.site} ${letter} · ${text.panePrefix} ${letter}`,
									center ?? null,
									data,
								)}
							/>
						) : (
							<LazyStudyMap
								key={`${engine}-${engineRun}`}
								loadingLabel={text.engineLoading}
								data={mapData}
								onlineBasemap={onlineBasemap}
								googleMaps={googleMaps}
								centers={centersProp}
								radiusKm={mapRadiusKm}
								isochroneGeoJson={walkingGeoJson}
								zoom={compareZoomToMapZoom(zoom)}
								mapMode={mapMode}
								onMapModeChange={setMapMode}
								pinOffset={siteIndex}
								pointMode={pointMode}
								visible={visible}
								onMapReady={paneSlot === 0 ? studyReady0 : studyReady1}
								onMovePin={center ? pinMovers[siteIndex] : undefined}
								onPick={picking ? addSite : undefined}
								label={placeDetail(
									locale,
									`${text.site} ${letter} · ${text.panePrefix} ${letter}`,
									center ?? null,
									data,
								)}
								requestedEngine={engine}
								onEngineFailure={paneSlot === 0 ? studyFailure0 : studyFailure1}
							/>
						)}
						{catchmentMode === "walking" && walkingRes?.ok ? (
							<p className="study-compare-map-badge" role="status">
								{walkingRes.source === "local-road-graph"
									? text.localWalkingStatusOk
									: text.walkingStatusOk}{" "}
								· {number(walkingRes.areaKm2, 2)} {text.km2}
							</p>
						) : null}
					</div>
				) : (
					<p className="study-compare-placeholder">{text.addSecond}</p>
				)}
			</div>
		);
	};

	const thinSampleWarning = analysis.verdict.hasThinSampleCaveat ? (
		<p
			className="study-compare-thin-sample"
			role="status"
			data-thin-sample-warning="true"
		>
			<strong>{text.thinSampleTitle}</strong>{" "}
			{fill(text.thinSampleSites, {
				sites: analysis.verdict.thinSampleSites
					.map(
						(site) =>
							`${site.letter} (${number(site.matchedPoiCount)} ${analysis.industryLabel[locale].toLowerCase()})`,
					)
					.join(", "),
				min: String(competitorSampleMinimum),
			})}{" "}
			{text.thinSampleHint}
		</p>
	) : null;

	const competitorRowLabel =
		analysis.competitorTerm === "sameCategory"
			? text.sameCategoryRow
			: text.competitorsRow;

	/* --------------------------------------------------------------- render */

	const applyCompareDemoCase = (
		demoCase: HueDemoCase<CompareDemoState>,
		preserveFlood = false,
	) => {
		const { state } = demoCase;
		const nextCenters = state.scope.centers.slice(0, maxSites);
		const nextScopeKey = buildScopeKey({
			industry: state.scope.industry,
			radiusKm: state.scope.radiusKm,
			wardCodes: state.scope.wards ?? [],
			centerIds: nextCenters.map(siteIdentity),
			datasetVersion: data.version ?? "unknown",
		});
		const demoSiteScenarios = state.finance
			? Object.fromEntries(
					state.finance.slice(0, nextCenters.length).map((finance, index) => {
						const siteId = `${nextCenters[index].lon.toFixed(6)},${nextCenters[index].lat.toFixed(6)}`;
						return [
							siteId,
							{
								priceVnd: finance.price,
								variableCostPerOrderVnd: finance.variableCost,
								costMode: "split" as const,
								rentVndMonth: finance.rent,
								otherFixedCostVndMonth:
									finance.payroll + finance.utilities + finance.operations,
								openDaysPerMonth: finance.days,
								maxOrdersPerDay: finance.orders,
							},
						];
					}),
				)
			: undefined;
		update({
			centers: nextCenters,
			industry: state.scope.industry,
			radiusKm: state.scope.radiusKm,
			wards: state.scope.wards ? [...state.scope.wards] : [],
			finance: state.finance ? state.finance.map((f) => ({ ...f })) : undefined,
		});
		if (demoSiteScenarios) {
			setResearchBrief({
				...researchBrief,
				scopeKey: nextScopeKey,
				productSpec: {
					...researchBrief.productSpec,
					expectedPriceVnd:
						state.finance?.[0]?.price ??
						researchBrief.productSpec.expectedPriceVnd,
				},
				constraints: {
					...researchBrief.constraints,
					variableCostPerOrderVnd: state.finance?.[0]?.variableCost ?? null,
					openDaysPerMonth: state.finance?.[0]?.days ?? null,
					maxOrdersPerDay: state.finance?.[0]?.orders ?? null,
				},
				siteScenarios: {
					...researchBrief.siteScenarios,
					...demoSiteScenarios,
				},
				updatedAt: new Date().toISOString(),
			});
		}
		setLocalRadiusOverride(null);
		setConfigBackup(null);
		setWeightsDraft(
			state.weights
				? {
						demand: String(state.weights.demand),
						competition: String(state.weights.competition),
						access: String(state.weights.access),
					}
				: null,
		);
		const targetId =
			state.channelScenario &&
			(state.scrollToSection === "study-compare-finance" ||
				(!state.scrollToSection &&
					(!state.activeTab || state.activeTab === "finance")))
				? "channel-finance-title"
				: state.scrollToSection;
		setActiveTab(
			(targetId && sectionTabs[targetId]) ??
				state.activeTab ??
				(state.channelScenario ? "finance" : "overview"),
		);
		setDesktopPair(state.desktopPair ?? [0, 1]);
		setWhyExpanded(
			Boolean(
				state.whyExpanded ||
					state.dasymetricOpen ||
					targetId === "compare-why-score",
			),
		);
		setDasymetricOpen(state.dasymetricOpen ?? false);
		setAccessV3Open(state.accessV3Open ?? false);
		setTopOpen(state.topOpen ?? false);
		if (state.catchmentMode !== undefined)
			setCatchmentMode(state.catchmentMode);
		if (state.walkingMinutes !== undefined)
			setWalkingMinutes(state.walkingMinutes);
		if (state.loadRoads && !data.roads && roadState !== "loading") {
			loadRoads();
		}
		setFinanceEpoch((value) => value + 1);
		if (!preserveFlood) setInitialFloodScenario(null);
		if (
			state.finance ||
			state.channelScenario ||
			state.cashFlowHorizon !== undefined ||
			state.rampUpEnabled !== undefined ||
			state.seasonalityEnabled !== undefined ||
			state.floodClosureDays !== undefined
		) {
			setDemoFinancePreset((prev) => ({
				nonce: (prev?.nonce ?? 0) + 1,
				cashFlowHorizon: state.cashFlowHorizon,
				rampUpEnabled: state.rampUpEnabled,
				seasonalityEnabled: state.seasonalityEnabled,
				floodClosureDays: state.floodClosureDays,
				channelScenario: state.channelScenario,
			}));
		} else {
			setDemoFinancePreset(null);
		}
		if (targetId) revealSection(targetId);
	};

	const getCurrentCompareState = (): CompareDemoState => {
		const w = weightsDraft
			? {
					demand: Number(weightsDraft.demand),
					competition: Number(weightsDraft.competition),
					access: Number(weightsDraft.access),
				}
			: undefined;
		const validWeights =
			w &&
			Number.isFinite(w.demand) &&
			Number.isFinite(w.competition) &&
			Number.isFinite(w.access) &&
			Math.abs(w.demand + w.competition + w.access - 100) < 1e-6
				? w
				: undefined;
		return {
			scope: {
				centers: scope.centers.slice(0, maxSites).map((c) => ({ ...c })),
				industry: scope.industry,
				radiusKm: effectiveRadiusKm,
				wards: [...scope.wards],
			},
			...(validWeights ? { weights: validWeights } : {}),
			activeTab,
			desktopPair: desktopPair as CompareDemoState["desktopPair"],
			whyExpanded,
			dasymetricOpen,
			accessV3Open,
			topOpen,
			catchmentMode,
			walkingMinutes,
			...(scope.finance?.length
				? { finance: scope.finance.map((f) => ({ ...f })) }
				: {}),
			loadRoads: Boolean(data.roads),
		};
	};

	const handleResetDemoCase = () => {
		update({
			wards: ["19789"],
			centers: demoCenters,
			industry: "cafe",
			radiusKm: 0.5,
			finance: undefined,
		});
		setLocalRadiusOverride(null);
		setWeightsDraft(null);
		setConfigBackup(null);
		setInitialFloodScenario(null);
		setDemoFinancePreset(null);
		setActiveTab("overview");
		setDesktopPair([0, 1]);
		setCatchmentMode("radius");
		setWalkingMinutes(10);
		setTopOpen(false);
		setDasymetricOpen(false);
		setAccessV3Open(false);
		setWhyExpanded(false);
		setFinanceEpoch((value) => value + 1);
	};

	useMasterDemoAutoApply("compare", (preset) => {
		const params = new URLSearchParams(window.location.search);
		if (params.has("floodDays") || params.has("floodOrderDeltaPct")) {
			applyCompareDemoCase(
				{
					...preset,
					state: {
						...preset.state,
						activeTab: "finance",
						scrollToSection: undefined,
						channelScenario: undefined,
						floodClosureDays: undefined,
					},
				},
				true,
			);
		} else applyCompareDemoCase(preset);
	});

	return (
		<div className="study-compare">
			<DemoCaseBar<CompareDemoState>
				locale={locale}
				page="compare"
				cases={BUILT_IN_COMPARE_CASES}
				validateState={validateCompareDemoState}
				onApplyCase={applyCompareDemoCase}
				getCurrentState={getCurrentCompareState}
				onReset={handleResetDemoCase}
			/>
			{/* ====================== 1. P0.4 TOP-OF-PAGE VERDICT SUMMARY ====================== */}
			<section
				className="study-compare-verdict"
				aria-labelledby="compare-verdict-title"
				data-verdict-state={
					allSitesDeferred ? "defer_both" : analysis.verdict.state
				}
				data-decision-phase={summaryDecision.phase}
			>
				<div className="study-compare-verdict-head">
					<span className="study-compare-verdict-badge">
						{allSitesDeferred
							? vi
								? siteEvaluationList.length === 2
									? "Hoãn cả hai"
									: "Hoãn tất cả"
								: siteEvaluationList.length === 2
									? "Defer both"
									: "Defer all"
							: text.verdictBadge[analysis.verdict.state]}
					</span>
					{analysis.sites.length >= 2 &&
						analysis.sites.every((site) => site.scoreResult.score !== null) && (
							<strong className="study-compare-verdict-scores">
								{text.score} ·{" "}
								{analysis.sites
									.map(
										({ letter, scoreResult }) =>
											`${letter}: ${number(scoreResult.scoreRaw ?? scoreResult.score, 1)}`,
									)
									.join(" · ")}
							</strong>
						)}
					<span className="study-compare-verdict-meta">
						{analysis.industryLabel[locale]} · {formatRadius(effectiveRadiusKm)}{" "}
						· {analysis.weightsLabel}
						{analysis.verdict.comparedScope
							? ` · ${analysis.verdict.comparedScope}`
							: ""}
					</span>
				</div>

				<h2
					id="compare-verdict-title"
					data-empty-comparison-prompt={sites.length === 0 || undefined}
					className="study-compare-verdict-title"
				>
					{allSitesDeferred
						? allSitesDeferred.headline
						: analysis.verdict.headline[locale]}
				</h2>

				<div className="study-compare-limitations">
					{thinSampleWarning}

					{summaryDecision.phase === "missing_layers" &&
					summaryDecision.missingLayers.length > 0 ? (
						<p
							className="hue-hint study-compare-decision-missing"
							role="status"
							data-decision-missing="true"
						>
							{vi
								? `Lớp còn thiếu: ${summaryDecision.missingLayers.join(", ")}. Tải lại trước khi xếp hạng. Thiếu không phải 0.`
								: `Missing layers: ${summaryDecision.missingLayers.join(", ")}. Load or retry before ranking — never treat missing as zero.`}
						</p>
					) : null}
				</div>
				{summaryDecision.phase === "prioritize_survey" &&
				summaryDecision.conditions.length > 0 ? (
					<div
						className="study-compare-decision-conditions"
						role="status"
						data-decision-conditions="true"
					>
						<p>
							<strong>
								{vi ? "Thứ tự ưu tiên khảo sát" : "Survey priority"}:
							</strong>{" "}
							{summaryDecision.surveyOrder.join(" → ")}
						</p>
						<ul>
							{summaryDecision.conditions.map((condition) => (
								<li key={condition.siteId}>
									<strong>{condition.label}:</strong> {condition.condition}
								</li>
							))}
						</ul>
					</div>
				) : null}

				<div className="study-actions study-compare-noprint">
					<select
						aria-label={vi ? "Đi tới phần" : "Jump to section"}
						value=""
						onChange={(event) => {
							const id = event.target.value;
							if (!id) return;
							if (id === "top-sites-panel") setTopOpen(true);
							const tab = sectionTabs[id];
							if (tab) setActiveTab(tab);
							revealSection(id);
						}}
					>
						<option value="" disabled>
							{vi ? "Đi tới…" : "Jump to…"}
						</option>
						<option value="compare-map-stage">
							{vi ? "So sánh" : "Compare"}
						</option>
						<option value="top-sites-panel">Top 5</option>
						<option value="study-compare-finance">{text.financeTitle}</option>
						<option value="compare-market-depth">
							{vi ? "TAM–SAM–SOM & Độ nhạy" : "TAM–SAM–SOM & Sensitivity"}
						</option>
						{sites.length > 0 && (
							<option value="research-evidence-title">
								{vi ? "Bằng chứng" : "Evidence"}
							</option>
						)}
						<option value="rf-history-title">
							{vi ? "Lịch sử" : "History"}
						</option>
						<option value="hue-compare-report">{text.reportTitle}</option>
					</select>
					{sites.length > 0 && (
						<button type="button" onClick={handleJumpToWhy}>
							{text.verdictWhyBtn}
						</button>
					)}

					{analysis.verdict.rankReversal ? (
						<button
							type="button"
							onClick={() => {
								const rev = analysis.verdict.rankReversal;
								if (!rev) return;
								applyConfigTemporarily(rev.radiusKm, rev.weights, "reversal");
							}}
						>
							{text.verdictTryReversalBtn} (
							{formatRadius(analysis.verdict.rankReversal.radiusKm)} ·{" "}
							{analysis.verdict.rankReversal.weightsLabel})
						</button>
					) : null}

					{sites.length > 0 ? (
						<a
							data-compare-primary={surveyNext || undefined}
							href={fieldworkHref}
							onClick={handleSendToFieldwork}
						>
							{surveyNext && fieldworkPayload.preferredSlot
								? (vi ? "Khảo sát điểm " : "Survey site ") +
									fieldworkPayload.preferredSlot
								: text.verdictFieldworkBtn}
						</a>
					) : null}

					{!selecting && !saveNext && (
						<a href="#rf-save-snapshot">
							{vi ? "Lưu kết quả" : "Save results"}
						</a>
					)}
					{(saveNext || compareNext) && (
						<a
							data-compare-primary
							href={saveNext ? "#rf-save-snapshot" : "#rf-history-title"}
						>
							{saveNext
								? vi
									? "Lưu kết quả"
									: "Save results"
								: vi
									? "So sánh hai lần đánh giá"
									: "Compare evaluations"}
						</a>
					)}
					{needRoads ? (
						<button
							data-compare-primary
							type="button"
							disabled={roadState === "loading"}
							onClick={loadRoads}
						>
							{roadState === "loading"
								? vi
									? "Đang tính…"
									: "Calculating…"
								: roadState === "error"
									? vi
										? "Thử tải lại lớp đường"
										: "Retry road layer"
									: text.verdictLoadRoadsBtn}
						</button>
					) : null}

					{previousSiteC ? (
						<button type="button" onClick={undoReplaceC}>
							{text.verdictUndoReplaceC}
						</button>
					) : null}
				</div>

				{configBackup ? (
					<div
						className="study-compare-undo-bar study-compare-noprint"
						role="status"
					>
						<span>
							{fill(text.verdictUndoConfigBar, {
								radius: formatRadius(configBackup.appliedRadiusKm),
								weights: configBackup.appliedWeightsLabel,
							})}
						</span>
						<button type="button" onClick={restorePreviousConfig}>
							{configBackup.source === "matrix"
								? text.verdictRestorePrevBtn
								: text.verdictUndoBtn}
						</button>
					</div>
				) : null}
			</section>

			{/* ====================== ANALYSIS TABS ====================== */}
			<div className="study-compare-tabs-shell">
				<label className="research-flow-consent">
					<input
						type="checkbox"
						checked={researchConsent}
						onChange={(event) =>
							handleResearchConsentChange(event.target.checked)
						}
					/>{" "}
					{vi
						? "Cho phép lưu khảo sát và bản ghi đánh giá trên thiết bị"
						: "Allow survey observations and evaluation records to be saved on this device"}
				</label>
				<div
					className="study-compare-tabs study-compare-noprint"
					role="tablist"
					aria-label={text.tabsAria}
				>
					{compareTabIds.map((tabId, tabIdx) => {
						const selected = activeTab === tabId;
						return (
							<button
								key={tabId}
								id={`compare-tab-${tabId}`}
								type="button"
								role="tab"
								aria-selected={selected}
								aria-controls={`compare-panel-${tabId}`}
								tabIndex={selected ? 0 : -1}
								onClick={() => setActiveTab(tabId)}
								onKeyDown={(event) => handleTabKeyDown(event, tabIdx)}
							>
								{text.tabs[tabId]}
							</button>
						);
					})}
				</div>

				{/* -------- TAB 1: OVERVIEW (Explainability + 4x5 Matrix + Multi-Radius) -------- */}
				<div
					id="compare-panel-overview"
					role="tabpanel"
					aria-labelledby="compare-tab-overview"
					hidden={activeTab !== "overview"}
					className="study-compare-tabpanel"
				>
					{/* ====================== 2. COMPACT TOOLBAR ====================== */}
					<section
						className="study-panel study-compare-toolbar study-compare-noprint"
						aria-label={text.toolbarTitle}
					>
						<div className="study-compare-toolbar-row">
							<label className="study-compare-inline-field">
								<span>{text.industry}</span>
								<select
									value={scope.industry}
									onChange={(event) => {
										if (!confirmScopeChange()) return;
										setExcludedAnchors({});
										updateRef.current({
											industry: event.target
												.value as (typeof industries)[number],
										});
									}}
								>
									{industries.map((industry) => (
										<option key={industry} value={industry}>
											{industryLabel(industry, locale)}
										</option>
									))}
								</select>
							</label>

							<div
								className="study-compare-segmented"
								role="group"
								aria-label={text.catchmentModeLabel}
							>
								<button
									type="button"
									aria-pressed={catchmentMode === "radius"}
									onClick={() => setCatchmentMode("radius")}
								>
									{text.catchmentRadius}
								</button>
								{walkingConfigured ? (
									<button
										type="button"
										aria-pressed={catchmentMode === "walking"}
										onClick={() => setCatchmentMode("walking")}
									>
										{text.catchmentWalking}
									</button>
								) : localWalkingAvailable ? (
									<button
										type="button"
										data-testid="local-walking-toggle"
										aria-pressed={catchmentMode === "walking"}
										onClick={() => setCatchmentMode("walking")}
									>
										{text.localWalkingToggle}
									</button>
								) : null}
							</div>

							{catchmentMode === "radius" ? (
								<div
									className="study-actions"
									role="group"
									aria-label={text.radius}
								>
									{radiusChoices.map((choice) => (
										<button
											type="button"
											key={choice}
											aria-pressed={Math.abs(choice - effectiveRadiusKm) < 1e-9}
											onClick={() => {
												if (
													choice !== effectiveRadiusKm &&
													!confirmScopeChange()
												)
													return;
												setLocalRadiusOverride(null);
												setConfigBackup(null);
												updateRef.current({ radiusKm: choice });
											}}
										>
											{formatRadius(choice)}
										</button>
									))}
								</div>
							) : (
								<div
									className="study-actions"
									role="group"
									aria-label={text.walkingMinutesLabel}
								>
									{WALKING_ISOCHRONE_MINUTES.map((min) => (
										<button
											type="button"
											key={min}
											aria-pressed={walkingMinutes === min}
											onClick={() => setWalkingMinutes(min)}
										>
											{fill(text.walkingMinuteOption, { min: String(min) })}
										</button>
									))}
								</div>
							)}
						</div>

						<div className="study-compare-toolbar-row">
							<div className="study-actions">
								<button
									type="button"
									onClick={() => {
										if (
											!sites.every(
												(site, i) =>
													site.lon === demoCenters[i]?.lon &&
													site.lat === demoCenters[i]?.lat,
											) ||
											sites.length !== demoCenters.length
										) {
											if (!confirmScopeChange()) return;
										}
										setPreviousSiteC(null);
										setExcludedAnchors({});
										updateRef.current({ centers: demoCenters });
									}}
								>
									{text.loadDemo}
								</button>
								<button
									type="button"
									data-testid="load-case-study"
									onClick={() => {
										const sameSites =
											sites.length === CASE_STUDY_CENTERS.length &&
											sites.every(
												(site, i) =>
													site.lon === CASE_STUDY_CENTERS[i]?.lon &&
													site.lat === CASE_STUDY_CENTERS[i]?.lat,
											);
										if (
											!sameSites ||
											scope.industry !== CASE_STUDY_META.industry ||
											Math.abs(
												effectiveRadiusKm - CASE_STUDY_META.defaultRadiusKm,
											) > 1e-9
										) {
											if (!confirmScopeChange()) return;
										}
										setPreviousSiteC(null);
										setExcludedAnchors({});
										setLocalRadiusOverride(null);
										setConfigBackup(null);
										updateRef.current({
											centers: CASE_STUDY_CENTERS.map((point) => ({
												...point,
											})),
											industry: CASE_STUDY_META.industry,
											radiusKm: CASE_STUDY_META.defaultRadiusKm,
										});
									}}
								>
									{vi
										? "Nạp bộ mẫu Cà phê Thuận Hóa (3 điểm)"
										: "Load Thuận Hóa Café Sample (3 sites)"}
								</button>
								<button
									type="button"
									data-testid="top-open"
									aria-controls="top-sites-panel"
									aria-expanded={topOpen}
									onClick={() => setTopOpen((value) => !value)}
								>
									{vi ? "Tìm Top 5" : "Find Top 5"}
								</button>
								<button
									type="button"
									data-compare-primary={selecting || undefined}
									aria-pressed={picking}
									onClick={() => setPicking((on) => !on)}
								>
									{selecting
										? vi
											? "Chọn điểm " + letters[sites.length] + " trên bản đồ"
											: "Pick site " + letters[sites.length] + " on the map"
										: text.startPick + (sites.length === 2 ? " C" : "")}
								</button>
								<button
									type="button"
									onClick={reframe}
									hidden={sites.length < 2 || isMobile}
									disabled={!cameras[0] && !cameras[1]}
								>
									{text.frame}
								</button>
								{!isMobile && sites.length >= 2 ? (
									<button
										type="button"
										aria-pressed={linked}
										onClick={() => setLinked((on) => !on)}
									>
										{text.linkPanes}
									</button>
								) : null}
								<button
									type="button"
									onClick={() => zoomBothBy(1)}
									aria-label={text.zoomIn}
								>
									+
								</button>
								<button
									type="button"
									onClick={() => zoomBothBy(-1)}
									aria-label={text.zoomOut}
								>
									−
								</button>
							</div>
						</div>
					</section>

					<TopSitesPanel
						data={data}
						locale={locale}
						industry={scope.industry}
						radiusKm={effectiveRadiusKm}
						weights={weights}
						scopeWards={scope.wards}
						walking={catchmentMode === "walking"}
						onSwitchToRadius={() => setCatchmentMode("radius")}
						loadRoads={loadRoads}
						onApply={applyTopSelection}
						onLocate={(site) => {
							setActiveTab("overview");
							for (const camera of camerasRef.current) {
								camera?.jumpTo({
									center: [site.lon, site.lat],
									zoom: camera.getZoom(),
								});
							}
							if (typeof document !== "undefined") {
								document
									.getElementById("compare-map-stage")
									?.scrollIntoView({ behavior: "smooth", block: "start" });
							}
						}}
						currentCenters={sites}
						hasFinance={hasFinanceDraft}
						scopeWarning={scopeWarning}
						pdf={(openLabel) => (
							<ExportPdf
								openLabel={openLabel}
								data={data}
								analysis={analysis}
								top={topRun}
								locale={locale}
								fromTop
								researchAddon={researchReportAddon}
								topResearchAddon={topResearchReportAddon}
							/>
						)}
						excludedIds={siteInputs.flatMap((site) =>
							site.anchorId ? [site.anchorId] : [],
						)}
						open={topOpen}
						onOpenChange={setTopOpen}
						onRunResult={setTopRun}
					/>

					{/* ====================== 3. MAP STAGE (DESKTOP PAIR / MOBILE SINGLE-PANE) ====================== */}
					<section
						id="compare-map-stage"
						className="study-compare-stage study-compare-noprint"
					>
						{!isMobile && sites.length >= 3 ? (
							<div
								className="study-compare-pair-bar"
								role="group"
								aria-label={text.pairSelectorLabel}
							>
								<span>{text.pairSelectorLabel}:</span>
								{pairOptions.map(([l, r]) => {
									const active =
										activeDesktopPair[0] === l && activeDesktopPair[1] === r;
									return (
										<button
											type="button"
											key={`${l}-${r}`}
											aria-pressed={active}
											onClick={() => setDesktopPair([l, r])}
										>
											{letters[l]} / {letters[r]}
										</button>
									);
								})}
							</div>
						) : null}

						{isMobile ? (
							<div className="study-compare-mobile-stage">
								{sites.length > 1 ? (
									<div
										className="study-compare-mobile-switcher"
										role="group"
										aria-label={text.mobilePaneLabel}
									>
										{sites.map((_, idx) => (
											<button
												type="button"
												key={`mob-${letters[idx]}`}
												aria-pressed={activeMobileIndex === idx}
												onClick={() => setMobileSiteIndex(idx)}
											>
												{text.site} {letters[idx]}
											</button>
										))}
									</div>
								) : null}
								<div className="study-compare-maps is-mobile-single">
									{renderMapPane(activeMobileIndex, 0, mobilePaneCenters)}
								</div>
							</div>
						) : (
							<div className="study-compare-maps">
								{desktopPaneIndices.map((siteIndex, slot) =>
									renderMapPane(
										siteIndex,
										slot as 0 | 1,
										paneCenters[slot] ?? noCenter,
									),
								)}
							</div>
						)}
					</section>

					{sites.length > 0 && (
						<ExecutiveSummaryCard
							locale={locale}
							brief={researchBrief}
							siteEvidence={primarySiteEvidence}
							siteEvaluations={siteEvaluationList}
							siteCount={analysis.sites.length}
							roadsLoaded={analysis.roadsLoaded}
							poisLoaded={analysis.poisLoaded}
							weightsValid={analysis.weightsValid}
							verdictState={analysis.verdict.state}
							industry={scope.industry}
							radiusKm={effectiveRadiusKm}
							topLeaderName={topRun?.sites[0]?.name ?? null}
							datasetVersion={analysis.dataVersion}
							dataDate={analysis.poisLoaded ? osmSnapshot : null}
							onInspectEvidence={handleInspectEvidence}
							onNavigateTab={(target) => {
								if (target === "fieldwork") {
									handleSendToFieldwork();
									window.location.assign(fieldworkHref);
								} else handleSummaryNavigateTab(target);
							}}
						/>
					)}

					<ResearchBriefCard
						scope={researchScope}
						brief={researchBrief}
						onChange={setResearchBrief}
						consent={researchConsent}
						locale={locale}
						compact
					/>

					<div className="study-compare-settings">
						<ul className="study-compare-verdict-bullets">
							{analysis.verdict.bullets[locale].map((bullet) => (
								<li key={bullet}>{bullet}</li>
							))}
						</ul>
						{sites.length > 0 && (
							<p className="hue-hint study-compare-verdict-slot">
								{analysis.verdict.willReplaceC
									? text.verdictNextSlotReplaceC
									: fill(text.verdictNextSlotAdd, {
											slot: analysis.verdict.nextSiteSlot,
										})}
							</p>
						)}
						{!walkingConfigured ? (
							<details className="hue-hint study-compare-walking-note">
								<summary>{text.walkingStatusUnconfigured}</summary>
								{text.walkingUnconfiguredNote}
							</details>
						) : catchmentMode === "walking" ? (
							<p className="hue-hint study-compare-walking-note">
								{WALKING_SCORING_NOTE[locale]}
							</p>
						) : null}
						<details
							className="study-compare-drawer study-compare-noprint"
							open={sites.length > 0}
						>
							<summary>{text.layersAndSitesToggle}</summary>
							<div className="study-compare-drawer-grid">
								<fieldset className="study-compare-fieldset">
									<legend>{text.layers}</legend>
									<label className="study-compare-check">
										<input
											type="checkbox"
											checked={showCompetition}
											onChange={(event) =>
												setShowCompetition(event.target.checked)
											}
										/>
										<span>{text.competition}</span>
									</label>
									<label className="study-compare-check">
										<input
											type="checkbox"
											checked={showAmenities}
											onChange={(event) =>
												setShowAmenities(event.target.checked)
											}
										/>
										<span>{text.amenities}</span>
									</label>
									<label className="study-compare-check">
										<input
											type="checkbox"
											checked={showCompanies}
											onChange={(event) =>
												setShowCompanies(event.target.checked)
											}
										/>
										<span>{text.companies}</span>
									</label>
									<label className="study-compare-check">
										<input
											type="checkbox"
											checked={showRoads && Boolean(data.roads)}
											disabled={!data.roads}
											onChange={(event) => setShowRoads(event.target.checked)}
										/>
										<span>{text.roads}</span>
									</label>
									{data.roads ? (
										<p className="hue-hint">{text.roadsHiddenKeepScore}</p>
									) : (
										<p className="hue-hint">{text.roadsNote}</p>
									)}
									<label className="study-compare-check">
										<input
											type="checkbox"
											checked={heat}
											onChange={(event) => setHeat(event.target.checked)}
										/>
										<span>{text.heat}</span>
									</label>
									<div className="study-actions">
										<span className="hue-hint">{text.mode}:</span>
										{modeChoices.map((mode) => (
											<button
												type="button"
												key={mode}
												aria-pressed={mapMode === mode}
												onClick={() => setMapMode(mode)}
											>
												{text[mode]}
											</button>
										))}
									</div>
								</fieldset>

								<fieldset className="study-compare-fieldset">
									<legend>{text.sites}</legend>
									{sites.length === 0 ? (
										<p className="hue-hint">{text.addSecond}</p>
									) : null}
									{sites.length > 0 ? (
										<div className="study-compare-nudge-step">
											<span>{text.nudgeMeters}</span>
											<div className="study-actions study-compare-nudge">
												{nudgeMeterOptions.map((step) => (
													<button
														type="button"
														key={step}
														aria-pressed={nudgeMeters === step}
														onClick={() => setNudgeMeters(step)}
													>
														{step} m
													</button>
												))}
											</div>
										</div>
									) : null}
									<ol className="study-compare-sites">
										{sites.map((site, index) => {
											const anchor = matchedAnchors[index];
											const siteAnalysis = analysis.sites[index];
											return (
												<li key={letters[index] ?? index}>
													<div className="study-compare-site-head">
														<strong>{siteHeading(siteAnalysis)}</strong>
														<button
															type="button"
															onClick={() => removeSite(index)}
															aria-label={`${text.remove} ${letters[index]}`}
														>
															{text.remove}
														</button>
													</div>
													{anchor ? (
														<label className="study-compare-check study-compare-anchor-check">
															<input
																type="checkbox"
																checked={Boolean(
																	excludedAnchors[
																		anchorExclusionKey(
																			scope.industry,
																			anchor.id,
																		)
																	],
																)}
																onChange={(event) => {
																	const key = anchorExclusionKey(
																		scope.industry,
																		anchor.id,
																	);
																	setExcludedAnchors((prev) => ({
																		...prev,
																		[key]: event.target.checked,
																	}));
																}}
															/>
															<span>
																{fill(text.whyAnchorToggle, {
																	name: anchor.name,
																	id: anchor.id,
																})}
															</span>
														</label>
													) : null}
													{siteAnalysis &&
													siteAnalysis.scoreResult.excludedAnchorIds.length >
														0 ? (
														<p className="hue-hint">
															{fill(text.whyAnchorExcludedStatus, {
																excluded: number(
																	siteAnalysis.scoreResult.excludedAnchorIds
																		.length,
																),
																matched: number(
																	siteAnalysis.scoreResult.matchedPoiCount,
																),
																counted: number(
																	siteAnalysis.scoreResult
																		.countedCompetitorCount,
																),
															})}
														</p>
													) : null}
													<div className="study-compare-site-grid">
														<label className="study-compare-field">
															<span>{text.lat}</span>
															<input
																type="number"
																step={0.0001}
																value={site.lat}
																onChange={(event) =>
																	moveSite(index, {
																		...site,
																		lat: Number(event.target.value),
																	})
																}
															/>
														</label>
														<label className="study-compare-field">
															<span>{text.lon}</span>
															<input
																type="number"
																step={0.0001}
																value={site.lon}
																onChange={(event) =>
																	moveSite(index, {
																		...site,
																		lon: Number(event.target.value),
																	})
																}
															/>
														</label>
													</div>
													<div className="study-actions study-compare-nudge">
														<button
															type="button"
															aria-label={`${text.nudgeUp} ${letters[index]}`}
															onClick={() =>
																moveSite(
																	index,
																	nudgeByMeters(site, 0, nudgeMeters),
																)
															}
														>
															↑
														</button>
														<button
															type="button"
															aria-label={`${text.nudgeDown} ${letters[index]}`}
															onClick={() =>
																moveSite(
																	index,
																	nudgeByMeters(site, 0, -nudgeMeters),
																)
															}
														>
															↓
														</button>
														<button
															type="button"
															aria-label={`${text.nudgeLeft} ${letters[index]}`}
															onClick={() =>
																moveSite(
																	index,
																	nudgeByMeters(site, -nudgeMeters, 0),
																)
															}
														>
															←
														</button>
														<button
															type="button"
															aria-label={`${text.nudgeRight} ${letters[index]}`}
															onClick={() =>
																moveSite(
																	index,
																	nudgeByMeters(site, nudgeMeters, 0),
																)
															}
														>
															→
														</button>
														<span className="study-compare-nudge-badge">
															±{nudgeMeters} m
														</span>
													</div>
												</li>
											);
										})}
									</ol>
								</fieldset>
							</div>
						</details>
					</div>
					<section
						className="study-compare-mobile-v5"
						data-populated={analysis.sites.length > 0}
						aria-label={text.mobileSummaryTitle}
					>
						<section
							className="study-compare-mobile-score-card"
							aria-labelledby="compare-mobile-score-title"
						>
							<div className="study-compare-mobile-photo">
								<Image
									src="/hue/sights/ngo-mon.webp"
									alt={
										vi
											? "Ngọ Môn Đại Nội Huế"
											: "Ngọ Môn Gate, Huế Imperial City"
									}
									width={640}
									height={360}
									unoptimized
								/>
							</div>
							<div className="study-compare-mobile-title">
								<h2 id="compare-mobile-score-title">
									{vi
										? `So sánh ${analysis.sites.length} mặt bằng`
										: `Compare ${analysis.sites.length} sites`}{" "}
									{analysis.industryLabel[locale].toLowerCase()}
								</h2>
								<p>
									{formatRadius(effectiveRadiusKm)} · {analysis.weightsLabel}
								</p>
							</div>
							<div className="study-compare-mobile-scores">
								{analysis.sites.map((site) => (
									<div
										className={`study-compare-mobile-score ${site.isLeader ? "is-leader" : ""}`}
										key={`mobile-score-${site.letter}`}
									>
										<div>
											<span>
												{site.name} — {site.scoreResult.ward || site.letter}
											</span>
											<strong>{number(site.scoreResult.score, 2)} / 100</strong>
										</div>
										<div className="study-compare-mobile-score-track">
											<span
												style={{
													width: `${Math.max(0, Math.min(site.scoreResult.score ?? 0, 100))}%`,
													backgroundColor: ["#7d2419", "#086b60", "#174b68"][
														site.index
													],
												}}
											/>
										</div>
									</div>
								))}
							</div>
						</section>

						<section
							className="study-compare-mobile-layer-card"
							aria-labelledby="compare-mobile-layers-title"
						>
							<h2 id="compare-mobile-layers-title">
								{vi ? "6 lớp dữ liệu TP. Huế" : "Six Huế data layers"}
							</h2>
							<div className="study-compare-mobile-layer-grid">
								{mobileLayerStats.map(([display, value, label]) => (
									<div key={label}>
										<strong>{value === null ? "—" : display}</strong>
										<span>{label}</span>
									</div>
								))}
							</div>
						</section>

						<section
							className="study-compare-mobile-culture"
							aria-labelledby="compare-mobile-culture-title"
						>
							<h2 id="compare-mobile-culture-title">
								{vi ? "Văn hóa và thị trường" : "Culture and markets"}
							</h2>
							<div>
								<a href="/hue#discover-food">
									<Image
										src="/hue/media/ca-phe-muoi.webp"
										alt=""
										width={320}
										height={200}
										unoptimized
									/>
									<strong>{vi ? "Cà phê muối" : "Salt coffee"}</strong>
								</a>
								<a href="/hue#discover-craft">
									<Image
										src="/hue/media/lang-huong-thuy-xuan.webp"
										alt=""
										width={320}
										height={200}
										unoptimized
									/>
									<strong>
										{vi ? "Làng hương Thủy Xuân" : "Thủy Xuân incense village"}
									</strong>
								</a>
							</div>
						</section>
					</section>

					<section
						className="study-compare-opportunity"
						aria-labelledby="compare-opportunity-title"
					>
						<div>
							<h2 id="compare-opportunity-title">
								{vi
									? "Ma trận cơ hội theo phường, xã"
									: "Ward opportunity matrix"}
							</h2>
							<p>
								{vi
									? "X: mật độ dân số · Y: POI cùng ngành trên 10.000 dân"
									: "X: population density · Y: same-sector POIs per 10,000 residents"}{" "}
								·{" "}
								{
									mobileOpportunityPoints.filter(
										(ward) => ward.density !== null && ward.per10k !== null,
									).length
								}
								/{mobileOpportunityPoints.length}{" "}
								{vi ? "đơn vị có đủ dữ liệu." : "areas with complete data."}
							</p>
						</div>
						{mobileOpportunityPoints.some(
							(ward) => ward.density !== null && ward.per10k !== null,
						) ? (
							<div
								className="study-compare-opportunity-plot"
								role="img"
								aria-labelledby="compare-opportunity-title"
							>
								<small className="matrix-y">{number(maxPer10k, 1)}</small>
								<small className="matrix-x">{number(maxDensity, 0)} /km²</small>
								<small className="matrix-origin">0</small>
								{mobileOpportunityPoints.map((ward) => {
									if (ward.density === null || ward.per10k === null)
										return null;
									return (
										<span
											key={ward.code}
											title={`${ward.name}: ${number(ward.density, 0)} ${vi ? "người" : "people"}/km²; ${number(ward.per10k, 1)} ${vi ? "POI/10.000 dân" : "POIs/10,000 residents"}`}
											style={{
												left: `${(ward.density / maxDensity) * 96}%`,
												bottom: `${(ward.per10k / maxPer10k) * 96}%`,
											}}
										/>
									);
								})}
							</div>
						) : (
							<p className="hue-hint">
								{vi
									? "Chưa có đủ lớp dữ liệu để vẽ ma trận."
									: "Insufficient data for the matrix."}
							</p>
						)}
						<details>
							<summary>
								{vi ? "Bảng số liệu từng phường, xã" : "Ward data table"}
							</summary>
							<div className="study-table">
								<table>
									<thead>
										<tr>
											<th>{vi ? "Địa bàn" : "Area"}</th>
											<th>{vi ? "Người/km²" : "People/km²"}</th>
											<th>
												{vi
													? "POI cùng ngành/10.000 dân"
													: "Sector POIs/10,000 residents"}
											</th>
										</tr>
									</thead>
									<tbody>
										{mobileOpportunityPoints.map((ward) => (
											<tr key={ward.code}>
												<th scope="row">{ward.name}</th>
												<td>
													{ward.density === null
														? "—"
														: number(ward.density, 0)}
												</td>
												<td>
													{ward.per10k === null ? "—" : number(ward.per10k, 1)}
												</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
						</details>
					</section>

					{topThreeModel ? (
						<TopThreeVerdictCard
							model={topThreeModel}
							onInspectEvidence={handleInspectEvidence}
							onCompareSite={handleTopThreeCompare}
							getFieldworkHref={(item) =>
								buildTopThreeFieldworkAction(item).href
							}
							onSendToFieldwork={(item) => {
								buildTopThreeFieldworkAction(item).send();
							}}
						/>
					) : null}

					{/* ====================== 4. COMPACT DIFFERENCE TABLE ====================== */}
					{analysis.sites.length === 0 ? null : (
						<section
							className="study-section"
							aria-labelledby="study-compare-table"
						>
							<h2 id="study-compare-table">{text.tableTitle}</h2>
							<button
								type="button"
								aria-expanded={fullTable}
								aria-controls="compare-metrics"
								onClick={() => setFullTable((v) => !v)}
							>
								{fullTable
									? vi
										? "Rút gọn bảng"
										: "Show fewer rows"
									: vi
										? "Xem đầy đủ chỉ số"
										: "Show all metrics"}
							</button>
							<p className="hue-hint">{text.tableHint}</p>
							<p className="hue-hint">
								{fill(text.tableScope, {
									term: competitorRowLabel,
									industry: analysis.industryLabel[locale],
									radius: km(effectiveRadiusKm),
								})}
							</p>
							{!hasPois ? <p className="hue-hint">{text.noPois}</p> : null}
							<div className="study-table">
								<table id="compare-metrics">
									<thead>
										<tr>
											<th scope="col">{text.tableColumn}</th>
											{analysis.sites.map((site) => (
												<th scope="col" key={`${site.letter}-head`}>
													{site.letter}
													{site.isLeader ? " ★" : ""}
												</th>
											))}
										</tr>
									</thead>
									<tbody>
										<tr>
											<th scope="row">{text.score}</th>
											{analysis.sites.map((site) => {
												const result = site.scoreResult;
												const label =
													result.score === null
														? (result.reason &&
																gapReason(result.reason, text)) ||
															text.notScored
														: number(result.scoreRaw ?? result.score, 1);
												return (
													<td
														key={`${site.letter}-score`}
														className={
															site.isLeader ? "study-compare-best" : undefined
														}
													>
														{label}
													</td>
												);
											})}
										</tr>
										<tr>
											<th scope="row">{competitorRowLabel}</th>
											{analysis.sites.map((site) => {
												const matched = site.scoreResult.matchedPoiCount;
												const counted = site.scoreResult.countedCompetitorCount;
												const excludedCount =
													site.scoreResult.excludedAnchorIds.length;
												return (
													<td key={`${site.letter}-competitors`}>
														{count(counted)}
														{excludedCount > 0 && matched !== null
															? ` (${number(matched)} − ${number(excludedCount)})`
															: ""}
													</td>
												);
											})}
										</tr>
										<tr hidden={!fullTable}>
											<th scope="row">
												{fill(text.broadGroupRow, {
													group: analysis.broadGroupLabel[locale],
												})}
											</th>
											{analysis.sites.map((site) => (
												<td key={`${site.letter}-broad`}>
													{count(site.scoreResult.broadGroupCount)}
												</td>
											))}
										</tr>
										<tr hidden={!fullTable}>
											<th scope="row">{text.density}</th>
											{analysis.sites.map((site) => (
												<td key={`${site.letter}-density`}>
													{number(site.survey.densityPerKm2, 1)}
												</td>
											))}
										</tr>
										<tr>
											<th scope="row">{text.poiSample}</th>
											{analysis.sites.map((site) => (
												<td key={`${site.letter}-pois`}>
													{count(site.scoreResult.sampleSize)}
												</td>
											))}
										</tr>
										<tr hidden={!fullTable}>
											<th scope="row">{text.companySample}</th>
											{analysis.sites.map((site) => (
												<td key={`${site.letter}-companies`}>
													{number(site.scoreResult.companies)}
												</td>
											))}
										</tr>
										<tr hidden={!fullTable}>
											<th scope="row">{text.companyReview}</th>
											{analysis.sites.map((site) => (
												<td key={`${site.letter}-review`}>
													{number(
														site.scoreResult.activityAttractors.reviewCompanies,
													)}
												</td>
											))}
										</tr>
										<tr hidden={!fullTable}>
											<th scope="row">{text.supportEducation}</th>
											{analysis.sites.map((site) => (
												<td key={`${site.letter}-education`}>
													{count(site.survey.support.education)}
												</td>
											))}
										</tr>
										<tr hidden={!fullTable}>
											<th scope="row">{text.supportLodging}</th>
											{analysis.sites.map((site) => (
												<td key={`${site.letter}-lodging`}>
													{count(site.survey.support.lodging)}
												</td>
											))}
										</tr>
										<tr hidden={!fullTable}>
											<th scope="row">{text.supportTourism}</th>
											{analysis.sites.map((site) => (
												<td key={`${site.letter}-tourism`}>
													{count(site.survey.support.tourism)}
												</td>
											))}
										</tr>
										<tr>
											<th scope="row">{text.majorRoad}</th>
											{analysis.sites.map((site) => {
												const road = site.scoreResult.nearestMajorRoad;
												return (
													<td key={`${site.letter}-road`}>
														{road
															? `${road.name || road.kind} · ${number(road.meters)} m`
															: data.roads
																? "—"
																: text.gapMissing}
													</td>
												);
											})}
										</tr>
										<tr>
											<th scope="row">{text.wardShareRow}</th>
											{analysis.sites.map((site) => {
												const shares = site.scoreResult.wardShares;
												const topWards = shares.slice(0, 2);
												const remainingWards = shares.slice(2);
												const otherPct = remainingWards.reduce(
													(sum, ws) => sum + ws.share * 100,
													0,
												);
												const outsideShare = site.scoreResult.outsideShare;
												const roundedSum =
													shares.reduce(
														(sum, ws) => sum + Math.round(ws.share * 1000) / 10,
														0,
													) +
													(outsideShare > 0
														? Math.round(outsideShare * 1000) / 10
														: 0);
												const roundingResidual = 100 - roundedSum;
												return (
													<td key={`${site.letter}-wards`}>
														{shares.length ? (
															<>
																<div>
																	{topWards
																		.map(
																			(ws) =>
																				`${ws.name} (${number(ws.share * 100, 1)}%)`,
																		)
																		.join(", ")}
																</div>
																{remainingWards.length > 0 ? (
																	<div className="hue-hint">
																		{fill(text.wardOtherLabel, {
																			share: number(otherPct, 1),
																		})}
																		<details className="study-compare-wards-more">
																			<summary>
																				{fill(text.wardMoreToggle, {
																					count: number(remainingWards.length),
																				})}
																			</summary>
																			<span>
																				{remainingWards
																					.map(
																						(ws) =>
																							`${ws.name} (${number(ws.share * 100, 1)}%)`,
																					)
																					.join(", ")}
																			</span>
																		</details>
																	</div>
																) : null}
																{outsideShare > 0 ? (
																	<div className="hue-hint">
																		{fill(text.wardOutsideBoundary, {
																			share: number(outsideShare * 100, 1),
																		})}
																	</div>
																) : null}
																{Math.abs(roundingResidual) >= 0.05 ? (
																	<div className="hue-hint">
																		{fill(text.wardRoundingResidual, {
																			share: number(
																				Math.abs(roundingResidual),
																				1,
																			),
																		})}
																	</div>
																) : null}
															</>
														) : (
															site.scoreResult.wardName || "—"
														)}
													</td>
												);
											})}
										</tr>
										<tr hidden={!fullTable}>
											<th scope="row">{text.clearance}</th>
											{analysis.sites.map((site) => (
												<td key={`${site.letter}-clearance`}>
													{site.survey.insideTerritory === false
														? text.gapOutside
														: km(site.survey.clearanceKm)}
													{site.survey.extendsBeyondTerritory
														? ` · ${text.beyond}`
														: ""}
												</td>
											))}
										</tr>
										<tr>
											<th scope="row">
												{vi ? "Đã xác minh" : "Verified checks"}
											</th>
											{decisionCandidates.map((c) => {
												const checks = Object.values(
													siteEvaluations.get(c.siteId)?.verificationChecks ??
														{},
												);
												return (
													<td key={c.siteId}>
														{checks.length
															? checks.filter((status) => status === "verified")
																	.length +
																"/" +
																checks.length
															: vi
																? "Chưa kiểm tra"
																: "Not checked"}
														{checks.includes("conflict")
															? vi
																? " · Mâu thuẫn"
																: " · Conflicting evidence"
															: null}
													</td>
												);
											})}
										</tr>
									</tbody>
								</table>
							</div>
						</section>
					)}

					{/* P0.1 / P0.2 Explainability ("Vì sao có điểm này?") */}
					<section
						id="compare-why-score"
						className="study-section"
						aria-labelledby="compare-why-heading"
					>
						<div className="study-compare-section-head">
							<h2 id="compare-why-heading">{text.whyTitle}</h2>
							<button
								type="button"
								className="study-compare-noprint"
								aria-expanded={whyExpanded}
								aria-controls="compare-why-body"
								aria-label={whyExpanded ? text.whyCollapse : text.whyExpand}
								onClick={() => setWhyExpanded((open) => !open)}
							>
								{whyExpanded ? text.whyCollapse : text.whyExpand}
							</button>
						</div>
						<p className="hue-hint">{text.whyHint}</p>
						<p className="hue-hint">
							{fill(text.whyReferenceMeta, {
								refSize: number(analysis.referenceSize),
							})}
						</p>
						<p className="hue-hint">
							{SITE_REFERENCE_UNIT_DESCRIPTION[locale]}
						</p>

						<div
							id="compare-why-body"
							className="study-compare-why-body"
							hidden={!whyExpanded}
						>
							{analysis.sites.length > 0 ? (
								<div className="study-table">
									<table>
										<thead>
											<tr>
												<th scope="col">{text.site}</th>
												<th scope="col">{text.whyAxis}</th>
												<th scope="col">{text.whyRaw}</th>
												<th scope="col">{text.whyScope}</th>
												<th scope="col">{text.whySample}</th>
												<th scope="col">{text.whyPercentile}</th>
												<th scope="col">{text.whyContribution}</th>
											</tr>
										</thead>
										<tbody>
											{analysis.sites.flatMap((site) =>
												(["demand", "competition", "access"] as const).map(
													(axis: PillarKey) => {
														const ex = site.scoreResult.pillarExplain[axis];
														return (
															<tr key={`why-${site.letter}-${axis}`}>
																<th scope="row">
																	{site.letter} · {site.name}
																</th>
																<td>{ex.label[locale]}</td>
																<td>
																	{axis === "demand" ? (
																		<>
																			<div>
																				{text.demandPopLabel}:{" "}
																				{site.scoreResult.residentProxy
																					.value !== null
																					? `${number(site.scoreResult.residentProxy.value, 0)} ${text.demandPopUnit}`
																					: "—"}
																				{site.scoreResult.residentProxy
																					.weightedDensityPerKm2 !== null
																					? ` (${number(site.scoreResult.residentProxy.weightedDensityPerKm2, 0)}/km²)`
																					: ""}
																			</div>
																			<div>
																				{text.demandSitesLabel}:{" "}
																				{site.scoreResult.activityAttractors
																					.companies !== null
																					? `${number(site.scoreResult.activityAttractors.companies, 0)} ${text.demandSitesUnit}`
																					: "—"}
																				{site.scoreResult.activityAttractors
																					.companyPoints !== null &&
																				site.scoreResult.activityAttractors
																					.establishments !== null
																					? ` (OSM ${number(site.scoreResult.activityAttractors.companyPoints, 0)} + Overture ${number(site.scoreResult.activityAttractors.establishments, 0)}${
																							(
																								site.scoreResult
																									.activityAttractors
																									.reviewCompanies ?? 0
																							) > 0
																								? `, ${fill(
																										text.demandReviewExcluded,
																										{
																											count: number(
																												site.scoreResult
																													.activityAttractors
																													.reviewCompanies,
																											),
																										},
																									)}`
																								: ""
																						})`
																					: ""}
																			</div>
																			<small>
																				{ex.rawValue !== null
																					? `${number(ex.rawValue, 1)} · `
																					: ""}
																				{fill(text.demandMeta, {
																					formula: ex.formulaVersion,
																					refSize: number(ex.referenceSize),
																					weight: number(ex.weight),
																				})}
																			</small>
																		</>
																	) : ex.rawValue !== null ? (
																		`${number(ex.rawValue, 1)} (${ex.unit})`
																	) : vi ? (
																		"Chưa đủ dữ liệu"
																	) : (
																		"Incomplete data"
																	)}
																</td>
																<td>{ex.spatialScope}</td>
																<td>
																	n={number(ex.sampleSize)} · ref=
																	{number(ex.referenceSize)}
																</td>
																<td>
																	{ex.percentileRaw !== null
																		? `${number(ex.percentileRaw, 2)} / ${number(ex.percentileDisplay, 1)}`
																		: "—"}
																</td>
																<td>
																	{ex.weightedContributionRaw !== null
																		? `${number(ex.weightedContributionRaw, 2)} (${number(ex.weight)}%)`
																		: `— (${number(ex.weight)}%)`}
																</td>
															</tr>
														);
													},
												),
											)}
										</tbody>
									</table>
								</div>
							) : (
								<p className="hue-hint">{text.addSecond}</p>
							)}

							<p className="hue-hint">{text.whyInvertedNote}</p>

							<details className="study-compare-demand-norm">
								<summary>{text.demandNormTitle}</summary>
								<div className="study-compare-demand-norm-body">
									<div className="study-compare-demand-norm-head">
										<p className="study-compare-demand-norm-meta">
											{fill(text.demandNormMeta, {
												formula: DEMAND_NORM_FORMULA_VERSION,
												refSize: number(
													demandNormComparison?.referenceCount ??
														analysis.referenceSize,
												),
											})}
										</p>
										<div
											className="study-compare-demand-norm-presets"
											role="group"
											aria-label={text.demandNormPresetLabel}
										>
											{DEMAND_SUB_WEIGHT_PRESETS.map((preset) => {
												const presetLabel = `${preset.pop}/${preset.sites}`;
												const active =
													demandSubWeights.pop === preset.pop &&
													demandSubWeights.sites === preset.sites;
												return (
													<button
														key={presetLabel}
														type="button"
														aria-pressed={active}
														onClick={() => setDemandSubWeights(preset)}
													>
														{presetLabel}
													</button>
												);
											})}
										</div>
									</div>

									{demandNormComparison ? (
										<>
											<div className="study-table">
												<table className="study-compare-demand-norm-table">
													<thead>
														<tr>
															<th scope="col">{text.demandNormColSite}</th>
															<th scope="col">{text.demandNormColPPop}</th>
															<th scope="col">{text.demandNormColPSites}</th>
															<th scope="col">{text.demandNormColDemandV2}</th>
															<th scope="col">
																{text.demandNormColDemandNorm}
															</th>
															<th scope="col">{text.demandNormColScoreV2}</th>
															<th scope="col">{text.demandNormColScoreNorm}</th>
															<th scope="col">{text.demandNormColDelta}</th>
														</tr>
													</thead>
													<tbody>
														{demandNormComparison.rows.map((row) => (
															<tr key={`demand-norm-${row.siteId}`}>
																<th scope="row">{row.label}</th>
																<td>
																	{row.pPop !== null
																		? number(row.pPop, 1)
																		: "—"}
																</td>
																<td>
																	{row.pSites !== null
																		? number(row.pSites, 1)
																		: "—"}
																</td>
																<td>
																	{row.v2DemandPct !== null
																		? number(row.v2DemandPct, 1)
																		: "—"}
																</td>
																<td>
																	{row.normDemandPct !== null
																		? number(row.normDemandPct, 1)
																		: "—"}
																</td>
																<td>
																	{row.v2ScoreRaw !== null
																		? number(row.v2ScoreRaw, 1)
																		: "—"}
																</td>
																<td>
																	{row.normScoreRaw !== null
																		? number(row.normScoreRaw, 1)
																		: "—"}
																</td>
																<td>
																	{row.deltaScore !== null
																		? `${row.deltaScore > 0 ? "+" : ""}${number(row.deltaScore, 1)}`
																		: "—"}
																</td>
															</tr>
														))}
													</tbody>
												</table>
											</div>
											<p className="study-compare-demand-norm-summary">
												<span>
													{fill(text.demandNormSummary, {
														v2Leader:
															demandNormComparison.v2Leader ??
															text.demandNormNoLeader,
														v2Margin:
															demandNormComparison.v2MarginRaw !== null
																? `+${number(demandNormComparison.v2MarginRaw, 1)}`
																: "—",
														normLeader:
															demandNormComparison.normLeader ??
															text.demandNormNoLeader,
														normMargin:
															demandNormComparison.normMarginRaw !== null
																? `+${number(demandNormComparison.normMarginRaw, 1)}`
																: "—",
													})}
												</span>
												<span
													className="study-compare-demand-norm-badge"
													data-rank-changed={String(
														demandNormComparison.rankChanged,
													)}
												>
													{demandNormComparison.rankChanged
														? text.demandNormRankChanged
														: text.demandNormRankSame}
												</span>
											</p>
											{demandNormComparison.v2SmallMargin ||
											demandNormComparison.normSmallMargin ? (
												<p className="hue-hint">{text.demandNormSmallMargin}</p>
											) : null}
										</>
									) : (
										<p className="hue-hint">
											{analysis.weightsValid
												? text.addSecond
												: text.demandNormInvalidWeights}
										</p>
									)}
								</div>
							</details>

							{/* Shared vs differing ward shares */}
							<div className="study-compare-ward-box">
								<h3>{text.whyWardComparisonTitle}</h3>
								<p className="hue-hint">{text.whySharedWardsHint}</p>
								<p className="study-compare-shared-wards">
									<strong>{text.whySharedWards}:</strong>{" "}
									{sharedWards.length > 0
										? sharedWards
												.map(
													(w) => `${w.name} (${w.code}) [${w.sites.join("/")}]`,
												)
												.join(" · ")
										: text.whySharedWardsNone}
								</p>
								<ul className="study-compare-ward-list">
									{analysis.sites.map((site) => (
										<li key={`ward-shares-${site.letter}`}>
											<strong>
												{site.letter} · {site.name}
											</strong>{" "}
											<span className="hue-hint">
												({competitorRowLabel}:{" "}
												{count(site.scoreResult.countedCompetitorCount)} /{" "}
												{fill(text.whyBroadGroupRef, {
													group: analysis.broadGroupLabel[locale],
													count: count(site.scoreResult.broadGroupCount),
												})}
												{site.scoreResult.excludedAnchorIds.length > 0
													? ` · ${fill(text.whyAnchorExcludedStatus, {
															excluded: number(
																site.scoreResult.excludedAnchorIds.length,
															),
															matched: number(site.scoreResult.matchedPoiCount),
															counted: number(
																site.scoreResult.countedCompetitorCount,
															),
														})}`
													: ""}
												)
											</span>
											{site.scoreResult.wardShares.length > 0 ? (
												<ul>
													{site.scoreResult.wardShares.map((ws) => (
														<li key={`${site.letter}-${ws.code}`}>
															{fill(text.whyWardShareLine, {
																name: ws.name,
																code: ws.code,
																share: number(ws.share * 100, 1),
																density: number(ws.densityPerKm2, 0),
															})}
														</li>
													))}
													{site.scoreResult.outsideShare > 0 ? (
														<li>
															{fill(text.whyOutsideShare, {
																share: number(
																	site.scoreResult.outsideShare * 100,
																	1,
																),
															})}
														</li>
													) : null}
												</ul>
											) : (
												<span> — {site.scoreResult.wardName || "—"}</span>
											)}
										</li>
									))}
								</ul>
							</div>

							{nearbyCampuses.length > 0 ? (
								<div
									className="study-compare-campus-callout"
									data-testid="hue-campus-callout"
								>
									<h3>{text.campusCalloutTitle}</h3>
									<ul className="study-compare-campus-list">
										{nearbyCampuses.map((cluster) => (
											<li key={`campus-cluster-${cluster.wardCode}`}>
												<strong>
													{cluster.wardName} ({cluster.wardCode}):
												</strong>{" "}
												{cluster.summary[locale]} (
												{cluster.campuses.map((c) => c.name).join(", ")})
											</li>
										))}
									</ul>
								</div>
							) : null}

							<details
								className="study-compare-preview-details"
								data-testid="dasymetric-preview"
								open={dasymetricOpen}
								onToggle={(event) =>
									setDasymetricOpen(event.currentTarget.open)
								}
							>
								<summary>{text.dasymetricTitle}</summary>
								<div className="study-compare-preview-body">
									<p className="hue-hint">
										{fill(text.dasymetricVersionNote, {
											version: DASYMETRIC_PREVIEW_VERSION,
											roads: data.roads?.features?.length
												? text.dasymetricRoadsLoaded
												: text.dasymetricRoadsMissing,
										})}
									</p>
									{dasymetricEstimates && dasymetricEstimates.length > 0 ? (
										<div className="study-table">
											<table>
												<thead>
													<tr>
														<th scope="col">{text.site}</th>
														<th scope="col">{text.dasymetricUniform}</th>
														<th scope="col">{text.dasymetricWeighted}</th>
														<th scope="col">{text.dasymetricDelta}</th>
														<th scope="col">{text.dasymetricActiveShare}</th>
													</tr>
												</thead>
												<tbody>
													{dasymetricEstimates.map(
														({ letter, name, estimate }) => (
															<tr key={`dasy-${letter}`}>
																<th scope="row">
																	{letter} · {name}
																</th>
																<td>{number(estimate.uniformProxy, 0)}</td>
																<td>{number(estimate.dasymetricProxy, 0)}</td>
																<td>
																	{estimate.deltaPeople > 0 ? "+" : ""}
																	{number(estimate.deltaPeople, 0)} (
																	{estimate.deltaPct > 0 ? "+" : ""}
																	{number(estimate.deltaPct, 1)}%)
																</td>
																<td>
																	{number(estimate.activeCellShare * 100, 1)}%
																</td>
															</tr>
														),
													)}
												</tbody>
											</table>
										</div>
									) : (
										<p className="hue-hint">{text.addSecond}</p>
									)}
								</div>
							</details>
						</div>
					</section>

					{/* P1.1 4x5 Sensitivity Matrix */}
					<details
						id="compare-matrix"
						className="study-section study-compare-methods"
						aria-labelledby="compare-matrix-title"
					>
						<summary id="compare-matrix-title">{text.matrixTitle}</summary>
						<p className="hue-hint">{text.matrixHint}</p>

						<div className="study-compare-matrix-summary">
							{analysis.matrix.winsBySite.map((entry) => (
								<span
									key={`win-${entry.letter}`}
									className="study-compare-chip"
								>
									{fill(text.matrixSummaryWins, {
										letter: entry.letter,
										wins: number(entry.wins),
									})}
								</span>
							))}
							<span className="study-compare-chip">
								{fill(text.matrixSummaryTies, {
									ties: number(analysis.matrix.ties),
								})}
							</span>
							<span className="study-compare-chip">
								{fill(text.matrixSummaryValid, {
									valid: number(analysis.matrix.validConfigs),
									total: number(analysis.matrix.totalConfigs),
								})}
							</span>
						</div>
						{(() => {
							const cov250 = SITE_REFERENCE_COVERAGE[`${scope.industry}|0.25`];
							const cov500 = SITE_REFERENCE_COVERAGE[`${scope.industry}|0.5`];
							if (!cov250 || !cov500) return null;
							const wardsByCode = new Map(
								(data.wards?.features ?? []).map((feature) => {
									const props = (feature.properties ?? {}) as Record<
										string,
										unknown
									>;
									const code = String(props.code ?? props.id ?? "");
									const name = String(props.name ?? code);
									return [code, name];
								}),
							);
							const samples250 = precomputedSamples(data, scope.industry, 0.25);
							const samples500 = precomputedSamples(data, scope.industry, 0.5);
							const set250 = samples250
								? new Set(samples250.map((s) => s.ward))
								: null;
							const set500 = samples500
								? new Set(samples500.map((s) => s.ward))
								: null;
							const noPoiNames = set500
								? Array.from(wardsByCode.entries())
										.filter(([code]) => !set500.has(code))
										.map(([code, name]) => `${name} (${code})`)
								: [];
							const noRoadNames =
								set250 && set500
									? Array.from(wardsByCode.entries())
											.filter(([code]) => set500.has(code) && !set250.has(code))
											.map(([code, name]) => `${name} (${code})`)
									: [];
							const noPoiCount = cov500.excludedReasons.no_poi_in_ward ?? 0;
							const noRoadCount = cov250.excludedReasons.no_road_in_circle ?? 0;
							const template =
								noPoiNames.length > 0 && noRoadNames.length > 0
									? text.matrixCoverageNote
									: text.matrixCoverageFallback;
							return (
								<p className="hue-hint">
									{fill(template, {
										total: number(cov500.totalWards),
										r500: number(cov500.validSamples),
										r250: number(cov250.validSamples),
										noPoiCount: number(noPoiCount),
										noRoadCount: number(noRoadCount),
										noPoiNames: noPoiNames.join(", "),
										noRoadNames: noRoadNames.join(", "),
									})}
								</p>
							);
						})()}

						<div className="study-table">
							<table className="study-compare-matrix">
								<thead>
									<tr>
										<th scope="col">{text.matrixRadiusCol}</th>
										{analysis.matrix.weightPresets.map((preset) => (
											<th scope="col" key={sensitivityLabel(preset)}>
												{sensitivityLabel(preset)}
											</th>
										))}
									</tr>
								</thead>
								<tbody>
									{analysis.matrix.rows.map((row) => (
										<tr key={`mrow-${row.radiusKm}`}>
											<th scope="row">
												{formatRadius(row.radiusKm)} (n=
												{number(row.referenceSize)})
											</th>
											{row.cells.map((cell: MatrixCell) => {
												const clickable =
													cell.status === "lead" || cell.status === "tie";
												const outcomeLabel =
													cell.status === "lead" && cell.leader
														? fill(text.matrixCellLead, {
																letter: cell.leader.letter,
																margin: number(cell.margin, 1),
															})
														: cell.status === "tie"
															? fill(text.matrixTie, {
																	letters: cell.tiedLeaders
																		.map((entry) => entry.letter)
																		.join("/"),
																})
															: cell.status === "missing"
																? text.matrixMissing
																: text.matrixUncomparable;
												return (
													<td
														key={`mcell-${row.radiusKm}-${cell.weightsLabel}`}
													>
														<button
															type="button"
															disabled={!clickable}
															aria-pressed={cell.isActive}
															className={`study-compare-matrix-cell is-${cell.status}${cell.isActive ? " is-active" : ""}`}
															aria-label={fill(text.matrixCellAria, {
																radius: formatRadius(cell.radiusKm),
																weights: cell.weightsLabel,
																outcome: outcomeLabel,
															})}
															onClick={() => {
																if (!clickable) return;
																applyConfigTemporarily(
																	cell.radiusKm,
																	cell.weights,
																	"matrix",
																);
															}}
														>
															{outcomeLabel}
														</button>
													</td>
												);
											})}
										</tr>
									))}
								</tbody>
							</table>
						</div>

						{configBackup ? (
							<div className="study-actions study-compare-noprint">
								<button type="button" onClick={restorePreviousConfig}>
									{text.verdictRestorePrevBtn}
								</button>
							</div>
						) : null}
						{/* P1.1 Multi-radius chart */}
						<section className="study-section">
							<SiteMultiRadiusChart
								series={analysis.multiRadiusSeries}
								activeRadiusKm={effectiveRadiusKm}
								competitorLabel={competitorRowLabel}
							/>
						</section>
					</details>
				</div>

				{/* -------- TAB 2: MARKET (Weights + Radar + Circle Overlap) -------- */}
				<div
					id="compare-panel-market"
					role="tabpanel"
					aria-labelledby="compare-tab-market"
					hidden={activeTab !== "market"}
					className="study-compare-tabpanel"
				>
					<section
						className="study-section study-compare-noprint"
						aria-labelledby="study-compare-radar"
					>
						<h2 id="study-compare-radar">{text.radarTitle}</h2>
						<p className="hue-hint">{text.radarHint}</p>
						<div className="study-compare-market-grid">
							<fieldset className="study-compare-fieldset">
								<legend>{text.weights}</legend>
								<div className="study-compare-weights">
									{(
										[
											["demand", text.demand],
											["competition", text.competitionShort],
											["access", text.access],
										] as const
									).map(([pillar, label]) => (
										<label className="study-compare-field" key={pillar}>
											<span>{label}</span>
											<input
												type="number"
												min={0}
												max={100}
												step={5}
												value={
													weightsDraft
														? weightsDraft[pillar]
														: String(weights[pillar])
												}
												onChange={(event) => {
													const val = event.target.value;
													setWeightsDraft({
														demand:
															pillar === "demand"
																? val
																: (weightsDraft?.demand ??
																	String(weights.demand)),
														competition:
															pillar === "competition"
																? val
																: (weightsDraft?.competition ??
																	String(weights.competition)),
														access:
															pillar === "access"
																? val
																: (weightsDraft?.access ??
																	String(weights.access)),
													});
												}}
											/>
										</label>
									))}
								</div>
								<p className="hue-hint">
									{analysis.weightsValid
										? text.weightsSum
										: text.weightsInvalidWarning}
								</p>
							</fieldset>

							{!data.roads ? (
								<div className="study-compare-gate">
									<p>{text.roadsGate}</p>
									<button type="button" onClick={loadRoads}>
										{text.roadsGateAction}
									</button>
								</div>
							) : radarResults ? (
								<SiteRadarChart
									results={radarResults}
									industry={scope.industry}
								/>
							) : null}
						</div>
					</section>

					<section
						className="study-section"
						aria-labelledby="study-compare-overlap"
					>
						<h2 id="study-compare-overlap">{text.intersectionTitle}</h2>
						<p className="hue-hint">{text.intersectionHint}</p>
						{pairs.length ? (
							<div className="study-table">
								<table>
									<thead>
										<tr>
											<th scope="col">{text.intersectionPair}</th>
											<th scope="col">{text.intersectionDistance}</th>
											<th scope="col">{text.intersectionArea}</th>
											<th scope="col">{text.intersectionShare}</th>
											<th scope="col">{text.intersectionPoints}</th>
										</tr>
									</thead>
									<tbody>
										{pairs.map((pair) => (
											<tr key={`${pair.from}-${pair.to}`}>
												<th scope="row">
													{letters[pair.from]} – {letters[pair.to]}
												</th>
												<td>{km(pair.distanceKm)}</td>
												<td>
													{number(pair.overlapKm2, 3)} {text.km2}
												</td>
												<td>{number(pair.share * 100, 1)}%</td>
												<td>{count(pair.shared)}</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
						) : (
							<p className="hue-hint">{text.intersectionNone}</p>
						)}

						{pairs.length ? (
							<div
								className="study-compare-cannibalization"
								data-testid="cannibalization-card"
							>
								<h3>
									{vi
										? "Kịch bản trùng khách ước tính (giả định minh họa)"
										: "Illustrative cannibalization scenario"}
								</h3>
								<div className="study-actions study-compare-noprint">
									<span className="hue-hint">
										{vi ? "Hệ số dịch chuyển:" : "Transfer factor:"}
									</span>
									{([15, 25, 40] as const).map((preset) => (
										<button
											key={`cannib-preset-${preset}`}
											type="button"
											aria-pressed={
												Number(cannibalizationTransferPct) === preset
											}
											onClick={() =>
												setCannibalizationTransferPct(String(preset))
											}
										>
											{preset}%
										</button>
									))}
									<label className="study-compare-inline-field">
										<span>{vi ? "Tùy chỉnh (%)" : "Custom (%)"}</span>
										<input
											type="number"
											min={0}
											max={100}
											step="any"
											value={cannibalizationTransferPct}
											aria-label={
												vi
													? "Hệ số dịch chuyển trùng khách (%)"
													: "Cannibalization transfer factor (%)"
											}
											onChange={(e) =>
												setCannibalizationTransferPct(e.target.value)
											}
										/>
									</label>
								</div>
								<div className="study-table">
									<table>
										<thead>
											<tr>
												<th scope="col">{text.intersectionPair}</th>
												<th scope="col">
													{vi ? "Chồng lấn hình học" : "Geometric overlap"}
												</th>
												<th scope="col">
													{vi ? "Đơn dịch chuyển/ngày" : "Displaced orders/day"}
												</th>
												<th scope="col">
													{vi ? "Đơn dịch chuyển/tháng" : "Displaced orders/mo"}
												</th>
												<th scope="col">
													{vi
														? "Doanh thu dịch chuyển/tháng"
														: "Displaced revenue/mo"}
												</th>
											</tr>
										</thead>
										<tbody>
											{pairs.map((pair) => {
												const base = financeSummaries[pair.from];
												const rawPct = cannibalizationTransferPct.trim();
												const transferFactor =
													rawPct === "" ? Number.NaN : Number(rawPct) / 100;
												const est =
													base?.usable && base.input
														? estimateCannibalization(
																pair.share,
																base.input.orders,
																base.input.price,
																base.input.days,
																transferFactor,
															)
														: null;
												return (
													<tr key={`cannib-${pair.from}-${pair.to}`}>
														<th scope="row">
															{letters[pair.from]} – {letters[pair.to]}
														</th>
														<td>{number(pair.share * 100, 1)}%</td>
														{est?.usable ? (
															<>
																<td>{number(est.displacedOrdersPerDay, 1)}</td>
																<td>
																	{number(est.displacedOrdersPerMonth, 0)}
																</td>
																<td>
																	{number(est.displacedRevenuePerMonthVnd, 0)}{" "}
																	{text.money}
																</td>
															</>
														) : (
															<td colSpan={3}>
																<span className="hue-hint">
																	{est
																		? vi
																			? "Nhập hệ số dịch chuyển hợp lệ từ 0% đến 100%."
																			: "Enter a valid transfer factor from 0% to 100%."
																		: vi
																			? `Thiếu số tài chính cơ sở cho điểm ${letters[pair.from]} — `
																			: `Missing baseline finance for site ${letters[pair.from]} — `}
																</span>
																{!est ? (
																	<button
																		type="button"
																		onClick={() => {
																			setActiveTab("finance");
																			revealSection("study-compare-finance");
																		}}
																	>
																		{vi
																			? "Mở tab Tài chính"
																			: "Open Finance tab"}
																	</button>
																) : null}
															</td>
														)}
													</tr>
												);
											})}
										</tbody>
									</table>
								</div>
								<p className="hue-hint">{CANNIBALIZATION_DISCLAIMER[locale]}</p>
							</div>
						) : null}
					</section>
				</div>

				{/* -------- TAB 3: ACCESS (Roads + P1.4 Walking Isochrone + Fieldwork Handoff) -------- */}
				<div
					id="compare-panel-access"
					role="tabpanel"
					aria-labelledby="compare-tab-access"
					hidden={activeTab !== "access"}
					className="study-compare-tabpanel"
				>
					<section className="study-section">
						<h2>{text.accessTitle}</h2>
						<p className="hue-hint">{text.accessHint}</p>
						<p className="hue-hint">{ROAD_DISTANCE_NOTE[locale]}</p>
						{!data.roads ? (
							<div className="study-compare-gate study-compare-noprint">
								<p>{text.roadsGate}</p>
								<button type="button" onClick={loadRoads}>
									{text.roadsGateAction}
								</button>
							</div>
						) : (
							<div className="study-table">
								<table>
									<thead>
										<tr>
											<th scope="col">{text.site}</th>
											<th scope="col">{text.majorRoad}</th>
											<th scope="col">{text.roadSegments}</th>
											<th scope="col">{text.clearance}</th>
										</tr>
									</thead>
									<tbody>
										{analysis.sites.map((site) => {
											const road = site.scoreResult.nearestMajorRoad;
											return (
												<tr key={`acc-${site.letter}`}>
													<th scope="row">
														{site.letter} · {site.name}
													</th>
													<td>
														{road
															? `${road.name || road.kind} · ${number(road.meters)} m`
															: "—"}
													</td>
													<td>
														{number(site.scoreResult.main)} /{" "}
														{number(site.scoreResult.local)}
													</td>
													<td>{km(site.survey.clearanceKm)}</td>
												</tr>
											);
										})}
									</tbody>
								</table>
							</div>
						)}

						<details
							className="study-compare-preview-details"
							data-testid="access-v3-preview"
							open={accessV3Open}
							onToggle={(event) => setAccessV3Open(event.currentTarget.open)}
						>
							<summary>{text.accessV3Title}</summary>
							<div className="study-compare-preview-body">
								<p className="hue-hint">{text.accessV3Hint}</p>
								{accessV3Comparison ? (
									<>
										<p className="hue-hint">
											{fill(text.accessV3VersionNote, {
												version: ACCESS_V3_FORMULA_VERSION,
												count: number(accessV3Comparison.referenceCount),
											})}
										</p>
										<div className="study-table">
											<table>
												<thead>
													<tr>
														<th scope="col">{text.site}</th>
														<th scope="col">{text.accessV3AccessV2}</th>
														<th scope="col">{text.accessV3AccessV3}</th>
														<th scope="col">{text.accessV3ClippedKm}</th>
														<th scope="col">{text.accessV3ExcludedKm}</th>
														<th scope="col">{text.accessV3ScoreDelta}</th>
													</tr>
												</thead>
												<tbody>
													{accessV3Comparison.rows.map((row) => (
														<tr key={`av3-${row.siteId}`}>
															<th scope="row">{row.label}</th>
															<td>
																{row.v2AccessPct !== null
																	? number(row.v2AccessPct, 1)
																	: "—"}
															</td>
															<td>
																{row.v3AccessPct !== null
																	? number(row.v3AccessPct, 1)
																	: "—"}
															</td>
															<td>
																{row.v3RawKm !== null
																	? number(row.v3RawKm, 2)
																	: "—"}
															</td>
															<td>
																{row.v3PreviouslyExcludedKm !== null
																	? number(row.v3PreviouslyExcludedKm, 2)
																	: "—"}
															</td>
															<td>
																{row.deltaScore !== null
																	? `${row.deltaScore > 0 ? "+" : ""}${number(row.deltaScore, 1)}`
																	: "—"}
															</td>
														</tr>
													))}
												</tbody>
											</table>
										</div>
										<p className="study-compare-demand-norm-summary">
											<span
												className="study-compare-demand-norm-badge"
												data-rank-changed={String(
													accessV3Comparison.rankChanged,
												)}
											>
												{accessV3Comparison.rankChanged
													? fill(text.accessV3RankChanged, {
															v2:
																accessV3Comparison.v2Leader ??
																text.demandNormNoLeader,
															v3:
																accessV3Comparison.v3Leader ??
																text.demandNormNoLeader,
														})
													: fill(text.accessV3RankSame, {
															leader:
																accessV3Comparison.v3Leader ??
																text.demandNormNoLeader,
														})}
											</span>
										</p>
									</>
								) : (
									<p className="hue-hint">
										{!data.roads
											? text.roadsGate
											: analysis.weightsValid
												? text.addSecond
												: text.demandNormInvalidWeights}
									</p>
								)}
							</div>
						</details>
					</section>

					<section
						className="study-section study-compare-isochrone"
						aria-labelledby="compare-walking-heading"
					>
						<h2 id="compare-walking-heading">{text.walkingSectionTitle}</h2>
						{!walkingConfigured && !localWalkingAvailable ? (
							<p className="hue-hint">{text.walkingUnconfiguredNote}</p>
						) : (
							<>
								{!walkingConfigured && localWalkingAvailable ? (
									<p className="hue-hint">{text.walkingUnconfiguredNote}</p>
								) : null}
								<p className="hue-hint">
									{walkingConfigured
										? WALKING_SCORING_NOTE[locale]
										: text.localWalkingNote}
								</p>
								<div className="study-actions study-compare-noprint">
									{WALKING_ISOCHRONE_MINUTES.map((min) => (
										<button
											type="button"
											key={`acc-walk-${min}`}
											aria-pressed={
												catchmentMode === "walking" && walkingMinutes === min
											}
											onClick={() => {
												setCatchmentMode("walking");
												setWalkingMinutes(min);
											}}
										>
											{fill(text.walkingMinuteOption, { min: String(min) })}
										</button>
									))}
									{catchmentMode === "walking" ? (
										<>
											{walkingConfigured ? (
												<button
													type="button"
													onClick={() => setWalkingReloadNonce((n) => n + 1)}
												>
													{text.walkingRetry}
												</button>
											) : null}
											<button
												type="button"
												onClick={() => setCatchmentMode("radius")}
											>
												{text.walkingSwitchBack}
											</button>
										</>
									) : null}
								</div>

								{catchmentMode === "walking" ? (
									<>
										<div className="study-table">
											<table>
												<thead>
													<tr>
														<th scope="col">{text.site}</th>
														<th scope="col">{text.walkingArea}</th>
														{!walkingConfigured ? (
															<>
																<th scope="col">{text.localWalkingRoadKm}</th>
																<th scope="col">{text.localWalkingBridges}</th>
															</>
														) : null}
														<th scope="col">{competitorRowLabel}</th>
														<th scope="col">{text.poiSample}</th>
														<th scope="col">{text.companySample}</th>
														<th scope="col">{text.score}</th>
													</tr>
												</thead>
												<tbody>
													{analysis.sites.map((site) => {
														const entry = walkingState[site.index];
														const counts = walkingCountsBySite[site.index];
														const res = entry?.result;
														return (
															<tr key={`walk-row-${site.letter}`}>
																<th scope="row">
																	{site.letter} · {site.name}
																</th>
																<td>
																	{entry?.loading
																		? fill(text.walkingLoading, {
																				min: String(walkingMinutes),
																			})
																		: res?.ok
																			? `${number(res.areaKm2, 3)} ${text.km2}`
																			: res && !res.ok
																				? "message" in res
																					? res.message[locale]
																					: `${text.localWalkingFailed} (${res.reason})`
																				: "—"}
																</td>
																{!walkingConfigured ? (
																	<>
																		<td>
																			{res?.ok &&
																			res.source === "local-road-graph"
																				? `${number(res.reachedRoadKm, 2)} km`
																				: "—"}
																		</td>
																		<td>
																			{res?.ok &&
																			res.source === "local-road-graph"
																				? res.bridgesCrossed.length > 0
																					? res.bridgesCrossed.join(", ")
																					: "—"
																				: "—"}
																		</td>
																	</>
																) : null}
																<td>
																	{counts ? number(counts.competitors) : "—"}
																</td>
																<td>{counts ? number(counts.pois) : "—"}</td>
																<td>
																	{counts ? number(counts.companies) : "—"}
																</td>
																<td>—</td>
															</tr>
														);
													})}
												</tbody>
											</table>
										</div>

										{walkingOverlaps.length > 0 ? (
											<div className="study-table">
												<h3>{text.walkingOverlapTitle}</h3>
												<table>
													<thead>
														<tr>
															<th scope="col">{text.intersectionPair}</th>
															<th scope="col">{text.intersectionArea}</th>
															<th scope="col">
																{fill(text.walkingOverlapShareA, { a: "1" })}
															</th>
															<th scope="col">
																{fill(text.walkingOverlapShareB, { b: "2" })}
															</th>
														</tr>
													</thead>
													<tbody>
														{walkingOverlaps.map(({ from, to, result }) => (
															<tr key={`wov-${from}-${to}`}>
																<th scope="row">
																	{letters[from]} – {letters[to]}
																</th>
																<td>
																	{number(result.overlapAreaKm2, 3)} {text.km2}
																</td>
																<td>{number(result.percentOfA, 1)}%</td>
																<td>{number(result.percentOfB, 1)}%</td>
															</tr>
														))}
													</tbody>
												</table>
											</div>
										) : null}
									</>
								) : null}
							</>
						)}
					</section>

					<section className="study-section">
						<h2>{text.walkingFieldworkTitle}</h2>
						<p className="hue-hint">{text.walkingFieldworkHint}</p>
						<ul className="hue-compare-limits">
							{defaultSiteChecklist(locale).map((item) => (
								<li key={item}>{item}</li>
							))}
						</ul>
						{sites.length > 0 ? (
							<div className="study-actions study-compare-noprint">
								<a
									className="study-compare-cta-link"
									href={fieldworkHref}
									onClick={handleSendToFieldwork}
								>
									{text.verdictFieldworkBtn}
								</a>
							</div>
						) : null}
					</section>
				</div>

				{/* -------- TAB 4: FINANCE (P1.3) & TAB 6: REPORT (always mounted for print/state) -------- */}
				<CompareFinanceAndReport
					key={`finance-${financeEpoch}`}
					previousSiteC={previousSiteC}
					researchConsent={researchConsent}
					thinSampleWarning={thinSampleWarning}
					locale={locale}
					data={data}
					scope={scope}
					effectiveRadiusKm={effectiveRadiusKm}
					update={update}
					sites={sites}
					pairs={pairs}
					analysis={analysis}
					activeTab={activeTab}
					topRun={topRun}
					researchBrief={researchBrief}
					onSyncScenarioFromFinance={(siteId, finance) =>
						setResearchBrief({
							...researchBrief,
							siteScenarios: {
								...researchBrief.siteScenarios,
								[siteId]: {
									...(researchBrief.siteScenarios?.[siteId] ?? {}),
									...importFinance(finance),
								},
							},
							updatedAt: new Date().toISOString(),
						})
					}
					researchReportAddon={researchReportAddon}
					topResearchReportAddon={topResearchReportAddon}
					number={number}
					formatRadius={formatRadius}
					fill={fill}
					onFinanceSummaryChange={handleFinanceSummaryChange}
					onDraftChange={setHasFinanceDraft}
					demoFinancePreset={demoFinancePreset}
					initialFloodScenario={initialFloodScenario}
				/>
				<section
					className="study-section"
					aria-labelledby="research-evidence-title"
				>
					<h2 id="research-evidence-title">
						{locale === "vi"
							? "Căn cứ và kiểm chứng"
							: "Evidence and verification"}
					</h2>
					{analysis.sites.map((site) => {
						const siteId = `${site.coords.lon.toFixed(6)},${site.coords.lat.toFixed(6)}`;
						const candidate = siteEvaluations.get(siteId) ?? null;
						const drawerTarget =
							focusedEvidenceDrawer?.siteId === siteId
								? focusedEvidenceDrawer
								: null;
						return (
							<div key={siteId} className="study-actions">
								<strong>
									{site.letter} · {site.name}
								</strong>
								<EvidenceDrawer
									siteEvidence={getSiteEvidence(compareEvidenceSummary, siteId)}
									locale={locale}
									open={drawerTarget?.open}
									focusCode={drawerTarget?.focusCode ?? null}
									focusGroup={drawerTarget?.focusGroup ?? null}
									onOpenChange={(nextOpen) =>
										setFocusedEvidenceDrawer(
											nextOpen
												? {
														siteId,
														open: true,
														focusCode: drawerTarget?.focusCode ?? null,
														focusGroup: drawerTarget?.focusGroup ?? null,
													}
												: null,
										)
									}
								/>
								<VerificationPanel
									evaluation={candidate}
									locale={locale}
									priceSource={
										resolveSiteScenario(researchBrief, siteId).priceSource
									}
									observedFacts={getSiteEvidence(compareEvidenceSummary, siteId)
										?.rows.filter(
											(row) =>
												row.evidenceKind === "observed" && row.value != null,
										)
										.map((row) =>
											[`${row.label}:`, row.value, row.unit].join(" "),
										)}
									onCheck={(key, status) =>
										setResearchBrief({
											...researchBrief,
											updatedAt: new Date().toISOString(),
											siteChecks: {
												...researchBrief.siteChecks,
												[siteId]: {
													...researchBrief.siteChecks?.[siteId],
													[key]: status,
												},
											},
										})
									}
								/>
							</div>
						);
					})}
					<DecisionHistoryPanel
						key={researchBrief.researchId + ":" + researchBrief.scopeKey}
						researchId={researchBrief.researchId}
						snapshots={decisionSnapshots}
						consent={researchConsent}
						locale={locale}
						scopeKey={researchBrief.scopeKey}
						datasetVersion={analysis.dataVersion ?? "unknown"}
						formulaVersion={analysis.formulaVersion}
						weights={weights}
						radiusKm={effectiveRadiusKm}
						candidates={decisionCandidates}
						returningFromFieldwork={returningFromFieldwork}
						storageError={flowState.storageError}
						outcomes={researchOutcomes}
						onAddOutcome={(record) =>
							flowState.update({
								outcomes: [...researchOutcomes, record],
							})
						}
						onShortlistChange={(siteId, action) =>
							flowState.update({
								shortlistActions: { ...shortlistActions, [siteId]: action },
							})
						}
						onDeferAll={() => {
							const next: Record<string, ShortlistAction> = {};
							for (const candidate of decisionCandidates) {
								next[candidate.siteId] = "defer";
							}
							flowState.update({ shortlistActions: next });
						}}
						onSaveWeightVersion={(reason) => {
							const version = createWeightVersion({
								researchId: researchBrief.researchId,
								weights,
								reason,
								previousVersionId: weightVersions.at(-1)?.versionId ?? null,
							});
							flowState.update({
								weightVersions: [...weightVersions, version],
							});
						}}
						onSave={(snapshot) =>
							flowState.update({
								snapshots: [...decisionSnapshots, snapshot],
							})
						}
						onDelete={(snapshotId) =>
							flowState.update({
								snapshots: decisionSnapshots.filter(
									(snapshot) => snapshot.snapshotId !== snapshotId,
								),
							})
						}
					/>
					<SiteMarkets
						sites={scenarioSites}
						locale={locale}
						pois={data.pois?.features}
						industry={scope.industry}
						targetPriceVnd={sharedFinancials.effectivePriceVnd}
					/>
					<div id="compare-market-depth">
						<MarketDepthPanel
							locale={locale}
							scopeKey={researchBrief.scopeKey}
							brief={researchBrief}
							scenarioSites={scenarioSites}
							onScenarioChange={(siteId, draft) =>
								setResearchBrief({
									...researchBrief,
									siteScenarios: {
										...researchBrief.siteScenarios,
										[siteId]: draft,
									},
									updatedAt: new Date().toISOString(),
								})
							}
							customerSurvey={primaryMetrics?.customerSummary}
							priceGroup={
								primaryMetrics?.priceGroups.length === 1
									? primaryMetrics.priceGroups[0]
									: undefined
							}
							competitors={{
								areas: analysis.sites.map((site) => {
									const siteId = `${site.coords.lon.toFixed(6)},${site.coords.lat.toFixed(6)}`;
									const stats = siteCompetitorStats.get(siteId);
									return {
										areaId: site.letter,
										customersFourGroupPoi: competitorMeasure(
											stats?.customersFourGroupPoiCount ?? null,
											stats?.fourGroupIds,
										),
										compareAllGroupPoi: competitorMeasure(
											analysis.poisLoaded ? site.scoreResult.sampleSize : null,
											stats?.allPoiIds,
										),
										sameIndustry: competitorMeasure(
											site.scoreResult.matchedPoiCount,
											stats?.mapPoiIds,
										),
										checkedCompetitors:
											stats?.metrics.checkedCompetitorsCount == null
												? null
												: stats.metrics.checkedCompetitors.checkedMapShopKeys,
									};
								}),
								overlap: competitorOverlap(
									analysis.sites.length,
									pairs,
									effectiveRadiusKm,
								),
							}}
							matrix={{
								cells: analysis.matrix.cells.map((cell) => ({
									status: cell.status,
									radiusKm: cell.radiusKm,
									weightsLabel: cell.weightsLabel,
									presetIndex: cell.presetIndex,
									leader: cell.leader ? { letter: cell.leader.letter } : null,
									isActive: cell.isActive,
								})),
							}}
							capacity={{
								breakEvenOrdersPerDay: sharedFinancials.breakEvenOrdersPerDay,
								maxOrdersPerDay: sharedFinancials.maxOrdersPerDay,
								contributionPerOrderVnd:
									sharedFinancials.contributionPerOrderVnd,
							}}
							breakEvenDefaults={{
								fixedCostVnd: sharedFinancials.effectiveFixedCostVnd,
								rentVndMonth: sharedFinancials.rentVndMonth ?? null,
								otherFixedCostVndMonth:
									sharedFinancials.otherFixedCostVndMonth ?? null,
								variableCostPerOrderVnd:
									sharedFinancials.variableCostPerOrderVnd,
							}}
						/>
					</div>
				</section>

				{/* -------- TAB 5: RISKS & LIMITS -------- */}
				<div
					id="compare-panel-risks"
					role="tabpanel"
					aria-labelledby="compare-tab-risks"
					hidden={activeTab !== "risks"}
					className="study-compare-tabpanel"
				>
					<section className="study-section">
						<h2>{text.risksTitle}</h2>
						{analysis.sites.some((site) => site.warnings.length > 0) ? (
							<div className="study-compare-risk-grid">
								{analysis.sites.map((site) => (
									<article
										key={`risks-${site.letter}`}
										className="study-compare-risk-card"
									>
										<h3>
											{site.letter} · {site.name}
										</h3>
										<ul className="hue-compare-limits">
											{site.warnings.map((warning) => (
												<li
													key={`${site.letter}-${warning.code}`}
													data-severity={warning.severity}
												>
													{warning.message[locale]}
												</li>
											))}
										</ul>
									</article>
								))}
							</div>
						) : (
							<p className="hue-hint">{text.risksNone}</p>
						)}
					</section>

					<section
						className="study-section"
						aria-labelledby="hue-compare-limits"
					>
						<h2 id="hue-compare-limits">{text.reportLimits}</h2>
						<ul className="hue-compare-limits">
							<li>{text.limitPoi}</li>
							<li>{text.limitNamed}</li>
							<li>{text.limitSample}</li>
							<li>{text.limitCircle}</li>
							<li>{text.limitFitOut}</li>
							<li>{text.limitForecast}</li>
							<li>{text.limitUnverified}</li>
							<li>{text.limitPrice}</li>
							<li>{text.limitRoads}</li>
						</ul>
					</section>
				</div>
			</div>
		</div>
	);
}

/* ====================================================== Finance & Print Report */

const blankCapexDraft = () => ({
	fitOut: "",
	equipment: "",
	deposit: "",
	licensesAndSetup: "",
	workingCapitalReserve: "",
});

function CompareFinanceAndReport({
	previousSiteC,
	researchConsent,
	thinSampleWarning,
	locale,
	data,
	scope,
	effectiveRadiusKm,
	update,
	sites,
	pairs,
	analysis,
	activeTab,
	topRun,
	researchBrief,
	onSyncScenarioFromFinance,
	researchReportAddon,
	topResearchReportAddon,

	number,
	formatRadius,
	fill,
	onFinanceSummaryChange,
	onDraftChange,
	initialFloodScenario,
	demoFinancePreset = null,
}: Pick<StudyProps, "locale" | "data" | "scope" | "update"> & {
	thinSampleWarning: React.ReactNode;
	effectiveRadiusKm: number;
	sites: Coordinates[];
	pairs: { from: number; to: number }[];
	analysis: CompareAnalysis;
	activeTab: CompareTabId;
	topRun: TopRun | null;
	researchBrief: ResearchBrief;
	onSyncScenarioFromFinance: (siteId: string, finance: CompareFinance) => void;
	researchReportAddon: ReturnType<typeof buildResearchReportAddon>;
	topResearchReportAddon: ReturnType<typeof buildResearchReportAddon> | null;

	number: (value: number | null, digits?: number) => string;
	formatRadius: (radiusKm: number) => string;
	fill: (template: string, values: Record<string, string>) => string;
	previousSiteC: Coordinates | null;
	researchConsent: boolean;
	onDraftChange: (filled: boolean) => void;
	initialFloodScenario: {
		disruptionDays: number;
		orderDeltaPct: number;
	} | null;
	demoFinancePreset?: DemoFinancePreset | null;
	onFinanceSummaryChange: (
		summaries: (
			| (CompareSiteFinanceSummary & { input: CompareFinance })
			| null
		)[],
	) => void;
}) {
	const text = copy[locale];
	const updateRef = useRef(update);
	updateRef.current = update;

	const [drafts, setDrafts] = useState<FinanceDraft[]>(() =>
		draftRows(scope.finance, Math.min(scope.centers.length, maxSites)),
	);
	const [scenarios, setScenarios] = useState(() =>
		Array.from({ length: Math.min(scope.centers.length, maxSites) }, () => ({
			low: "",
			high: "",
		})),
	);
	const [deposits, setDeposits] = useState<string[]>(() =>
		Array.from({ length: Math.min(scope.centers.length, maxSites) }, () => ""),
	);
	const [refundDepositAtEnd, setRefundDepositAtEnd] = useState(true);
	const [cashFlowHorizon, setCashFlowHorizon] = useState<CashFlowHorizon>(12);

	const [capexRows, setCapexRows] = useState<
		Record<keyof CapexBreakdown, string>[]
	>(() =>
		Array.from({ length: Math.min(scope.centers.length, maxSites) }, () => ({
			fitOut: "",
			equipment: "",
			deposit: "",
			licensesAndSetup: "",
			workingCapitalReserve: "",
		})),
	);
	const [rampUpEnabled, setRampUpEnabled] = useState(false);
	const [seasonalityEnabled, setSeasonalityEnabled] = useState(false);
	const [seasonStartMonth, setSeasonStartMonth] = useState("1");
	const [floodClosureDays, setFloodClosureDays] = useState(
		String(HUE_DEFAULT_FLOOD_CLOSURE_DAYS),
	);
	useEffect(() => {
		if (!demoFinancePreset) return;
		if (demoFinancePreset.cashFlowHorizon !== undefined) {
			setCashFlowHorizon(demoFinancePreset.cashFlowHorizon);
		}
		if (demoFinancePreset.rampUpEnabled !== undefined) {
			setRampUpEnabled(demoFinancePreset.rampUpEnabled);
		}
		if (demoFinancePreset.seasonalityEnabled !== undefined) {
			setSeasonalityEnabled(demoFinancePreset.seasonalityEnabled);
		}
		if (demoFinancePreset.floodClosureDays !== undefined) {
			setFloodClosureDays(String(demoFinancePreset.floodClosureDays));
		}
	}, [demoFinancePreset]);
	const [discountRatePct, setDiscountRatePct] = useState("10");
	const [tornadoShockPct, setTornadoShockPct] = useState("10");
	const [heatmapSiteIndex, setHeatmapSiteIndex] = useState(0);

	useEffect(() => {
		onDraftChange(
			drafts.some((row) =>
				financeFields.some((field) => Boolean(row[field]?.trim())),
			) ||
				deposits.some(Boolean) ||
				scenarios.some((row) => Boolean(row.low || row.high)),
		);
	}, [drafts, deposits, scenarios, onDraftChange]);
	const [draftSites, setDraftSites] = useState(sites);
	const [backup, setBackup] = useState<{
		site: Coordinates;
		draft: FinanceDraft;
		scenario: { low: string; high: string };
		deposit: string;
	} | null>(null);
	if (draftSites !== sites) {
		const c = maxSites - 1;
		const restoring =
			backup && !previousSiteC && sites[c] === backup.site ? backup : null;
		if (previousSiteC && previousSiteC === draftSites[c])
			setBackup({
				site: previousSiteC,
				draft: drafts[c],
				scenario: scenarios[c],
				deposit: deposits[c],
			});
		else if (!previousSiteC) setBackup(null);
		const nextDrafts = remapSites(draftSites, sites, drafts, blankDraft());
		const nextScenarios = remapSites(draftSites, sites, scenarios, {
			low: "",
			high: "",
		});
		const nextDeposits = remapSites(draftSites, sites, deposits, "");
		const nextCapexRows = remapSites(
			draftSites,
			sites,
			capexRows,
			blankCapexDraft(),
		);
		if (restoring) {
			nextDrafts[c] = restoring.draft;
			nextScenarios[c] = restoring.scenario;
			nextDeposits[c] = restoring.deposit;
		}
		setDraftSites(sites);
		setDrafts(nextDrafts);
		setScenarios(nextScenarios);
		setDeposits(nextDeposits);
		setCapexRows(nextCapexRows);
		if (heatmapSiteIndex >= sites.length) setHeatmapSiteIndex(0);
	}

	/* --------------------------------------------------------------- finance */

	const channelFinanceScopeKey = useMemo(
		() =>
			buildScopeKey({
				industry: scope.industry,
				radiusKm: effectiveRadiusKm,
				wardCodes: scope.wards,
				centerIds: sites.map(({ lon, lat }) => `${lon},${lat}`),
				datasetVersion: data.version ?? "unknown",
			}),
		[data.version, effectiveRadiusKm, scope.industry, scope.wards, sites],
	);

	const parsedInputs = useMemo(
		() =>
			sites.map((_, index) =>
				drafts[index] ? parseFinanceDraft(drafts[index]) : null,
			),
		[drafts, sites],
	);

	const readouts = useMemo(
		() =>
			parsedInputs.map((parsed) => (parsed ? financeReadout(parsed) : null)),
		[parsedInputs],
	);

	const published = useMemo(() => {
		return parsedInputs.every((input) => input !== null)
			? (parsedInputs as CompareFinance[])
			: undefined;
	}, [parsedInputs]);
	const publishedKey = published ? JSON.stringify(published) : "";
	useEffect(() => {
		updateRef.current({
			finance: publishedKey
				? (JSON.parse(publishedKey) as CompareFinance[])
				: undefined,
		});
	}, [publishedKey]);

	const summaryKey = useMemo(
		() =>
			JSON.stringify(
				readouts.map((ro) =>
					ro
						? {
								input: ro.input,
								usable: ro.usable,
								surplusMonth: ro.surplusMonth,
								rentHeadroom: ro.rentHeadroom,
							}
						: null,
				),
			),
		[readouts],
	);

	useEffect(() => {
		onFinanceSummaryChange(
			JSON.parse(summaryKey) as (
				| (CompareSiteFinanceSummary & { input: CompareFinance })
				| null
			)[],
		);
	}, [summaryKey, onFinanceSummaryChange]);

	const ranking = useMemo(
		() => rankFinance(readouts.map((readout) => readout ?? unusableReadout)),
		[readouts],
	);

	/** P1.3 strict 3-scenario evaluation (blank low/high NEVER become 0 or NaN). */
	const scenarioEvaluations = useMemo(
		() =>
			parsedInputs.map((input, index) =>
				evaluateOrderScenarios(input, scenarios[index]),
			),
		[parsedInputs, scenarios],
	);

	/** P1.3 pairwise "how many orders/day must target sell to beat baseline?" */
	const pairwiseThresholds = useMemo(
		() =>
			pairs.map((pair) => ({
				baselineIndex: pair.from,
				targetIndex: pair.to,
				result: ordersToMatchOrBeat(
					parsedInputs[pair.to],
					parsedInputs[pair.from],
				),
			})),
		[pairs, parsedInputs],
	);

	/** P1.3 12 / 24 / 36-month cumulative cash-flow schedules (dynamic options opt-in). */
	const parsedStartMonth = useMemo(() => {
		const raw = Number(seasonStartMonth);
		return Number.isInteger(raw) && raw >= 1 && raw <= 12 ? raw : 1;
	}, [seasonStartMonth]);
	const parsedFloodDays = useMemo(() => {
		const raw = Number(floodClosureDays);
		return Number.isFinite(raw) && raw >= 0 && raw <= 365
			? raw
			: HUE_DEFAULT_FLOOD_CLOSURE_DAYS;
	}, [floodClosureDays]);
	const cashFlowSeries: CumulativeCashFlowSiteSeries[] = useMemo(
		() =>
			sites.map((_, index) => {
				const rawDeposit = (deposits[index] ?? "").trim();
				const parsedDeposit = rawDeposit === "" ? 0 : Number(rawDeposit);
				const validDeposit =
					Number.isFinite(parsedDeposit) && parsedDeposit >= 0
						? parsedDeposit
						: 0;
				const letter = letters[index] ?? "A";
				const siteName =
					analysis.sites[index]?.name ?? `${text.site} ${letter}`;
				return {
					letter,
					name: siteName,
					schedule: buildCumulativeCashFlow(
						parsedInputs[index],
						cashFlowHorizon,
						{
							deposit: validDeposit,
							depositRefundMonth:
								validDeposit > 0
									? refundDepositAtEnd
										? cashFlowHorizon
										: null
									: null,
							rampUpMonths: rampUpEnabled ? HUE_RAMP_UP_PRESET : undefined,
							seasonalityMultipliers: seasonalityEnabled
								? HUE_SEASONALITY_PRESET
								: undefined,
							startMonth: seasonalityEnabled ? parsedStartMonth : undefined,
							floodClosureDaysPerYear: seasonalityEnabled
								? parsedFloodDays
								: undefined,
						},
					),
				};
			}),
		[
			sites,
			deposits,
			parsedInputs,
			cashFlowHorizon,
			refundDepositAtEnd,
			rampUpEnabled,
			seasonalityEnabled,
			parsedStartMonth,
			parsedFloodDays,
			analysis.sites,
			text.site,
		],
	);

	const capexSummaries = useMemo(
		() =>
			sites.map((_, index) => {
				const row = capexRows[index] ?? blankCapexDraft();
				const num = (v: string) => {
					const trimmed = v.trim();
					if (trimmed === "") return 0;
					const parsed = Number(trimmed);
					return Number.isFinite(parsed) ? parsed : Number.NaN;
				};
				const input: CapexBreakdown = {
					fitOut: num(row.fitOut),
					equipment: num(row.equipment),
					deposit: num(row.deposit),
					licensesAndSetup: num(row.licensesAndSetup),
					workingCapitalReserve: num(row.workingCapitalReserve),
				};
				return { input, summary: summarizeCapexBreakdown(input) };
			}),
		[sites, capexRows],
	);

	const investmentMetricsList = useMemo(() => {
		const rawRate = discountRatePct.trim();
		const rate = rawRate === "" ? Number.NaN : Number(rawRate) / 100;
		return cashFlowSeries.map((entry) =>
			computeInvestmentMetrics(entry.schedule, rate),
		);
	}, [cashFlowSeries, discountRatePct]);

	const parsedTornadoShock = useMemo(() => {
		const raw = tornadoShockPct.trim();
		const pct = raw === "" ? Number.NaN : Number(raw);
		return Number.isFinite(pct) && pct > 0 && pct <= 100 ? pct : 0;
	}, [tornadoShockPct]);

	const tornadoBySite = useMemo(
		() =>
			sites.map((_, index) => {
				const parsed = parsedInputs[index];
				if (!parsed || parsedTornadoShock <= 0) return [];
				return compareFinanceSensitivity(parsed, parsedTornadoShock / 100);
			}),
		[sites, parsedInputs, parsedTornadoShock],
	);

	const activeHeatmapIndex =
		heatmapSiteIndex < sites.length ? heatmapSiteIndex : 0;
	const rentOrdersMatrix = useMemo(() => {
		const parsed = parsedInputs[activeHeatmapIndex];
		return parsed ? buildRentOrdersMatrix(parsed) : null;
	}, [parsedInputs, activeHeatmapIndex]);

	const sensitivity = useMemo(
		() =>
			rentShocks.map((shock) => {
				const cells = readouts.map((readout) =>
					readout
						? financeReadout({
								...readout.input,
								rent: readout.input.rent * (1 + shock / 100),
							})
						: null,
				);
				let best: number | null = null;
				cells.forEach((cell, index) => {
					if (!cell || cell.breakEvenPerDay === null) return;
					if (
						best === null ||
						(cells[best]?.breakEvenPerDay ?? Number.POSITIVE_INFINITY) >
							cell.breakEvenPerDay
					)
						best = index;
				});
				return { shock, cells, best };
			}),
		[readouts],
	);

	const reversals = useMemo(
		() =>
			pairs.map((pair) => {
				const left = readouts[pair.from];
				const right = readouts[pair.to];
				return {
					...pair,
					value:
						left && right ? reversalBetween(left.input, right.input) : null,
				};
			}),
		[pairs, readouts],
	);

	const money = (value: number | null) =>
		value === null || !Number.isFinite(value)
			? "—"
			: `${number(value)} ${text.money}`;

	const geometry = useMemo(() => {
		const measured = publishedGeometryKm2(data);
		return measured === null
			? null
			: { measured, ...geometryDeficit(measured) };
	}, [data]);
	const totals = useMemo(() => profileTotals(data), [data]);
	const reportLayers = useMemo(() => {
		const counts = data.companies ? businessCounts(data) : null;
		const dates = new Set<string>();
		for (const feature of data.companies?.features ?? []) {
			const { source, sourceDate } = pointProperties(feature);
			if (source === "overture" && sourceDate) dates.add(sourceDate);
		}
		return {
			osm: data.pois ? osmSnapshot : "—",
			overture: [...dates].sort().join(", ") || "—",
			pois: number(data.pois?.features.length ?? null),
			named: number(
				data.pois?.features.filter((f) => pointProperties(f).name).length ??
					null,
			),
			sample: number(counts?.samplePoints ?? null),
			review: number(counts?.reviewCandidates ?? null),
		};
	}, [data, number]);

	const problemText = (readout: FinanceReadout) =>
		readout.problems
			.map((problem) => text.problems[problem] ?? problem)
			.join(" ");

	const draftHint = (draft: FinanceDraft) => {
		const gaps = draftGaps(draft);
		return gaps.length
			? fill(text.gaps, {
					fields: gaps.map((field) => text.fieldLabels[field]).join(", "),
				})
			: null;
	};

	const sensitivityRows = analysis.matrix.activeRadiusSensitivity;

	return (
		<>
			{/* -------- TAB 4: FINANCE -------- */}
			<div
				id="compare-panel-finance"
				role="tabpanel"
				aria-labelledby="compare-tab-finance"
				hidden={activeTab !== "finance"}
				className="study-compare-tabpanel"
			>
				<section
					className="study-section"
					aria-labelledby="study-compare-finance"
				>
					<h2 id="study-compare-finance">{text.financeTitle}</h2>
					<p className="hue-hint">{text.financeHint}</p>
					<p className="hue-hint">{SURPLUS_BASIS_NOTE[locale]}</p>
					{isDemoCenterPair(sites) && readouts[0]?.input.fitOut != null ? (
						<p className="hue-hint">
							{fill(text.budgetNote, {
								share: `${number(
									(readouts[0].input.fitOut / demoBudgetVnd) * 100,
									1,
								)}%`,
							})}
						</p>
					) : null}

					<div className="study-table study-compare-noprint">
						<table>
							<thead>
								<tr>
									<th scope="col">{text.tableColumn}</th>
									{sites.map((site, index) => (
										<th scope="col" key={`${site.lon}-${site.lat}-input-head`}>
											{letters[index] ?? "?"}
										</th>
									))}
								</tr>
							</thead>
							<tbody>
								{fieldRows.map(({ field, kind, max }) => (
									<tr key={field}>
										<th scope="row">{text.fieldLabels[field]}</th>
										{sites.map((site, index) => (
											<td key={`${site.lon}-${site.lat}-${field}`}>
												<input
													type="number"
													min={0}
													max={max}
													step={kind === "money" ? 1000 : 1}
													inputMode="numeric"
													value={drafts[index]?.[field] ?? ""}
													onChange={(event) => {
														const value = event.target.value;
														setDrafts((rows) =>
															rows.map((row, at) =>
																at === index ? { ...row, [field]: value } : row,
															),
														);
													}}
													aria-label={`${letters[index]} ${text.fieldLabels[field]}`}
												/>
											</td>
										))}
									</tr>
								))}
								<tr>
									<th scope="row">{text.depositLabel}</th>
									{sites.map((site, index) => (
										<td key={`${site.lon}-${site.lat}-deposit`}>
											<input
												type="number"
												min={0}
												step={1000000}
												inputMode="numeric"
												value={deposits[index] ?? ""}
												onChange={(event) => {
													const value = event.target.value;
													setDeposits((rows) =>
														rows.map((row, at) => (at === index ? value : row)),
													);
												}}
												aria-label={`${letters[index]} ${text.depositLabel}`}
											/>
										</td>
									))}
								</tr>
								<tr>
									<th scope="row">{text.scenarioLow}</th>
									{sites.map((site, index) => (
										<td key={`${site.lon}-${site.lat}-low`}>
											<input
												type="number"
												min={0}
												step={1}
												inputMode="numeric"
												value={scenarios[index]?.low ?? ""}
												onChange={(event) => {
													const value = event.target.value;
													setScenarios((rows) =>
														rows.map((row, at) =>
															at === index ? { ...row, low: value } : row,
														),
													);
												}}
												aria-label={`${letters[index]} ${text.scenarioLow}`}
											/>
										</td>
									))}
								</tr>
								<tr>
									<th scope="row">{text.scenarioHigh}</th>
									{sites.map((site, index) => (
										<td key={`${site.lon}-${site.lat}-high`}>
											<input
												type="number"
												min={0}
												step={1}
												inputMode="numeric"
												value={scenarios[index]?.high ?? ""}
												onChange={(event) => {
													const value = event.target.value;
													setScenarios((rows) =>
														rows.map((row, at) =>
															at === index ? { ...row, high: value } : row,
														),
													);
												}}
												aria-label={`${letters[index]} ${text.scenarioHigh}`}
											/>
										</td>
									))}
								</tr>
							</tbody>
						</table>
					</div>

					{sites.length > 0 && (
						<ChannelFinancePanel
							locale={locale}
							consent={researchConsent}
							scopeKey={channelFinanceScopeKey}
							initialFloodScenario={initialFloodScenario}
							demoChannelPreset={
								demoFinancePreset?.channelScenario
									? {
											nonce: demoFinancePreset.nonce,
											scenario: demoFinancePreset.channelScenario,
										}
									: null
							}
							sites={sites.map((site, index) => ({
								id: `${site.lon},${site.lat}`,
								label: analysis.sites[index]
									? `${letters[index]} · ${analysis.sites[index].name}`
									: `${text.site} ${letters[index]}`,
								input: parsedInputs[index] ?? null,
							}))}
						/>
					)}
					<p className="hue-hint">
						{locale === "vi"
							? "Các bảng tài chính bên dưới tính theo mô hình tại chỗ, trước phí nền tảng và đóng gói."
							: "The financial tables below use the on-site model, before platform and packaging costs."}
					</p>

					{/* P1 Itemized CAPEX Breakdown */}
					<details className="study-compare-capex study-compare-noprint">
						<summary>
							{locale === "vi"
								? "Chi tiết vốn đầu tư ban đầu (CAPEX) từng điểm"
								: "Itemized upfront CAPEX breakdown by site"}
						</summary>
						<p className="hue-hint">
							{locale === "vi"
								? "Tách riêng fit-out, thiết bị, tiền cọc hoàn lại, giấy phép/tồn kho đầu kỳ và dự phòng vốn lưu động. Bấm đồng bộ để cập nhật fit-out và tiền cọc vào bảng trên."
								: "Separate fit-out, equipment, refundable deposit, licenses/initial inventory and working-capital buffer. Click sync to push totals into the table above."}
						</p>
						<div className="study-table">
							<table>
								<thead>
									<tr>
										<th scope="col">{text.tableColumn}</th>
										{sites.map((site, index) => (
											<th scope="col" key={`${site.lon}-${site.lat}-capex-h`}>
												{letters[index] ?? "?"}
											</th>
										))}
									</tr>
								</thead>
								<tbody>
									{(
										[
											["fitOut", "Fit-out / cải tạo", "Fit-out / renovation"],
											["equipment", "Thiết bị", "Equipment"],
											[
												"deposit",
												"Tiền cọc thuê (hoàn lại)",
												"Refundable deposit",
											],
											[
												"licensesAndSetup",
												"Giấy phép & tồn kho đầu kỳ",
												"Licenses & initial inventory",
											],
											[
												"workingCapitalReserve",
												"Dự phòng vốn lưu động",
												"Working capital buffer",
											],
										] as const
									).map(([field, viLabel, enLabel]) => (
										<tr key={`capex-${field}`}>
											<th scope="row">{locale === "vi" ? viLabel : enLabel}</th>
											{sites.map((site, index) => (
												<td key={`${site.lon}-${site.lat}-capex-${field}`}>
													<input
														type="number"
														min={0}
														step={1000000}
														inputMode="numeric"
														value={capexRows[index]?.[field] ?? ""}
														aria-label={`${letters[index]} ${locale === "vi" ? viLabel : enLabel}`}
														onChange={(event) => {
															const value = event.target.value;
															setCapexRows((rows) =>
																rows.map((row, at) =>
																	at === index
																		? { ...row, [field]: value }
																		: row,
																),
															);
														}}
													/>
												</td>
											))}
										</tr>
									))}
									<tr>
										<th scope="row">
											{locale === "vi"
												? "Tổng vốn không hoàn lại (fit-out + thiết bị + giấy phép/tồn kho)"
												: "Non-refundable CAPEX"}
										</th>
										{capexSummaries.map(({ summary }, index) => (
											<td key={`capex-nonref-${letters[index]}`}>
												{summary.usable
													? money(summary.nonRefundableCapex)
													: "—"}
											</td>
										))}
									</tr>
									<tr>
										<th scope="row">
											{locale === "vi"
												? "Tổng tiền cần chuẩn bị ban đầu"
												: "Total upfront cash"}
										</th>
										{capexSummaries.map(({ summary }, index) => (
											<td key={`capex-total-${letters[index]}`}>
												<strong>
													{summary.usable
														? money(summary.totalUpfrontCash)
														: "—"}
												</strong>
											</td>
										))}
									</tr>
									<tr>
										<th scope="row">
											{locale === "vi"
												? "Cảnh báo hụt vốn lưu động"
												: "Buffer shortfall check"}
										</th>
										{capexSummaries.map(({ input, summary }, index) => {
											const needed =
												cashFlowSeries[index]?.schedule
													.minWorkingCapitalBufferVnd ?? null;
											const shortfall =
												summary.usable &&
												needed !== null &&
												needed > input.workingCapitalReserve
													? needed - input.workingCapitalReserve
													: 0;
											return (
												<td key={`capex-buf-${letters[index]}`}>
													{needed === null ? (
														"—"
													) : shortfall > 0 ? (
														<span className="study-compare-warning-line">
															{locale === "vi"
																? `Thiếu ${money(shortfall)} (cần tối thiểu ${money(needed)})`
																: `Short by ${money(shortfall)} (min ${money(needed)})`}
														</span>
													) : (
														<span>
															{locale === "vi"
																? `Đủ (cần tối thiểu ${money(needed)})`
																: `OK (min ${money(needed)})`}
														</span>
													)}
												</td>
											);
										})}
									</tr>
									<tr>
										<th scope="row">
											{locale === "vi"
												? "Đồng bộ vào bảng tài chính"
												: "Sync to finance table"}
										</th>
										{capexSummaries.map(({ input, summary }, index) => (
											<td key={`capex-sync-${letters[index]}`}>
												<button
													type="button"
													disabled={
														!summary.usable || summary.totalUpfrontCash === 0
													}
													onClick={() => {
														if (
															!summary.usable ||
															summary.nonRefundableCapex === null
														)
															return;
														const nextFitOut = String(
															summary.nonRefundableCapex,
														);
														const nextDeposit = String(input.deposit);
														setDrafts((rows) =>
															rows.map((row, at) =>
																at === index
																	? { ...row, fitOut: nextFitOut }
																	: row,
															),
														);
														setDeposits((rows) =>
															rows.map((row, at) =>
																at === index ? nextDeposit : row,
															),
														);
													}}
												>
													{locale === "vi"
														? "Cập nhật fit-out & cọc"
														: "Sync fit-out & deposit"}
												</button>
											</td>
										))}
									</tr>
								</tbody>
							</table>
						</div>
					</details>

					<h3>{text.derivedTitle}</h3>
					<p className="hue-hint">
						{ranking.complete < 2
							? text.leaderNeedTwo
							: ranking.leaders.length > 1
								? `${text.leaderTie}: ${ranking.leaders.map((index) => letters[index]).join(", ")}`
								: `${text.leader}: ${letters[ranking.leaders[0]]}`}
					</p>
					<div className="study-table">
						<table>
							<thead>
								<tr>
									<th scope="col">{text.tableColumn}</th>
									{sites.map((site, index) => (
										<th scope="col" key={`${site.lon}-${site.lat}-derived`}>
											{letters[index] ?? "?"}
										</th>
									))}
								</tr>
							</thead>
							<tbody>
								{(
									[
										[
											"monthlyFixed",
											(readout: FinanceReadout) => money(readout.monthlyFixed),
										],
										[
											"contribution",
											(readout: FinanceReadout) => money(readout.contribution),
										],
										[
											"breakEvenPerDay",
											(readout: FinanceReadout) =>
												number(readout.breakEvenPerDay),
										],
										[
											"breakEvenMonth",
											(readout: FinanceReadout) =>
												number(
													readout.breakEvenMonth == null
														? null
														: Math.ceil(readout.breakEvenMonth),
												),
										],
										[
											"surplusMonth",
											(readout: FinanceReadout) => money(readout.surplusMonth),
										],
										[
											"maxRent",
											(readout: FinanceReadout) => money(readout.maxRent),
										],
										[
											"rentHeadroom",
											(readout: FinanceReadout) => money(readout.rentHeadroom),
										],
										[
											"paybackMonths",
											(readout: FinanceReadout) =>
												readout.paybackMonths === null
													? "—"
													: `${number(readout.paybackMonths, 1)} ${text.months}`,
										],
									] as const
								).map(([key, format]) => (
									<tr key={key}>
										<th scope="row">{text[key]}</th>
										{readouts.map((readout, index) => (
											<td key={`${key}-${letters[index]}`}>
												{readout ? format(readout) : "—"}
											</td>
										))}
									</tr>
								))}
								<tr>
									<th scope="row">{text.problemLabel}</th>
									{readouts.map((readout, index) => (
										<td key={`problem-${letters[index]}`}>
											{readout
												? readout.usable
													? text.inputsOk
													: problemText(readout)
												: draftHint(drafts[index] ?? blankDraft())}
										</td>
									))}
								</tr>
							</tbody>
						</table>
					</div>

					{/* P1.3 Pairwise Threshold Card */}
					<section
						className="study-compare-threshold"
						aria-labelledby="compare-threshold-heading"
					>
						<h3 id="compare-threshold-heading">{text.thresholdTitle}</h3>
						<p className="hue-hint">{text.thresholdHint}</p>
						{pairwiseThresholds.length > 0 ? (
							<div className="study-compare-threshold-list">
								{pairwiseThresholds.map(
									({ baselineIndex, targetIndex, result }) => {
										const baseLetter = letters[baselineIndex] ?? "A";
										const targetLetter = letters[targetIndex] ?? "B";
										return (
											<article
												key={`th-${baseLetter}-${targetLetter}`}
												className="study-compare-threshold-card"
											>
												<h4>
													{fill(text.thresholdPairHeading, {
														target: targetLetter,
														baseline: baseLetter,
													})}
												</h4>
												{!result.usable ? (
													<p className="hue-hint">
														{result.explanation?.[locale] ?? text.reversalGap}
													</p>
												) : (
													<ul className="study-compare-threshold-bullets">
														<li>
															{result.isExactTieAtMatch
																? fill(text.thresholdExactMatch, {
																		orders: number(result.ordersToMatch),
																		baseline: baseLetter,
																		surplus: money(result.targetSurplusAtMatch),
																	})
																: fill(text.thresholdFractionalMatch, {
																		orders: number(result.ordersToMatch),
																		baseline: baseLetter,
																		exact: number(result.exactThreshold, 2),
																		surplus: money(result.targetSurplusAtMatch),
																	})}
														</li>
														<li>
															{fill(text.thresholdBeat, {
																orders: number(result.ordersToBeat),
																baseline: baseLetter,
																surplus: money(result.targetSurplusAtBeat),
																delta:
																	result.deltaFromCurrentToBeat !== null
																		? `${result.deltaFromCurrentToBeat >= 0 ? "+" : ""}${number(result.deltaFromCurrentToBeat)}`
																		: "—",
															})}
														</li>
														{result.bothLosingAtMatch ? (
															<li className="study-compare-warning-line">
																{fill(text.thresholdBothLosing, {
																	baseline: baseLetter,
																	target: targetLetter,
																})}
															</li>
														) : null}
														{result.targetLosingAtBeat ? (
															<li className="study-compare-warning-line">
																{fill(text.thresholdTargetLosingBeat, {
																	baseline: baseLetter,
																	target: targetLetter,
																	surplus: money(result.targetSurplusAtBeat),
																})}
															</li>
														) : null}
													</ul>
												)}
											</article>
										);
									},
								)}
							</div>
						) : (
							<p className="hue-hint">{text.intersectionNone}</p>
						)}
					</section>

					{/* P1.3 12 / 24 / 36-month Cumulative Cash Flow */}
					<section
						className="study-compare-cashflow"
						aria-labelledby="compare-cashflow-heading"
					>
						<h3 id="compare-cashflow-heading">{text.cashFlowSectionTitle}</h3>
						<div className="study-actions study-compare-noprint">
							<span className="hue-hint">{text.cashFlowHorizonLabel}:</span>
							{cashFlowHorizons.map((horizon) => (
								<button
									type="button"
									key={`cf-h-${horizon}`}
									aria-pressed={cashFlowHorizon === horizon}
									onClick={() => setCashFlowHorizon(horizon)}
								>
									{fill(text.cashFlowHorizonOption, {
										months: String(horizon),
									})}
								</button>
							))}
							<label className="study-compare-check">
								<input
									type="checkbox"
									checked={refundDepositAtEnd}
									onChange={(event) =>
										setRefundDepositAtEnd(event.target.checked)
									}
								/>
								<span>{text.depositRefundToggle}</span>
							</label>
							<label className="study-compare-check">
								<input
									type="checkbox"
									checked={rampUpEnabled}
									onChange={(event) => setRampUpEnabled(event.target.checked)}
								/>
								<span>
									{locale === "vi"
										? "Chạy đà 3 tháng đầu (40% / 70% / 100%)"
										: "3-month ramp-up (40% / 70% / 100%)"}
								</span>
							</label>
							<label className="study-compare-check">
								<input
									type="checkbox"
									checked={seasonalityEnabled}
									onChange={(event) =>
										setSeasonalityEnabled(event.target.checked)
									}
								/>
								<span>
									{locale === "vi"
										? "Mùa vụ Huế (T4–T6 cao điểm · T10–T11 mưa lũ)"
										: "Huế seasonality (Apr–Jun peak · Oct–Nov rain/flood)"}
								</span>
							</label>
						</div>
						{seasonalityEnabled ? (
							<div className="study-compare-season-controls study-compare-noprint">
								<label className="study-compare-inline-field">
									<span>
										{locale === "vi"
											? "Tháng bắt đầu (1–12)"
											: "Start month (1–12)"}
									</span>
									<input
										type="number"
										min={1}
										max={12}
										step={1}
										value={seasonStartMonth}
										onChange={(event) =>
											setSeasonStartMonth(event.target.value)
										}
									/>
								</label>
								<label className="study-compare-inline-field">
									<span>
										{locale === "vi"
											? "Ngày đóng cửa mưa lũ/năm"
											: "Flood closure days/year"}
									</span>
									<input
										type="number"
										min={0}
										max={365}
										step={1}
										value={floodClosureDays}
										onChange={(event) =>
											setFloodClosureDays(event.target.value)
										}
									/>
								</label>
							</div>
						) : null}
						<CumulativeCashFlowChart
							sites={cashFlowSeries}
							horizon={cashFlowHorizon}
						/>
						<p className="hue-hint">{HUE_SEASONALITY_NOTE[locale]}</p>
						<p className="hue-hint">{text.cashFlowUnmodeledNote}</p>

						{/* P1 Investment Metrics Card (NPV / ROI / Year-1 Cash-on-Cash / Trough) */}
						<div className="study-compare-invest-metrics">
							<div className="study-compare-invest-head">
								<h4>
									{locale === "vi"
										? "Chỉ số đầu tư (NPV, ROI, Cash-on-Cash năm 1)"
										: "Investment metrics (NPV, ROI, Year-1 Cash-on-Cash)"}
								</h4>
								<label className="study-compare-inline-field study-compare-noprint">
									<span>
										{locale === "vi"
											? "Lãi suất chiết khấu năm (%)"
											: "Annual discount rate (%)"}
									</span>
									<input
										type="number"
										min={0}
										max={500}
										step="any"
										value={discountRatePct}
										aria-label={
											locale === "vi"
												? "Lãi suất chiết khấu năm (%)"
												: "Annual discount rate (%)"
										}
										onChange={(event) => setDiscountRatePct(event.target.value)}
									/>
								</label>
							</div>
							<div className="study-table">
								<table>
									<thead>
										<tr>
											<th scope="col">{text.tableColumn}</th>
											{sites.map((site, index) => (
												<th
													scope="col"
													key={`${site.lon}-${site.lat}-invest-h`}
												>
													{letters[index] ?? "?"}
												</th>
											))}
										</tr>
									</thead>
									<tbody>
										<tr>
											<th scope="row">
												{locale === "vi"
													? `NPV (${cashFlowHorizon} tháng)`
													: `NPV (${cashFlowHorizon} mo)`}
											</th>
											{investmentMetricsList.map((m, index) => (
												<td key={`npv-${letters[index]}`}>
													{m.usable ? money(m.npvVnd) : "—"}
												</td>
											))}
										</tr>
										<tr>
											<th scope="row">ROI (%)</th>
											{investmentMetricsList.map((m, index) => (
												<td key={`roi-${letters[index]}`}>
													{m.usable && m.roiPercent !== null
														? `${number(m.roiPercent, 1)}%`
														: "—"}
												</td>
											))}
										</tr>
										<tr>
											<th scope="row">
												{locale === "vi"
													? "Cash-on-Cash năm 1 (%)"
													: "Year-1 Cash-on-Cash (%)"}
											</th>
											{investmentMetricsList.map((m, index) => (
												<td key={`coc-${letters[index]}`}>
													{m.usable && m.year1CashOnCashPercent !== null
														? `${number(m.year1CashOnCashPercent, 1)}%`
														: "—"}
												</td>
											))}
										</tr>
										<tr>
											<th scope="row">
												{locale === "vi" ? "Hoàn vốn" : "Payback"}
											</th>
											{investmentMetricsList.map((m, index) => (
												<td key={`pb-${letters[index]}`}>
													{m.usable && m.paybackMonth !== null
														? `${number(m.paybackMonth, 0)} ${text.months}`
														: "—"}
												</td>
											))}
										</tr>
										<tr>
											<th scope="row">
												{locale === "vi" ? "Đáy dòng tiền ròng" : "Cash trough"}
											</th>
											{investmentMetricsList.map((m, index) => (
												<td key={`trough-${letters[index]}`}>
													{m.usable && m.peakCashOutlayVnd !== null
														? `${money(-m.peakCashOutlayVnd)}${
																m.cashTroughMonth !== null
																	? ` (T${m.cashTroughMonth})`
																	: ""
															}`
														: "—"}
												</td>
											))}
										</tr>
										<tr>
											<th scope="row">
												{locale === "vi"
													? "Vốn lưu động dự phòng tối thiểu"
													: "Min working capital buffer"}
											</th>
											{investmentMetricsList.map((m, index) => (
												<td key={`buf-${letters[index]}`}>
													{m.usable ? money(m.minWorkingCapitalBufferVnd) : "—"}
												</td>
											))}
										</tr>
									</tbody>
								</table>
							</div>
						</div>
					</section>

					{/* P1.3 Three-scenario table (blank low/high never become 0 or NaN) */}
					<h3>{text.scenarioTitle}</h3>
					<p className="hue-hint">{text.scenarioHint}</p>
					<div className="study-table">
						<table>
							<thead>
								<tr>
									<th scope="col">{text.tableColumn}</th>
									{sites.map((site, index) => (
										<th scope="col" key={`${site.lon}-${site.lat}-scenario`}>
											{letters[index] ?? "?"}
										</th>
									))}
								</tr>
							</thead>
							<tbody>
								{(["low", "base", "high"] as const).map((row) => (
									<tr key={row}>
										<th scope="row">{text.scenarioRow[row]}</th>
										{scenarioEvaluations.map((entry, index) => (
											<td key={`${row}-${letters[index]}`}>
												{formatScenarioCell(entry[row], text, number, fill)}
											</td>
										))}
									</tr>
								))}
							</tbody>
						</table>
					</div>
				</section>

				<section
					className="study-section"
					aria-labelledby="hue-compare-sensitivity"
				>
					<h2 id="hue-compare-sensitivity">{text.sensitivityTitle}</h2>
					<p className="hue-hint">{text.sensitivityHint}</p>
					<div className="study-table">
						<table>
							<thead>
								<tr>
									<th scope="col">{text.rentShocks}</th>
									{sites.map((site, index) => (
										<th scope="col" key={`${site.lon}-${site.lat}-shock`}>
											{letters[index] ?? "?"}
										</th>
									))}
								</tr>
							</thead>
							<tbody>
								{sensitivity.map((row) => (
									<tr key={row.shock}>
										<th scope="row">+{number(row.shock)}%</th>
										{row.cells.map((cell, index) => (
											<td key={`shock-${row.shock}-${letters[index]}`}>
												{cell?.breakEvenPerDay === null || !cell ? (
													"—"
												) : (
													<span
														className={
															row.best === index
																? "study-compare-best"
																: undefined
														}
													>
														{fill(text.sensitivityCell, {
															orders: number(cell.breakEvenPerDay),
														})}
													</span>
												)}
											</td>
										))}
									</tr>
								))}
							</tbody>
						</table>
					</div>

					<h3>{text.reversalTitle}</h3>
					<p className="hue-hint">{text.reversalHint}</p>
					{pairs.length ? (
						<ul className="study-compare-reversals">
							{pairs.map((pair) => {
								const entry = reversals.find(
									(candidate) =>
										candidate.from === pair.from && candidate.to === pair.to,
								);
								return (
									<li key={`reversal-${pair.from}-${pair.to}`}>
										<strong>
											{letters[pair.from]} – {letters[pair.to]}
										</strong>
										{entry?.value === null || !entry ? (
											<span className="hue-hint"> · {text.reversalGap}</span>
										) : (
											<>
												<span>
													{" · "}
													{reversalRent(entry.value.rentPercent, text, number)}
												</span>
												<span>
													{" · "}
													{reversalOrders(
														entry.value.ordersPerDay,
														text,
														number,
													)}
												</span>
											</>
										)}
									</li>
								);
							})}
						</ul>
					) : (
						<p className="hue-hint">{text.intersectionNone}</p>
					)}

					{/* P1 Tornado Sensitivity Chart per usable site */}
					<div className="study-compare-tornado-wrap">
						<div className="study-compare-invest-head">
							<h3>
								{locale === "vi"
									? "Biểu đồ tornado độ nhạy theo từng biến"
									: "Tornado one-variable sensitivity"}
							</h3>
							<label className="study-compare-inline-field study-compare-noprint">
								<span>
									{locale === "vi" ? "Mức biến động (±%)" : "Shock (±%)"}
								</span>
								<input
									type="number"
									min={1}
									max={100}
									step="any"
									value={tornadoShockPct}
									aria-label={
										locale === "vi"
											? "Mức biến động độ nhạy tornado (±%)"
											: "Tornado sensitivity shock (±%)"
									}
									onChange={(event) => setTornadoShockPct(event.target.value)}
								/>
							</label>
						</div>
						{tornadoBySite.some((rows) => rows.length > 0) ? (
							<div className="study-compare-tornado-grid">
								{sites.map((site, index) => {
									const rows = tornadoBySite[index];
									if (!rows?.length) return null;
									const letter = letters[index] ?? "?";
									const name = analysis.sites[index]?.name ?? letter;
									return (
										<TornadoSensitivityChart
											key={`tornado-${site.lon}-${site.lat}`}
											rows={rows}
											shockPercent={parsedTornadoShock}
											locale={locale}
											title={`${letter} · ${name} (±${parsedTornadoShock}%)`}
										/>
									);
								})}
							</div>
						) : (
							<p className="hue-hint">
								{locale === "vi"
									? "Nhập đủ 9 ô tài chính cho ít nhất một điểm và mức biến động 1–100% để vẽ biểu đồ tornado."
									: "Complete all 9 finance inputs for at least one site and choose a 1–100% shock to render tornado charts."}
							</p>
						)}
					</div>

					{/* P1 2D Rent × Daily Orders Heatmap */}
					<div className="study-compare-heatmap-wrap">
						<div className="study-compare-invest-head">
							<h3>
								{locale === "vi"
									? "Ma trận 2 chiều: Tiền thuê × Đơn/ngày"
									: "2D Rent × Daily Orders surplus matrix"}
							</h3>
							{sites.length > 1 ? (
								<div className="study-compare-segmented study-compare-noprint">
									{sites.map((site, index) => (
										<button
											key={`hm-site-${site.lon}-${site.lat}`}
											type="button"
											aria-pressed={activeHeatmapIndex === index}
											onClick={() => setHeatmapSiteIndex(index)}
										>
											{letters[index] ?? "?"}
										</button>
									))}
								</div>
							) : null}
						</div>
						{rentOrdersMatrix?.usable ? (
							<div className="study-table">
								<table className="study-compare-heatmap">
									<thead>
										<tr>
											<th scope="col">
												{locale === "vi"
													? "Thuê \\ Đơn/ngày"
													: "Rent \\ Orders/day"}
											</th>
											{rentOrdersMatrix.orders.map((orderCount, oIdx) => (
												// biome-ignore lint/suspicious/noArrayIndexKey: Fixed sensitivity steps can round to the same order count.
												<th scope="col" key={`hm-col-${oIdx}-${orderCount}`}>
													{number(orderCount, 0)}
												</th>
											))}
										</tr>
									</thead>
									<tbody>
										{rentOrdersMatrix.cells.map((row, rIdx) => {
											const rowRent = rentOrdersMatrix.rents[rIdx] ?? 0;
											return (
												<tr key={`hm-row-${rowRent}`}>
													<th scope="row">{money(rowRent)}</th>
													{row.map((cell) => {
														const signedSurplus =
															cell.surplusMonth === null
																? "—"
																: `${cell.surplusMonth > 0 ? "+" : cell.surplusMonth < 0 ? "−" : ""}${number(Math.abs(cell.surplusMonth), 0)} ${text.money}`;
														return (
															<td
																key={`hm-cell-${cell.rent}-${cell.orders}`}
																data-band={cell.band ?? undefined}
																data-base={cell.isBase ? "true" : undefined}
															>
																{signedSurplus}
															</td>
														);
													})}
												</tr>
											);
										})}
									</tbody>
								</table>
							</div>
						) : (
							<p className="hue-hint">
								{locale === "vi"
									? `Nhập đủ số tài chính cho điểm ${letters[activeHeatmapIndex] ?? "A"} để xem ma trận tiền thuê × đơn/ngày.`
									: `Complete finance inputs for site ${letters[activeHeatmapIndex] ?? "A"} to view the rent × orders matrix.`}
							</p>
						)}
					</div>
				</section>

				<section
					className="study-section"
					aria-labelledby="compare-finance-market-bridge"
				>
					<h2 id="compare-finance-market-bridge">
						{locale === "vi"
							? "Liên kết TAM–SAM–SOM & Độ nhạy ±10%"
							: "Linked TAM–SAM–SOM & ±10% Sensitivity"}
					</h2>
					<p className="hue-hint">
						{locale === "vi"
							? "Đồng bộ chi phí thuê, vận hành, giá bán và chi phí biến đổi đã nhập sang mô hình TAM–SAM–SOM của từng điểm để xem đòn bẩy nhạy nhất (±10%)."
							: "Sync rent, operating cost, average ticket and variable cost into each site's TAM–SAM–SOM model to inspect the top ±10% sensitivity driver."}
					</p>
					{sites.length > 0 ? (
						<div className="study-table">
							<table>
								<thead>
									<tr>
										<th scope="col">{locale === "vi" ? "Điểm" : "Site"}</th>
										<th scope="col">
											{locale === "vi"
												? "Nhu cầu SOM (đơn/tháng)"
												: "SOM demand (orders/mo)"}
										</th>
										<th scope="col">
											{locale === "vi"
												? "Biến nhạy nhất (±10%)"
												: "Top ±10% driver"}
										</th>
										<th scope="col">
											{locale === "vi" ? "Thao tác" : "Action"}
										</th>
									</tr>
								</thead>
								<tbody>
									{sites.map((site, index) => {
										const siteId = `${site.lon.toFixed(6)},${site.lat.toFixed(6)}`;
										const letter = letters[index] ?? "?";
										const resolved = resolveSiteScenario(researchBrief, siteId);
										const topDriver =
											scenarioSensitivity(resolved.marketInput, 0.1)[0] ?? null;
										const parsed = parsedInputs[index] ?? null;
										const driverLabels: Record<
											string,
											{ vi: string; en: string }
										> = {
											orders: { vi: "Tần suất đơn", en: "Order frequency" },
											price: { vi: "Giá bán bình quân", en: "Average price" },
											cost: { vi: "Chi phí biến đổi", en: "Variable cost" },
											share: { vi: "Thị phần mục tiêu", en: "Expected share" },
											rent: { vi: "Tiền thuê", en: "Rent" },
										};
										return (
											<tr key={`bridge-${siteId}`}>
												<th scope="row">{letter}</th>
												<td>
													{resolved.demandOrdersPerMonth != null
														? number(resolved.demandOrdersPerMonth, 0)
														: "—"}
												</td>
												<td>
													{topDriver
														? `${driverLabels[topDriver.field]?.[locale] ?? topDriver.field} (±${number(topDriver.impact, 0)} ₫/th)`
														: "—"}
												</td>
												<td>
													<button
														type="button"
														disabled={!parsed}
														onClick={() => {
															if (parsed) {
																onSyncScenarioFromFinance(siteId, parsed);
															}
														}}
													>
														{locale === "vi"
															? "Đồng bộ sang TAM–SAM–SOM"
															: "Sync to TAM–SAM–SOM"}
													</button>
												</td>
											</tr>
										);
									})}
								</tbody>
							</table>
						</div>
					) : (
						<p className="hue-hint">{text.intersectionNone}</p>
					)}
					<div className="study-actions study-compare-noprint">
						<button
							type="button"
							onClick={() => {
								const el = document.getElementById("compare-market-depth");
								if (!el) return;
								const details = el.closest("details");
								if (details) details.open = true;
								el.tabIndex = -1;
								el.focus({ preventScroll: true });
								el.scrollIntoView({ block: "start" });
							}}
						>
							{locale === "vi"
								? "Mở phân tích TAM–SAM–SOM & Độ nhạy"
								: "Open TAM–SAM–SOM & Sensitivity"}
						</button>
					</div>
				</section>
			</div>

			{/* -------- TAB 6: PRINT REPORT (always in DOM, forced visible @media print) -------- */}
			<div
				id="compare-panel-report"
				role="tabpanel"
				aria-labelledby="compare-tab-report"
				hidden={activeTab !== "report"}
				className="study-compare-tabpanel hue-compare-report-panel"
			>
				<section
					className="study-section hue-compare-report"
					aria-labelledby="hue-compare-report"
				>
					<h2 id="hue-compare-report">{text.reportTitle}</h2>
					<p className="hue-hint">{text.reportHint}</p>
					<div className="study-actions hue-compare-noprint study-compare-report-actions">
						<div data-testid="pdf-report-mount">
							<ExportPdf
								data={data}
								analysis={analysis}
								top={topRun}
								locale={locale}
								researchAddon={researchReportAddon}
								topResearchAddon={topResearchReportAddon}
							/>
						</div>
						<button type="button" onClick={() => window.print()}>
							{text.print}
						</button>
					</div>

					<dl className="study-compare-report-list">
						<dt className="hue-compare-noprint">{text.reportVerdict}</dt>
						<dd>
							<strong>{analysis.verdict.headline[locale]}</strong> —{" "}
							{analysis.verdict.bullets[locale].join(" ")}
							{thinSampleWarning}
						</dd>
						<dt>{text.reportVersions}</dt>
						<dd>
							{fill(text.whyReferenceMeta, {
								refSize: number(analysis.referenceSize),
							})}{" "}
							· {analysis.weightsLabel}
						</dd>
						<dt>{fill(text.reportSnapshot, reportLayers)}</dt>
						<dd>{fill(text.reportCounts, reportLayers)}</dd>
						<dt>{text.reportScope}</dt>
						<dd>
							{analysis.industryLabel[locale]} ·{" "}
							{formatRadius(effectiveRadiusKm)} ·{" "}
							{analysis.sites.map(siteHeading).join(" · ") || "—"}
						</dd>
						<dt>
							{text.reportWards.replace("{count}", number(scope.wards.length))}
						</dt>
						<dd>{scope.wards.join(", ") || "—"}</dd>
						<dt>{text.reportGeometry}</dt>
						<dd>
							{geometry === null
								? text.reportNoGeometry
								: fill(text.reportGeometryValue, {
										geometry: number(geometry.measured, 1),
										yearbook: number(yearbookFigures.areaKm2, 2),
										deficit: number(geometry.km2, 1),
										percent: number(geometry.percent, 2),
									})}
						</dd>
						<dt>{text.reportPopulation}</dt>
						<dd>
							{totals === null
								? text.reportNoPopulation
								: fill(text.reportPopulationValue, {
										yearbook: number(yearbookFigures.population),
										wards: number(totals.wards),
										population: number(totals.population),
										area: number(totals.areaKm2, 2),
									})}
						</dd>
						<dt>{text.reportCompetition}</dt>
						<dd>
							{text.reportCompetitionValue}
							{isDemoCenterPair(sites) ? ` ${text.verdictDemoCaveat}` : ""}
						</dd>
						<dt className="hue-compare-noprint">{text.reportFinance}</dt>
						<dd>
							{ranking.complete < 2
								? text.leaderNeedTwo
								: ranking.leaders.length > 1
									? `${text.leaderTie}: ${ranking.leaders
											.map((index) => letters[index])
											.join(", ")}`
									: `${text.leader}: ${letters[ranking.leaders[0]]}`}{" "}
							· {SURPLUS_BASIS_NOTE[locale]} · {text.reportFinanceAssumption}
						</dd>
						<dt className="hue-compare-noprint">
							{text.reportCashFlowHorizon}
						</dt>
						<dd>
							{fill(text.cashFlowHorizonOption, {
								months: String(cashFlowHorizon),
							})}{" "}
							· {text.cashFlowUnmodeledNote}
						</dd>
					</dl>

					<h3 className="hue-compare-noprint">{text.reportInputs}</h3>
					{readouts.some(Boolean) ? (
						<div className="study-table">
							<table>
								<thead>
									<tr>
										<th scope="col">{text.tableColumn}</th>
										{sites.map((site, index) => (
											<th scope="col" key={`${site.lon}-${site.lat}-report`}>
												{letters[index] ?? "?"}
											</th>
										))}
									</tr>
								</thead>
								<tbody>
									{financeFields.map((field) => (
										<tr key={`report-${field}`}>
											<th scope="row">{text.fieldLabels[field]}</th>
											{readouts.map((readout, index) => (
												<td key={`report-${field}-${letters[index]}`}>
													{readout
														? reportValue(
																field,
																readout.input[field],
																text,
																number,
															)
														: "—"}
												</td>
											))}
										</tr>
									))}
									<tr>
										<th scope="row">{text.depositLabel}</th>
										{cashFlowSeries.map((entry) => (
											<td key={`report-deposit-${entry.letter}`}>
												{entry.schedule.deposit > 0
													? money(entry.schedule.deposit)
													: "—"}
											</td>
										))}
									</tr>
								</tbody>
							</table>
						</div>
					) : (
						<p className="hue-hint">{text.reversalGap}</p>
					)}

					<h3>{text.reportSensitivity}</h3>
					<p className="hue-hint">{text.reportSensitivityHint}</p>
					<p className="hue-hint">
						{analysis.matrix.interpretationNote[locale]}
					</p>
					{(() => {
						const cov250 = SITE_REFERENCE_COVERAGE[`${scope.industry}|0.25`];
						const cov500 = SITE_REFERENCE_COVERAGE[`${scope.industry}|0.5`];
						if (!cov250 || !cov500) return null;
						const wardsByCode = new Map(
							(data.wards?.features ?? []).map((feature) => {
								const props = (feature.properties ?? {}) as Record<
									string,
									unknown
								>;
								const code = String(props.code ?? props.id ?? "");
								const name = String(props.name ?? code);
								return [code, name];
							}),
						);
						const samples250 = precomputedSamples(data, scope.industry, 0.25);
						const samples500 = precomputedSamples(data, scope.industry, 0.5);
						const set250 = samples250
							? new Set(samples250.map((s) => s.ward))
							: null;
						const set500 = samples500
							? new Set(samples500.map((s) => s.ward))
							: null;
						const noPoiNames = set500
							? Array.from(wardsByCode.entries())
									.filter(([code]) => !set500.has(code))
									.map(([code, name]) => `${name} (${code})`)
							: [];
						const noRoadNames =
							set250 && set500
								? Array.from(wardsByCode.entries())
										.filter(([code]) => set500.has(code) && !set250.has(code))
										.map(([code, name]) => `${name} (${code})`)
								: [];
						const noPoiCount = cov500.excludedReasons.no_poi_in_ward ?? 0;
						const noRoadCount = cov250.excludedReasons.no_road_in_circle ?? 0;
						const template =
							noPoiNames.length > 0 && noRoadNames.length > 0
								? text.matrixCoverageNote
								: text.matrixCoverageFallback;
						return (
							<p className="hue-hint">
								{fill(template, {
									total: number(cov500.totalWards),
									r500: number(cov500.validSamples),
									r250: number(cov250.validSamples),
									noPoiCount: number(noPoiCount),
									noRoadCount: number(noRoadCount),
									noPoiNames: noPoiNames.join(", "),
									noRoadNames: noRoadNames.join(", "),
								})}
							</p>
						);
					})()}
					{sensitivityRows.length > 0 ? (
						<div className="study-table">
							<table>
								<thead>
									<tr>
										<th scope="col">{text.tableColumn}</th>
										{sensitivityWeights.map((preset) => (
											<th scope="col" key={sensitivityLabel(preset)}>
												{sensitivityLabel(preset)}
											</th>
										))}
										<th scope="col">{text.reportWins}</th>
										<th scope="col">{text.reportRange}</th>
										<th scope="col">{text.reportStable}</th>
										<th scope="col">{text.reportTies}</th>
										<th scope="col">{text.reportMissing}</th>
									</tr>
								</thead>
								<tbody>
									{sensitivityRows.map((row) => (
										<tr key={`sensitivity-${row.index}`}>
											<th scope="row">{letters[row.index] ?? "?"}</th>
											{row.scores.map((score, at) => (
												<td
													key={`sensitivity-${row.index}-${sensitivityLabel(
														sensitivityWeights[at],
													)}`}
												>
													{score === null || row.ranks[at] === null
														? "—"
														: fill(text.reportCell, {
																score: number(score, 1),
																rank: number(row.ranks[at]),
															})}
												</td>
											))}
											<td>{number(row.wins)}</td>
											<td>
												{row.range === null
													? "—"
													: row.best === row.worst
														? number(row.best)
														: fill(text.reportRankRange, {
																best: number(row.best),
																worst: number(row.worst),
															})}
											</td>
											<td>{row.stable ? text.reportYes : text.reportNo}</td>
											<td>{number(row.ties)}</td>
											<td>{number(row.missing)}</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					) : (
						<p className="hue-hint">{text.reportNoCompare}</p>
					)}

					<h3>{text.scoreNote}</h3>
					<p className="hue-hint">{text.scoreNoteValue}</p>

					<h3>{text.reportFormulas}</h3>
					<ul className="study-compare-limits">
						{text.formulas.map((formula) => (
							<li key={formula}>{formula}</li>
						))}
					</ul>

					<h3>{text.reportField}</h3>
					<ul className="study-compare-limits">
						{text.fieldChecks.map((check) => (
							<li key={check}>{check}</li>
						))}
					</ul>

					<h3>{text.reportSources}</h3>
					<ul className="study-compare-limits">
						{reportSources.map((source) => (
							<li key={source.url}>
								<a href={source.url} target="_blank" rel="noopener noreferrer">
									{source.label}
								</a>
								{" — "}
								{source.license}
							</li>
						))}
					</ul>
					<p className="hue-hint">{text.reportNoBasemap}</p>
				</section>
			</div>
			<CaseStudyEvidenceSection variant="compare" locale={locale} />
		</>
	);
}

/* ------------------------------------------------------------------ helpers */

type Copy = (typeof copy)[keyof typeof copy];

function gapReason(reason: string, text: Copy): string | null {
	if (reason === "missing") return text.gapMissing;
	if (reason === "outside") return text.gapOutside;
	if (reason === "sparse") return text.gapSparse;
	if (reason === "radius") return text.gapRadius;
	if (reason === "weights") return text.gapWeights;
	return null;
}

function formatScenarioCell(
	cell: ScenarioEvaluationCell,
	text: Copy,
	number: (value: number | null, digits?: number) => string,
	fill: (template: string, values: Record<string, string>) => string,
): string {
	if (cell.status === "blank") return text.scenarioBlank;
	if (cell.status === "invalid") return text.scenarioInvalid;
	if (cell.status !== "ready" || cell.breaksEven === null) return "—";
	if (cell.breaksEven) return text.scenarioPass;
	return fill(text.scenarioFail, { orders: number(cell.shortfallPerDay) });
}

function reversalRent(
	value: number | null,
	text: Copy,
	format: (value: number | null, digits?: number) => string,
): string {
	if (value === null || value < -100) return text.reversalRentNone;
	return text.reversalRent.replace("{value}", `${format(value, 1)}%`);
}

function reversalOrders(
	value: number | null,
	text: Copy,
	format: (value: number | null, digits?: number) => string,
): string {
	if (value === null) return text.reversalOrdersNone;
	if (!Number.isFinite(value) || value < 0) return text.reversalOrdersNone;
	return text.reversalOrders.replace("{value}", format(value, 1));
}

function reportValue(
	field: FinanceField,
	value: number,
	text: Copy,
	format: (value: number | null, digits?: number) => string,
): string {
	if (field === "days") return `${format(value)} ${text.openDays}`;
	if (field === "orders") return format(value, 1);
	return `${format(value)} ${text.money}`;
}
