/**
 * Hue Market Research — Phase A2 (02): Four-pillar evidence model.
 *
 * Pure module: no React, no DOM, no network calls.
 * Separates published statistics, direct observations, user assumptions
 * (scenarios), and computed indicators — never conflating `0` with missing
 * layers or uncollected observations, never overwriting data dates with the
 * report export timestamp, and never fabricating confidence percentages.
 */

import { populationProvenance } from "../legal-subset";
import { buildScopeKey } from "./brief";
import type { Locale } from "./types";

/* ------------------------------------------------------------------- types */

export type EvidenceGroupKey =
	| "territory_population"
	| "customer"
	| "competitor_price"
	| "site_operations";

export type EvidenceKind = "published" | "observed" | "assumed" | "computed";

export type EvidenceStatus =
	| "ok"
	| "zero_recorded"
	| "thin_sample"
	| "not_collected"
	| "missing_layer"
	| "scenario";

export type EvidenceCoverage = {
	numerator: number;
	denominator: number | null;
	unit?: string;
};

export type EvidenceInputItem = {
	label: string;
	value: string;
};

export type EvidenceRow = {
	code: string;
	group: EvidenceGroupKey;
	siteId: string | "scope";
	label: string;
	value: number | string | null;
	unit: string;
	source: string;
	/** Source publication or observation date. NEVER the export date or retrievedAt. */
	sourceDate: string | null;
	evidenceKind: EvidenceKind;
	sampleSize: number | null;
	status: EvidenceStatus;
	caveat: string | null;
	method?: string | null;
	formulaVersion?: string | null;
	/** Spatial boundary or scope of the value (e.g. "≤ 500 m · Phường Thuận Hóa"). */
	spatialScope?: string | null;
	/** Time period covered by the value (e.g. "2025", "7 ngày qua", "theo tháng"). */
	period?: string | null;
	/** Optional external source URL. */
	sourceUrl?: string | null;
	/** Date the dataset/page was retrieved. NEVER replaces missing sourceDate. */
	retrievedAt?: string | null;
	/** Numerator/denominator coverage. Never compute % when denominator is null or 0. */
	coverage?: EvidenceCoverage | null;
	/** Formula text for computed metrics. */
	formula?: string | null;
	/** Named input values used by a computed metric. */
	inputs?: readonly EvidenceInputItem[] | null;
};

export type EvidenceScope = {
	industry: string;
	radiusKm: number;
	wardCodes: readonly string[];
	centerIds?: readonly string[];
	datasetVersion: string | null;
	formulaVersion?: string | null;
	researchId?: string | null;
};

export type EvidenceSiteTerritoryInput = {
	wardCode?: string | null;
	wardName?: string | null;
	profilePopulation?: number | null;
	profileAreaKm2?: number | null;
	estimatedRadiusPopulation?: number | null;
	layersLoaded?: {
		wards?: boolean;
		roads?: boolean;
		pois?: boolean;
		companies?: boolean;
	};
	datasetDate?: string | null;
};

export type EvidenceSiteCustomerInput = {
	observed?: boolean;
	validResponses?: number | null;
	sampleStatus?: "empty" | "insufficient_sample" | "ready";
	minSample?: number | null;
	observedDate?: string | null;
	source?: string | null;
	topPurpose?: string | null;
	weeklyFrequency?: number | null;
	recentSpendVnd?: number | null;
	topPriority?: string | null;
};

export type EvidenceSiteCompetitorPriceInput = {
	customersFourGroupPoiCount?: number | null;
	compareAllGroupPoiCount?: number | null;
	sameIndustryCount?: number | null;
	excludedAnchorCount?: number | null;
	thinSample?: boolean;
	sampleBusinessesCount?: number | null;
	reviewBusinessesCount?: number | null;
	verifiedLegalCount?: number | null;
	observedPriceVnd?: number | null;
	observedPriceDate?: string | null;
	observedPriceSource?: string | null;
	observedItemSpec?: string | null;
	assumedPriceVnd?: number | null;
	checkedCompetitorsCount?: number | null;
	competitorListTotal?: number | null;
	discoveredOutsideMapCount?: number | null;
	osmSnapshotDate?: string | null;
	osmRetrievedAt?: string | null;
	overtureSnapshotDate?: string | null;
	overtureRetrievedAt?: string | null;
};

export type EvidenceSiteOperationsInput = {
	scoreRaw?: number | null;
	missingRequiredLayers?: readonly string[];
	rentVndMonth?: number | null;
	rentObserved?: boolean;
	rentObservedDate?: string | null;
	frontageM?: number | null;
	accessChecked?: boolean;
	accessNote?: string | null;
	trafficCount?: number | null;
	trafficDurationMinutes?: number | null;
	trafficObservedDate?: string | null;
	trafficWindow?: string | null;
	trafficSessions?: number | null;
	trafficPerHour?: number | null;
	maxOrdersPerDay?: number | null;
	capacityOrdersPerDay?: number | null;
	breakEvenOrdersPerDay?: number | null;
	matrixWins?: number | null;
	matrixValidConfigs?: number | null;
	matrixTies?: number | null;
	isScenarioOnly?: boolean;
};

export type EvidenceSiteInput = {
	/** Stable identifier (e.g. OSM id or custom UUID). Never use slot label alone. */
	siteId: string;
	/** Display slot label for the active comparison ("A", "B", "C"). */
	slotLabel?: "A" | "B" | "C" | string;
	name: string;
	/**
	 * Optional scope key under which observations/finance were recorded.
	 * When provided and different from active scopeKey, stale observations are
	 * dropped so switching radius/industry/location never leaks old evidence.
	 */
	scopeKey?: string;
	territory?: EvidenceSiteTerritoryInput;
	customer?: EvidenceSiteCustomerInput;
	competitorPrice?: EvidenceSiteCompetitorPriceInput;
	siteOperations?: EvidenceSiteOperationsInput;
};

export type EvidenceSummaryInput = {
	locale: Locale;
	scope: EvidenceScope;
	sites: readonly EvidenceSiteInput[];
	activeSiteId?: string | null;
	/** Report export timestamp — stored on summary metadata ONLY, never in row.sourceDate. */
	exportedAt?: string | null;
};

export type EvidenceGroupSummary = {
	key: EvidenceGroupKey;
	title: string;
	rows: EvidenceRow[];
	missingCount: number;
	hasScenarioOnly: boolean;
	nextStep: string | null;
};

export type EvidenceSiteSummary = {
	siteId: string;
	slotLabel: string | null;
	name: string;
	headline: string;
	topLimitation: string;
	nextAction: string;
	canDeclareLeader: boolean;
	groups: EvidenceGroupSummary[];
	rows: EvidenceRow[];
};

export type EvidenceSummary = {
	scopeKey: string;
	datasetVersion: string | null;
	formulaVersion: string | null;
	exportedAt: string | null;
	sites: Record<string, EvidenceSiteSummary>;
	siteOrder: string[];
};

/* ---------------------------------------------------------------- constants */

export const EVIDENCE_GROUP_ORDER: readonly EvidenceGroupKey[] = [
	"territory_population",
	"customer",
	"competitor_price",
	"site_operations",
];

export const EVIDENCE_METRIC_CODES = [
	"pop_arrangement_2025",
	"pop_yearbook_2025",
	"pop_ward_profile",
	"pop_radius_estimated",
	"cust_purpose",
	"cust_frequency",
	"cust_recent_spend",
	"cust_priority",
	"poi_customers_4group",
	"poi_compare_all",
	"poi_same_industry",
	"poi_excluded_anchors",
	"businesses_sample",
	"businesses_review",
	"businesses_verified_legal",
	"competitors_checked",
	"competitors_discovered_outside_map",
	"price_observed",
	"price_assumed",
	"op_rent",
	"op_frontage",
	"op_access",
	"op_traffic",
	"op_capacity",
	"op_matrix_stability",
] as const;

export type EvidenceMetricCode = (typeof EVIDENCE_METRIC_CODES)[number];

const POPULATION_DIFF =
	populationProvenance.arrangement.people -
	populationProvenance.yearbook.people;

/* ------------------------------------------------------------------- copy */

const GROUP_TITLES: Record<Locale, Record<EvidenceGroupKey, string>> = {
	vi: {
		territory_population: "Địa bàn và dân số",
		customer: "Khách hàng",
		competitor_price: "Đối thủ và giá",
		site_operations: "Mặt bằng và vận hành",
	},
	en: {
		territory_population: "Territory and population",
		customer: "Customers",
		competitor_price: "Competitors and pricing",
		site_operations: "Site and operations",
	},
};

/* ----------------------------------------------------------------- helpers */

function isFiniteNumber(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value);
}

function cleanText(value: string | null | undefined): string | null {
	if (typeof value !== "string") return null;
	const trimmed = value.trim();
	return trimmed.length > 0 ? trimmed : null;
}

function formatNumber(value: number, locale: Locale): string {
	return new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US").format(
		value,
	);
}

/** Deterministic key used to detect stale observations when scope changes. */
export function buildEvidenceScopeKey(scope: EvidenceScope): string {
	return buildScopeKey({
		industry: scope.industry,
		radiusKm: scope.radiusKm,
		wardCodes: [...scope.wardCodes],
		centerIds: [...(scope.centerIds ?? [])],
		datasetVersion: scope.datasetVersion ?? "unknown",
	});
}

function isMissingStatus(status: EvidenceStatus): boolean {
	return status === "not_collected" || status === "missing_layer";
}

function countLabel(
	count: number,
	unitVi: string,
	unitEn: string,
	locale: Locale,
): string {
	return `${formatNumber(count, locale)} ${locale === "vi" ? unitVi : unitEn}`;
}

/* ------------------------------------------------------- group builders */

function buildTerritoryRows(
	site: EvidenceSiteInput,
	locale: Locale,
	scope: EvidenceScope,
	datasetDate: string | null,
): { rows: EvidenceRow[]; nextStep: string | null } {
	const vi = locale === "vi";
	const t = site.territory;
	const wardsLoaded = t?.layersLoaded?.wards ?? true;
	const wardName = cleanText(t?.wardName);
	const wardCode = cleanText(t?.wardCode);
	const wardTag = wardName
		? wardCode
			? `${wardName} (${wardCode})`
			: wardName
		: wardCode;
	const radiusM = Math.round(scope.radiusKm * 1000);
	const radiusLabel = vi
		? `Vòng ${formatNumber(radiusM, locale)} m quanh mốc`
		: `${formatNumber(radiusM, locale)} m circle around pin`;

	const rows: EvidenceRow[] = [
		{
			code: "pop_arrangement_2025",
			group: "territory_population",
			siteId: "scope",
			label: vi
				? "Dân số theo hồ sơ sắp xếp 2025"
				: "Population (2025 arrangement dossier)",
			value: populationProvenance.arrangement.people,
			unit: vi ? "người" : "people",
			source: populationProvenance.arrangement.source,
			sourceDate: String(populationProvenance.arrangement.year),
			evidenceKind: "published",
			sampleSize: 40,
			spatialScope: vi ? "40 xã/phường TP Huế" : "40 Hue wards/communes",
			period: "2025",
			status: "ok",
			caveat: vi
				? "Tổng quy mô hồ sơ sắp xếp 40 xã/phường. Không phải dân số thường trú hiện tại và không phải số khách mua."
				: "Sum of the 2025 arrangement dossier for 40 wards/communes. Not current resident count or buyer count.",
		},
		{
			code: "pop_yearbook_2025",
			group: "territory_population",
			siteId: "scope",
			label: vi
				? "Dân số trung bình niên giám 2025"
				: "Average population (2025 yearbook)",
			value: populationProvenance.yearbook.people,
			unit: vi ? "người" : "people",
			source: populationProvenance.yearbook.source,
			sourceDate: String(populationProvenance.yearbook.year),
			evidenceKind: "published",
			sampleSize: null,
			spatialScope: vi ? "Toàn TP Huế" : "Hue city-wide",
			period: "2025",
			status: "ok",
			caveat: vi
				? `Chênh ${formatNumber(POPULATION_DIFF, locale)} người so với hồ sơ sắp xếp 2025 do khác mục đích và phương pháp thống kê; không quy đổi qua lại.`
				: `Differs by ${formatNumber(POPULATION_DIFF, locale)} from the 2025 arrangement dossier due to different definitions; not convertible.`,
		},
	];

	if (wardTag || isFiniteNumber(t?.profilePopulation)) {
		const wardPop = isFiniteNumber(t?.profilePopulation)
			? t.profilePopulation
			: null;
		rows.push({
			code: "pop_ward_profile",
			group: "territory_population",
			siteId: site.siteId,
			label: wardTag
				? vi
					? `Dân số hồ sơ tại ${wardTag}`
					: `Profile population in ${wardTag}`
				: vi
					? "Dân số hồ sơ phường đang đặt mốc"
					: "Profile population of pin ward",
			value: wardsLoaded ? wardPop : null,
			unit: vi ? "người" : "people",
			source: populationProvenance.arrangement.source,
			sourceDate: wardsLoaded
				? (datasetDate ?? String(populationProvenance.arrangement.year))
				: null,
			evidenceKind: "published",
			sampleSize: null,
			spatialScope: wardTag ?? null,
			period: "2025",
			status: !wardsLoaded
				? "missing_layer"
				: wardPop === null
					? "not_collected"
					: wardPop === 0
						? "zero_recorded"
						: "ok",
			caveat: !wardsLoaded
				? vi
					? "Lớp ranh giới phường/xã chưa được nạp."
					: "Ward boundary layer is not loaded."
				: vi
					? "Giả định phân bố dân cư theo hồ sơ 2025, không phải lượng khách thực tế đi qua mốc."
					: "Based on the 2025 administrative profile; not actual footfall passing the pin.",
		});
	}

	const estPop = isFiniteNumber(t?.estimatedRadiusPopulation)
		? t.estimatedRadiusPopulation
		: null;
	const popInputs: EvidenceInputItem[] = [
		{
			label: vi ? "Bán kính" : "Radius",
			value: `${formatNumber(radiusM, locale)} m`,
		},
	];
	if (isFiniteNumber(t?.profilePopulation)) {
		popInputs.push({
			label: vi ? "Dân số phường" : "Ward population",
			value: formatNumber(t.profilePopulation, locale),
		});
	}
	if (isFiniteNumber(t?.profileAreaKm2)) {
		popInputs.push({
			label: vi ? "Diện tích phường" : "Ward area",
			value: `${formatNumber(t.profileAreaKm2, locale)} km²`,
		});
	}
	rows.push({
		code: "pop_radius_estimated",
		group: "territory_population",
		siteId: site.siteId,
		label: vi
			? `Dân cư ước tính trong ${radiusLabel}`
			: `Estimated population inside ${radiusLabel}`,
		value: wardsLoaded ? estPop : null,
		unit: vi ? "người (ước tính)" : "people (est.)",
		source: vi
			? "Phân bổ mật độ cấp phường theo diện tích vòng giao"
			: "Ward-density allocation by circle overlap area",
		sourceDate: wardsLoaded ? datasetDate : null,
		evidenceKind: "computed",
		sampleSize: null,
		spatialScope: wardTag
			? `≤ ${formatNumber(radiusM, locale)} m · ${wardTag}`
			: `≤ ${formatNumber(radiusM, locale)} m`,
		period: "2025",
		status: !wardsLoaded
			? "missing_layer"
			: estPop === null
				? "not_collected"
				: estPop === 0
					? "zero_recorded"
					: "ok",
		caveat: !wardsLoaded
			? vi
				? "Chưa có lớp ranh giới phường/xã để ước tính dân cư trong vòng."
				: "Ward boundaries are required to estimate population in the circle."
			: vi
				? "Giả định dân cư phân bố đều trong phường và vòng hình học có thể cắt mặt nước. Không dùng làm số khách mua."
				: "Assumes uniform ward density; circle may overlap water. Never treat as buyer count.",
		method: vi
			? "mật độ phường × diện tích vòng"
			: "ward density × circle area",
		formula: vi
			? "(Dân số phường / Diện tích phường) × Diện tích phần giao"
			: "(Ward population / Ward area) × Overlap area",
		inputs: popInputs,
		formulaVersion: scope.formulaVersion ?? null,
	});

	const nextStep = !wardsLoaded
		? vi
			? "Nạp lớp ranh giới phường/xã để tính ước tính dân cư."
			: "Load the ward boundary layer to estimate radius population."
		: estPop === null
			? vi
				? "Kiểm tra lại mã phường/giao cắt hình học cho mốc này."
				: "Verify ward code or circle intersection for this pin."
			: null;

	return { rows, nextStep };
}

function buildCustomerRows(
	site: EvidenceSiteInput,
	locale: Locale,
	scopeStale: boolean,
): { rows: EvidenceRow[]; nextStep: string | null } {
	const vi = locale === "vi";
	const c = scopeStale ? undefined : site.customer;
	const hasResponses =
		!scopeStale && isFiniteNumber(c?.validResponses) && c.validResponses > 0;
	const observed = Boolean(c?.observed) || hasResponses;
	const minSample =
		isFiniteNumber(c?.minSample) && c.minSample > 0 ? c.minSample : null;
	const sampleSize =
		observed && isFiniteNumber(c?.validResponses) ? c.validResponses : null;
	const isThinCustomerSample =
		hasResponses &&
		(c?.sampleStatus === "insufficient_sample" ||
			(minSample !== null && (c?.validResponses as number) < minSample));
	const sampleProgress = isThinCustomerSample
		? `${c?.validResponses}/${minSample ?? "?"}`
		: null;
	const obsDate = observed ? cleanText(c?.observedDate) : null;
	const obsSource =
		(observed ? cleanText(c?.source) : null) ??
		(vi ? "Khảo sát khách hàng tại chỗ / từ xa" : "Field / remote survey");
	const staleCaveat = scopeStale
		? vi
			? "Khảo sát đã lưu lệch phạm vi (ngành/bán kính/phiên bản) nên không được ghép vào mốc này."
			: "Saved survey belongs to a different scope and was excluded."
		: vi
			? "Chưa có phản hồi khách hàng hợp lệ cho mốc này; không coi là 0."
			: "No valid customer responses collected for this pin; not treated as 0.";
	const thinCaveat = vi
		? `Đã thu thập ${sampleProgress} phản hồi hợp lệ (mẫu mỏng, chưa đạt ngưỡng tối thiểu). Chỉ mô tả mẫu hiện có, chưa đại diện toàn khu vực.`
		: `Collected ${sampleProgress} valid responses (thin sample, below minimum). Describes current respondents only; not representative.`;

	const makeCustomerRow = (
		code: EvidenceMetricCode,
		labelVi: string,
		labelEn: string,
		rawValue: string | number | null,
		unitVi: string,
		unitEn: string,
	): EvidenceRow => {
		const hasValue = observed && rawValue !== null;
		if (isThinCustomerSample) {
			return {
				code,
				group: "customer",
				siteId: site.siteId,
				label: vi ? labelVi : labelEn,
				value: hasValue ? rawValue : sampleProgress,
				unit: hasValue
					? vi
						? unitVi
						: unitEn
					: vi
						? "phản hồi (mẫu mỏng)"
						: "responses (thin)",
				source: obsSource,
				sourceDate: obsDate,
				evidenceKind: "observed",
				sampleSize,
				status: "thin_sample",
				caveat: thinCaveat,
			};
		}
		return {
			code,
			group: "customer",
			siteId: site.siteId,
			label: vi ? labelVi : labelEn,
			value: hasValue ? rawValue : null,
			unit: vi ? unitVi : unitEn,
			source: obsSource,
			sourceDate: hasValue ? obsDate : null,
			evidenceKind: "observed",
			sampleSize: hasValue ? sampleSize : null,
			status: !hasValue
				? "not_collected"
				: rawValue === 0
					? "zero_recorded"
					: "ok",
			caveat: !hasValue
				? staleCaveat
				: vi
					? "Kết quả chỉ mô tả những người đã trả lời trong mẫu, chưa đại diện toàn thành phố."
					: "Describes respondents in this sample only; not city-wide representative.",
		};
	};

	const rows: EvidenceRow[] = [
		makeCustomerRow(
			"cust_purpose",
			"Mục đích đến khu vực",
			"Visit purpose",
			cleanText(c?.topPurpose),
			vi ? "nhóm chính" : "top group",
			"top group",
		),
		makeCustomerRow(
			"cust_frequency",
			"Tần suất mua (7 ngày qua)",
			"Purchase frequency (7 days)",
			isFiniteNumber(c?.weeklyFrequency) ? c.weeklyFrequency : null,
			vi ? "lần/7 ngày" : "visits/7d",
			"visits/7d",
		),
		makeCustomerRow(
			"cust_recent_spend",
			"Mức chi lần gần nhất",
			"Most recent spend",
			isFiniteNumber(c?.recentSpendVnd) ? c.recentSpendVnd : null,
			vi ? "đồng/lượt" : "VND/visit",
			"VND/visit",
		),
		makeCustomerRow(
			"cust_priority",
			"Ưu tiên khi chọn quán",
			"Top selection priority",
			cleanText(c?.topPriority),
			vi ? "tiêu chí chính" : "top criterion",
			"top criterion",
		),
	];

	const anyMissing = rows.some((row) => isMissingStatus(row.status));
	return {
		rows,
		nextStep: isThinCustomerSample
			? vi
				? `Bổ sung khảo sát khách hàng (hiện có ${sampleProgress} phản hồi hợp lệ) để đạt ngưỡng mẫu tối thiểu.`
				: `Collect more customer responses (currently ${sampleProgress} valid) to reach the minimum sample.`
			: anyMissing
				? vi
					? "Thu thập khảo sát khách hàng ẩn danh (tối thiểu theo ngưỡng mẫu) đúng tại khu vực này."
					: "Collect anonymous customer responses (meeting the sample minimum) for this site."
				: null,
	};
}

function buildCompetitorPriceRows(
	site: EvidenceSiteInput,
	locale: Locale,
	scopeStale: boolean,
	radiusKm: number,
): { rows: EvidenceRow[]; nextStep: string | null } {
	const vi = locale === "vi";
	const cp = site.competitorPrice;
	const poisLoaded = site.territory?.layersLoaded?.pois ?? true;
	const companiesLoaded = site.territory?.layersLoaded?.companies ?? true;
	const osmDate = cleanText(cp?.osmSnapshotDate);
	const overtureDate = cleanText(cp?.overtureSnapshotDate);
	const osmRetrievedAt = cleanText(cp?.osmRetrievedAt);
	const overtureRetrievedAt = cleanText(cp?.overtureRetrievedAt);
	const thinSample = Boolean(cp?.thinSample);
	const radiusM = Math.round(radiusKm * 1000);
	const wardName = cleanText(site.territory?.wardName);
	const radiusScope = wardName
		? `≤ ${formatNumber(radiusM, locale)} m · ${wardName}`
		: `≤ ${formatNumber(radiusM, locale)} m`;

	const poiRow = (
		code: EvidenceMetricCode,
		labelVi: string,
		labelEn: string,
		value: number | null | undefined,
		caveatVi: string,
		caveatEn: string,
		allowThin = false,
	): EvidenceRow => {
		const valid = isFiniteNumber(value) ? value : null;
		let status: EvidenceStatus = "ok";
		if (!poisLoaded) status = "missing_layer";
		else if (valid === null) status = "not_collected";
		else if (allowThin && thinSample) status = "thin_sample";
		else if (valid === 0) status = "zero_recorded";
		return {
			code,
			group: "competitor_price",
			siteId: site.siteId,
			label: vi ? labelVi : labelEn,
			value: poisLoaded ? valid : null,
			unit: vi ? "điểm POI" : "POI points",
			source: "OpenStreetMap (HOT OSM)",
			sourceDate: poisLoaded ? osmDate : null,
			retrievedAt: poisLoaded ? osmRetrievedAt : null,
			spatialScope: radiusScope,
			evidenceKind: "published",
			sampleSize: null,
			status,
			caveat: !poisLoaded
				? vi
					? "Lớp POI chưa được nạp, không được coi là 0 đối thủ."
					: "POI layer not loaded — never treat as 0 competitors."
				: valid === 0 && !allowThin
					? vi
						? "0 điểm được ghi nhận trong lớp đã nạp; có thể còn cơ sở chưa lên bản đồ."
						: "0 points recorded in loaded layer; unmapped businesses may exist."
					: vi
						? caveatVi
						: caveatEn,
		};
	};

	const rows: EvidenceRow[] = [
		poiRow(
			"poi_customers_4group",
			"POI 4 nhóm (trang Khách hàng)",
			"4-group POIs (Customers view)",
			cp?.customersFourGroupPoiCount,
			"Chỉ đếm 4 nhóm của trang Khách hàng; không cộng gộp với số POI mọi nhóm ở Mặt bằng.",
			"Counts the 4 groups used by Customers; never add to Compare all-group POI count.",
		),
		poiRow(
			"poi_compare_all",
			"POI mọi nhóm (trang Mặt bằng)",
			"All-group POIs (Compare view)",
			cp?.compareAllGroupPoiCount,
			"Đếm toàn bộ nhóm POI trong vòng bán kính; tách riêng khỏi 4 nhóm và cơ sở mẫu.",
			"Counts all POI groups in the radius; separate from 4-group POIs and sample establishments.",
		),
		poiRow(
			"poi_same_industry",
			"Điểm cùng ngành đã ghi nhận",
			"Recorded same-industry points",
			cp?.sameIndustryCount,
			thinSample
				? "Mẫu mỏng: chênh lệch 1 đối thủ ở bán kính nhỏ có thể đổi thứ hạng đáng kể; cần kiểm tra thực tế."
				: "Số điểm cùng ngành trong vùng từ dữ liệu đã công bố; cần xác minh tình trạng đang hoạt động.",
			thinSample
				? "Thin sample: a 1-competitor difference at small radius can shift ranking materially; verify on site."
				: "Same-industry points from published data; verify live operating status on site.",
			true,
		),
	];

	if (isFiniteNumber(cp?.excludedAnchorCount) && cp.excludedAnchorCount > 0) {
		rows.push({
			code: "poi_excluded_anchors",
			group: "competitor_price",
			siteId: site.siteId,
			label: vi
				? "Số mốc đối thủ đã loại trừ"
				: "Excluded competitor anchor points",
			value: cp.excludedAnchorCount,
			unit: vi ? "điểm" : "points",
			source: vi ? "Loại trừ do người dùng chọn" : "User-selected exclusions",
			sourceDate: null,
			evidenceKind: "computed",
			sampleSize: null,
			status: "ok",
			caveat: vi
				? "Đã trừ các mốc do người dùng chủ động đánh dấu khỏi số đối thủ."
				: "Explicitly excluded by the user from competitor count.",
		});
	}

	const sampleBiz = isFiniteNumber(cp?.sampleBusinessesCount)
		? cp.sampleBusinessesCount
		: null;
	rows.push({
		code: "businesses_sample",
		group: "competitor_price",
		siteId: site.siteId,
		label: vi
			? "Cơ sở kinh doanh mẫu có tọa độ"
			: "Sample establishments with coordinates",
		value: companiesLoaded ? sampleBiz : null,
		unit: vi ? "cơ sở mẫu" : "sample sites",
		source: "OpenStreetMap + Overture Places",
		sourceDate: companiesLoaded ? (overtureDate ?? osmDate) : null,
		retrievedAt: companiesLoaded
			? (overtureRetrievedAt ?? osmRetrievedAt)
			: null,
		spatialScope: radiusScope,
		evidenceKind: "published",
		sampleSize: null,
		status: !companiesLoaded
			? "missing_layer"
			: sampleBiz === null
				? "not_collected"
				: sampleBiz === 0
					? "zero_recorded"
					: "ok",
		caveat: !companiesLoaded
			? vi
				? "Lớp cơ sở mẫu chưa được nạp."
				: "Sample establishments layer is not loaded."
			: vi
				? "Cơ sở kinh doanh mẫu có tọa độ, chưa xác minh pháp nhân hay tình trạng hoạt động thực tế."
				: "Sample establishments with coordinates — legal entity status not verified.",
	});

	if (isFiniteNumber(cp?.reviewBusinessesCount)) {
		rows.push({
			code: "businesses_review",
			group: "competitor_price",
			siteId: site.siteId,
			label: vi ? "Bản ghi cơ sở chờ rà soát" : "Establishments pending review",
			value: cp.reviewBusinessesCount,
			unit: vi ? "bản ghi" : "records",
			source: vi ? "Tập chờ rà soát" : "Pending review queue",
			sourceDate: null,
			evidenceKind: "published",
			sampleSize: null,
			status: cp.reviewBusinessesCount === 0 ? "zero_recorded" : "ok",
			caveat: vi
				? "Tách riêng khỏi cơ sở mẫu và pháp nhân đã xác minh."
				: "Separated from sample establishments and verified legal entities.",
		});
	}

	if (isFiniteNumber(cp?.verifiedLegalCount)) {
		rows.push({
			code: "businesses_verified_legal",
			group: "competitor_price",
			siteId: site.siteId,
			label: vi
				? "Pháp nhân đã xác minh quyền công bố"
				: "Verified publishable legal entities",
			value: cp.verifiedLegalCount,
			unit: vi ? "pháp nhân" : "legal entities",
			source: vi ? "Tập pháp nhân có giấy phép" : "Licensed legal subset",
			sourceDate: null,
			evidenceKind: "published",
			sampleSize: null,
			status: cp.verifiedLegalCount === 0 ? "zero_recorded" : "ok",
			caveat: vi
				? "Chỉ gồm bản ghi đủ quyền tái phân phối và ngày xác minh; không suy từ Overture/OSM."
				: "Only records with redistribution rights and verified date; never inferred from Overture/OSM.",
		});
	}

	if (isFiniteNumber(cp?.checkedCompetitorsCount)) {
		const listTotal = isFiniteNumber(cp?.competitorListTotal)
			? (cp.competitorListTotal as number)
			: null;
		rows.push({
			code: "competitors_checked",
			group: "competitor_price",
			siteId: site.siteId,
			label: vi
				? "Đối thủ đã kiểm tra trên danh sách sẵn có"
				: "Checked competitors from available list",
			value:
				listTotal !== null
					? `${formatNumber(cp.checkedCompetitorsCount, locale)} / ${formatNumber(listTotal, locale)}`
					: formatNumber(cp.checkedCompetitorsCount, locale),
			unit: vi ? "quán đã rà" : "checked sites",
			source: vi ? "Đối chiếu thực địa" : "Field verification",
			sourceDate: null,
			spatialScope: radiusScope,
			coverage: {
				numerator: cp.checkedCompetitorsCount,
				denominator: listTotal,
				unit: vi ? "quán" : "sites",
			},
			evidenceKind: "observed",
			sampleSize: listTotal,
			status: cp.checkedCompetitorsCount === 0 ? "zero_recorded" : "ok",
			caveat: vi
				? listTotal === 0
					? "Danh sách bản đồ trong vùng đang có 0 mục; không tính tỷ lệ % bao phủ."
					: "Không suy tỷ lệ kiểm tra này thành phần trăm bao phủ toàn thị trường."
				: listTotal === 0
					? "Map list has 0 entries in scope; coverage % is not computed."
					: "Do not extrapolate this checked count as market-wide coverage %.",
		});
	}

	if (isFiniteNumber(cp?.discoveredOutsideMapCount)) {
		rows.push({
			code: "competitors_discovered_outside_map",
			group: "competitor_price",
			siteId: site.siteId,
			label: vi
				? "Đối thủ phát hiện ngoài danh sách bản đồ"
				: "Competitors discovered outside map list",
			value: cp.discoveredOutsideMapCount,
			unit: vi ? "quán mới" : "new sites",
			source: vi ? "Đối chiếu thực địa" : "Field verification",
			sourceDate: null,
			spatialScope: radiusScope,
			coverage: {
				numerator: cp.discoveredOutsideMapCount,
				denominator: null,
				unit: vi ? "quán" : "sites",
			},
			evidenceKind: "observed",
			sampleSize: null,
			status: cp.discoveredOutsideMapCount === 0 ? "zero_recorded" : "ok",
			caveat: vi
				? "Tách riêng khỏi mẫu số danh sách bản đồ để không làm sai lệch độ bao phủ bản đồ."
				: "Kept separate from the map-list denominator so map coverage stays clean.",
		});
	}

	const obsPrice =
		!scopeStale && isFiniteNumber(cp?.observedPriceVnd)
			? cp.observedPriceVnd
			: null;
	const itemSpec = cleanText(cp?.observedItemSpec);
	rows.push({
		code: "price_observed",
		group: "competitor_price",
		siteId: site.siteId,
		label: itemSpec
			? vi
				? `Giá quan sát (${itemSpec})`
				: `Observed price (${itemSpec})`
			: vi
				? "Giá bán quan sát của đối thủ"
				: "Observed competitor price",
		value: obsPrice,
		unit: vi ? "đồng/món" : "VND/item",
		source:
			(obsPrice !== null ? cleanText(cp?.observedPriceSource) : null) ??
			(vi ? "Khảo sát thực đơn đối thủ" : "Competitor menu check"),
		sourceDate: obsPrice !== null ? cleanText(cp?.observedPriceDate) : null,
		evidenceKind: "observed",
		sampleSize: null,
		status: obsPrice === null ? "not_collected" : "ok",
		caveat:
			obsPrice === null
				? vi
					? "Chưa ghi nhận giá thực tế cùng món, cùng cỡ và cùng kênh."
					: "No observed price recorded for matching item, size, and channel."
				: vi
					? "Cần đối chiếu cùng quy cách và kênh bán (tại quán / ứng dụng)."
					: "Compare only matching serving size and channel (in-store / delivery app).",
	});

	if (!scopeStale && isFiniteNumber(cp?.assumedPriceVnd)) {
		rows.push({
			code: "price_assumed",
			group: "competitor_price",
			siteId: site.siteId,
			label: vi
				? "Giá bán dự kiến (giả định)"
				: "Expected selling price (assumed)",
			value: cp.assumedPriceVnd,
			unit: vi ? "đồng/món" : "VND/item",
			source: vi ? "Người dùng nhập (kịch bản)" : "User input (scenario)",
			sourceDate: null,
			period: vi ? "theo ngày" : "daily",
			evidenceKind: "assumed",
			sampleSize: null,
			status: "scenario",
			caveat: vi
				? "Kịch bản giả định, không phải giá đã quan sát ngoài thị trường."
				: "Assumed scenario value — not a market observation.",
		});
	}

	const nextStep = !poisLoaded
		? vi
			? "Nạp lớp POI để đếm đúng số đối thủ trong vùng."
			: "Load the POI layer to count competitors inside the radius."
		: obsPrice === null
			? vi
				? "Khảo sát thêm giá bán cùng món, cùng cỡ của các quán đang mở quanh mốc."
				: "Record observed prices for the same item and size at nearby open competitors."
			: thinSample
				? vi
					? "Kiểm tra trực tiếp số quán cùng ngành vì dữ liệu ghi nhận đang mỏng."
					: "Verify live same-industry competitors on site due to thin sample."
				: null;

	return { rows, nextStep };
}

function buildOperationsRows(
	site: EvidenceSiteInput,
	locale: Locale,
	scopeStale: boolean,
): { rows: EvidenceRow[]; nextStep: string | null } {
	const vi = locale === "vi";
	const op = scopeStale ? undefined : site.siteOperations;

	const rentVal = isFiniteNumber(op?.rentVndMonth) ? op.rentVndMonth : null;
	const rentObserved = Boolean(op?.rentObserved) && rentVal !== null;
	const rentStatus: EvidenceStatus =
		rentVal === null ? "not_collected" : rentObserved ? "ok" : "scenario";

	const frontage = isFiniteNumber(op?.frontageM) ? op.frontageM : null;
	const accessChecked = Boolean(op?.accessChecked);
	const accessNote = cleanText(op?.accessNote);
	const windowLabel =
		op?.trafficWindow &&
		/^\d{1,2}:\d{2}\s*[-–—]\s*\d{1,2}:\d{2}$/.test(op.trafficWindow)
			? " · " + op.trafficWindow
			: "";
	const rate = isFiniteNumber(op?.trafficPerHour)
		? " · " +
			op.trafficPerHour.toLocaleString(vi ? "vi-VN" : "en-US", {
				maximumFractionDigits: 1,
			}) +
			(vi ? " lượt/giờ" : " people/hour")
		: "";
	const traffic = isFiniteNumber(op?.trafficCount) ? op.trafficCount : null;
	const trafficMin =
		isFiniteNumber(op?.trafficDurationMinutes) && op.trafficDurationMinutes > 0
			? op.trafficDurationMinutes
			: null;
	const maxOrders = isFiniteNumber(op?.capacityOrdersPerDay)
		? op.capacityOrdersPerDay
		: isFiniteNumber(op?.maxOrdersPerDay)
			? op.maxOrdersPerDay
			: null;
	const breakEven = isFiniteNumber(op?.breakEvenOrdersPerDay)
		? op.breakEvenOrdersPerDay
		: null;
	const capacityShortfall =
		maxOrders !== null && breakEven !== null && maxOrders < breakEven
			? Math.ceil(breakEven - maxOrders)
			: null;

	const rows: EvidenceRow[] = [
		{
			code: "op_rent",
			group: "site_operations",
			siteId: site.siteId,
			label: rentObserved
				? vi
					? "Giá thuê mặt bằng đã xác nhận"
					: "Confirmed monthly rent"
				: vi
					? "Giá thuê mặt bằng (kịch bản)"
					: "Monthly rent (scenario)",
			value: rentVal,
			unit: vi ? "đồng/tháng" : "VND/month",
			source: rentObserved
				? vi
					? "Phiếu khảo sát thực địa"
					: "Fieldwork record"
				: vi
					? "Người dùng nhập (kịch bản)"
					: "User input (scenario)",
			sourceDate: rentObserved ? cleanText(op?.rentObservedDate) : null,
			period: vi ? "theo tháng" : "monthly",
			evidenceKind: rentObserved ? "observed" : "assumed",
			sampleSize: null,
			status: rentStatus,
			caveat:
				rentVal === null
					? vi
						? "Chưa có giá thuê thực tế cho mốc này."
						: "No rent recorded for this site."
					: rentObserved
						? vi
							? "Giá thuê ghi nhận tại thời điểm khảo sát."
							: "Rent observed at survey date."
						: vi
							? "Kịch bản giả định; cần xác minh với chủ mặt bằng."
							: "Scenario assumption; confirm with landlord.",
		},
		{
			code: "op_frontage",
			group: "site_operations",
			siteId: site.siteId,
			label: vi ? "Bề rộng mặt tiền" : "Frontage width",
			value: frontage,
			unit: "m",
			source: vi ? "Phiếu thực địa" : "Fieldwork record",
			sourceDate: null,
			evidenceKind: "observed",
			sampleSize: null,
			status: frontage === null ? "not_collected" : "ok",
			caveat:
				frontage === null
					? vi
						? "Chưa đo mặt tiền thực tế."
						: "Frontage width not measured yet."
					: null,
		},
		{
			code: "op_access",
			group: "site_operations",
			siteId: site.siteId,
			label: vi ? "Lối vào và chỗ dừng xe" : "Access and parking check",
			value: accessChecked
				? (accessNote ?? (vi ? "Đã kiểm tra" : "Checked"))
				: null,
			unit: vi ? "trạng thái" : "status",
			source: vi ? "Phiếu thực địa" : "Fieldwork record",
			sourceDate: null,
			evidenceKind: "observed",
			sampleSize: null,
			status: accessChecked ? "ok" : "not_collected",
			caveat: accessChecked
				? null
				: vi
					? "Chưa kiểm tra lối vào, chỗ quay xe và giao hàng."
					: "Entrance, turning, and delivery access not yet checked.",
		},
		{
			code: "op_traffic",
			group: "site_operations",
			siteId: site.siteId,
			label: trafficMin
				? vi
					? `Lưu lượng người qua (${trafficMin} phút)${windowLabel}`
					: `Footfall count (${trafficMin} min)${windowLabel}`
				: vi
					? "Lưu lượng người qua đường"
					: "Observed footfall",
			value: traffic,
			unit: trafficMin
				? vi
					? `lượt/${trafficMin} phút${rate}`
					: `people/${trafficMin} min${rate}`
				: vi
					? "lượt (chưa rõ phút)"
					: "people (no duration)",
			source: vi ? "Đếm thực địa" : "Field count",
			sourceDate: traffic !== null ? cleanText(op?.trafficObservedDate) : null,
			evidenceKind: "observed",
			sampleSize: op?.trafficSessions ?? null,
			status:
				traffic === null
					? "not_collected"
					: traffic === 0
						? "zero_recorded"
						: "ok",
			caveat:
				traffic === null
					? vi
						? "Chưa đếm lưu lượng theo khung giờ và thời lượng."
						: "No timed footfall count recorded yet."
					: vi
						? "Lưu lượng người qua đường không phải số đơn hàng; không tự nhân tỷ lệ chuyển đổi."
						: "Footfall is not order count; never apply an unverified conversion rate.",
		},
		{
			code: "op_capacity",
			group: "site_operations",
			siteId: site.siteId,
			label: vi ? "Công suất tối đa / Hòa vốn" : "Max capacity / Break-even",
			value:
				maxOrders !== null && breakEven !== null
					? `${formatNumber(maxOrders, locale)} / ${formatNumber(breakEven, locale)}`
					: maxOrders,
			unit: vi ? "đơn/ngày" : "orders/day",
			source: vi ? "Mô hình tài chính kịch bản" : "Scenario finance model",
			sourceDate: null,
			period: vi ? "theo ngày" : "daily",
			evidenceKind: "assumed",
			sampleSize: null,
			status:
				maxOrders === null && breakEven === null
					? "not_collected"
					: op?.isScenarioOnly || !rentObserved
						? "scenario"
						: "ok",
			caveat:
				maxOrders === null
					? vi
						? "Chưa nhập trần công suất phục vụ mỗi ngày."
						: "Daily serving capacity not entered."
					: capacityShortfall !== null && breakEven !== null
						? vi
							? `Công suất tối đa (${formatNumber(maxOrders, locale)} đơn/ngày) thấp hơn ngưỡng hòa vốn (${formatNumber(breakEven, locale)} đơn/ngày), thiếu ${formatNumber(capacityShortfall, locale)} đơn/ngày; tạm hoãn phương án này.`
							: `Max capacity (${formatNumber(maxOrders, locale)} orders/day) is below break-even (${formatNumber(breakEven, locale)} orders/day), short by ${formatNumber(capacityShortfall, locale)} orders/day — defer this option.`
						: vi
							? "Kịch bản vận hành; vượt công suất hòa vốn không đồng nghĩa đảm bảo đủ khách."
							: "Scenario check; clearing break-even capacity does not guarantee demand.",
		},
	];

	const wins = isFiniteNumber(op?.matrixWins) ? op.matrixWins : null;
	const validConfigs = isFiniteNumber(op?.matrixValidConfigs)
		? op.matrixValidConfigs
		: null;
	const ties = isFiniteNumber(op?.matrixTies) ? op.matrixTies : 0;
	const displayName = cleanText(site.slotLabel) ?? site.name;

	rows.push({
		code: "op_matrix_stability",
		group: "site_operations",
		siteId: site.siteId,
		label: vi
			? "Độ ổn định trên ma trận độ nhạy"
			: "Sensitivity matrix stability",
		value:
			wins !== null && validConfigs !== null && validConfigs > 0
				? vi
					? `${displayName} dẫn đầu ở ${wins}/${validConfigs} cấu hình hợp lệ, ${ties} cấu hình hòa`
					: `${displayName} leads in ${wins}/${validConfigs} valid configs, ${ties} tied`
				: null,
		unit: vi ? "cấu hình" : "configs",
		source: vi
			? "Ma trận 4 bán kính × 5 bộ trọng số"
			: "4-radius × 5-weight matrix",
		sourceDate: null,
		evidenceKind: "computed",
		sampleSize: validConfigs,
		formula:
			wins !== null && validConfigs !== null && validConfigs > 0
				? vi
					? "Số cấu hình dẫn đầu / Tổng số cấu hình hợp lệ"
					: "Leading configs / Valid configs"
				: null,
		inputs:
			wins !== null && validConfigs !== null && validConfigs > 0
				? [
						{
							label: vi ? "Cấu hình dẫn đầu" : "Leading configs",
							value: String(wins),
						},
						{
							label: vi ? "Cấu hình hợp lệ" : "Valid configs",
							value: String(validConfigs),
						},
						{
							label: vi ? "Cấu hình hòa" : "Tied configs",
							value: String(ties),
						},
					]
				: null,
		status:
			wins !== null && validConfigs !== null && validConfigs > 0
				? "ok"
				: "not_collected",
		caveat:
			wins !== null && validConfigs !== null && validConfigs > 0
				? vi
					? "Tỷ lệ cấu hình dẫn đầu không phải xác suất thành công kinh doanh."
					: "Leading-config share is not a probability of business success."
				: vi
					? "Chưa đủ dữ liệu để chạy ma trận độ nhạy."
					: "Insufficient data to compute sensitivity matrix.",
	});

	const nextStep =
		rentVal === null || !accessChecked
			? vi
				? "Khảo sát trực tiếp giá thuê, mặt tiền, lối vào và đếm lưu lượng có ghi số phút."
				: "Verify rent, frontage, entrance access, and timed footfall on site."
			: traffic === null
				? vi
					? "Đếm ít nhất 2 lượt lưu lượng cùng khung giờ có ghi thời lượng phút."
					: "Record at least two timed footfall counts."
				: null;

	return { rows, nextStep };
}

/* ---------------------------------------------------------- main builder */

function buildSiteHeadline(
	site: EvidenceSiteInput,
	locale: Locale,
	missingRequiredLayers: readonly string[],
	scoreRaw: number | null,
	scopeStale: boolean,
): {
	headline: string;
	topLimitation: string;
	nextAction: string;
	canDeclareLeader: boolean;
} {
	const vi = locale === "vi";
	const name = cleanText(site.slotLabel)
		? `${site.slotLabel} · ${site.name}`
		: site.name;
	const poisLoaded = site.territory?.layersLoaded?.pois ?? true;
	const roadsLoaded = site.territory?.layersLoaded?.roads ?? true;
	const blockers = [...missingRequiredLayers];
	if (!poisLoaded && !blockers.includes("pois")) blockers.push("pois");
	if (!roadsLoaded && !blockers.includes("roads")) blockers.push("roads");

	const blockerLabels = blockers.map((blocker) => {
		if (blocker === "pois") return vi ? "lớp POI" : "POI layer";
		if (blocker === "roads") return vi ? "lớp đường" : "road layer";
		return blocker;
	});

	if (blockers.length > 0 || scoreRaw === null) {
		return {
			headline: vi
				? `${name}: Chưa đủ dữ liệu bắt buộc để xếp hạng hoặc công bố điểm dẫn đầu.`
				: `${name}: Missing required layers to rank or declare a leader.`,
			topLimitation: vi
				? `Thiếu dữ liệu: ${blockerLabels.join(", ") || "điểm tổng hợp"}.`
				: `Missing data: ${blockerLabels.join(", ") || "composite score"}.`,
			nextAction: vi
				? "Nạp đầy đủ lớp đường và POI trước khi so sánh xếp hạng."
				: "Load required road and POI layers before comparing ranks.",
			canDeclareLeader: false,
		};
	}

	const capacity =
		!scopeStale && isFiniteNumber(site.siteOperations?.capacityOrdersPerDay)
			? site.siteOperations.capacityOrdersPerDay
			: !scopeStale && isFiniteNumber(site.siteOperations?.maxOrdersPerDay)
				? site.siteOperations.maxOrdersPerDay
				: null;
	const breakEven =
		!scopeStale && isFiniteNumber(site.siteOperations?.breakEvenOrdersPerDay)
			? site.siteOperations.breakEvenOrdersPerDay
			: null;
	if (capacity !== null && breakEven !== null && capacity < breakEven) {
		const shortfall = Math.ceil(breakEven - capacity);
		return {
			headline: vi
				? `${name}: Công suất tối đa (${formatNumber(capacity, locale)} đơn/ngày) thấp hơn ngưỡng hòa vốn (${formatNumber(breakEven, locale)} đơn/ngày). Tạm hoãn.`
				: `${name}: Max capacity (${formatNumber(capacity, locale)} orders/day) is below break-even (${formatNumber(breakEven, locale)} orders/day) — deferred.`,
			topLimitation: vi
				? `Công suất tối đa (${formatNumber(capacity, locale)} đơn/ngày) thấp hơn ngưỡng hòa vốn (${formatNumber(breakEven, locale)} đơn/ngày), thiếu ${formatNumber(shortfall, locale)} đơn/ngày.`
				: `Max capacity (${formatNumber(capacity, locale)} orders/day) is below break-even (${formatNumber(breakEven, locale)} orders/day), short by ${formatNumber(shortfall, locale)} orders/day.`,
			nextAction: vi
				? `Xem xét lại giá bán/chi phí hoặc tìm mặt bằng đạt công suất tối thiểu ${formatNumber(Math.ceil(breakEven), locale)} đơn/ngày.`
				: `Revisit pricing/costs or seek a site with at least ${formatNumber(Math.ceil(breakEven), locale)} orders/day capacity.`,
			canDeclareLeader: false,
		};
	}

	const sameInd = site.competitorPrice?.sameIndustryCount;
	const thinSample = Boolean(site.competitorPrice?.thinSample);
	const hasRent =
		!scopeStale && isFiniteNumber(site.siteOperations?.rentVndMonth);
	const hasTraffic =
		!scopeStale && isFiniteNumber(site.siteOperations?.trafficCount);

	const compText = isFiniteNumber(sameInd)
		? vi
			? `Trong vòng bán kính ghi nhận ${countLabel(sameInd, "điểm cùng ngành", "same-industry points", locale)}.`
			: `Recorded ${countLabel(sameInd, "điểm cùng ngành", "same-industry points", locale)} inside the radius.`
		: vi
			? "Chưa có số đối thủ cùng ngành."
			: "Same-industry count unavailable.";

	const topLimitation = scopeStale
		? vi
			? "Phạm vi đã thay đổi; khảo sát cũ đã bị tách khỏi đánh giá hiện hành."
			: "Scope changed; prior observations were excluded from this assessment."
		: thinSample
			? vi
				? "Mẫu cạnh tranh mỏng. Cần kiểm chứng các quán đang mở thực tế."
				: "Thin competitor sample — verify live open competitors on site."
			: !hasRent || !hasTraffic
				? vi
					? "Thiếu dữ liệu thực địa về giá thuê hoặc lưu lượng người qua lại."
					: "Missing field evidence on rent or footfall."
				: vi
					? "Các cơ sở mẫu chưa xác minh pháp nhân; chỉ dùng để sàng lọc."
					: "Sample establishments are unverified legal entities; screening use only.";

	return {
		headline: vi
			? `Ưu tiên khảo sát ${name}. ${compText}`
			: `Prioritize surveying ${name}. ${compText}`,
		topLimitation,
		nextAction: vi
			? "Kiểm tra trực tiếp đối thủ đang mở, giá thuê, lối vào và lượng người qua lại."
			: "Verify live competitors, rent, entrance access, and footfall on site.",
		canDeclareLeader: true,
	};
}

export function buildEvidenceSummary(
	input: EvidenceSummaryInput,
): EvidenceSummary {
	const { locale, scope, exportedAt } = input;
	const scopeKey = buildEvidenceScopeKey(scope);
	const sites: Record<string, EvidenceSiteSummary> = {};
	const siteOrder: string[] = [];

	for (const site of input.sites) {
		const scopeStale =
			typeof site.scopeKey === "string" &&
			site.scopeKey.trim().length > 0 &&
			site.scopeKey !== scopeKey;
		const datasetDate = cleanText(site.territory?.datasetDate);

		const territory = buildTerritoryRows(site, locale, scope, datasetDate);
		const customer = buildCustomerRows(site, locale, scopeStale);
		const competitorPrice = buildCompetitorPriceRows(
			site,
			locale,
			scopeStale,
			scope.radiusKm,
		);
		const operations = buildOperationsRows(site, locale, scopeStale);

		const groupResults: Record<
			EvidenceGroupKey,
			{ rows: EvidenceRow[]; nextStep: string | null }
		> = {
			territory_population: territory,
			customer,
			competitor_price: competitorPrice,
			site_operations: operations,
		};

		const groups: EvidenceGroupSummary[] = EVIDENCE_GROUP_ORDER.map((key) => {
			const g = groupResults[key];
			return {
				key,
				title: GROUP_TITLES[locale][key],
				rows: g.rows,
				missingCount: g.rows.filter((r) => isMissingStatus(r.status)).length,
				hasScenarioOnly: g.rows.some((r) => r.status === "scenario"),
				nextStep: g.nextStep,
			};
		});

		const rows = groups.flatMap((g) => g.rows);
		const missingRequiredLayers =
			site.siteOperations?.missingRequiredLayers ?? [];
		const scoreRaw = isFiniteNumber(site.siteOperations?.scoreRaw)
			? site.siteOperations.scoreRaw
			: null;
		const header = buildSiteHeadline(
			site,
			locale,
			missingRequiredLayers,
			scoreRaw,
			scopeStale,
		);

		sites[site.siteId] = {
			siteId: site.siteId,
			slotLabel: cleanText(site.slotLabel),
			name: site.name,
			...header,
			groups,
			rows,
		};
		siteOrder.push(site.siteId);
	}

	return {
		scopeKey,
		datasetVersion: scope.datasetVersion,
		formulaVersion: scope.formulaVersion ?? null,
		exportedAt: cleanText(exportedAt),
		sites,
		siteOrder,
	};
}

export function getSiteEvidence(
	summary: EvidenceSummary,
	siteId: string,
): EvidenceSiteSummary | null {
	return Object.hasOwn(summary.sites, siteId) ? summary.sites[siteId] : null;
}
