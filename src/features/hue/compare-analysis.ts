/**
 * Unified pure analysis model for `/hue/compare` (P0.1, P0.2, P0.3, P0.4, P1.1).
 *
 * Pure module: no React, no DOM, no network calls, deterministic and offline-safe.
 * Produces a single analysis object that drives:
 * - Parallel comparison table & radar (exact selected industry, raw metrics,
 *   broad-group reference, and per-axis `"Vì sao có điểm này?"` explainability)
 * - P0.4 executive verdict (leader, margin, thin-sample caveat, verified
 *   rank-reversal config, missing-roads prompt, 0/1/2/3-site & tie states,
 *   separate finance-direction check)
 * - P1.1 4-radius × 5-weight sensitivity matrix (250/500/750/1,000 m × 5 presets)
 * - P1.1 multi-radius line series with both percentile scores (gap-safe nulls)
 *   and raw metrics across independent per-radius reference sets
 * - Print report metadata (versions, reference unit, warnings, limits)
 */

import {
	analyzeSurveyCenter,
	broadGroupOfIndustry,
	type CompetitorTerm,
	competitorTermLabel,
	type Industry,
	industryCompetitorTerm,
	industryLabel,
	type Locale,
	type SurveyCenterAnalysis,
} from "./competition";
import type { Data } from "./model";
import type { Coordinates } from "./points";
import {
	compareSiteRadii,
	defaultSiteWeights,
	type EnrichedSiteResult,
	type PillarKey,
	type Pillars,
	SITE_FORMULA_VERSION,
	SITE_REFERENCE_UNIT,
	type SitePin,
	scoreSitesDetailed,
	validateSiteWeights,
} from "./site-score";
import {
	type SensitivityRow,
	sensitivityLabel,
	sensitivityWeights,
	weightSensitivity,
} from "./site-sensitivity";

/* ------------------------------------------------------------------- types */

export type SiteLetter = "A" | "B" | "C";

const SITE_LETTERS: readonly SiteLetter[] = ["A", "B", "C"];

export type CompareSiteFinanceSummary = {
	usable: boolean;
	surplusMonth: number | null;
	rentHeadroom: number | null;
};

export type CompareSiteInput = {
	letter?: SiteLetter;
	name: string;
	lon: number;
	lat: number;
	/**
	 * Optional explicit stable POI ID when evaluating replacing an existing place.
	 * NEVER auto-populate for free pins.
	 */
	anchorId?: string;
	/** Optional finance readout for separate P0.4 direction comparison. */
	finance?: CompareSiteFinanceSummary | null;
};

export type CompareAnalysisInput = {
	data: Data;
	sites: readonly CompareSiteInput[];
	industry: Industry;
	radiusKm: number;
	weights?: Pillars;
	/** Optional recorded reason when anchor IDs are explicitly excluded. */
	excludeReason?: string;
	/** Radii for P1.1 matrix and multi-radius chart; defaults to [0.25, 0.5, 0.75, 1]. */
	matrixRadii?: readonly number[];
	/** Weight presets for P1.1 matrix; defaults to `sensitivityWeights`. */
	weightPresets?: readonly Pillars[];
	/** Epsilon for tie detection on unrounded scores (defaults to 1e-6). */
	tieEpsilon?: number;
};

export type CompareWarningCode =
	| "thin-sample"
	| "roads-unloaded"
	| "pois-unloaded"
	| "outside-territory"
	| "extends-beyond-territory"
	| "multi-ward"
	| "water-overlap"
	| "missing-axis"
	| "sparse-reference"
	| "anchor-excluded"
	| "invalid-weights"
	| "unsupported-radius";

export type CompareWarning = {
	code: CompareWarningCode;
	severity: "info" | "warning" | "blocker";
	message: Record<Locale, string>;
};

export type CompareSiteAnalysis = {
	index: number;
	letter: SiteLetter;
	name: string;
	coords: Coordinates;
	anchorId: string | null;
	scoreResult: EnrichedSiteResult;
	survey: SurveyCenterAnalysis;
	/** 1-based rank among scored sites at the active config; null if unscored. */
	rank: number | null;
	isLeader: boolean;
	isTiedLeader: boolean;
	warnings: CompareWarning[];
	cacheKey: string;
};

export type RankedSiteRef = {
	index: number;
	letter: SiteLetter;
	name: string;
	score: number;
	scoreRaw: number;
};

export type MatrixCellStatus = "lead" | "tie" | "missing" | "uncomparable";

export type MatrixCell = {
	radiusKm: number;
	weights: Pillars;
	weightsLabel: string;
	presetIndex: number;
	status: MatrixCellStatus;
	scores: (number | null)[];
	scoresRaw: (number | null)[];
	leader: RankedSiteRef | null;
	runnerUp: RankedSiteRef | null;
	tiedLeaders: RankedSiteRef[];
	/** Display-rounded gap (`leader - runnerUp`) when `status === "lead"`. */
	margin: number | null;
	/** Unrounded gap (`leader - runnerUp`) when `status === "lead"`. */
	marginRaw: number | null;
	scoredSiteCount: number;
	isActive: boolean;
	reason: string | null;
};

export type MatrixRow = {
	radiusKm: number;
	referenceSize: number;
	cells: MatrixCell[];
};

export type MatrixSiteWins = {
	index: number;
	letter: SiteLetter;
	name: string;
	/** Strictly non-tied rank-1 wins across valid matrix configs. */
	wins: number;
	/** Shared rank-1 ties across valid matrix configs. */
	ties: number;
};

export type CompareMatrix = {
	radii: readonly number[];
	weightPresets: readonly Pillars[];
	rows: MatrixRow[];
	cells: MatrixCell[];
	winsBySite: MatrixSiteWins[];
	ties: number;
	validConfigs: number;
	totalConfigs: number;
	/** Explicit caveat: never interpret config win count as probability of business success. */
	interpretationNote: Record<Locale, string>;
	activeRadiusSensitivity: SensitivityRow[];
};

export type RankReversalSuggestion = {
	currentLeader: SiteLetter;
	alternativeLeader: SiteLetter;
	radiusKm: number;
	weights: Pillars;
	weightsLabel: string;
	alternativeLeaderScore: number;
	currentLeaderScoreAtAlt: number;
	marginAtAlt: number;
	sameRadius: boolean;
};

export type FinanceDirectionCheck = {
	status: "missing" | "aligned" | "conflict" | "tie";
	locationLeader: SiteLetter | null;
	financeLeader: SiteLetter | null;
	metric: "rentHeadroom" | "surplusMonth";
	note: Record<Locale, string>;
};

export type CompareVerdictState =
	| "empty"
	| "single"
	| "roads-unloaded"
	| "invalid-weights"
	| "uncomparable"
	| "tie"
	| "lead";

export type CompareVerdict = {
	state: CompareVerdictState;
	comparedScope: string;
	missingCNote: boolean;
	nextSiteSlot: SiteLetter;
	willReplaceC: boolean;
	leader: RankedSiteRef | null;
	runnerUp: RankedSiteRef | null;
	tiedLeaders: RankedSiteRef[];
	margin: number | null;
	marginRaw: number | null;
	thinSampleSites: Array<{
		letter: SiteLetter;
		name: string;
		matchedPoiCount: number;
	}>;
	hasThinSampleCaveat: boolean;
	needsRoadsLoad: boolean;
	missingAxesBySite: Array<{
		letter: SiteLetter;
		axes: PillarKey[];
		remediation: Record<Locale, string> | null;
	}>;
	/**
	 * Alternative valid config that strictly flips the current leader.
	 * Populated ONLY when both current and alternative configs are valid and scored.
	 */
	rankReversal: RankReversalSuggestion | null;
	financeConflict: FinanceDirectionCheck;
	headline: Record<Locale, string>;
	bullets: Record<Locale, string[]>;
};

export type MultiRadiusPoint = {
	radiusKm: number;
	radiusMeters: number;
	/** Gap-safe composite score (null when unscored; charts must leave a gap, never plot 0). */
	score: number | null;
	scoreRaw: number | null;
	percentiles: Pillars | null;
	percentilesRaw: Pillars | null;
	matchedPoiCount: number | null;
	countedCompetitorCount: number | null;
	broadGroupCount: number | null;
	totalPoiCount: number | null;
	demandProxy: number | null;
	companiesCount: number | null;
	majorRoadDistanceMeters: number | null;
	majorRoadName: string | null;
	mainRoadCount: number | null;
	localRoadCount: number | null;
	referenceSize: number;
	thinSample: boolean;
	reason: EnrichedSiteResult["reason"];
};

export type MultiRadiusSiteSeries = {
	index: number;
	letter: SiteLetter;
	name: string;
	points: MultiRadiusPoint[];
};

export type MultiRadiusSeries = {
	radii: readonly number[];
	referenceSizes: Record<number, number>;
	sites: MultiRadiusSiteSeries[];
	referenceNote: Record<Locale, string>;
};

export type CompareAnalysis = {
	industry: Industry;
	industryLabel: Record<Locale, string>;
	competitorTerm: CompetitorTerm;
	competitorTermLabel: Record<Locale, string>;
	broadGroupId: string;
	broadGroupLabel: Record<Locale, string>;
	radiusKm: number;
	weights: Pillars;
	weightsLabel: string;
	weightsValid: boolean;
	weightsError: string | null;
	roadsLoaded: boolean;
	poisLoaded: boolean;
	dataVersion: string;
	formulaVersion: string;
	referenceUnit: string;
	referenceSize: number;
	cacheKeys: string[];
	sites: CompareSiteAnalysis[];
	verdict: CompareVerdict;
	matrix: CompareMatrix;
	multiRadiusSeries: MultiRadiusSeries;
};

/* ---------------------------------------------------------------- helpers */

const DEFAULT_TIE_EPSILON = 1e-6;

function round2(value: number): number {
	return Math.round(value * 100) / 100;
}

function formatViDecimal(value: number): string {
	return round2(value).toFixed(1).replace(".", ",");
}

function formatEnDecimal(value: number): string {
	return round2(value).toFixed(1);
}

function formatRadiusLabel(radiusKm: number, locale: Locale): string {
	const meters = Math.round(radiusKm * 1000);
	if (meters < 1000) return `${meters} m`;
	const km =
		radiusKm === Math.floor(radiusKm) ? String(radiusKm) : String(radiusKm);
	return locale === "vi" ? `${km.replace(".", ",")} km` : `${km} km`;
}

function sameWeights(a: Pillars, b: Pillars): boolean {
	return (
		Math.abs(a.demand - b.demand) < 1e-9 &&
		Math.abs(a.competition - b.competition) < 1e-9 &&
		Math.abs(a.access - b.access) < 1e-9
	);
}

function classifyCell(
	siteMeta: readonly { index: number; letter: SiteLetter; name: string }[],
	scoresRaw: readonly (number | null)[],
	radiusKm: number,
	weights: Pillars,
	presetIndex: number,
	isActive: boolean,
	tieEpsilon: number,
	fallbackReason: string | null,
): MatrixCell {
	const scores = scoresRaw.map((value) =>
		typeof value === "number" && Number.isFinite(value) ? round2(value) : null,
	);
	const scored: RankedSiteRef[] = [];
	for (let index = 0; index < siteMeta.length; index += 1) {
		const raw = scoresRaw[index];
		if (typeof raw === "number" && Number.isFinite(raw)) {
			scored.push({
				index: siteMeta[index].index,
				letter: siteMeta[index].letter,
				name: siteMeta[index].name,
				score: round2(raw),
				scoreRaw: raw,
			});
		}
	}

	const weightsLabel = sensitivityLabel(weights);

	if (scored.length === 0) {
		return {
			radiusKm,
			weights,
			weightsLabel,
			presetIndex,
			status: "missing",
			scores,
			scoresRaw: [...scoresRaw],
			leader: null,
			runnerUp: null,
			tiedLeaders: [],
			margin: null,
			marginRaw: null,
			scoredSiteCount: 0,
			isActive,
			reason: fallbackReason ?? "no_scored_sites",
		};
	}

	if (siteMeta.length < 2 || scored.length < 2) {
		return {
			radiusKm,
			weights,
			weightsLabel,
			presetIndex,
			status: "uncomparable",
			scores,
			scoresRaw: [...scoresRaw],
			leader: null,
			runnerUp: null,
			tiedLeaders: [],
			margin: null,
			marginRaw: null,
			scoredSiteCount: scored.length,
			isActive,
			reason:
				siteMeta.length < 2
					? "need_two_sites"
					: (fallbackReason ?? "only_one_site_scored"),
		};
	}

	const sorted = [...scored].sort(
		(a, b) => b.scoreRaw - a.scoreRaw || a.index - b.index,
	);
	const top = sorted[0];
	const tiedLeaders = sorted.filter(
		(entry) => Math.abs(top.scoreRaw - entry.scoreRaw) <= tieEpsilon,
	);

	if (tiedLeaders.length > 1) {
		return {
			radiusKm,
			weights,
			weightsLabel,
			presetIndex,
			status: "tie",
			scores,
			scoresRaw: [...scoresRaw],
			leader: null,
			runnerUp: null,
			tiedLeaders,
			margin: 0,
			marginRaw: 0,
			scoredSiteCount: scored.length,
			isActive,
			reason: null,
		};
	}

	const runnerUp = sorted[1];
	const marginRaw = top.scoreRaw - runnerUp.scoreRaw;
	return {
		radiusKm,
		weights,
		weightsLabel,
		presetIndex,
		status: "lead",
		scores,
		scoresRaw: [...scoresRaw],
		leader: top,
		runnerUp,
		tiedLeaders: [],
		margin: round2(marginRaw),
		marginRaw,
		scoredSiteCount: scored.length,
		isActive,
		reason: null,
	};
}

/**
 * Pure helper to build a P1.1 matrix from pre-supplied scores (useful both
 * inside `buildCompareAnalysis` and for fixed-fixture UI tests such as Section 2).
 */
export function buildCompareMatrixFromScores(params: {
	sites: readonly { letter: SiteLetter; name: string }[];
	radii?: readonly number[];
	weightPresets?: readonly Pillars[];
	activeRadiusKm: number;
	activeWeights: Pillars;
	tieEpsilon?: number;
	scoreAt: (
		radiusKm: number,
		weights: Pillars,
	) => {
		scoresRaw: readonly (number | null)[];
		referenceSize?: number;
		reason?: string | null;
	};
}): CompareMatrix {
	const radii = params.radii ?? compareSiteRadii;
	const weightPresets = params.weightPresets ?? sensitivityWeights;
	const tieEpsilon = params.tieEpsilon ?? DEFAULT_TIE_EPSILON;
	const siteMeta = params.sites.map((site, index) => ({
		index,
		letter: site.letter,
		name: site.name,
	}));

	const winsBySite: MatrixSiteWins[] = siteMeta.map((site) => ({
		index: site.index,
		letter: site.letter,
		name: site.name,
		wins: 0,
		ties: 0,
	}));

	const rows: MatrixRow[] = [];
	const allCells: MatrixCell[] = [];
	let totalTies = 0;
	let validConfigs = 0;

	for (const radiusKm of radii) {
		const rowCells: MatrixCell[] = [];
		let rowRefSize = 0;

		weightPresets.forEach((weights, presetIndex) => {
			const entry = params.scoreAt(radiusKm, weights);
			if (entry.referenceSize && entry.referenceSize > rowRefSize) {
				rowRefSize = entry.referenceSize;
			}
			const isActive =
				Math.abs(radiusKm - params.activeRadiusKm) < 1e-9 &&
				sameWeights(weights, params.activeWeights);
			const cell = classifyCell(
				siteMeta,
				entry.scoresRaw,
				radiusKm,
				weights,
				presetIndex,
				isActive,
				tieEpsilon,
				entry.reason ?? null,
			);
			rowCells.push(cell);
			allCells.push(cell);

			if (cell.status === "lead" && cell.leader) {
				validConfigs += 1;
				winsBySite[cell.leader.index].wins += 1;
			} else if (cell.status === "tie") {
				validConfigs += 1;
				totalTies += 1;
				for (const tied of cell.tiedLeaders) {
					winsBySite[tied.index].ties += 1;
				}
			}
		});

		rows.push({
			radiusKm,
			referenceSize: rowRefSize,
			cells: rowCells,
		});
	}

	const activeRow =
		rows.find((row) => Math.abs(row.radiusKm - params.activeRadiusKm) < 1e-9) ??
		rows[0];
	const activeRadiusSensitivity = activeRow
		? weightSensitivity(
				activeRow.cells.map((cell) => ({
					weights: cell.weights,
					scores: cell.scores,
				})),
			)
		: [];

	return {
		radii,
		weightPresets,
		rows,
		cells: allCells,
		winsBySite,
		ties: totalTies,
		validConfigs,
		totalConfigs: allCells.length,
		interpretationNote: {
			vi: "Số cấu hình dẫn đầu phản ánh mức ổn định thứ hạng theo bán kính và trọng số, KHÔNG phải xác suất kinh doanh thành công.",
			en: "Leading-config counts measure ranking stability across radii and weights, NOT probability of business success.",
		},
		activeRadiusSensitivity,
	};
}

/**
 * Finds the best verified rank-reversal configuration from a computed matrix.
 * ONLY returns a suggestion when the current config is a valid `"lead"` AND
 * the alternative matrix cell is also a valid `"lead"` with a strictly different
 * leader. Prefers same-radius weight shifts first, then closest radius.
 */
export function findVerifiedRankReversal(
	matrix: CompareMatrix,
	currentLeader: SiteLetter | null,
	activeRadiusKm: number,
): RankReversalSuggestion | null {
	if (!currentLeader) return null;

	const candidates = matrix.cells.filter(
		(cell): cell is MatrixCell & { leader: RankedSiteRef } =>
			cell.status === "lead" &&
			cell.leader !== null &&
			cell.leader.letter !== currentLeader,
	);
	if (!candidates.length) return null;

	const currentLeaderIndex = matrix.winsBySite.find(
		(entry) => entry.letter === currentLeader,
	)?.index;

	const ranked = [...candidates].sort((a, b) => {
		const aSame = Math.abs(a.radiusKm - activeRadiusKm) < 1e-9 ? 0 : 1;
		const bSame = Math.abs(b.radiusKm - activeRadiusKm) < 1e-9 ? 0 : 1;
		if (aSame !== bSame) return aSame - bSame;
		const aDist = Math.abs(a.radiusKm - activeRadiusKm);
		const bDist = Math.abs(b.radiusKm - activeRadiusKm);
		if (Math.abs(aDist - bDist) > 1e-9) return aDist - bDist;
		return a.presetIndex - b.presetIndex;
	});

	const best = ranked[0];
	const currentLeaderScoreAtAlt =
		currentLeaderIndex !== undefined ? best.scores[currentLeaderIndex] : null;
	if (currentLeaderScoreAtAlt === null) return null;

	return {
		currentLeader,
		alternativeLeader: best.leader.letter,
		radiusKm: best.radiusKm,
		weights: best.weights,
		weightsLabel: best.weightsLabel,
		alternativeLeaderScore: best.leader.score,
		currentLeaderScoreAtAlt,
		marginAtAlt: round2(
			best.leader.scoreRaw - (best.scoresRaw[currentLeaderIndex ?? 0] ?? 0),
		),
		sameRadius: Math.abs(best.radiusKm - activeRadiusKm) < 1e-9,
	};
}

function buildFinanceCheck(
	sites: readonly CompareSiteInput[],
	letters: readonly SiteLetter[],
	locationLeader: SiteLetter | null,
): FinanceDirectionCheck {
	const usable = sites
		.map((site, index) => ({
			index,
			letter: letters[index],
			finance: site.finance,
		}))
		.filter(
			(
				entry,
			): entry is {
				index: number;
				letter: SiteLetter;
				finance: CompareSiteFinanceSummary;
			} =>
				Boolean(entry.finance?.usable) &&
				typeof entry.finance?.rentHeadroom === "number" &&
				Number.isFinite(entry.finance.rentHeadroom),
		);

	if (usable.length < 2) {
		return {
			status: "missing",
			locationLeader,
			financeLeader: null,
			metric: "rentHeadroom",
			note: {
				vi: "Chưa đủ dữ liệu tài chính để so sánh lợi nhuận hoặc khoản dư thuê.",
				en: "Not enough financial inputs to compare profitability or rent headroom.",
			},
		};
	}

	const sorted = [...usable].sort(
		(a, b) =>
			(b.finance.rentHeadroom ?? Number.NEGATIVE_INFINITY) -
				(a.finance.rentHeadroom ?? Number.NEGATIVE_INFINITY) ||
			a.index - b.index,
	);
	const top = sorted[0];
	const second = sorted[1];
	const topVal = top.finance.rentHeadroom ?? 0;
	const secondVal = second.finance.rentHeadroom ?? 0;

	if (Math.abs(topVal - secondVal) <= 1e-6) {
		return {
			status: "tie",
			locationLeader,
			financeLeader: null,
			metric: "rentHeadroom",
			note: {
				vi: `Tài chính đang đồng hạng giữa ${top.letter} và ${second.letter} theo khoản dư thuê; quyết định phụ thuộc vào điều kiện hợp đồng và khảo sát thực địa.`,
				en: `Financial rent headroom is tied between ${top.letter} and ${second.letter}; lease terms and field inspection decide.`,
			},
		};
	}

	if (!locationLeader || locationLeader === top.letter) {
		return {
			status: "aligned",
			locationLeader,
			financeLeader: top.letter,
			metric: "rentHeadroom",
			note: {
				vi: `Kết quả tài chính cũng nghiêng về ${top.letter} theo khoản dư thuê (tách biệt với chỉ số vị trí).`,
				en: `Financial rent headroom also favors ${top.letter} (evaluated separately from location score).`,
			},
		};
	}

	return {
		status: "conflict",
		locationLeader,
		financeLeader: top.letter,
		metric: "rentHeadroom",
		note: {
			vi: `Ngược chiều vị trí và tài chính: chỉ số vị trí ưu tiên ${locationLeader}, nhưng khoản dư thuê nghiêng về ${top.letter}. Cần kiểm chứng sản lượng đơn thực tế và đàm phán tiền thuê trước khi đặt cọc.`,
			en: `Location vs. finance conflict: location screening favors ${locationLeader}, while rent headroom favors ${top.letter}. Verify realistic daily orders and negotiate rent before placing a deposit.`,
		},
	};
}

function buildSiteWarnings(
	scoreResult: EnrichedSiteResult,
	survey: SurveyCenterAnalysis,
	industry: Industry,
): CompareWarning[] {
	const warnings: CompareWarning[] = [];

	if (!scoreResult.coverage.poisLoaded) {
		warnings.push({
			code: "pois-unloaded",
			severity: "blocker",
			message: {
				vi: "Chưa tải lớp POI nên chưa thể đếm điểm cùng ngành.",
				en: "POI layer is not loaded; same-industry counts are unavailable.",
			},
		});
	}

	if (!scoreResult.coverage.roadsLoaded) {
		warnings.push({
			code: "roads-unloaded",
			severity: "blocker",
			message: {
				vi: "Chưa tải lớp đường phố nên trục Tiếp cận và chỉ số tổng hợp đang để trống.",
				en: "Road layer is not loaded; Accessibility axis and composite score are unavailable.",
			},
		});
	}

	if (scoreResult.reason === "outside") {
		warnings.push({
			code: "outside-territory",
			severity: "blocker",
			message: {
				vi: "Điểm nằm ngoài ranh giới phường/xã hợp lệ của TP. Huế.",
				en: "Point falls outside published ward boundaries of Huế.",
			},
		});
	}

	if (scoreResult.reason === "weights") {
		warnings.push({
			code: "invalid-weights",
			severity: "blocker",
			message: {
				vi: "Trọng số không hợp lệ (phải hữu hạn, không âm và tổng đúng 100%).",
				en: "Invalid weights (must be finite, non-negative, and sum to 100%).",
			},
		});
	}

	if (scoreResult.reason === "radius") {
		warnings.push({
			code: "unsupported-radius",
			severity: "blocker",
			message: {
				vi: "Bán kính này chưa có bộ tham chiếu để xếp hạng.",
				en: "This radius has no reference dataset for ranking.",
			},
		});
	}

	if (scoreResult.missingAxes.length > 0 && scoreResult.coverage.roadsLoaded) {
		warnings.push({
			code: "missing-axis",
			severity: "blocker",
			message: {
				vi: `Thiếu dữ liệu cho trục: ${scoreResult.missingAxes.join(", ")}.`,
				en: `Missing required data for axes: ${scoreResult.missingAxes.join(", ")}.`,
			},
		});
	}

	if (scoreResult.reason === "sparse") {
		warnings.push({
			code: "sparse-reference",
			severity: "warning",
			message: {
				vi: "Dữ liệu trong vòng hoặc bộ tham chiếu phường quá mỏng để xếp hạng.",
				en: "Circle coverage or ward reference sample is too sparse for ranking.",
			},
		});
	}

	if (scoreResult.thinSample) {
		const termVi = competitorTermLabel(industry, "vi");
		const termEn = competitorTermLabel(industry, "en");
		warnings.push({
			code: "thin-sample",
			severity: "warning",
			message: {
				vi: `Mẫu mỏng: chỉ ghi nhận ${scoreResult.matchedPoiCount ?? 0} ${termVi} (< 10), cần kiểm chứng thêm tại hiện trường.`,
				en: `Thin sample: only ${scoreResult.matchedPoiCount ?? 0} ${termEn} recorded (< 10); verify on site.`,
			},
		});
	}

	if (scoreResult.excludedAnchorIds.length > 0) {
		warnings.push({
			code: "anchor-excluded",
			severity: "info",
			message: {
				vi: `Đã loại ${scoreResult.excludedAnchorIds.length} POI mốc khỏi số đối thủ tính điểm theo lựa chọn tường minh (${scoreResult.excludedAnchorIds.join(", ")}).`,
				en: `Excluded ${scoreResult.excludedAnchorIds.length} explicit anchor POI(s) from counted competitors (${scoreResult.excludedAnchorIds.join(", ")}).`,
			},
		});
	}

	if (scoreResult.multiWard) {
		warnings.push({
			code: "multi-ward",
			severity: "info",
			message: {
				vi: `Vòng khảo sát giao ${scoreResult.wardShares.length} phường; mật độ dân cư được tính theo tỷ lệ diện tích từng phần giao.`,
				en: `Survey circle intersects ${scoreResult.wardShares.length} wards; resident density proxy is area-weighted across intersecting wards.`,
			},
		});
	}

	if (survey.extendsBeyondTerritory || scoreResult.outsideShare > 0) {
		warnings.push({
			code: "extends-beyond-territory",
			severity: "warning",
			message: {
				vi: "Một phần vòng vượt ngoài ranh phường/thành phố; phần diện tích ngoài ranh không được cộng dân cư.",
				en: "Part of the circle extends outside published ward boundaries; outside area is clamped to zero resident proxy.",
			},
		});
	}

	warnings.push({
		code: "water-overlap",
		severity: "info",
		message: scoreResult.waterOverlapNote,
	});

	return warnings;
}

function buildVerdict(params: {
	sitesInput: readonly CompareSiteInput[];
	siteAnalyses: readonly CompareSiteAnalysis[];
	industry: Industry;
	radiusKm: number;
	weightsValid: boolean;
	roadsLoaded: boolean;
	matrix: CompareMatrix;
	tieEpsilon: number;
}): CompareVerdict {
	const {
		sitesInput,
		siteAnalyses,
		industry,
		radiusKm,
		weightsValid,
		roadsLoaded,
		matrix,
		tieEpsilon,
	} = params;

	const count = siteAnalyses.length;
	const letters = siteAnalyses.map((site) => site.letter);
	const comparedScope = letters.join("/");
	const missingCNote = count === 2;
	const nextSiteSlot: SiteLetter = count === 0 ? "A" : count === 1 ? "B" : "C";
	const willReplaceC = count >= 3;

	const thinSampleSites = siteAnalyses
		.filter((site) => site.scoreResult.thinSample)
		.map((site) => ({
			letter: site.letter,
			name: site.name,
			matchedPoiCount: site.scoreResult.matchedPoiCount ?? 0,
		}));
	const hasThinSampleCaveat = thinSampleSites.length > 0;
	const needsRoadsLoad = !roadsLoaded;

	const missingAxesBySite = siteAnalyses
		.filter((site) => site.scoreResult.missingAxes.length > 0)
		.map((site) => ({
			letter: site.letter,
			axes: site.scoreResult.missingAxes,
			remediation: site.scoreResult.remediation,
		}));

	const radiusVi = formatRadiusLabel(radiusKm, "vi");
	const radiusEn = formatRadiusLabel(radiusKm, "en");
	const industryVi = industryLabel(industry, "vi").toLowerCase();
	const industryEn = industryLabel(industry, "en").toLowerCase();

	// 0 sites
	if (count === 0) {
		const financeConflict = buildFinanceCheck([], [], null);
		return {
			state: "empty",
			comparedScope: "",
			missingCNote: false,
			nextSiteSlot: "A",
			willReplaceC: false,
			leader: null,
			runnerUp: null,
			tiedLeaders: [],
			margin: null,
			marginRaw: null,
			thinSampleSites: [],
			hasThinSampleCaveat: false,
			needsRoadsLoad,
			missingAxesBySite: [],
			rankReversal: null,
			financeConflict,
			headline: {
				vi: "Chưa chọn điểm so sánh — hãy chọn điểm A, rồi B (có thể thêm C)",
				en: "No sites selected — choose site A, then B (optionally C)",
			},
			bullets: {
				vi: [
					"Nạp A/B mẫu hoặc bật chế độ chọn điểm trên bản đồ để thêm điểm A trước.",
					...(needsRoadsLoad
						? [
								"Tải lớp đường phố Huế để chấm trục Tiếp cận và xếp hạng ba trục.",
							]
						: []),
				],
				en: [
					"Load the sample A/B points or enable map picking to place site A first.",
					...(needsRoadsLoad
						? [
								"Load the Huế road layer to score Accessibility and compute three-axis rankings.",
							]
						: []),
				],
			},
		};
	}

	// 1 site
	if (count === 1) {
		const only = siteAnalyses[0];
		const financeConflict = buildFinanceCheck(sitesInput, letters, null);
		const onlyScore = only.scoreResult.score;
		return {
			state: "single",
			comparedScope,
			missingCNote: false,
			nextSiteSlot: "B",
			willReplaceC: false,
			leader: null,
			runnerUp: null,
			tiedLeaders: [],
			margin: null,
			marginRaw: null,
			thinSampleSites,
			hasThinSampleCaveat,
			needsRoadsLoad,
			missingAxesBySite,
			rankReversal: null,
			financeConflict,
			headline: {
				vi:
					onlyScore !== null
						? `Mới có điểm ${only.letter} (${formatViDecimal(onlyScore)} điểm ở ${radiusVi}) — thêm điểm B để so sánh`
						: `Mới có điểm ${only.letter} — thêm điểm B để bắt đầu so sánh`,
				en:
					onlyScore !== null
						? `Only site ${only.letter} selected (${formatEnDecimal(onlyScore)} pts at ${radiusEn}) — add site B to compare`
						: `Only site ${only.letter} selected — add site B to compare`,
			},
			bullets: {
				vi: [
					"Một điểm đủ dữ liệu chỉ hiển thị kết quả riêng, không tuyên bố thắng thua.",
					...(needsRoadsLoad
						? ["Cần tải lớp đường phố để chấm trục Tiếp cận."]
						: []),
					...(hasThinSampleCaveat
						? [
								`${only.letter} chỉ ghi nhận ${only.scoreResult.matchedPoiCount ?? 0} ${industryVi} (< 10) nên cần kiểm tra thêm tại chỗ.`,
							]
						: []),
				],
				en: [
					"A single scored site shows its own metrics only and is never declared a winner.",
					...(needsRoadsLoad
						? ["Load the road layer to compute the Accessibility axis."]
						: []),
					...(hasThinSampleCaveat
						? [
								`${only.letter} records only ${only.scoreResult.matchedPoiCount ?? 0} ${industryEn} (< 10); verify on site.`,
							]
						: []),
				],
			},
		};
	}

	// 2+ sites: invalid weights
	if (!weightsValid) {
		const financeConflict = buildFinanceCheck(sitesInput, letters, null);
		return {
			state: "invalid-weights",
			comparedScope,
			missingCNote,
			nextSiteSlot,
			willReplaceC,
			leader: null,
			runnerUp: null,
			tiedLeaders: [],
			margin: null,
			marginRaw: null,
			thinSampleSites,
			hasThinSampleCaveat,
			needsRoadsLoad,
			missingAxesBySite,
			rankReversal: null,
			financeConflict,
			headline: {
				vi: "Chưa xếp hạng được vì bộ trọng số không hợp lệ",
				en: "Cannot rank sites because the weights are invalid",
			},
			bullets: {
				vi: [
					"Ba trọng số phải hữu hạn, không âm và có tổng đúng 100% (hệ thống không tự chia lại trọng số).",
				],
				en: [
					"All three weights must be finite, non-negative, and sum to 100% (weights are never silently renormalized).",
				],
			},
		};
	}

	// 2+ sites: roads not loaded
	if (!roadsLoaded) {
		const financeConflict = buildFinanceCheck(sitesInput, letters, null);
		return {
			state: "roads-unloaded",
			comparedScope,
			missingCNote,
			nextSiteSlot,
			willReplaceC,
			leader: null,
			runnerUp: null,
			tiedLeaders: [],
			margin: null,
			marginRaw: null,
			thinSampleSites,
			hasThinSampleCaveat,
			needsRoadsLoad: true,
			missingAxesBySite,
			rankReversal: null,
			financeConflict,
			headline: {
				vi: `Cần tải lớp đường để chấm điểm và xếp hạng ${comparedScope} ở ${radiusVi}`,
				en: `Load the road layer to score and rank ${comparedScope} at ${radiusEn}`,
			},
			bullets: {
				vi: [
					"Trục Tiếp cận chưa được nạp nên không thay bằng 0 và chưa tính điểm tổng hợp. Số đếm POI cùng ngành vẫn giữ nguyên.",
					...(missingCNote
						? ["Phạm vi hiện tại là A/B (chưa có điểm C)."]
						: []),
				],
				en: [
					"The Accessibility layer is unloaded, so it is not substituted with 0 and composite scores are withheld. Same-industry POI counts remain available.",
					...(missingCNote
						? ["Current comparison scope is A/B (no site C added)."]
						: []),
				],
			},
		};
	}

	// Score comparison among scored sites
	const scored: RankedSiteRef[] = siteAnalyses
		.filter(
			(site) =>
				typeof site.scoreResult.scoreRaw === "number" &&
				Number.isFinite(site.scoreResult.scoreRaw),
		)
		.map((site) => ({
			index: site.index,
			letter: site.letter,
			name: site.name,
			score: site.scoreResult.score ?? 0,
			scoreRaw: site.scoreResult.scoreRaw ?? 0,
		}))
		.sort((a, b) => b.scoreRaw - a.scoreRaw || a.index - b.index);

	if (scored.length < 2) {
		const financeConflict = buildFinanceCheck(sitesInput, letters, null);
		return {
			state: "uncomparable",
			comparedScope,
			missingCNote,
			nextSiteSlot,
			willReplaceC,
			leader: scored[0] ?? null,
			runnerUp: null,
			tiedLeaders: [],
			margin: null,
			marginRaw: null,
			thinSampleSites,
			hasThinSampleCaveat,
			needsRoadsLoad: false,
			missingAxesBySite,
			rankReversal: null,
			financeConflict,
			headline: {
				vi: `Chưa đủ hai điểm hợp lệ để xếp hạng ${comparedScope} ở ${radiusVi}`,
				en: `Fewer than two valid scored sites to rank ${comparedScope} at ${radiusEn}`,
			},
			bullets: {
				vi: [
					"Cần ít nhất hai điểm có đủ dữ liệu ở cả ba trục và nằm trong vùng phủ tham chiếu để so sánh thứ hạng.",
					...missingAxesBySite
						.map((item) => item.remediation?.vi)
						.filter((msg): msg is string => Boolean(msg)),
				],
				en: [
					"At least two sites with complete three-axis data inside covered wards are required to rank.",
					...missingAxesBySite
						.map((item) => item.remediation?.en)
						.filter((msg): msg is string => Boolean(msg)),
				],
			},
		};
	}

	const top = scored[0];
	const tiedLeaders = scored.filter(
		(entry) => Math.abs(top.scoreRaw - entry.scoreRaw) <= tieEpsilon,
	);

	if (tiedLeaders.length > 1) {
		const financeConflict = buildFinanceCheck(sitesInput, letters, null);
		const tiedLabel = tiedLeaders.map((entry) => entry.letter).join(" và ");
		const tiedLabelEn = tiedLeaders.map((entry) => entry.letter).join(" and ");
		return {
			state: "tie",
			comparedScope,
			missingCNote,
			nextSiteSlot,
			willReplaceC,
			leader: null,
			runnerUp: null,
			tiedLeaders,
			margin: 0,
			marginRaw: 0,
			thinSampleSites,
			hasThinSampleCaveat,
			needsRoadsLoad: false,
			missingAxesBySite,
			rankReversal: null,
			financeConflict,
			headline: {
				vi: `Đồng hạng giữa ${tiedLabel} ở bán kính ${radiusVi} (${formatViDecimal(top.score)} điểm)`,
				en: `Tie between ${tiedLabelEn} at ${radiusEn} (${formatEnDecimal(top.score)} pts)`,
			},
			bullets: {
				vi: [
					"Hai điểm đạt cùng mức sàng lọc ở cấu hình hiện tại; hãy đổi trọng số, bán kính hoặc đối chiếu tài chính và thực địa để quyết định.",
					...(missingCNote
						? ["Phạm vi hiện tại là A/B (chưa có điểm C)."]
						: []),
					financeConflict.note.vi,
				],
				en: [
					"Top sites share the exact same screening score under the current setup; test alternative weights, radii, or financial/field inputs.",
					...(missingCNote
						? ["Current comparison scope is A/B (no site C added)."]
						: []),
					financeConflict.note.en,
				],
			},
		};
	}

	// Clear leader
	const runnerUp = scored[1];
	const marginRaw = top.scoreRaw - runnerUp.scoreRaw;
	const margin = round2(marginRaw);
	const rankReversal = findVerifiedRankReversal(matrix, top.letter, radiusKm);
	const financeConflict = buildFinanceCheck(sitesInput, letters, top.letter);

	const bulletsVi: string[] = [
		`${top.letter} đạt ${formatViDecimal(top.score)} điểm, cao hơn ${runnerUp.letter} ${formatViDecimal(margin)} điểm (${comparedScope}).`,
	];
	const bulletsEn: string[] = [
		`${top.letter} scores ${formatEnDecimal(top.score)}, ahead of ${runnerUp.letter} by ${formatEnDecimal(margin)} points (${comparedScope}).`,
	];

	if (marginRaw < 1) {
		bulletsVi.push(
			`Chênh nhỏ dưới 1 điểm (${formatViDecimal(margin)} điểm) — nên khảo sát thực địa cả ${top.letter} và ${runnerUp.letter} trước khi chốt.`,
		);
		bulletsEn.push(
			`Small margin under 1 point (${formatEnDecimal(margin)} pts) — field-survey both ${top.letter} and ${runnerUp.letter} before deciding.`,
		);
	}

	if (hasThinSampleCaveat) {
		const thinVi = thinSampleSites
			.map((site) => `${site.letter} (${site.matchedPoiCount} ${industryVi})`)
			.join(", ");
		const thinEn = thinSampleSites
			.map((site) => `${site.letter} (${site.matchedPoiCount} ${industryEn})`)
			.join(", ");
		bulletsVi.push(
			`Cảnh báo mẫu mỏng (< 10 điểm cùng ngành): ${thinVi} — cần kiểm tra thêm đối thủ tại chỗ.`,
		);
		bulletsEn.push(
			`Thin-sample caveat (< 10 same-industry POIs): ${thinEn} — verify competitors on site.`,
		);
	}

	if (rankReversal) {
		const altRadiusVi = formatRadiusLabel(rankReversal.radiusKm, "vi");
		const altRadiusEn = formatRadiusLabel(rankReversal.radiusKm, "en");
		bulletsVi.push(
			`Đảo thứ hạng đã kiểm chứng: ở ${altRadiusVi} với trọng số ${rankReversal.weightsLabel}, ${rankReversal.alternativeLeader} dẫn (${formatViDecimal(rankReversal.alternativeLeaderScore)} so với ${formatViDecimal(rankReversal.currentLeaderScoreAtAlt)}).`,
		);
		bulletsEn.push(
			`Verified rank reversal: at ${altRadiusEn} with weights ${rankReversal.weightsLabel}, ${rankReversal.alternativeLeader} leads (${formatEnDecimal(rankReversal.alternativeLeaderScore)} vs ${formatEnDecimal(rankReversal.currentLeaderScoreAtAlt)}).`,
		);
	}

	if (missingCNote) {
		bulletsVi.push("Phạm vi đang so sánh: A/B (chưa có điểm C).");
		bulletsEn.push("Comparison scope: A/B (no site C selected).");
	}

	bulletsVi.push(financeConflict.note.vi);
	bulletsEn.push(financeConflict.note.en);

	return {
		state: "lead",
		comparedScope,
		missingCNote,
		nextSiteSlot,
		willReplaceC,
		leader: top,
		runnerUp,
		tiedLeaders: [],
		margin,
		marginRaw,
		thinSampleSites,
		hasThinSampleCaveat,
		needsRoadsLoad: false,
		missingAxesBySite,
		rankReversal,
		financeConflict,
		headline: {
			vi: `Ưu tiên khảo sát ${top.letter} ở bán kính ${radiusVi}`,
			en: `Prioritize surveying ${top.letter} at ${radiusEn}`,
		},
		bullets: {
			vi: bulletsVi,
			en: bulletsEn,
		},
	};
}

/* -------------------------------------------------------------- main entry */

/**
 * Single pure entry point producing the unified comparison analysis for
 * Table, Radar, P0.4 Verdict, P1.1 4×5 Matrix, Multi-Radius Series, and Print
 * Report. All numbers derive from the exact same `scoreSites` engine and
 * reuse cached raw pillars across weight presets.
 */
type CachedSurveyAnalysis = ReturnType<typeof analyzeSurveyCenter>;
const surveyCache = new WeakMap<Data, Map<string, CachedSurveyAnalysis>>();

function cachedAnalyzeSurveyCenter(
	data: Data,
	industry: Industry,
	center: Coordinates,
	radiusKm: number,
	anchorIds: readonly string[] | undefined,
	excludeReason: string | undefined,
): CachedSurveyAnalysis {
	let byKey = surveyCache.get(data);
	if (!byKey) {
		byKey = new Map();
		surveyCache.set(data, byKey);
	}
	const key = [
		data.version ?? "",
		industry,
		center.lon.toFixed(6),
		center.lat.toFixed(6),
		radiusKm,
		data.roads ? data.roads.features.length : -1,
		anchorIds?.join(",") ?? "",
		excludeReason ?? "",
	].join("|");
	const cached = byKey.get(key);
	if (cached) return cached;
	const computed = analyzeSurveyCenter(
		data,
		industry,
		center,
		radiusKm,
		data,
		anchorIds ? { excludeAnchorIds: anchorIds, excludeReason } : undefined,
	);
	if (byKey.size > 128) byKey.clear();
	byKey.set(key, computed);
	return computed;
}

export function buildCompareAnalysis(
	input: CompareAnalysisInput,
): CompareAnalysis {
	const {
		data,
		industry,
		radiusKm,
		excludeReason,
		tieEpsilon = DEFAULT_TIE_EPSILON,
	} = input;
	const sitesInput = input.sites.slice(0, SITE_LETTERS.length);
	const weights = input.weights ?? defaultSiteWeights(industry);
	const weightsCheck = validateSiteWeights(weights);
	const matrixRadii = input.matrixRadii ?? compareSiteRadii;
	const weightPresets = input.weightPresets ?? sensitivityWeights;

	const broad = broadGroupOfIndustry(industry) ?? {
		id: industry,
		label: {
			vi: industryLabel(industry, "vi"),
			en: industryLabel(industry, "en"),
		},
	};
	const competitorTerm = industryCompetitorTerm(industry);

	const pins: SitePin[] = sitesInput.map((site) => ({
		lon: site.lon,
		lat: site.lat,
		name: site.name,
		anchorId: site.anchorId,
	}));
	const letters: SiteLetter[] = sitesInput.map(
		(site, index) => site.letter ?? SITE_LETTERS[index],
	);

	// Active config scores (exact selected industry, multi-ward circle intersection)
	const activeScores = scoreSitesDetailed(
		data,
		pins,
		industry,
		radiusKm,
		weights,
		{
			excludeReason,
		},
	);

	// Compute active ranking among scored sites
	const activeScored = activeScores
		.map((res, index) => ({ index, scoreRaw: res.scoreRaw }))
		.filter(
			(entry): entry is { index: number; scoreRaw: number } =>
				typeof entry.scoreRaw === "number" && Number.isFinite(entry.scoreRaw),
		)
		.sort((a, b) => b.scoreRaw - a.scoreRaw || a.index - b.index);

	const rankByIndex = new Map<number, number>();
	let prevScore: number | null = null;
	let prevRank = 0;
	activeScored.forEach((entry, position) => {
		const rank =
			prevScore !== null && Math.abs(entry.scoreRaw - prevScore) <= tieEpsilon
				? prevRank
				: position + 1;
		rankByIndex.set(entry.index, rank);
		prevScore = entry.scoreRaw;
		prevRank = rank;
	});
	const rank1Count = [...rankByIndex.values()].filter((r) => r === 1).length;

	const siteAnalyses: CompareSiteAnalysis[] = sitesInput.map((site, index) => {
		const scoreResult = activeScores[index];
		const anchorIds = site.anchorId ? [site.anchorId] : undefined;
		const survey = cachedAnalyzeSurveyCenter(
			data,
			industry,
			{ lon: site.lon, lat: site.lat },
			radiusKm,
			anchorIds,
			excludeReason,
		);
		const rank = rankByIndex.get(index) ?? null;
		const isLeader = rank === 1 && activeScored.length >= 2 && rank1Count === 1;
		const isTiedLeader =
			rank === 1 && activeScored.length >= 2 && rank1Count > 1;
		return {
			index,
			letter: letters[index],
			name: site.name,
			coords: { lon: site.lon, lat: site.lat },
			anchorId: site.anchorId?.trim() || null,
			scoreResult,
			survey,
			rank,
			isLeader,
			isTiedLeader,
			warnings: buildSiteWarnings(scoreResult, survey, industry),
			cacheKey: scoreResult.cacheKey,
		};
	});

	// P1.1 4-radius × 5-weight matrix (reuses cached raw pillars across weight presets!)
	const matrix = buildCompareMatrixFromScores({
		sites: sitesInput.map((site, index) => ({
			letter: letters[index],
			name: site.name,
		})),
		radii: matrixRadii,
		weightPresets,
		activeRadiusKm: radiusKm,
		activeWeights: weights,
		tieEpsilon,
		scoreAt: (rKm, presetWeights) => {
			const res = scoreSitesDetailed(data, pins, industry, rKm, presetWeights, {
				excludeReason,
			});
			const refSize = res.reduce(
				(max, item) => Math.max(max, item.referenceSize),
				0,
			);
			const firstReason =
				res.find((item) => item.reason !== null)?.reason ?? null;
			return {
				scoresRaw: res.map((item) => item.scoreRaw),
				referenceSize: refSize,
				reason: firstReason,
			};
		},
	});

	// P1.1 multi-radius series (250/500/750/1,000 m at active weights, gap-safe nulls)
	const referenceSizes: Record<number, number> = {};
	const perRadiusResults = matrixRadii.map((rKm) => {
		const res = scoreSitesDetailed(data, pins, industry, rKm, weights, {
			excludeReason,
		});
		referenceSizes[rKm] = res.reduce(
			(max, item) => Math.max(max, item.referenceSize),
			0,
		);
		return { rKm, res };
	});

	const multiRadiusSites: MultiRadiusSiteSeries[] = sitesInput.map(
		(site, siteIndex) => ({
			index: siteIndex,
			letter: letters[siteIndex],
			name: site.name,
			points: perRadiusResults.map(({ rKm, res }) => {
				const r = res[siteIndex];
				return {
					radiusKm: rKm,
					radiusMeters: Math.round(rKm * 1000),
					score: r.score,
					scoreRaw: r.scoreRaw,
					percentiles: r.percentiles,
					percentilesRaw: r.percentilesRaw,
					matchedPoiCount: r.matchedPoiCount,
					countedCompetitorCount: r.countedCompetitorCount,
					broadGroupCount: r.broadGroupCount,
					totalPoiCount: r.coverage.poisLoaded ? r.sampleSize : null,
					demandProxy: r.proxy,
					companiesCount: r.companies,
					majorRoadDistanceMeters: r.nearestMajorRoad
						? round2(r.nearestMajorRoad.meters)
						: null,
					majorRoadName: r.nearestMajorRoad?.name ?? null,
					mainRoadCount: r.main,
					localRoadCount: r.local,
					referenceSize: r.referenceSize,
					thinSample: r.thinSample,
					reason: r.reason,
				};
			}),
		}),
	);

	const multiRadiusSeries: MultiRadiusSeries = {
		radii: matrixRadii,
		referenceSizes,
		sites: multiRadiusSites,
		referenceNote: {
			vi: "Mỗi bán kính dùng bộ tham chiếu phường tính trực tiếp riêng (không nội suy); luôn đọc kèm số thô vì bách phân vị có thể thay đổi theo tập chuẩn từng bán kính.",
			en: "Each radius uses its own directly computed ward reference set (never interpolated); always read raw counts alongside percentiles because reference distributions change with radius.",
		},
	};

	const verdict = buildVerdict({
		sitesInput,
		siteAnalyses,
		industry,
		radiusKm,
		weightsValid: weightsCheck.valid,
		roadsLoaded: Boolean(data.roads),
		matrix,
		tieEpsilon,
	});

	const referenceSize = activeScores.reduce(
		(max, item) => Math.max(max, item.referenceSize),
		0,
	);

	return {
		industry,
		industryLabel: {
			vi: industryLabel(industry, "vi"),
			en: industryLabel(industry, "en"),
		},
		competitorTerm,
		competitorTermLabel: {
			vi: competitorTermLabel(industry, "vi"),
			en: competitorTermLabel(industry, "en"),
		},
		broadGroupId: broad.id,
		broadGroupLabel: broad.label,
		radiusKm,
		weights,
		weightsLabel: sensitivityLabel(weights),
		weightsValid: weightsCheck.valid,
		weightsError: weightsCheck.reason,
		roadsLoaded: Boolean(data.roads),
		poisLoaded: Boolean(data.pois),
		dataVersion: data.version ?? "live",
		formulaVersion: SITE_FORMULA_VERSION,
		referenceUnit: SITE_REFERENCE_UNIT,
		referenceSize,
		cacheKeys: siteAnalyses.map((site) => site.cacheKey),
		sites: siteAnalyses,
		verdict,
		matrix,
		multiRadiusSeries,
	};
}
