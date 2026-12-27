/**
 * Pure explainability model for F02 · Top 3 & selection rationale on `/hue/compare`.
 *
 * Pure module: no React, no DOM, no network calls, zero fabricated numbers.
 * Every reason, risk, spread, and badge is derived strictly from computed
 * `CompareAnalysis` / `TopRun` metrics and real layer counts.
 */

import type {
	CompareAnalysis,
	CompareSiteAnalysis,
	SiteLetter,
} from "./compare-analysis";
import {
	competitorTermLabel,
	type Industry,
	industryLabel,
	type Locale,
} from "./competition";
import type { Coordinates } from "./points";
import type { EvidenceGroupKey } from "./research-flow/evidence";
import type { TopRun, TopSite } from "./site-ranking";
import type { EnrichedSiteResult, PillarKey } from "./site-score";

export type TopThreeScopeKind = "compared-sites" | "citywide-top" | "ward-top";

export type TopThreeEvidenceRef = {
	siteId: string;
	group: EvidenceGroupKey;
	code: string;
};

export type TopThreeCandidateMetrics = {
	demandPct: number | null;
	competitionPct: number | null;
	accessPct: number | null;
	proxy: number | null;
	companies: number | null;
	matchedPoiCount: number | null;
	sampleSize: number;
	mainRoads: number | null;
	localRoads: number | null;
	nearestMajorRoadName: string | null;
	nearestMajorRoadMeters: number | null;
};

export type TopThreeCandidateItem = {
	rank: number;
	id: string;
	letter?: SiteLetter;
	siteIndex?: number;
	name: string;
	wardName: string;
	coords: Coordinates;
	score: number;
	scoreRaw: number;
	thinSample: boolean;
	reasons: [string, string];
	mainRisk: string;
	evidenceRef: TopThreeEvidenceRef | null;
	metrics: TopThreeCandidateMetrics;
};

export type TopThreeExplainabilityModel = {
	scope: TopThreeScopeKind;
	scopeLabel: string;
	locale: Locale;
	industry: Industry;
	radiusKm: number;
	narrowMargin: boolean;
	spreadRaw: number | null;
	spread: number | null;
	narrowMarginNote: string | null;
	items: TopThreeCandidateItem[];
	thinSampleItems: TopThreeCandidateItem[];
	lowEvidenceItems: TopThreeCandidateItem[];
};

export type BuildTopThreeInput = {
	analysis: CompareAnalysis;
	topRun?: TopRun | null;
	locale: Locale;
};

/* ---------------------------------------------------------------- formatting */

function round2(value: number): number {
	return Math.round(value * 100) / 100;
}

function fmtNum(value: number, locale: Locale, digits = 0): string {
	return new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US", {
		minimumFractionDigits: digits,
		maximumFractionDigits: digits,
	}).format(value);
}

function fmtRadius(radiusKm: number, locale: Locale): string {
	const meters = Math.round(radiusKm * 1000);
	if (meters < 1000) return `${fmtNum(meters, locale, 0)} m`;
	const digits = Number.isInteger(radiusKm) ? 0 : 1;
	return `${fmtNum(radiusKm, locale, digits)} km`;
}

function siteIdFromCoords(coords: Coordinates): string {
	return `${coords.lon.toFixed(6)},${coords.lat.toFixed(6)}`;
}

function extractMetrics(result: EnrichedSiteResult): TopThreeCandidateMetrics {
	const pct = result.percentilesRaw ?? result.percentiles ?? null;
	const major = result.nearestMajorRoad ?? null;
	return {
		demandPct: pct && Number.isFinite(pct.demand) ? round2(pct.demand) : null,
		competitionPct:
			pct && Number.isFinite(pct.competition) ? round2(pct.competition) : null,
		accessPct: pct && Number.isFinite(pct.access) ? round2(pct.access) : null,
		proxy:
			typeof result.proxyRaw === "number" && Number.isFinite(result.proxyRaw)
				? Math.round(result.proxyRaw)
				: typeof result.proxy === "number" && Number.isFinite(result.proxy)
					? Math.round(result.proxy)
					: null,
		companies:
			typeof result.companies === "number" && Number.isFinite(result.companies)
				? result.companies
				: null,
		matchedPoiCount:
			typeof result.matchedPoiCount === "number" &&
			Number.isFinite(result.matchedPoiCount)
				? result.matchedPoiCount
				: null,
		sampleSize:
			typeof result.sampleSize === "number" &&
			Number.isFinite(result.sampleSize)
				? result.sampleSize
				: 0,
		mainRoads:
			typeof result.main === "number" && Number.isFinite(result.main)
				? result.main
				: null,
		localRoads:
			typeof result.local === "number" && Number.isFinite(result.local)
				? result.local
				: null,
		nearestMajorRoadName:
			major?.name && major.name.trim().length > 0 ? major.name.trim() : null,
		nearestMajorRoadMeters:
			major && Number.isFinite(major.meters) ? Math.round(major.meters) : null,
	};
}

function buildReasons(params: {
	metrics: TopThreeCandidateMetrics;
	thinSample: boolean;
	locale: Locale;
	industry: Industry;
	radiusKm: number;
	wardName: string;
}): [string, string] {
	const { metrics, thinSample, locale, industry, radiusKm, wardName } = params;
	const vi = locale === "vi";
	const radiusLabel = fmtRadius(radiusKm, locale);
	const term = competitorTermLabel(industry, locale);

	const formatDemand = (): string | null => {
		if (metrics.demandPct === null) return null;
		const details: string[] = [];
		if (metrics.companies !== null) {
			details.push(
				vi
					? `${fmtNum(metrics.companies, locale)} cơ sở kinh doanh`
					: `${fmtNum(metrics.companies, locale)} businesses`,
			);
		}
		if (metrics.proxy !== null) {
			details.push(
				vi
					? `~${fmtNum(metrics.proxy, locale)} dân ước tính`
					: `~${fmtNum(metrics.proxy, locale)} est. residents`,
			);
		}
		const detailSuffix = details.length > 0 ? ` · ${details.join(", ")}` : "";
		return vi
			? `Nhu cầu nổi bật ở vòng ${radiusLabel}: mức ${fmtNum(metrics.demandPct, locale, 1)}/100${detailSuffix}`
			: `Demand at ${radiusLabel}: ${fmtNum(metrics.demandPct, locale, 1)}/100${detailSuffix}`;
	};

	const formatAccess = (): string | null => {
		if (metrics.accessPct === null) return null;
		const roadParts: string[] = [];
		if (metrics.mainRoads !== null) {
			roadParts.push(
				vi
					? `${fmtNum(metrics.mainRoads, locale)} đường chính`
					: `${fmtNum(metrics.mainRoads, locale)} main roads`,
			);
		}
		if (metrics.localRoads !== null) {
			roadParts.push(
				vi
					? `${fmtNum(metrics.localRoads, locale)} đường nhánh`
					: `${fmtNum(metrics.localRoads, locale)} local roads`,
			);
		}
		if (
			metrics.nearestMajorRoadName &&
			metrics.nearestMajorRoadMeters !== null
		) {
			roadParts.push(
				vi
					? `cách ${metrics.nearestMajorRoadName} ${fmtNum(metrics.nearestMajorRoadMeters, locale)} m`
					: `${fmtNum(metrics.nearestMajorRoadMeters, locale)} m to ${metrics.nearestMajorRoadName}`,
			);
		}
		const suffix = roadParts.length > 0 ? ` · ${roadParts.join(", ")}` : "";
		return vi
			? `Tiếp cận đường ở vòng ${radiusLabel}: mức ${fmtNum(metrics.accessPct, locale, 1)}/100${suffix}`
			: `Road access at ${radiusLabel}: ${fmtNum(metrics.accessPct, locale, 1)}/100${suffix}`;
	};

	const formatCompetitionPositive = (): string | null => {
		// NEVER praise low competition when the sample is thin.
		if (thinSample || metrics.competitionPct === null) return null;
		const countText =
			metrics.matchedPoiCount !== null
				? `${fmtNum(metrics.matchedPoiCount, locale)} ${term}`
				: vi
					? "dữ liệu đã ghi nhận"
					: "recorded sample";
		if (metrics.competitionPct >= 50) {
			return vi
				? `Áp lực cạnh tranh ghi nhận thấp: mức ${fmtNum(metrics.competitionPct, locale, 1)}/100 (${countText} trong ${radiusLabel})`
				: `Lower recorded competition: ${fmtNum(metrics.competitionPct, locale, 1)}/100 (${countText} within ${radiusLabel})`;
		}
		return vi
			? `Vị trí nằm trong cụm ${term} rõ nét: ${countText} trong ${radiusLabel} (cạnh tranh mức ${fmtNum(metrics.competitionPct, locale, 1)}/100)`
			: `Established ${term} cluster: ${countText} within ${radiusLabel} (competition ${fmtNum(metrics.competitionPct, locale, 1)}/100)`;
	};

	const candidates: Array<{ key: PillarKey; pct: number; text: string }> = [];
	const demandText = formatDemand();
	if (demandText !== null && metrics.demandPct !== null) {
		candidates.push({
			key: "demand",
			pct: metrics.demandPct,
			text: demandText,
		});
	}
	const accessText = formatAccess();
	if (accessText !== null && metrics.accessPct !== null) {
		candidates.push({
			key: "access",
			pct: metrics.accessPct,
			text: accessText,
		});
	}
	const compText = formatCompetitionPositive();
	if (compText !== null && metrics.competitionPct !== null) {
		candidates.push({
			key: "competition",
			pct: metrics.competitionPct,
			text: compText,
		});
	}

	// Sort standout axes by percentile descending.
	candidates.sort((a, b) => b.pct - a.pct);

	const picked: string[] = [];
	for (const entry of candidates) {
		if (picked.length >= 2) break;
		if (!picked.includes(entry.text)) picked.push(entry.text);
	}

	// Fact-based fallbacks when fewer than 2 axis reasons are available.
	if (picked.length < 2 && metrics.nearestMajorRoadName) {
		const dist =
			metrics.nearestMajorRoadMeters !== null
				? ` (${fmtNum(metrics.nearestMajorRoadMeters, locale)} m)`
				: "";
		const fallback = vi
			? `Tuyến đường chính gần nhất: ${metrics.nearestMajorRoadName}${dist}`
			: `Nearest major road: ${metrics.nearestMajorRoadName}${dist}`;
		if (!picked.includes(fallback)) picked.push(fallback);
	}

	if (picked.length < 2) {
		const fallback = vi
			? `Dữ liệu ghi nhận tại ${wardName || "khu vực"} (${radiusLabel}): ${fmtNum(metrics.sampleSize, locale)} POI tham chiếu`
			: `Recorded data in ${wardName || "area"} (${radiusLabel}): ${fmtNum(metrics.sampleSize, locale)} reference POIs`;
		if (!picked.includes(fallback)) picked.push(fallback);
	}

	if (picked.length < 2) {
		const fallback = vi
			? `Phân loại ngành đang chấm: ${industryLabel(industry, locale)} (bán kính ${radiusLabel})`
			: `Active screening industry: ${industryLabel(industry, locale)} (${radiusLabel} radius)`;
		picked.push(fallback);
	}

	return [picked[0], picked[1]];
}

function buildMainRisk(params: {
	metrics: TopThreeCandidateMetrics;
	thinSample: boolean;
	roadsLoaded: boolean;
	narrowMargin: boolean;
	spread: number | null;
	isLowEvidenceGroup: boolean;
	locale: Locale;
	industry: Industry;
	radiusKm: number;
}): string {
	const {
		metrics,
		thinSample,
		roadsLoaded,
		narrowMargin,
		spread,
		isLowEvidenceGroup,
		locale,
		industry,
		radiusKm,
	} = params;
	const vi = locale === "vi";
	const term = competitorTermLabel(industry, locale);
	const radiusLabel = fmtRadius(radiusKm, locale);
	const matched = metrics.matchedPoiCount ?? 0;

	// Priority 1: thinSample / low evidence
	if (thinSample || isLowEvidenceGroup) {
		return vi
			? `Ít dữ liệu (${fmtNum(matched, locale)} ${term}, ${fmtNum(metrics.sampleSize, locale)} POI tham chiếu trong ${radiusLabel}): cần kiểm chứng thực địa.`
			: `Limited data (${fmtNum(matched, locale)} ${term}, ${fmtNum(metrics.sampleSize, locale)} reference POIs within ${radiusLabel}): verify on site.`;
	}

	// Priority 2: roads unloaded
	if (!roadsLoaded || metrics.accessPct === null) {
		return vi
			? "Chưa tải đủ lớp đường; cần kiểm tra lưu thông và mặt tiền thực tế."
			: "Road layer incomplete; inspect street access and frontage on site.";
	}

	// Priority 3: narrow margin (< 1 pt)
	if (narrowMargin && spread !== null) {
		return vi
			? `Biên cách biệt hẹp (${fmtNum(spread, locale, 2)} điểm < 1,00 điểm ở ${radiusLabel}); cần khảo sát thực địa và kiểm tra giá thuê.`
			: `Narrow margin (${fmtNum(spread, locale, 2)} pts < 1.00 pt at ${radiusLabel}); verify field conditions and rent.`;
	}

	// Priority 4: high competition
	if (
		(metrics.competitionPct !== null && metrics.competitionPct < 25) ||
		matched >= 25
	) {
		const pctText =
			metrics.competitionPct !== null
				? vi
					? ` · cạnh tranh mức ${fmtNum(metrics.competitionPct, locale, 1)}/100`
					: ` · competition ${fmtNum(metrics.competitionPct, locale, 1)}/100`
				: "";
		return vi
			? `Mật độ cạnh tranh ghi nhận cao (${fmtNum(matched, locale)} ${term} trong ${radiusLabel}${pctText}); cần định vị phân khúc rõ ràng.`
			: `Dense recorded competition (${fmtNum(matched, locale)} ${term} within ${radiusLabel}${pctText}); verify clear positioning on site.`;
	}

	// Priority 5: weak access
	if (metrics.accessPct !== null && metrics.accessPct < 50) {
		const roadText =
			metrics.mainRoads !== null && metrics.localRoads !== null
				? vi
					? ` (${fmtNum(metrics.mainRoads, locale)} đường chính, ${fmtNum(metrics.localRoads, locale)} đường nhánh)`
					: ` (${fmtNum(metrics.mainRoads, locale)} main, ${fmtNum(metrics.localRoads, locale)} local roads)`
				: "";
		return vi
			? `Tiếp cận thấp hơn trung vị (mức ${fmtNum(metrics.accessPct, locale, 1)}/100${roadText}); cần kiểm tra chỗ đỗ xe và lối vào.`
			: `Below-median road access (${fmtNum(metrics.accessPct, locale, 1)}/100${roadText}); check parking and entrance visibility.`;
	}

	// Priority 6: unverified field checks
	return vi
		? "Cần kiểm chứng thực địa về lưu lượng, giá thuê và hiện trạng mặt bằng."
		: "Verify footfall, rent, and premises condition on site.";
}

function buildEvidenceRef(
	siteId: string,
	thinSample: boolean,
	metrics: TopThreeCandidateMetrics,
	narrowMargin: boolean,
): TopThreeEvidenceRef {
	if (thinSample) {
		return { siteId, group: "competitor_price", code: "poi_same_industry" };
	}
	if (narrowMargin) {
		return { siteId, group: "site_operations", code: "op_matrix_stability" };
	}
	if (metrics.competitionPct !== null && metrics.competitionPct < 25) {
		return { siteId, group: "competitor_price", code: "poi_same_industry" };
	}
	return { siteId, group: "site_operations", code: "op_matrix_stability" };
}

function narrowMarginMessage(
	spreadRaw: number,
	radiusKm: number,
	locale: Locale,
	itemCount: number,
): string {
	const spreadText = fmtNum(round2(spreadRaw), locale, 2);
	const radiusLabel = fmtRadius(radiusKm, locale);
	if (locale === "vi") {
		return `Chênh lệch hẹp: ${itemCount} ứng viên hàng đầu chỉ cách nhau ${spreadText} điểm (dưới 1 điểm ở vòng ${radiusLabel}). Cần kiểm chứng thực địa và giá thuê.`;
	}
	return `Narrow margin: top ${itemCount} candidates are ${spreadText} pts apart (under 1 pt at ${radiusLabel}). Verify on site and check rent.`;
}

function fromComparedSite(params: {
	site: CompareSiteAnalysis;
	rank: number;
	locale: Locale;
	industry: Industry;
	radiusKm: number;
	roadsLoaded: boolean;
	narrowMargin: boolean;
	spread: number | null;
}): TopThreeCandidateItem {
	const {
		site,
		rank,
		locale,
		industry,
		radiusKm,
		roadsLoaded,
		narrowMargin,
		spread,
	} = params;
	const id = siteIdFromCoords(site.coords);
	const scoreRaw = site.scoreResult.scoreRaw ?? 0;
	const score = round2(site.scoreResult.score ?? scoreRaw);
	const thinSample = Boolean(site.scoreResult.thinSample);
	const wardName = site.scoreResult.wardName || site.scoreResult.ward || "";
	const metrics = extractMetrics(site.scoreResult);
	return {
		rank,
		id,
		letter: site.letter,
		siteIndex: site.index,
		name: site.name,
		wardName,
		coords: site.coords,
		score,
		scoreRaw,
		thinSample,
		reasons: buildReasons({
			metrics,
			thinSample,
			locale,
			industry,
			radiusKm,
			wardName,
		}),
		mainRisk: buildMainRisk({
			metrics,
			thinSample,
			roadsLoaded,
			narrowMargin,
			spread,
			isLowEvidenceGroup: false,
			locale,
			industry,
			radiusKm,
		}),
		evidenceRef: buildEvidenceRef(id, thinSample, metrics, narrowMargin),
		metrics,
	};
}

function fromTopSite(params: {
	site: TopSite;
	rank: number;
	locale: Locale;
	industry: Industry;
	radiusKm: number;
	roadsLoaded: boolean;
	narrowMargin: boolean;
	spread: number | null;
	isLowEvidenceGroup: boolean;
}): TopThreeCandidateItem {
	const {
		site,
		rank,
		locale,
		industry,
		radiusKm,
		roadsLoaded,
		narrowMargin,
		spread,
		isLowEvidenceGroup,
	} = params;
	const scoreRaw =
		typeof site.rawScore === "number" && Number.isFinite(site.rawScore)
			? site.rawScore
			: (site.result.scoreRaw ?? site.result.score ?? 0);
	const score = round2(site.result.score ?? scoreRaw);
	const thinSample = Boolean(site.result.thinSample);
	const wardName = site.wardName || site.result.wardName || site.wardCode || "";
	const metrics = extractMetrics(site.result);
	return {
		rank,
		id: site.id,
		name: site.name,
		wardName,
		coords: { lon: site.lon, lat: site.lat },
		score,
		scoreRaw,
		thinSample,
		reasons: buildReasons({
			metrics,
			thinSample: thinSample || isLowEvidenceGroup,
			locale,
			industry,
			radiusKm,
			wardName,
		}),
		mainRisk: buildMainRisk({
			metrics,
			thinSample,
			roadsLoaded,
			narrowMargin,
			spread,
			isLowEvidenceGroup,
			locale,
			industry,
			radiusKm,
		}),
		evidenceRef: null,
		metrics,
	};
}

/* ------------------------------------------------------------------- builder */

export function buildTopThreeExplainability(
	input: BuildTopThreeInput,
): TopThreeExplainabilityModel | null {
	const { analysis, topRun = null, locale } = input;
	const vi = locale === "vi";

	// Mode 1: active comparison of 2 or 3 sites.
	if (analysis.sites.length >= 2) {
		const validSites = analysis.sites
			.filter(
				(site) =>
					typeof site.scoreResult.scoreRaw === "number" &&
					Number.isFinite(site.scoreResult.scoreRaw),
			)
			.sort(
				(a, b) =>
					(b.scoreResult.scoreRaw ?? 0) - (a.scoreResult.scoreRaw ?? 0) ||
					a.index - b.index,
			)
			.slice(0, 3);

		if (validSites.length === 0) return null;

		const spreadRaw =
			validSites.length >= 2
				? (validSites[0].scoreResult.scoreRaw ?? 0) -
					(validSites[validSites.length - 1].scoreResult.scoreRaw ?? 0)
				: null;
		const narrowMargin = spreadRaw !== null && spreadRaw < 1.0;
		const spread = spreadRaw !== null ? round2(spreadRaw) : null;

		const items = validSites.map((site, idx) =>
			fromComparedSite({
				site,
				rank: idx + 1,
				locale,
				industry: analysis.industry,
				radiusKm: analysis.radiusKm,
				roadsLoaded: analysis.roadsLoaded,
				narrowMargin,
				spread,
			}),
		);

		const letterScope = validSites.map((site) => site.letter).join("/");
		const scopeLabel = vi
			? `${validSites.length} ứng viên ${letterScope}`
			: `${validSites.length} candidates (${letterScope})`;

		return {
			scope: "compared-sites",
			scopeLabel,
			locale,
			industry: analysis.industry,
			radiusKm: analysis.radiusKm,
			narrowMargin,
			spreadRaw,
			spread,
			narrowMarginNote:
				narrowMargin && spreadRaw !== null
					? narrowMarginMessage(
							spreadRaw,
							analysis.radiusKm,
							locale,
							items.length,
						)
					: null,
			items,
			thinSampleItems: items.filter((item) => item.thinSample),
			lowEvidenceItems: [],
		};
	}

	// Mode 2: 0 or 1 active site with a matching citywide/ward TopRun.
	if (
		topRun &&
		(topRun.sites.length > 0 || (topRun.lowEvidenceSites?.length ?? 0) > 0)
	) {
		const qualified = topRun.sites.slice(0, 3);
		const lowEvidence = topRun.lowEvidenceSites ?? [];
		const scope: TopThreeScopeKind = topRun.wardCode
			? "ward-top"
			: "citywide-top";
		const scopeLabel =
			scope === "ward-top"
				? vi
					? `Top ${topRun.wardName || topRun.wardCode}`
					: `Top in ${topRun.wardName || topRun.wardCode}`
				: vi
					? "Top toàn thành phố"
					: "Citywide Top";

		const rawScoreOf = (site: TopSite): number =>
			typeof site.rawScore === "number" && Number.isFinite(site.rawScore)
				? site.rawScore
				: (site.result.scoreRaw ?? site.result.score ?? 0);

		const spreadRaw =
			qualified.length >= 2
				? rawScoreOf(qualified[0]) - rawScoreOf(qualified[qualified.length - 1])
				: null;
		const narrowMargin = spreadRaw !== null && spreadRaw < 1.0;
		const spread = spreadRaw !== null ? round2(spreadRaw) : null;

		const items = qualified.map((site, idx) =>
			fromTopSite({
				site,
				rank: idx + 1,
				locale,
				industry: topRun.industry,
				radiusKm: topRun.radiusKm,
				roadsLoaded: analysis.roadsLoaded,
				narrowMargin,
				spread,
				isLowEvidenceGroup: false,
			}),
		);

		const lowEvidenceItems = lowEvidence.map((site, idx) =>
			fromTopSite({
				site,
				rank: idx + 1,
				locale,
				industry: topRun.industry,
				radiusKm: topRun.radiusKm,
				roadsLoaded: analysis.roadsLoaded,
				narrowMargin: false,
				spread: null,
				isLowEvidenceGroup: true,
			}),
		);

		return {
			scope,
			scopeLabel,
			locale,
			industry: topRun.industry,
			radiusKm: topRun.radiusKm,
			narrowMargin,
			spreadRaw,
			spread,
			narrowMarginNote:
				narrowMargin && spreadRaw !== null
					? narrowMarginMessage(
							spreadRaw,
							topRun.radiusKm,
							locale,
							items.length,
						)
					: null,
			items,
			thinSampleItems: items.filter((item) => item.thinSample),
			lowEvidenceItems,
		};
	}

	// Mode 3: 0 or 1 active site and no TopRun -> preserve existing invariants.
	return null;
}
