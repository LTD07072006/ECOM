"use client";

import {
	type FormEvent,
	useEffect,
	useId,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	buildPositioningScatterData,
	summarizeCompetitorMatrix,
} from "./competitor-matrix";
import {
	classifySampleTier,
	computeCustomerCrossTabs,
	computeNpsSummary,
	computeResponseRate,
	computeVanWestendorpPsm,
	computeWtpDemandCurve,
	type CrossTabEntry,
	FIELD_TARGET_SAMPLE,
	formatTradeoffChoiceLabel,
	summarizeThemeTags,
} from "./customer-analytics";
import {
	compareObservationOrder,
	isValidHueObservedAt,
	parseHueObservedAt,
	parseHueTimeWindow,
	toVnDateOnly,
} from "./date-time";
import { buildTrafficSummary, todayVnIsoDate } from "./evidence-selector";
import {
	CompetitorPositioningChart,
	VanWestendorpChart,
	WtpDemandCurveChart,
} from "./ResearchCharts";
import {
	applySurveysImport,
	COMPETITOR_OPERATING_STATUSES,
	COMPETITOR_PRICE_TIERS,
	COMPETITOR_RATING_PLATFORMS,
	type CompetitorOperatingStatus,
	type CompetitorPriceTier,
	type CompetitorProfileRecord,
	type CompetitorRatingPlatform,
	CUSTOMER_SEGMENTS,
	type CustomerSegment,
	type CustomerSurveyRecord,
	computeSamplePlanProgress,
	computeTrafficRatePerHour,
	createDefaultSamplePlan,
	deleteObservation,
	exportSurveysJson,
	filterObservationsByScope,
	getInterviewGuide,
	type ObservationSourceType,
	type PriceObservationRecord,
	type PriceTradeoffChoice,
	type PriceVerificationMethod,
	type PrimaryObservation,
	type PurchaseChannel,
	previewSurveysImport,
	type SamplePlanTarget,
	type SurveyDayType,
	type SurveysImportPreview,
	type SurveyTimeSlot,
	summarizeCheckedCompetitors,
	summarizeCustomerSurvey,
	summarizePriceObservations,
	type TrafficCountRecord,
	upsertObservation,
} from "./surveys";
import type { Locale } from "./types";
import "./research-flow.css";

type SurveyTab = "customer" | "price" | "traffic";

export type PrimarySurveyPanelProps = {
	locale: Locale;
	researchId: string;
	siteId: string;
	siteName: string;
	records: readonly PrimaryObservation[];
	minSample: number;
	consent: boolean;
	onChange: (nextRecords: PrimaryObservation[]) => void;
	onConsentChange?: (consent: boolean) => void;
	saveStatus?: "memory" | "pending" | "saved" | "failed";
	/** Optional custom sample plan targets. Defaults to current site × weekday/weekend × 3 slots. */
	samplePlan?: readonly SamplePlanTarget[];
	/** Optional full records list across sites when tracking a multi-site sample plan. */
	allSiteRecords?: readonly PrimaryObservation[];
	/** Optional count of rejected rows from storage/batch diagnostics. */
	rejectedCount?: number;
	/** Optional rejected rows details from storage/batch diagnostics. */
	rejectedReasons?: readonly { id: string | null; reason: string }[];
	/** Optional list of known map POI IDs to classify checked competitors vs outside-map shops. */
	mapPoiIds?: readonly string[];
	/** Optional nearby POIs for matching competitor price observations to map entries. */
	nearbyPois?: readonly { id: string; name: string; distanceM?: number }[];
	/** Optional industry key for industry-aware Q4 trade-off labels and interview guide. */
	industry?: string;
};

type PricePanelMode = "quotes" | "profiles";

const PURPOSE_PRESETS_VI = [
	"Đi làm",
	"Học tập",
	"Du lịch",
	"Gặp gỡ",
	"Mang đi",
] as const;
const PURPOSE_PRESETS_EN = [
	"Work",
	"Study",
	"Tourism",
	"Meetup",
	"Takeaway",
] as const;
const THEME_TAG_PRESETS_VI = [
	"Giá hợp lý",
	"Vị trí thuận tiện",
	"Không gian đẹp",
	"Chỗ đậu xe",
	"Phục vụ nhanh",
] as const;
const THEME_TAG_PRESETS_EN = [
	"Fair price",
	"Convenient spot",
	"Nice ambience",
	"Parking",
	"Fast service",
] as const;
const SERVING_SIZE_PRESETS = ["S", "M", "L", "350ml", "500ml"] as const;
const DEFAULT_TRAFFIC_WINDOW = "08:00-08:15";
const DEFAULT_TRAFFIC_DURATION = "15";

function makeObservationId(kind: PrimaryObservation["kind"]): string {
	return `${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function segmentLabel(seg: CustomerSegment, isVi: boolean): string {
	switch (seg) {
		case "local_resident":
			return isVi ? "Người dân địa phương" : "Local resident";
		case "student":
			return isVi ? "Sinh viên / học sinh" : "Student";
		case "office_worker":
			return isVi ? "Nhân viên văn phòng" : "Office worker";
		case "domestic_tourist":
			return isVi ? "Khách du lịch nội địa" : "Domestic tourist";
		case "international_tourist":
			return isVi ? "Khách quốc tế" : "International tourist";
	}
}

function operatingStatusLabel(
	status: CompetitorOperatingStatus,
	isVi: boolean,
): string {
	if (status === "open") return isVi ? "Đang hoạt động" : "Open";
	if (status === "temporarily_closed") {
		return isVi ? "Tạm đóng cửa" : "Temporarily closed";
	}
	return isVi ? "Đóng cửa vĩnh viễn" : "Permanently closed";
}

function priceTierLabel(tier: CompetitorPriceTier, isVi: boolean): string {
	switch (tier) {
		case "budget":
			return isVi ? "Bình dân" : "Budget";
		case "mid":
			return isVi ? "Trung cấp" : "Mid-range";
		case "specialty":
			return isVi ? "Đặc sản / Specialty" : "Specialty";
		case "premium":
			return isVi ? "Cao cấp" : "Premium";
	}
}

function ratingPlatformLabel(
	platform: CompetitorRatingPlatform,
	isVi: boolean,
): string {
	switch (platform) {
		case "google_maps":
			return "Google Maps";
		case "foody":
			return "Foody";
		case "shopee_food":
			return "ShopeeFood";
		case "tripadvisor":
			return "TripAdvisor";
		case "booking":
			return "Booking.com";
		case "other":
			return isVi ? "Khác" : "Other";
	}
}

function parseThemeTags(raw: string): string[] {
	const seen = new Set<string>();
	const result: string[] = [];
	for (const part of raw.split(",")) {
		const trimmed = part.trim();
		if (!trimmed) continue;
		const key = trimmed.toLocaleLowerCase("vi-VN");
		if (seen.has(key)) continue;
		seen.add(key);
		result.push(trimmed);
	}
	return result;
}

function formatCrossTabKey(key: string, isVi: boolean): string {
	if (key === "unspecified") return isVi ? "Chưa ghi" : "Unspecified";
	if (key === "in_store") return isVi ? "Tại quán" : "In store";
	if (key === "app") return isVi ? "Ứng dụng" : "App";
	if (
		key === "local_resident" ||
		key === "student" ||
		key === "office_worker" ||
		key === "domestic_tourist" ||
		key === "international_tourist"
	) {
		return segmentLabel(key, isVi);
	}
	const slotParts = key.split("_");
	if (slotParts.length === 2) {
		const [dt, slot] = slotParts;
		if (
			(dt === "weekday" || dt === "weekend") &&
			(slot === "morning" || slot === "midday" || slot === "evening")
		) {
			return `${dayTypeLabel(dt, isVi)} · ${timeSlotLabel(slot, isVi)}`;
		}
	}
	return key;
}

function parseOptionalNumber(raw: string): number | null {
	const trimmed = raw.trim();
	if (!trimmed) return null;
	const parsed = Number(trimmed);
	return Number.isFinite(parsed) ? parsed : null;
}

function parseRequiredNumber(raw: string): number {
	const trimmed = raw.trim();
	if (!trimmed) return Number.NaN;
	return Number(trimmed);
}

function dayTypeLabel(dayType: SurveyDayType, isVi: boolean): string {
	if (dayType === "weekday") return isVi ? "Ngày thường" : "Weekday";
	return isVi ? "Cuối tuần" : "Weekend";
}

function timeSlotLabel(slot: SurveyTimeSlot, isVi: boolean): string {
	if (slot === "morning") return isVi ? "Sáng" : "Morning";
	if (slot === "midday") return isVi ? "Trưa" : "Midday";
	return isVi ? "Tối" : "Evening";
}

function channelLabel(channel: PurchaseChannel, isVi: boolean): string {
	if (channel === "app") return isVi ? "Ứng dụng" : "App";
	return isVi ? "Tại quán" : "In store";
}

function sourceTypeLabel(
	sourceType: ObservationSourceType,
	isVi: boolean,
): string {
	switch (sourceType) {
		case "field":
			return isVi ? "Tại chỗ" : "Field";
		case "remote_interview":
			return isVi ? "Phỏng vấn từ xa" : "Remote interview";
		case "group_summary":
			return isVi ? "Tổng hợp nhóm" : "Group summary";
		case "public_menu":
			return isVi ? "Menu công khai" : "Public menu";
		default:
			return isVi ? "Nguồn khác" : "Other source";
	}
}

function observationKindLabel(
	kind: PrimaryObservation["kind"],
	isVi: boolean,
): string {
	switch (kind) {
		case "customer":
			return isVi ? "Khảo sát khách" : "Customer survey";
		case "price":
			return isVi ? "Quan sát giá" : "Price observation";
		case "competitor_profile":
			return isVi ? "Hồ sơ đối thủ" : "Competitor profile";
		case "traffic":
			return isVi ? "Lưu lượng" : "Traffic count";
	}
}

function summarizeObservationForDiff(
	record: PrimaryObservation,
	numberFmt: Intl.NumberFormat,
	isVi: boolean,
): string {
	const date = toVnDateOnly(record.observedAt) ?? record.observedAt;
	if (record.kind === "customer") {
		const parts = [
			date,
			record.purpose || (isVi ? "Khảo sát" : "Survey"),
			`${record.validCount}/${record.askedCount}`,
		];
		if (record.recentSpendVnd !== null) {
			parts.push(`${numberFmt.format(record.recentSpendVnd)} đ`);
		}
		if (record.willingnessToPayVnd != null) {
			parts.push(`WTP ${numberFmt.format(record.willingnessToPayVnd)} đ`);
		}
		if (record.tradeoffChoice) {
			parts.push(
				formatTradeoffChoiceLabel(record.tradeoffChoice, isVi ? "vi" : "en"),
			);
		}
		return parts.join(" · ");
	}
	if (record.kind === "price") {
		if (record.closedShop) {
			return [
				date,
				record.shopName,
				isVi ? "Đã đóng cửa" : "Closed",
				record.matchedPoiId ? `POI ${record.matchedPoiId}` : null,
			]
				.filter(Boolean)
				.join(" · ");
		}
		return [
			date,
			record.shopName,
			`${record.itemName} (${record.servingSize})`,
			channelLabel(record.channel, isVi),
			`${numberFmt.format(record.regularPriceVnd)} đ`,
		].join(" · ");
	}
	if (record.kind === "competitor_profile") {
		return [
			date,
			record.shopName,
			operatingStatusLabel(record.operatingStatus, isVi),
			priceTierLabel(record.priceTier, isVi),
			`${numberFmt.format(record.typicalPriceVnd)} đ`,
		].join(" · ");
	}
	if (record.kind === "traffic") {
		return [
			date,
			record.timeWindow,
			`${numberFmt.format(record.peopleCount)} ${isVi ? "người" : "people"}`,
			record.durationMinutes === null
				? isVi
					? "thiếu phút"
					: "missing min"
				: `${record.durationMinutes} ${isVi ? "phút" : "min"}`,
		].join(" · ");
	}
	const _exhaustive: never = record;
	return String(_exhaustive);
}

export function PrimarySurveyPanel({
	locale,
	researchId,
	siteId,
	siteName,
	records,
	minSample,
	consent,
	onChange,
	saveStatus,
	onConsentChange,
	samplePlan,
	allSiteRecords,
	rejectedCount,
	rejectedReasons,
	mapPoiIds,
	nearbyPois,
	industry,
}: PrimarySurveyPanelProps) {
	const isVi = locale === "vi";
	const drawerRef = useRef<HTMLDialogElement>(null);
	const panelRef = useRef<HTMLElement>(null);
	const drawerId = useId();
	const drawerTitle = isVi ? "Thu thập sơ cấp" : "Primary collection";
	const guide = getInterviewGuide(locale, industry);
	const purposePresets = isVi ? PURPOSE_PRESETS_VI : PURPOSE_PRESETS_EN;
	const themeTagPresets = isVi ? THEME_TAG_PRESETS_VI : THEME_TAG_PRESETS_EN;

	const [activeTab, setActiveTab] = useState<SurveyTab>("customer");
	const [priceMode, setPriceMode] = useState<PricePanelMode>("quotes");
	const [profileXAxis, setProfileXAxis] = useState<"distanceM" | "ratingScore">(
		"distanceM",
	);
	const [error, setError] = useState<string | null>(null);
	const [editingId, setEditingId] = useState<string | null>(null);

	// Customer form state
	const [custPurpose, setCustPurpose] = useState("");
	const [custFreq, setCustFreq] = useState("");
	const [custSpend, setCustSpend] = useState("");
	const [custWtp, setCustWtp] = useState("");
	const [custChannel, setCustChannel] = useState<PurchaseChannel | "">(
		"in_store",
	);
	const [custTradeoff, setCustTradeoff] = useState<PriceTradeoffChoice | "">(
		"",
	);
	const [custTradeoffReason, setCustTradeoffReason] = useState("");
	const [custValidCount, setCustValidCount] = useState("1");
	const [custAskedCount, setCustAskedCount] = useState("1");
	const [custSourceType, setCustSourceType] =
		useState<ObservationSourceType>("field");
	const [custSampling, setCustSampling] = useState("");
	const [custDate, setCustDate] = useState(todayVnIsoDate);
	const [custDayType, setCustDayType] = useState<SurveyDayType | "">("weekday");
	const [custTimeSlot, setCustTimeSlot] = useState<SurveyTimeSlot | "">(
		"morning",
	);
	const [custNote, setCustNote] = useState("");
	const [custSegment, setCustSegment] = useState<CustomerSegment | "">("");
	const [custNps, setCustNps] = useState("");
	const [custThemeTags, setCustThemeTags] = useState("");
	const [custPsmTooCheap, setCustPsmTooCheap] = useState("");
	const [custPsmBargain, setCustPsmBargain] = useState("");
	const [custPsmExpensive, setCustPsmExpensive] = useState("");
	const [custPsmTooExpensive, setCustPsmTooExpensive] = useState("");

	// Price form state
	const [priceShop, setPriceShop] = useState("");
	const [priceItem, setPriceItem] = useState("");
	const [priceSize, setPriceSize] = useState("M");
	const [priceChannel, setPriceChannel] = useState<PurchaseChannel>("in_store");
	const [priceRegular, setPriceRegular] = useState("");
	const [pricePromo, setPricePromo] = useState("");
	const [pricePromoCond, setPricePromoCond] = useState("");
	const [priceSourceNote, setPriceSourceNote] = useState("");
	const [priceSourceType, setPriceSourceType] =
		useState<ObservationSourceType>("public_menu");
	const [priceVerifyMethod, setPriceVerifyMethod] = useState<
		PriceVerificationMethod | ""
	>("public_menu");
	const [priceOutsideMap, setPriceOutsideMap] = useState(false);
	const [priceMatchedPoiId, setPriceMatchedPoiId] = useState("");
	const [priceClosedShop, setPriceClosedShop] = useState(false);
	const [priceDate, setPriceDate] = useState(todayVnIsoDate);

	// Competitor profile form state
	const [profShop, setProfShop] = useState("");
	const [profMatchedPoiId, setProfMatchedPoiId] = useState("");
	const [profOutsideMap, setProfOutsideMap] = useState(false);
	const [profStatus, setProfStatus] =
		useState<CompetitorOperatingStatus>("open");
	const [profPriceTier, setProfPriceTier] =
		useState<CompetitorPriceTier>("mid");
	const [profTypicalPrice, setProfTypicalPrice] = useState("");
	const [profSeating, setProfSeating] = useState("");
	const [profOccupancy, setProfOccupancy] = useState("");
	const [profRating, setProfRating] = useState("");
	const [profReviewCount, setProfReviewCount] = useState("");
	const [profPlatform, setProfPlatform] = useState<
		CompetitorRatingPlatform | ""
	>("");
	const [profDistanceM, setProfDistanceM] = useState("");
	const [profUsp, setProfUsp] = useState("");
	const [profWeakness, setProfWeakness] = useState("");
	const [profDate, setProfDate] = useState(todayVnIsoDate);

	// Traffic form state
	const [trafficDate, setTrafficDate] = useState(todayVnIsoDate);
	const [trafficWindow, setTrafficWindow] = useState(DEFAULT_TRAFFIC_WINDOW);
	const [trafficDuration, setTrafficDuration] = useState(
		DEFAULT_TRAFFIC_DURATION,
	);
	const [trafficDirection, setTrafficDirection] = useState("");
	const [trafficStand, setTrafficStand] = useState("");
	const [trafficWeather, setTrafficWeather] = useState("");
	const [trafficPeople, setTrafficPeople] = useState("");
	const [trafficAnomaly, setTrafficAnomaly] = useState("");

	// JSON Export / Import state
	const [includePrivateNotes, setIncludePrivateNotes] = useState(false);
	const [exportAllSites, setExportAllSites] = useState(true);
	const [copyStatus, setCopyStatus] = useState<string | null>(null);
	const [exportJsonText, setExportJsonText] = useState("");
	const [importJsonText, setImportJsonText] = useState("");
	const [importPreview, setImportPreview] =
		useState<SurveysImportPreview | null>(null);
	const [conflictStrategy, setConflictStrategy] = useState<
		"keep_existing" | "replace_conflicts"
	>("keep_existing");

	const scopedRecords = useMemo(
		() => filterObservationsByScope(records, { researchId, siteId }),
		[records, researchId, siteId],
	);
	const customerRows = useMemo(
		() =>
			scopedRecords.filter(
				(item): item is CustomerSurveyRecord => item.kind === "customer",
			),
		[scopedRecords],
	);
	const priceRows = useMemo(
		() =>
			scopedRecords.filter(
				(item): item is PriceObservationRecord => item.kind === "price",
			),
		[scopedRecords],
	);
	const competitorProfileRows = useMemo(
		() =>
			scopedRecords.filter(
				(item): item is CompetitorProfileRecord =>
					item.kind === "competitor_profile",
			),
		[scopedRecords],
	);
	const trafficRows = useMemo(
		() =>
			scopedRecords.filter(
				(item): item is TrafficCountRecord => item.kind === "traffic",
			),
		[scopedRecords],
	);

	const trafficSummary = useMemo(
		() => buildTrafficSummary(trafficRows),
		[trafficRows],
	);
	const orderedTrafficRows = useMemo(
		() => [...trafficRows].sort((a, b) => compareObservationOrder(b, a)),
		[trafficRows],
	);
	const invalidDateRecords = useMemo(
		() => scopedRecords.filter((row) => !isValidHueObservedAt(row.observedAt)),
		[scopedRecords],
	);
	const customerSummary = useMemo(
		() => summarizeCustomerSurvey(scopedRecords, minSample),
		[scopedRecords, minSample],
	);
	const sampleTier = useMemo(
		() =>
			classifySampleTier(
				customerSummary.individualValidCount,
				minSample,
				FIELD_TARGET_SAMPLE,
			),
		[customerSummary.individualValidCount, minSample],
	);
	const responseRate = useMemo(
		() => computeResponseRate(scopedRecords),
		[scopedRecords],
	);
	const crossTabs = useMemo(
		() => computeCustomerCrossTabs(scopedRecords, minSample),
		[scopedRecords, minSample],
	);
	const wtpDemandCurve = useMemo(
		() => computeWtpDemandCurve(scopedRecords, minSample),
		[scopedRecords, minSample],
	);
	const vanWestendorp = useMemo(
		() => computeVanWestendorpPsm(scopedRecords, minSample),
		[scopedRecords, minSample],
	);
	const npsSummary = useMemo(
		() => computeNpsSummary(scopedRecords, minSample),
		[scopedRecords, minSample],
	);
	const themeTagsSummary = useMemo(
		() => summarizeThemeTags(scopedRecords),
		[scopedRecords],
	);
	const priceGroups = useMemo(
		() => summarizePriceObservations(scopedRecords),
		[scopedRecords],
	);
	const checkedCompetitors = useMemo(
		() => summarizeCheckedCompetitors(scopedRecords, mapPoiIds),
		[scopedRecords, mapPoiIds],
	);
	const competitorMatrix = useMemo(
		() => summarizeCompetitorMatrix(competitorProfileRows, priceRows),
		[competitorProfileRows, priceRows],
	);
	const positioningScatter = useMemo(
		() =>
			buildPositioningScatterData(competitorProfileRows, {
				xAxis: profileXAxis,
			}),
		[competitorProfileRows, profileXAxis],
	);
	const poiOptions = useMemo(() => {
		if (nearbyPois && nearbyPois.length > 0) return nearbyPois;
		if (mapPoiIds && mapPoiIds.length > 0) {
			return mapPoiIds
				.map((id) => id.trim())
				.filter((id) => id.length > 0)
				.map((id) => ({ id, name: id }));
		}
		return [];
	}, [nearbyPois, mapPoiIds]);

	const effectiveSamplePlan = useMemo(
		() => samplePlan ?? createDefaultSamplePlan([siteId], 5),
		[samplePlan, siteId],
	);
	const planProgress = useMemo(
		() =>
			computeSamplePlanProgress(
				effectiveSamplePlan,
				allSiteRecords ?? scopedRecords,
			),
		[effectiveSamplePlan, allSiteRecords, scopedRecords],
	);

	const effectiveRejectedCount = rejectedCount ?? rejectedReasons?.length ?? 0;
	const refusalCount = Math.max(
		0,
		customerSummary.individualAskedCount - customerSummary.individualValidCount,
	);
	const planPercent =
		planProgress.totalTarget > 0
			? Math.min(
					100,
					Math.round(
						(planProgress.totalAchieved / planProgress.totalTarget) * 100,
					),
				)
			: 0;

	const numberFmt = useMemo(
		() => new Intl.NumberFormat(isVi ? "vi-VN" : "en-US"),
		[isVi],
	);

	function resetEditing() {
		setEditingId(null);
		setError(null);
		setCustTradeoff("");
		setCustSegment("");
		setCustNps("");
		setCustThemeTags("");
		setCustPsmTooCheap("");
		setCustPsmBargain("");
		setCustPsmExpensive("");
		setCustPsmTooExpensive("");
		setPriceMatchedPoiId("");
		setPriceClosedShop(false);
		setProfMatchedPoiId("");
		setProfOutsideMap(false);
		setProfStatus("open");
		setProfPriceTier("mid");
		setProfTypicalPrice("");
		setProfSeating("");
		setProfOccupancy("");
		setProfRating("");
		setProfReviewCount("");
		setProfPlatform("");
		setProfDistanceM("");
		setProfUsp("");
		setProfWeakness("");
		setTrafficWindow(DEFAULT_TRAFFIC_WINDOW);
		setTrafficDuration(DEFAULT_TRAFFIC_DURATION);
	}

	// biome-ignore lint/correctness/useExhaustiveDependencies: reset edit state whenever scope changes
	useEffect(() => {
		setEditingId(null);
		setError(null);
	}, [researchId, siteId]);

	function trafficWindowErrorMessage(
		reason: string | null,
		isVi: boolean,
	): string {
		if (reason === "cross_midnight_ambiguous") {
			return isVi
				? "Khung giờ qua nửa đêm cần ghi rõ ngày kết thúc (ví dụ 2026-12-22 22:00–2026-12-23 01:00) hoặc tách ca; giờ theo giờ Việt Nam (UTC+7)."
				: "An overnight time window needs an explicit end date (e.g. 2026-12-22 22:00–2026-12-23 01:00) or split into two sessions; times follow Vietnam time (UTC+7).";
		}
		if (reason === "start_date_mismatch") {
			return isVi
				? "Ngày bắt đầu trong khung giờ phải trùng ngày quan sát tại Huế."
				: "The time window start date must match the Hue observation date.";
		}
		if (reason === "zero_length_window" || reason === "end_before_start") {
			return isVi
				? "Khung giờ phải có độ dài dương (giờ kết thúc sau giờ bắt đầu)."
				: "The time window must have a positive length (end after start).";
		}
		return isVi
			? "Khung giờ không hợp lệ. Dùng HH:mm-HH:mm (cùng ngày, kết thúc sau bắt đầu) hoặc ghi rõ ngày kết thúc cho ca qua nửa đêm."
			: "Invalid time window. Use HH:mm-HH:mm (same day, end after start) or explicit end dates for overnight sessions.";
	}

	function handleSaveCustomer(event: FormEvent) {
		event.preventDefault();
		const observedDate = custDate;
		if (!parseHueObservedAt(observedDate)) {
			setError(
				isVi
					? "Ngày quan sát không hợp lệ (cần ngày lịch YYYY-MM-DD)."
					: "Invalid observation date (expected a valid YYYY-MM-DD calendar date).",
			);
			return;
		}
		const validCount = parseRequiredNumber(custValidCount);
		const askedCount = parseRequiredNumber(custAskedCount);
		const parsedThemeTags = parseThemeTags(custThemeTags);
		const parsedNps = parseOptionalNumber(custNps);
		const parsedPsmTc = parseOptionalNumber(custPsmTooCheap);
		const parsedPsmBg = parseOptionalNumber(custPsmBargain);
		const parsedPsmEx = parseOptionalNumber(custPsmExpensive);
		const parsedPsmTe = parseOptionalNumber(custPsmTooExpensive);
		const record: CustomerSurveyRecord = {
			kind: "customer",
			id: editingId ?? makeObservationId("customer"),
			researchId,
			siteId,
			observedAt: observedDate,
			sourceType: custSourceType,
			consentSaved: consent,
			purpose: custPurpose.trim(),
			weeklyFrequency: parseOptionalNumber(custFreq),
			recentSpendVnd: parseOptionalNumber(custSpend),
			willingnessToPayVnd: parseOptionalNumber(custWtp),
			channel: custChannel || null,
			tradeoffChoice: custTradeoff || null,
			tradeoffReason: custTradeoffReason.trim() || null,
			validCount,
			askedCount,
			samplingMethod: custSampling.trim(),
			dayType: custDayType || null,
			timeSlot: custTimeSlot || null,
			interviewSummaryNote: custNote.trim() || null,
			...(custSegment ? { customerSegment: custSegment } : {}),
			...(parsedThemeTags.length > 0 ? { themeTags: parsedThemeTags } : {}),
			...(parsedNps !== null ? { incumbentNps: parsedNps } : {}),
			...(parsedPsmTc !== null ? { psmTooCheapVnd: parsedPsmTc } : {}),
			...(parsedPsmBg !== null ? { psmBargainVnd: parsedPsmBg } : {}),
			...(parsedPsmEx !== null ? { psmExpensiveVnd: parsedPsmEx } : {}),
			...(parsedPsmTe !== null ? { psmTooExpensiveVnd: parsedPsmTe } : {}),
		};
		const result = upsertObservation(records, record);
		if (!result.ok) {
			setError(result.error);
			return;
		}
		onChange(result.records);
		setCustPurpose("");
		setCustFreq("");
		setCustSpend("");
		setCustWtp("");
		setCustTradeoffReason("");
		setCustNote("");
		setCustValidCount("1");
		setCustAskedCount("1");
		resetEditing();
	}

	function handleSavePrice(event: FormEvent) {
		event.preventDefault();
		const observedDate = priceDate;
		if (!parseHueObservedAt(observedDate)) {
			setError(
				isVi
					? "Ngày quan sát không hợp lệ (cần ngày lịch YYYY-MM-DD)."
					: "Invalid observation date (expected a valid YYYY-MM-DD calendar date).",
			);
			return;
		}
		const regularPriceVnd =
			priceClosedShop && !priceRegular.trim()
				? 0
				: parseRequiredNumber(priceRegular);
		const record: PriceObservationRecord = {
			kind: "price",
			id: editingId ?? makeObservationId("price"),
			researchId,
			siteId,
			observedAt: observedDate,
			sourceType: priceSourceType,
			consentSaved: consent,
			shopName: priceShop.trim(),
			itemName: priceItem.trim(),
			servingSize: priceSize.trim(),
			channel: priceChannel,
			regularPriceVnd,
			promoPriceVnd: priceClosedShop ? null : parseOptionalNumber(pricePromo),
			promoCondition: priceClosedShop ? null : pricePromoCond.trim() || null,
			sourceNote: priceSourceNote.trim(),
			verificationMethod: priceVerifyMethod || null,
			outsideMapList: priceOutsideMap,
			matchedPoiId: priceOutsideMap ? null : priceMatchedPoiId.trim() || null,
			...(priceClosedShop ? { closedShop: true } : {}),
		};
		const result = upsertObservation(records, record);
		if (!result.ok) {
			setError(result.error);
			return;
		}
		onChange(result.records);
		setPriceShop("");
		setPriceItem("");
		setPriceRegular("");
		setPricePromo("");
		setPricePromoCond("");
		setPriceSourceNote("");
		setPriceOutsideMap(false);
		setPriceMatchedPoiId("");
		setPriceClosedShop(false);
		resetEditing();
	}

	function handleSaveCompetitorProfile(event: FormEvent) {
		event.preventDefault();
		const observedDate = profDate;
		if (!parseHueObservedAt(observedDate)) {
			setError(
				isVi
					? "Ngày quan sát không hợp lệ (cần ngày lịch YYYY-MM-DD)."
					: "Invalid observation date (expected a valid YYYY-MM-DD calendar date).",
			);
			return;
		}
		const typicalPriceVnd = parseRequiredNumber(profTypicalPrice);
		const record: CompetitorProfileRecord = {
			kind: "competitor_profile",
			id: editingId ?? makeObservationId("competitor_profile"),
			researchId,
			siteId,
			observedAt: observedDate,
			sourceType: "field",
			consentSaved: consent,
			shopName: profShop.trim(),
			matchedPoiId: profOutsideMap ? null : profMatchedPoiId.trim() || null,
			outsideMapList: profOutsideMap,
			operatingStatus: profStatus,
			priceTier: profPriceTier,
			typicalPriceVnd,
			seatingCapacity: parseOptionalNumber(profSeating),
			peakOccupancyPct: parseOptionalNumber(profOccupancy),
			ratingScore: parseOptionalNumber(profRating),
			reviewCount: parseOptionalNumber(profReviewCount),
			ratingPlatform: profPlatform || null,
			distanceM: parseOptionalNumber(profDistanceM),
			uspNote: profUsp.trim() || null,
			weaknessNote: profWeakness.trim() || null,
		};
		const result = upsertObservation(records, record);
		if (!result.ok) {
			setError(result.error);
			return;
		}
		onChange(result.records);
		setProfShop("");
		resetEditing();
	}

	function handleSaveTraffic(event: FormEvent) {
		event.preventDefault();
		const observedDate = trafficDate;
		const observedParsed = parseHueObservedAt(observedDate);
		if (!observedParsed) {
			setError(
				isVi
					? "Ngày quan sát không hợp lệ (cần ngày lịch YYYY-MM-DD tại Huế)."
					: "Invalid observation date (expected a valid YYYY-MM-DD Hue calendar date).",
			);
			return;
		}
		const rawWindow = trafficWindow.trim();
		if (!rawWindow) {
			setError(isVi ? "Thiếu khung giờ." : "Missing time window.");
			return;
		}
		const parsedWindow = parseHueTimeWindow(rawWindow, observedParsed.date);
		if (parsedWindow.kind === "invalid") {
			setError(trafficWindowErrorMessage(parsedWindow.reason, isVi));
			return;
		}
		if (parsedWindow.kind !== "range" || !parsedWindow.validRange) {
			setError(
				isVi
					? "Khung giờ phải có dạng HH:mm-HH:mm (cùng ngày) hoặc ghi rõ ngày kết thúc cho ca qua nửa đêm."
					: "Time window must be HH:mm-HH:mm (same day) or include an explicit end date for overnight sessions.",
			);
			return;
		}
		const durationMinutes = parseOptionalNumber(trafficDuration);
		if (
			durationMinutes === null ||
			!Number.isFinite(durationMinutes) ||
			durationMinutes <= 0
		) {
			setError(
				isVi
					? "Thời lượng phải lớn hơn 0 phút."
					: "Duration must be greater than 0 minutes.",
			);
			return;
		}
		if (
			parsedWindow.durationMinutes !== null &&
			Math.abs(durationMinutes - parsedWindow.durationMinutes) > 0.001
		) {
			setError(
				isVi
					? `Thời lượng (${durationMinutes} phút) phải khớp độ dài khung giờ (${parsedWindow.durationMinutes} phút).`
					: `Duration (${durationMinutes} min) must match the time window length (${parsedWindow.durationMinutes} min).`,
			);
			return;
		}
		const peopleCount = parseRequiredNumber(trafficPeople);
		if (!Number.isFinite(peopleCount) || peopleCount < 0) {
			setError(
				isVi
					? "Số người qua phải là số không âm (0 là giá trị đã đo)."
					: "People counted must be a non-negative number (0 is a measured value).",
			);
			return;
		}
		const record: TrafficCountRecord = {
			kind: "traffic",
			id: editingId ?? makeObservationId("traffic"),
			researchId,
			siteId,
			observedAt: observedDate,
			sourceType: "field",
			consentSaved: consent,
			timeWindow: trafficWindow.trim(),
			durationMinutes,
			direction: trafficDirection.trim(),
			standPoint: trafficStand.trim(),
			weather: trafficWeather.trim(),
			peopleCount,
			anomalyNote: trafficAnomaly.trim() || null,
		};
		const result = upsertObservation(records, record);
		if (!result.ok) {
			setError(result.error);
			return;
		}
		onChange(result.records);
		setTrafficPeople("");
		setTrafficDirection("");
		setTrafficStand("");
		setTrafficWeather("");
		setTrafficAnomaly("");
		resetEditing();
	}

	function handleEditCustomer(row: CustomerSurveyRecord) {
		setActiveTab("customer");
		setEditingId(row.id);
		setCustPurpose(row.purpose);
		setCustFreq(
			row.weeklyFrequency === null ? "" : String(row.weeklyFrequency),
		);
		setCustSpend(row.recentSpendVnd === null ? "" : String(row.recentSpendVnd));
		setCustWtp(
			row.willingnessToPayVnd == null ? "" : String(row.willingnessToPayVnd),
		);
		setCustChannel(row.channel ?? "");
		setCustTradeoff(row.tradeoffChoice ?? "");
		setCustTradeoffReason(row.tradeoffReason ?? "");
		setCustValidCount(String(row.validCount));
		setCustAskedCount(String(row.askedCount));
		setCustSourceType(row.sourceType);
		setCustSampling(row.samplingMethod);
		setCustDate(toVnDateOnly(row.observedAt) ?? "");
		setCustDayType(row.dayType ?? "");
		setCustTimeSlot(row.timeSlot ?? "");
		setCustNote(row.interviewSummaryNote ?? "");
		setCustSegment(row.customerSegment ?? "");
		setCustNps(row.incumbentNps == null ? "" : String(row.incumbentNps));
		setCustThemeTags(
			Array.isArray(row.themeTags) ? row.themeTags.join(", ") : "",
		);
		setCustPsmTooCheap(
			row.psmTooCheapVnd == null ? "" : String(row.psmTooCheapVnd),
		);
		setCustPsmBargain(
			row.psmBargainVnd == null ? "" : String(row.psmBargainVnd),
		);
		setCustPsmExpensive(
			row.psmExpensiveVnd == null ? "" : String(row.psmExpensiveVnd),
		);
		setCustPsmTooExpensive(
			row.psmTooExpensiveVnd == null ? "" : String(row.psmTooExpensiveVnd),
		);
		setError(null);
	}

	function handleEditPrice(row: PriceObservationRecord) {
		setActiveTab("price");
		setPriceMode("quotes");
		setEditingId(row.id);
		setPriceShop(row.shopName);
		setPriceItem(row.itemName);
		setPriceSize(row.servingSize);
		setPriceChannel(row.channel);
		setPriceRegular(String(row.regularPriceVnd));
		setPricePromo(row.promoPriceVnd == null ? "" : String(row.promoPriceVnd));
		setPricePromoCond(row.promoCondition ?? "");
		setPriceSourceNote(row.sourceNote);
		setPriceSourceType(row.sourceType);
		setPriceVerifyMethod(row.verificationMethod ?? "");
		setPriceOutsideMap(Boolean(row.outsideMapList));
		setPriceMatchedPoiId(row.matchedPoiId ?? "");
		setPriceClosedShop(Boolean(row.closedShop));
		setPriceDate(toVnDateOnly(row.observedAt) ?? "");
		setError(null);
	}

	function handleEditCompetitorProfile(row: CompetitorProfileRecord) {
		setActiveTab("price");
		setPriceMode("profiles");
		setEditingId(row.id);
		setProfShop(row.shopName);
		setProfMatchedPoiId(row.matchedPoiId ?? "");
		setProfOutsideMap(Boolean(row.outsideMapList));
		setProfStatus(row.operatingStatus);
		setProfPriceTier(row.priceTier);
		setProfTypicalPrice(String(row.typicalPriceVnd));
		setProfSeating(
			row.seatingCapacity == null ? "" : String(row.seatingCapacity),
		);
		setProfOccupancy(
			row.peakOccupancyPct == null ? "" : String(row.peakOccupancyPct),
		);
		setProfRating(row.ratingScore == null ? "" : String(row.ratingScore));
		setProfReviewCount(row.reviewCount == null ? "" : String(row.reviewCount));
		setProfPlatform(row.ratingPlatform ?? "");
		setProfDistanceM(row.distanceM == null ? "" : String(row.distanceM));
		setProfUsp(row.uspNote ?? "");
		setProfWeakness(row.weaknessNote ?? "");
		setProfDate(toVnDateOnly(row.observedAt) ?? "");
		setError(null);
	}

	function handleEditTraffic(row: TrafficCountRecord) {
		setActiveTab("traffic");
		setEditingId(row.id);
		setTrafficDate(toVnDateOnly(row.observedAt) ?? "");
		setTrafficWindow(row.timeWindow);
		setTrafficDuration(
			row.durationMinutes === null ? "" : String(row.durationMinutes),
		);
		setTrafficDirection(row.direction);
		setTrafficStand(row.standPoint);
		setTrafficWeather(row.weather);
		setTrafficPeople(String(row.peopleCount));
		setTrafficAnomaly(row.anomalyNote ?? "");
		setError(null);
	}

	function handleDelete(id: string) {
		onChange(deleteObservation(records, id));
		if (editingId === id) {
			resetEditing();
		}
	}

	function buildExportPayload(): string {
		const targetRecords = exportAllSites
			? (allSiteRecords ?? records)
			: scopedRecords;
		return exportSurveysJson(targetRecords, { includePrivateNotes });
	}

	function handleGenerateExport() {
		setCopyStatus(null);
		setExportJsonText(buildExportPayload());
	}

	function handleDownloadExport() {
		const payload = buildExportPayload();
		setExportJsonText(payload);
		setCopyStatus(null);
		const blob = new Blob([payload], { type: "application/json" });
		const url = URL.createObjectURL(blob);
		const link = document.createElement("a");
		link.href = url;
		link.download = `hue-surveys-${exportAllSites ? "session" : siteId}-${todayVnIsoDate()}.json`;
		document.body.appendChild(link);
		link.click();
		link.remove();
		URL.revokeObjectURL(url);
	}

	async function handleCopyExport() {
		const payload = buildExportPayload();
		setExportJsonText(payload);
		try {
			await navigator.clipboard.writeText(payload);
			setCopyStatus(isVi ? "Đã sao chép JSON." : "Copied JSON.");
		} catch {
			setCopyStatus(
				isVi ? "Không thể sao chép tự động." : "Could not copy automatically.",
			);
		}
	}

	async function handleImportFileChange(
		event: React.ChangeEvent<HTMLInputElement>,
	) {
		const file = event.target.files?.[0];
		if (!file) return;
		const text = await file.text();
		setImportJsonText(text);
		setImportPreview(previewSurveysImport(text, records));
		event.target.value = "";
	}

	function handlePreviewImport() {
		setImportPreview(previewSurveysImport(importJsonText, records));
	}

	function handleApplyImport() {
		if (!importPreview || !importPreview.ok) return;
		const next = applySurveysImport(records, importPreview, conflictStrategy);
		onChange(next);
		setImportPreview(null);
		setImportJsonText("");
	}

	const tabs: { key: SurveyTab; label: string; count: number }[] = [
		{
			key: "customer",
			label: isVi ? "Khảo sát khách" : "Customer survey",
			count: customerRows.length,
		},
		{
			key: "price",
			label: isVi ? "Giá đối thủ" : "Competitor prices",
			count: priceRows.length,
		},
		{
			key: "traffic",
			label: isVi ? "Đếm lưu lượng" : "Traffic counts",
			count: trafficRows.length,
		},
	];

	function chooseTab(tab: SurveyTab) {
		if (tab !== activeTab) {
			setActiveTab(tab);
			resetEditing();
		}
	}

	return (
		<>
			<div className="rf-survey-launch-group">
				<strong>{siteName}</strong>
				{tabs.map((tab) => (
					<button
						key={tab.key}
						type="button"
						className="rf-survey-launch"
						data-survey={tab.key}
						aria-haspopup="dialog"
						aria-controls={drawerId}
						onClick={() => {
							chooseTab(tab.key);
							drawerRef.current?.showModal();
							drawerRef.current?.scrollTo(0, 0);
							panelRef.current?.scrollTo(0, 0);
						}}
					>
						{tab.label}
						<span className="rf-survey-tab-count">{tab.count}</span>
					</button>
				))}
				<label className="rf-survey-progress">
					{isVi ? "Kế hoạch mẫu" : "Sample plan"} · {planProgress.totalAchieved}
					/{planProgress.totalTarget}
					<progress max={100} value={planPercent} />
				</label>
			</div>
			<dialog
				className="rf-survey-drawer"
				ref={drawerRef}
				id={drawerId}
				aria-label={drawerTitle}
			>
				<header className="rf-survey-drawer-bar">
					<h3 className="rf-survey-title">{drawerTitle}</h3>
					<button
						type="button"
						className="rf-survey-btn"
						onClick={() => drawerRef.current?.close()}
					>
						{isVi ? "Đóng" : "Close"}
					</button>
				</header>
				<section
					ref={panelRef}
					className="rf-survey-panel"
					aria-label={
						isVi ? "Thu thập dữ liệu sơ cấp" : "Primary observation collection"
					}
				>
					<header className="rf-survey-head">
						<div>
							<p className="rf-survey-subtitle">
								{isVi
									? `Điểm khảo sát: ${siteName ? `${siteName} (${siteId})` : siteId}`
									: `Site: ${siteName ? `${siteName} (${siteId})` : siteId}`}
							</p>
						</div>
						{onConsentChange ? (
							<label className="rf-survey-consent">
								<input
									type="checkbox"
									checked={consent}
									onChange={(event) => onConsentChange(event.target.checked)}
								/>
								<span>
									{isVi
										? "Đồng ý lưu trên thiết bị này"
										: "Consent to local storage"}
								</span>
							</label>
						) : null}
					</header>

					{saveStatus === "saved" && (
						<p role="status">
							{isVi
								? `Đã lưu trên thiết bị này tại ${siteName}. Đóng phiếu để quay lại Mặt bằng.`
								: `Saved on this device for ${siteName}. Close to return to Sites.`}
						</p>
					)}
					{saveStatus === "failed" && (
						<p role="alert">
							{isVi
								? "Chưa lưu được. Giữ thẻ này mở và xuất phiếu."
								: "Save failed. Keep this tab open and export the records."}
						</p>
					)}
					{!consent ? (
						<p className="rf-survey-banner" data-tone="warning" role="status">
							{isVi
								? "Chưa đồng ý lưu cục bộ: dữ liệu chỉ giữ trong phiên hiện tại, không ghi vào bộ nhớ trình duyệt."
								: "Local storage consent is off: observations remain session-only and are not written to browser storage."}
						</p>
					) : null}

					{/* Compact Sample Plan Progress (plan != collected results) */}
					<div
						className="rf-survey-plan"
						role="region"
						aria-label={isVi ? "Tiến độ kế hoạch mẫu" : "Sample plan progress"}
					>
						<div className="rf-survey-plan-head">
							<strong>
								{isVi ? "Kế hoạch mẫu" : "Sample plan"}:{" "}
								{numberFmt.format(planProgress.totalAchieved)} /{" "}
								{numberFmt.format(planProgress.totalTarget)} ({planPercent}%)
							</strong>
							<span className="rf-survey-muted">
								{isVi
									? `Còn thiếu ${numberFmt.format(
											Math.max(
												0,
												planProgress.totalTarget - planProgress.totalAchieved,
											),
										)} phiếu · ${planProgress.uncollectedSlots.length} khung chưa thu`
									: `${numberFmt.format(
											Math.max(
												0,
												planProgress.totalTarget - planProgress.totalAchieved,
											),
										)} missing · ${planProgress.uncollectedSlots.length} uncollected slots`}
							</span>
						</div>
						<div
							className="rf-survey-plan-bar"
							role="progressbar"
							aria-valuenow={planProgress.totalAchieved}
							aria-valuemin={0}
							aria-valuemax={Math.max(1, planProgress.totalTarget)}
						>
							<div
								className="rf-survey-plan-fill"
								style={{ width: `${planPercent}%` }}
							/>
						</div>
						<p className="rf-survey-note">
							{isVi
								? planProgress.isPlanOnlyNote
								: "Collection plan only — targets are never counted as survey results."}
						</p>
					</div>

					{/* Rejection / Refusal notice */}
					{effectiveRejectedCount > 0 || refusalCount > 0 ? (
						<p className="rf-survey-banner" data-tone="warning" role="status">
							{effectiveRejectedCount > 0
								? isVi
									? `Đã loại ${numberFmt.format(effectiveRejectedCount)} bản ghi không hợp lệ/trùng/sai phạm vi. `
									: `Rejected ${numberFmt.format(effectiveRejectedCount)} invalid/duplicate/out-of-scope record(s). `
								: ""}
							{refusalCount > 0
								? isVi
									? `Từ chối/chưa hợp lệ trong khảo sát: ${numberFmt.format(refusalCount)} lượt hỏi.`
									: `Refusals/non-valid asks: ${numberFmt.format(refusalCount)}.`
								: ""}
						</p>
					) : null}
					{invalidDateRecords.length > 0 ? (
						<p className="rf-survey-banner" data-tone="warning" role="status">
							{isVi
								? `Có ${numberFmt.format(invalidDateRecords.length)} bản ghi ngày/giờ quan sát không hợp lệ: giữ nguyên để sửa, loại khỏi chỉ số cho đến khi sửa đúng ngày lịch/giờ Huế.`
								: `${numberFmt.format(invalidDateRecords.length)} observation(s) have an invalid observed date/time: kept for editing and excluded from metrics until corrected to a valid Hue date/time.`}
						</p>
					) : null}

					<div
						className="rf-survey-tabs"
						role="tablist"
						aria-label={isVi ? "Loại quan sát" : "Observation types"}
					>
						{tabs.map((tab) => {
							const selected = activeTab === tab.key;
							return (
								<button
									key={tab.key}
									type="button"
									role="tab"
									aria-selected={selected}
									className="rf-survey-tab"
									data-active={selected ? "true" : "false"}
									onClick={() => chooseTab(tab.key)}
								>
									<span>{tab.label}</span>
									<span className="rf-survey-tab-count">{tab.count}</span>
								</button>
							);
						})}
					</div>

					<details className="rf-survey-guide">
						<summary>{guide.title}</summary>
						<div className="rf-survey-guide-body">
							<p className="rf-survey-note">{guide.noPiiReminder}</p>
							<p className="rf-survey-note">{guide.fieldProtocol}</p>
							<p className="rf-survey-note">{guide.remoteProtocol}</p>
							<ol className="rf-survey-guide-list">
								{guide.questions.map((item) => (
									<li key={item.id}>
										<strong>{item.question}</strong>{" "}
										<span className="rf-survey-muted">({item.note})</span>
									</li>
								))}
							</ol>
						</div>
					</details>

					{error ? (
						<p className="rf-survey-banner" data-tone="error" role="alert">
							{error}
						</p>
					) : null}

					{activeTab === "customer" ? (
						<div className="rf-survey-section" role="tabpanel">
							<div className="rf-p1-badge-row">
								<span className="rf-p1-threshold-badge" data-tier={sampleTier}>
									{numberFmt.format(customerSummary.individualValidCount)}/
									{numberFmt.format(minSample)}{" "}
									{isVi ? "phiếu hợp lệ" : "valid"}
									{" · "}
									{isVi ? "mục tiêu" : "target"}{" "}
									{numberFmt.format(customerSummary.individualValidCount)}/
									{numberFmt.format(FIELD_TARGET_SAMPLE)}
									{" · "}
									{sampleTier === "empty"
										? isVi
											? "Trống"
											: "Empty"
										: sampleTier === "insufficient"
											? isVi
												? "Chưa đủ ngưỡng tối thiểu"
												: "Below minimum"
											: sampleTier === "exploratory"
												? isVi
													? "Thăm dò"
													: "Exploratory"
												: isVi
													? "Đạt mục tiêu thực địa"
													: "Field target met"}
								</span>
								{responseRate.totalAsked > 0 ? (
									<span className="rf-p1-pill" data-tone="accent">
										{isVi ? "Tỷ lệ phản hồi" : "Response rate"}:{" "}
										{numberFmt.format(responseRate.totalValid)}/
										{numberFmt.format(responseRate.totalAsked)} (
										{responseRate.responseRatePct === null
											? "—"
											: `${Math.round(responseRate.responseRatePct)}%`}
										)
										{responseRate.refusalCount > 0
											? ` · ${numberFmt.format(responseRate.refusalCount)} ${isVi ? "từ chối" : "refused"}`
											: ""}
									</span>
								) : null}
							</div>

							{customerSummary.status === "empty" ? (
								<p className="rf-survey-banner" data-tone="warning">
									{isVi
										? "Chưa có phản hồi — không tự gắn trạng thái đã kiểm chứng."
										: "No responses yet — never auto-marked as verified."}
								</p>
							) : customerSummary.status === "insufficient_sample" ? (
								<p className="rf-survey-banner" data-tone="warning">
									{customerSummary.note}
								</p>
							) : (
								<>
									<div className="rf-survey-kpi-strip">
										<div>
											<span>{isVi ? "Mẫu hợp lệ" : "Valid sample"}</span>
											<strong>
												{numberFmt.format(customerSummary.individualValidCount)}
												/{numberFmt.format(customerSummary.minSample)}
											</strong>
										</div>
										<div>
											<span>{isVi ? "Trung vị chi tiêu" : "Median spend"}</span>
											<strong>
												{customerSummary.medianSpendVnd === null
													? "—"
													: `${numberFmt.format(customerSummary.medianSpendVnd)} đ`}
											</strong>
										</div>
										<div>
											<span>{isVi ? "Trung vị WTP" : "Median WTP"}</span>
											<strong>
												{customerSummary.medianWillingnessToPayVnd === null
													? "—"
													: `${numberFmt.format(customerSummary.medianWillingnessToPayVnd)} đ`}
											</strong>
										</div>
										<div>
											<span>
												{isVi ? "Trung vị tần suất/7 ngày" : "Median / 7d"}
											</span>
											<strong>
												{customerSummary.medianFrequency === null
													? "—"
													: numberFmt.format(customerSummary.medianFrequency)}
											</strong>
										</div>
										<div>
											<span>{isVi ? "Mục đích nổi bật" : "Top purpose"}</span>
											<strong>{customerSummary.topPurpose ?? "—"}</strong>
										</div>
									</div>

									<div className="rf-p1-pill-row">
										{customerSummary.channelCounts ? (
											<>
												<span className="rf-p1-pill">
													{isVi ? "Tại quán" : "In store"}:{" "}
													{numberFmt.format(
														customerSummary.channelCounts.in_store,
													)}
												</span>
												<span className="rf-p1-pill">
													{isVi ? "Ứng dụng" : "App"}:{" "}
													{numberFmt.format(customerSummary.channelCounts.app)}
												</span>
											</>
										) : null}
										{customerSummary.tradeoffCounts ? (
											<>
												{(["near_35k", "walk_25k", "neither"] as const).map(
													(choice) => (
														<span key={choice} className="rf-p1-pill">
															{formatTradeoffChoiceLabel(
																choice,
																locale,
																industry,
															)}
															:{" "}
															{numberFmt.format(
																customerSummary.tradeoffCounts?.[choice] ?? 0,
															)}
														</span>
													),
												)}
											</>
										) : null}
										{npsSummary.status === "ready" &&
										npsSummary.npsScore !== null ? (
											<span className="rf-p1-pill" data-tone="accent">
												NPS: {npsSummary.npsScore > 0 ? "+" : ""}
												{npsSummary.npsScore} (n={npsSummary.responderCount})
											</span>
										) : null}
										{themeTagsSummary.slice(0, 5).map((entry) => (
											<span key={entry.normalizedKey} className="rf-p1-pill">
												#{entry.tag}: {numberFmt.format(entry.count)} (
												{Math.round(entry.sharePct)}%)
											</span>
										))}
									</div>

									<details className="rf-p1-details">
										<summary>
											{isVi
												? "Phân tích chéo & Biểu đồ định giá (WTP / PSM)"
												: "Cross-tabs & Pricing Charts (WTP / PSM)"}
										</summary>
										<div className="rf-p1-details-body">
											{(
												[
													[
														isVi ? "Theo mục đích" : "By purpose",
														crossTabs.byPurpose,
													],
													[
														isVi ? "Theo khung giờ" : "By day & slot",
														crossTabs.byDayTimeSlot,
													],
													[
														isVi ? "Theo kênh mua" : "By channel",
														crossTabs.byChannel,
													],
													[
														isVi ? "Theo phân khúc" : "By segment",
														crossTabs.bySegment,
													],
												] as readonly [
													string,
													readonly CrossTabEntry[] | null,
												][]
											).map(([title, rows]) =>
												rows && rows.length > 0 ? (
													<div key={title} className="rf-depth-table-wrap">
														<table className="rf-depth-table">
															<caption>{title}</caption>
															<thead>
																<tr>
																	<th>{isVi ? "Nhóm" : "Group"}</th>
																	<th>n (%)</th>
																	<th>
																		{isVi ? "Trung vị chi (đ)" : "Med. spend"}
																	</th>
																	<th>
																		{isVi ? "Trung vị WTP (đ)" : "Med. WTP"}
																	</th>
																	<th>{isVi ? "TB lần/tuần" : "Avg / week"}</th>
																</tr>
															</thead>
															<tbody>
																{rows.map((entry) => (
																	<tr key={entry.key}>
																		<th scope="row">
																			{formatCrossTabKey(entry.key, isVi)}
																		</th>
																		<td>
																			{numberFmt.format(entry.count)} (
																			{Math.round(entry.sharePct)}%)
																		</td>
																		<td>
																			{entry.medianSpendVnd === null
																				? "—"
																				: numberFmt.format(
																						entry.medianSpendVnd,
																					)}
																		</td>
																		<td>
																			{entry.medianWtpVnd === null
																				? "—"
																				: numberFmt.format(entry.medianWtpVnd)}
																		</td>
																		<td>
																			{entry.avgFrequency === null
																				? "—"
																				: numberFmt.format(
																						Math.round(
																							entry.avgFrequency * 10,
																						) / 10,
																					)}
																		</td>
																	</tr>
																))}
															</tbody>
														</table>
													</div>
												) : null,
											)}
											<div className="rf-p1-chart-wrap">
												<WtpDemandCurveChart
													data={wtpDemandCurve}
													locale={locale}
												/>
											</div>
											<div className="rf-p1-chart-wrap">
												<VanWestendorpChart
													data={vanWestendorp}
													locale={locale}
												/>
											</div>
										</div>
									</details>
								</>
							)}

							<form className="rf-survey-form" onSubmit={handleSaveCustomer}>
								<label className="rf-survey-span-full">
									{isVi ? "Mục đích đến khu vực" : "Trip purpose"}
									<div className="rf-survey-chip-row">
										{purposePresets.map((preset) => (
											<button
												key={preset}
												type="button"
												className="rf-survey-chip"
												data-active={custPurpose === preset ? "true" : "false"}
												onClick={() => setCustPurpose(preset)}
											>
												{preset}
											</button>
										))}
									</div>
									<input
										type="text"
										value={custPurpose}
										onChange={(event) => setCustPurpose(event.target.value)}
										placeholder={
											isVi ? "Đi làm, học tập, du lịch..." : "Work, study..."
										}
									/>
								</label>

								<div className="rf-survey-span-full">
									<span className="rf-survey-label">
										{isVi ? "Loại ngày" : "Day type"}
									</span>
									<div className="rf-survey-chip-row">
										{(["weekday", "weekend"] as const).map((dt) => (
											<button
												key={dt}
												type="button"
												className="rf-survey-chip"
												data-active={custDayType === dt ? "true" : "false"}
												onClick={() =>
													setCustDayType(custDayType === dt ? "" : dt)
												}
											>
												{dayTypeLabel(dt, isVi)}
											</button>
										))}
									</div>
								</div>

								<div className="rf-survey-span-full">
									<span className="rf-survey-label">
										{isVi ? "Khung giờ" : "Time slot"}
									</span>
									<div className="rf-survey-chip-row">
										{(["morning", "midday", "evening"] as const).map((slot) => (
											<button
												key={slot}
												type="button"
												className="rf-survey-chip"
												data-active={custTimeSlot === slot ? "true" : "false"}
												onClick={() =>
													setCustTimeSlot(custTimeSlot === slot ? "" : slot)
												}
											>
												{timeSlotLabel(slot, isVi)}
											</button>
										))}
									</div>
								</div>

								<label>
									{isVi ? "Tần suất 7 ngày qua" : "7-day frequency"}
									<input
										type="number"
										min="0"
										value={custFreq}
										onChange={(event) => setCustFreq(event.target.value)}
									/>
								</label>
								<label>
									{isVi ? "Mức chi gần nhất (VND)" : "Recent spend (VND)"}
									<input
										type="number"
										min="0"
										value={custSpend}
										onChange={(event) => setCustSpend(event.target.value)}
									/>
								</label>
								<label>
									{isVi
										? "Mức sẵn lòng trả WTP (VND)"
										: "Willingness to pay (VND)"}
									<input
										type="number"
										min="0"
										value={custWtp}
										onChange={(event) => setCustWtp(event.target.value)}
									/>
								</label>
								<label>
									{isVi ? "Kênh mua" : "Channel"}
									<select
										value={custChannel}
										onChange={(event) =>
											setCustChannel(event.target.value as PurchaseChannel | "")
										}
									>
										<option value="in_store">
											{isVi ? "Tại quán" : "In store"}
										</option>
										<option value="app">{isVi ? "Ứng dụng" : "App"}</option>
										<option value="">{isVi ? "Không rõ" : "Unknown"}</option>
									</select>
								</label>
								<label>
									{isVi
										? "Đánh đổi giá / khoảng cách"
										: "Price/distance trade-off"}
									<select
										value={custTradeoff}
										onChange={(event) =>
											setCustTradeoff(
												event.target.value as PriceTradeoffChoice | "",
											)
										}
									>
										<option value="">{isVi ? "Chưa hỏi" : "Not asked"}</option>
										<option value="near_35k">
											{formatTradeoffChoiceLabel("near_35k", locale, industry)}
										</option>
										<option value="walk_25k">
											{formatTradeoffChoiceLabel("walk_25k", locale, industry)}
										</option>
										<option value="neither">
											{formatTradeoffChoiceLabel("neither", locale, industry)}
										</option>
									</select>
								</label>
								<label>
									{isVi ? "Nguồn thu thập" : "Source type"}
									<select
										value={custSourceType}
										onChange={(event) =>
											setCustSourceType(
												event.target.value as ObservationSourceType,
											)
										}
									>
										<option value="field">{isVi ? "Tại chỗ" : "Field"}</option>
										<option value="remote_interview">
											{isVi ? "Phỏng vấn từ xa" : "Remote interview"}
										</option>
										<option value="group_summary">
											{isVi ? "Tổng hợp nhóm" : "Group summary"}
										</option>
									</select>
								</label>
								<label>
									{isVi ? "Số phiếu hợp lệ" : "Valid count"}
									<input
										type="number"
										min="0"
										value={custValidCount}
										onChange={(event) => setCustValidCount(event.target.value)}
									/>
								</label>
								<label>
									{isVi ? "Số người được hỏi" : "Asked count"}
									<input
										type="number"
										min="0"
										value={custAskedCount}
										onChange={(event) => setCustAskedCount(event.target.value)}
									/>
								</label>
								<label>
									{isVi ? "Phương pháp chọn mẫu" : "Sampling method"}
									<input
										type="text"
										value={custSampling}
										onChange={(event) => setCustSampling(event.target.value)}
										placeholder={
											isVi
												? "Chọn thuận tiện tại mốc..."
												: "Convenience sample..."
										}
									/>
								</label>
								<label>
									{isVi ? "Ngày quan sát" : "Observed date"}
									<input
										type="date"
										value={custDate}
										onChange={(event) => setCustDate(event.target.value)}
									/>
								</label>
								<label className="rf-survey-span-full">
									{isVi ? "Lý do đánh đổi (tùy chọn)" : "Trade-off reason"}
									<input
										type="text"
										value={custTradeoffReason}
										onChange={(event) =>
											setCustTradeoffReason(event.target.value)
										}
									/>
								</label>
								<label className="rf-survey-span-full">
									{isVi
										? "Ghi chú ẩn danh (không tên/SĐT/email/GPS)"
										: "Anonymous summary note (no name, phone, email, or GPS)"}
									<input
										type="text"
										value={custNote}
										onChange={(event) => setCustNote(event.target.value)}
									/>
								</label>
								<label>
									{isVi ? "Phân khúc khách (tùy chọn)" : "Segment (optional)"}
									<select
										value={custSegment}
										onChange={(event) =>
											setCustSegment(event.target.value as CustomerSegment | "")
										}
									>
										<option value="">
											{isVi ? "— Chưa chọn —" : "— Unset —"}
										</option>
										{CUSTOMER_SEGMENTS.map((seg) => (
											<option key={seg} value={seg}>
												{segmentLabel(seg, isVi)}
											</option>
										))}
									</select>
								</label>
								<label>
									{isVi
										? "Điểm hài lòng quán hiện tại (NPS 0–10)"
										: "Incumbent NPS (0–10)"}
									<input
										type="number"
										min="0"
										max="10"
										step="1"
										value={custNps}
										onChange={(event) => setCustNps(event.target.value)}
									/>
								</label>
								<label className="rf-survey-span-full">
									{isVi
										? "Thẻ chủ đề (ngăn cách dấu phẩy)"
										: "Theme tags (comma-separated)"}
									<div className="rf-survey-chip-row">
										{themeTagPresets.map((preset) => {
											const currentTags = parseThemeTags(custThemeTags);
											const isActive = currentTags.some(
												(t) =>
													t.toLocaleLowerCase("vi-VN") ===
													preset.toLocaleLowerCase("vi-VN"),
											);
											return (
												<button
													key={preset}
													type="button"
													className="rf-survey-chip"
													data-active={isActive ? "true" : "false"}
													onClick={() => {
														if (isActive) {
															setCustThemeTags(
																currentTags
																	.filter(
																		(t) =>
																			t.toLocaleLowerCase("vi-VN") !==
																			preset.toLocaleLowerCase("vi-VN"),
																	)
																	.join(", "),
															);
														} else {
															setCustThemeTags(
																[...currentTags, preset].join(", "),
															);
														}
													}}
												>
													{preset}
												</button>
											);
										})}
									</div>
									<input
										type="text"
										value={custThemeTags}
										onChange={(event) => setCustThemeTags(event.target.value)}
										placeholder={
											isVi
												? "Giá hợp lý, Chỗ đậu xe..."
												: "Fair price, Parking..."
										}
									/>
								</label>
								<details className="rf-p1-details rf-survey-span-full">
									<summary>
										{isVi
											? "Van Westendorp PSM (4 mức giá tùy chọn)"
											: "Van Westendorp PSM (4 optional prices)"}
									</summary>
									<div className="rf-p1-psm-grid">
										<label>
											{isVi ? "Quá rẻ (VND)" : "Too cheap (VND)"}
											<input
												type="number"
												min="0"
												value={custPsmTooCheap}
												onChange={(event) =>
													setCustPsmTooCheap(event.target.value)
												}
											/>
										</label>
										<label>
											{isVi ? "Hợp lý / hời (VND)" : "Bargain (VND)"}
											<input
												type="number"
												min="0"
												value={custPsmBargain}
												onChange={(event) =>
													setCustPsmBargain(event.target.value)
												}
											/>
										</label>
										<label>
											{isVi ? "Bắt đầu đắt (VND)" : "Expensive (VND)"}
											<input
												type="number"
												min="0"
												value={custPsmExpensive}
												onChange={(event) =>
													setCustPsmExpensive(event.target.value)
												}
											/>
										</label>
										<label>
											{isVi ? "Quá đắt (VND)" : "Too expensive (VND)"}
											<input
												type="number"
												min="0"
												value={custPsmTooExpensive}
												onChange={(event) =>
													setCustPsmTooExpensive(event.target.value)
												}
											/>
										</label>
									</div>
								</details>
								<div className="rf-survey-actions">
									<button type="submit" className="rf-survey-btn-primary">
										{editingId
											? isVi
												? "Cập nhật phiếu"
												: "Update response"
											: isVi
												? "Lưu phiếu khách"
												: "Save response"}
									</button>
									{editingId ? (
										<button
											type="button"
											className="rf-survey-btn"
											onClick={resetEditing}
										>
											{isVi ? "Hủy sửa" : "Cancel"}
										</button>
									) : null}
								</div>
							</form>

							{customerRows.length > 0 ? (
								<ul className="rf-survey-list">
									{customerRows.map((row) => (
										<li key={row.id} className="rf-survey-item">
											<div>
												<strong>
													{row.purpose || (isVi ? "Khảo sát" : "Survey")}
												</strong>
												<p className="rf-survey-item-meta">
													{toVnDateOnly(row.observedAt) ?? row.observedAt}
													{row.dayType
														? ` · ${dayTypeLabel(row.dayType, isVi)}`
														: ""}
													{row.timeSlot
														? ` · ${timeSlotLabel(row.timeSlot, isVi)}`
														: ""}{" "}
													· {sourceTypeLabel(row.sourceType, isVi)} ·{" "}
													{row.validCount}/{row.askedCount}
													{row.recentSpendVnd !== null
														? ` · ${numberFmt.format(row.recentSpendVnd)} đ`
														: ""}
													{row.willingnessToPayVnd != null
														? ` · WTP ${numberFmt.format(row.willingnessToPayVnd)} đ`
														: ""}
												</p>
											</div>
											<div className="rf-survey-item-actions">
												<button
													type="button"
													className="rf-survey-btn"
													onClick={() => handleEditCustomer(row)}
												>
													{isVi ? "Sửa" : "Edit"}
												</button>
												<button
													type="button"
													className="rf-survey-btn"
													onClick={() => handleDelete(row.id)}
												>
													{isVi ? "Xóa" : "Delete"}
												</button>
											</div>
										</li>
									))}
								</ul>
							) : null}
						</div>
					) : null}

					{activeTab === "price" ? (
						<div className="rf-survey-section" role="tabpanel">
							<div
								className="rf-p1-segmented"
								role="group"
								aria-label={
									isVi ? "Chế độ dữ liệu đối thủ" : "Competitor data mode"
								}
							>
								<button
									type="button"
									className="rf-p1-segmented-btn"
									aria-pressed={priceMode === "quotes"}
									onClick={() => {
										if (priceMode !== "quotes") {
											setPriceMode("quotes");
											resetEditing();
										}
									}}
								>
									{isVi
										? `Báo giá món (${priceRows.length})`
										: `Menu quotes (${priceRows.length})`}
								</button>
								<button
									type="button"
									className="rf-p1-segmented-btn"
									aria-pressed={priceMode === "profiles"}
									onClick={() => {
										if (priceMode !== "profiles") {
											setPriceMode("profiles");
											resetEditing();
										}
									}}
								>
									{isVi
										? `Hồ sơ đối thủ (${competitorProfileRows.length})`
										: `Competitor profiles (${competitorProfileRows.length})`}
								</button>
							</div>

							{priceMode === "quotes" ? (
								<>
									<p className="rf-survey-note">
										{isVi
											? "Giá đối thủ được nhóm theo (món + khẩu phần/size + kênh bán) và không bao giờ cộng vào số người trả lời khảo sát khách."
											: "Competitor prices are grouped by (item + serving size + channel) and never counted as customer respondents."}
									</p>

									{priceRows.length === 0 ? (
										<p className="rf-survey-banner" data-tone="warning">
											{isVi
												? "Chưa có quan sát giá đối thủ tại điểm này."
												: "No competitor price observations yet for this site."}
										</p>
									) : (
										<>
											<p className="rf-survey-note">
												{isVi
													? `Đã kiểm tra ${checkedCompetitors.totalUniqueCheckedShops} quán duy nhất (${checkedCompetitors.checkedMapShopCount} trên bản đồ, ${checkedCompetitors.discoveredOutsideMapCount} ngoài danh sách bản đồ).`
													: `Checked ${checkedCompetitors.totalUniqueCheckedShops} unique shop(s) (${checkedCompetitors.checkedMapShopCount} on map, ${checkedCompetitors.discoveredOutsideMapCount} outside map list).`}
											</p>
											<ul className="rf-survey-group-list">
												{priceGroups.map((group) => (
													<li
														key={group.groupKey}
														className="rf-survey-group-chip"
													>
														<strong>
															{group.itemName} · {group.servingSize} ·{" "}
															{channelLabel(group.channel, isVi)}
														</strong>
														<span>
															{numberFmt.format(group.medianRegularPriceVnd)} đ
															(n=
															{group.observationCount}, {group.uniqueShopCount}{" "}
															{isVi ? "quán" : "shops"})
														</span>
													</li>
												))}
											</ul>
										</>
									)}

									<form className="rf-survey-form" onSubmit={handleSavePrice}>
										<label>
											{isVi ? "Tên quán" : "Shop name"}
											<input
												type="text"
												value={priceShop}
												onChange={(event) => setPriceShop(event.target.value)}
											/>
										</label>
										<label>
											{isVi ? "Món" : "Item"}
											<input
												type="text"
												value={priceItem}
												onChange={(event) => setPriceItem(event.target.value)}
											/>
										</label>
										<label className="rf-survey-span-full">
											{isVi ? "Khẩu phần / Size" : "Serving size"}
											<div className="rf-survey-chip-row">
												{SERVING_SIZE_PRESETS.map((sizePreset) => (
													<button
														key={sizePreset}
														type="button"
														className="rf-survey-chip"
														data-active={
															priceSize === sizePreset ? "true" : "false"
														}
														onClick={() => setPriceSize(sizePreset)}
													>
														{sizePreset}
													</button>
												))}
											</div>
											<input
												type="text"
												value={priceSize}
												onChange={(event) => setPriceSize(event.target.value)}
												placeholder="M / L / 350ml"
											/>
										</label>
										<label>
											{isVi ? "Kênh bán" : "Channel"}
											<select
												value={priceChannel}
												onChange={(event) =>
													setPriceChannel(event.target.value as PurchaseChannel)
												}
											>
												<option value="in_store">
													{isVi ? "Tại quán" : "In store"}
												</option>
												<option value="app">{isVi ? "Ứng dụng" : "App"}</option>
											</select>
										</label>
										<label>
											{isVi ? "Giá thường (VND)" : "Regular price (VND)"}
											<input
												type="number"
												min={priceClosedShop ? "0" : "1"}
												value={priceRegular}
												onChange={(event) =>
													setPriceRegular(event.target.value)
												}
											/>
										</label>
										<label>
											{isVi ? "Giá khuyến mãi (VND)" : "Promo price (VND)"}
											<input
												type="number"
												min="1"
												value={pricePromo}
												onChange={(event) => setPricePromo(event.target.value)}
											/>
										</label>
										<label>
											{isVi ? "Điều kiện khuyến mãi" : "Promo condition"}
											<input
												type="text"
												value={pricePromoCond}
												onChange={(event) =>
													setPricePromoCond(event.target.value)
												}
											/>
										</label>
										<label>
											{isVi ? "Nguồn" : "Source"}
											<select
												value={priceSourceType}
												onChange={(event) =>
													setPriceSourceType(
														event.target.value as ObservationSourceType,
													)
												}
											>
												<option value="public_menu">
													{isVi ? "Menu công khai" : "Public menu"}
												</option>
												<option value="field">
													{isVi ? "Tại chỗ" : "Field"}
												</option>
											</select>
										</label>
										<label>
											{isVi ? "Cách xác minh" : "Verification method"}
											<select
												value={priceVerifyMethod}
												onChange={(event) =>
													setPriceVerifyMethod(
														event.target.value as PriceVerificationMethod | "",
													)
												}
											>
												<option value="public_menu">
													{isVi ? "Menu công khai" : "Public menu"}
												</option>
												<option value="on_site_menu">
													{isVi ? "Menu tại quán" : "On-site menu"}
												</option>
												<option value="receipt">
													{isVi ? "Hóa đơn" : "Receipt"}
												</option>
												<option value="photo_board">
													{isVi ? "Bảng giá" : "Photo board"}
												</option>
												<option value="">
													{isVi ? "Không rõ" : "Unknown"}
												</option>
											</select>
										</label>
										{poiOptions.length > 0 ? (
											<label>
												{isVi ? "Ghép POI bản đồ" : "Matched map POI"}
												<select
													value={priceMatchedPoiId}
													disabled={priceOutsideMap}
													onChange={(event) => {
														const nextId = event.target.value;
														setPriceMatchedPoiId(nextId);
														if (!nextId) return;
														const matched = poiOptions.find(
															(poi) => poi.id === nextId,
														);
														if (matched && !priceShop.trim()) {
															setPriceShop(matched.name);
														}
													}}
												>
													<option value="">
														{isVi
															? "— Chọn POI bản đồ —"
															: "— Select map POI —"}
													</option>
													{poiOptions.map((poi) => (
														<option key={poi.id} value={poi.id}>
															{poi.name}
															{"distanceM" in poi && poi.distanceM != null
																? ` (${Math.round(poi.distanceM)}m)`
																: ""}
														</option>
													))}
												</select>
											</label>
										) : null}
										<label className="rf-survey-consent">
											<input
												type="checkbox"
												checked={priceOutsideMap}
												onChange={(event) => {
													const checked = event.target.checked;
													setPriceOutsideMap(checked);
													if (checked) setPriceMatchedPoiId("");
												}}
											/>
											<span>
												{isVi ? "Ngoài danh sách bản đồ" : "Outside map list"}
											</span>
										</label>
										<label className="rf-survey-consent">
											<input
												type="checkbox"
												checked={priceClosedShop}
												onChange={(event) =>
													setPriceClosedShop(event.target.checked)
												}
											/>
											<span>
												{isVi
													? "Quán đã đóng cửa / ngừng hoạt động"
													: "Shop closed / no longer operating"}
											</span>
										</label>
										<label>
											{isVi ? "Ghi chú nguồn" : "Source note"}
											<input
												type="text"
												value={priceSourceNote}
												onChange={(event) =>
													setPriceSourceNote(event.target.value)
												}
											/>
										</label>
										<label>
											{isVi ? "Ngày quan sát" : "Observed date"}
											<input
												type="date"
												value={priceDate}
												onChange={(event) => setPriceDate(event.target.value)}
											/>
										</label>
										<div className="rf-survey-actions">
											<button type="submit" className="rf-survey-btn-primary">
												{editingId
													? isVi
														? "Cập nhật giá"
														: "Update price"
													: isVi
														? "Lưu quan sát giá"
														: "Save price"}
											</button>
											{editingId ? (
												<button
													type="button"
													className="rf-survey-btn"
													onClick={resetEditing}
												>
													{isVi ? "Hủy sửa" : "Cancel"}
												</button>
											) : null}
										</div>
									</form>

									{priceRows.length > 0 ? (
										<ul className="rf-survey-list">
											{priceRows.map((row) => (
												<li key={row.id} className="rf-survey-item">
													<div>
														<strong>
															{row.closedShop
																? row.shopName
																: `${row.shopName} — ${row.itemName} (${row.servingSize})`}
															{row.closedShop ? (
																<span className="rf-survey-badge-closed">
																	{isVi ? "Đã đóng cửa" : "Closed"}
																</span>
															) : null}
															{row.matchedPoiId ? (
																<span className="rf-survey-badge-poi">
																	POI: {row.matchedPoiId}
																</span>
															) : null}
														</strong>
														<p className="rf-survey-item-meta">
															{row.closedShop
																? isVi
																	? "Ngừng hoạt động"
																	: "No longer operating"
																: `${numberFmt.format(row.regularPriceVnd)} đ · ${channelLabel(row.channel, isVi)}`}{" "}
															· {toVnDateOnly(row.observedAt) ?? row.observedAt}
															{row.outsideMapList
																? isVi
																	? " · Ngoài bản đồ"
																	: " · Outside map"
																: ""}
														</p>
													</div>
													<div className="rf-survey-item-actions">
														<button
															type="button"
															className="rf-survey-btn"
															onClick={() => handleEditPrice(row)}
														>
															{isVi ? "Sửa" : "Edit"}
														</button>
														<button
															type="button"
															className="rf-survey-btn"
															onClick={() => handleDelete(row.id)}
														>
															{isVi ? "Xóa" : "Delete"}
														</button>
													</div>
												</li>
											))}
										</ul>
									) : null}
								</>
							) : (
								<>
									<p className="rf-survey-note">
										{isVi
											? "Hồ sơ đối thủ ghi nhận trạng thái hoạt động, phân khúc giá, sức chứa, đánh giá và lợi thế/điểm yếu. Không bao giờ cộng vào mẫu khách hàng."
											: "Competitor profiles track status, price tier, capacity, ratings, and USP/weaknesses. Never counted as customer respondents."}
									</p>

									{competitorProfileRows.length > 0 ? (
										<div className="rf-survey-kpi-strip">
											<div>
												<span>{isVi ? "Đối thủ duy nhất" : "Unique"}</span>
												<strong>
													{numberFmt.format(
														competitorMatrix.totalUniqueCompetitors,
													)}
												</strong>
											</div>
											<div>
												<span>{isVi ? "Đang mở" : "Open"}</span>
												<strong>
													{numberFmt.format(competitorMatrix.openCount)}
												</strong>
											</div>
											<div>
												<span>{isVi ? "Trung vị giá" : "Median price"}</span>
												<strong>
													{competitorMatrix.medianPriceVnd === null
														? "—"
														: `${numberFmt.format(competitorMatrix.medianPriceVnd)} đ`}
												</strong>
											</div>
											<div>
												<span>{isVi ? "Trung vị sao" : "Med. rating"}</span>
												<strong>
													{competitorMatrix.medianRatingScore === null
														? "—"
														: numberFmt.format(
																competitorMatrix.medianRatingScore,
															)}
												</strong>
											</div>
										</div>
									) : null}

									{positioningScatter.points.length >= 1 ? (
										<div className="rf-p1-chart-wrap">
											<div className="rf-p1-matrix-head">
												<span className="rf-p1-subtitle">
													{isVi ? "Trục hoành" : "X-axis"}
												</span>
												<div className="rf-p1-segmented">
													<button
														type="button"
														className="rf-p1-segmented-btn"
														aria-pressed={profileXAxis === "distanceM"}
														onClick={() => setProfileXAxis("distanceM")}
													>
														{isVi ? "Khoảng cách (m)" : "Distance (m)"}
													</button>
													<button
														type="button"
														className="rf-p1-segmented-btn"
														aria-pressed={profileXAxis === "ratingScore"}
														onClick={() => setProfileXAxis("ratingScore")}
													>
														{isVi ? "Đánh giá" : "Rating"}
													</button>
												</div>
											</div>
											<CompetitorPositioningChart
												data={positioningScatter}
												locale={locale}
											/>
										</div>
									) : null}

									<form
										className="rf-survey-form"
										onSubmit={handleSaveCompetitorProfile}
									>
										{poiOptions.length > 0 ? (
											<label>
												{isVi ? "Ghép POI bản đồ" : "Matched map POI"}
												<select
													value={profMatchedPoiId}
													disabled={profOutsideMap}
													onChange={(event) => {
														const nextId = event.target.value;
														setProfMatchedPoiId(nextId);
														if (!nextId) return;
														const matched = poiOptions.find(
															(poi) => poi.id === nextId,
														);
														if (matched) {
															if (!profShop.trim()) setProfShop(matched.name);
															if (
																"distanceM" in matched &&
																matched.distanceM != null &&
																!profDistanceM.trim()
															) {
																setProfDistanceM(
																	String(Math.round(matched.distanceM)),
																);
															}
														}
													}}
												>
													<option value="">
														{isVi
															? "— Chọn POI bản đồ —"
															: "— Select map POI —"}
													</option>
													{poiOptions.map((poi) => (
														<option key={poi.id} value={poi.id}>
															{poi.name}
															{"distanceM" in poi && poi.distanceM != null
																? ` (${Math.round(poi.distanceM)}m)`
																: ""}
														</option>
													))}
												</select>
											</label>
										) : null}
										<label>
											{isVi ? "Tên quán đối thủ" : "Shop name"}
											<input
												type="text"
												value={profShop}
												onChange={(event) => setProfShop(event.target.value)}
											/>
										</label>
										<label>
											{isVi ? "Trạng thái hoạt động" : "Operating status"}
											<select
												value={profStatus}
												onChange={(event) =>
													setProfStatus(
														event.target.value as CompetitorOperatingStatus,
													)
												}
											>
												{COMPETITOR_OPERATING_STATUSES.map((st) => (
													<option key={st} value={st}>
														{operatingStatusLabel(st, isVi)}
													</option>
												))}
											</select>
										</label>
										<label>
											{isVi ? "Phân khúc giá" : "Price tier"}
											<select
												value={profPriceTier}
												onChange={(event) =>
													setProfPriceTier(
														event.target.value as CompetitorPriceTier,
													)
												}
											>
												{COMPETITOR_PRICE_TIERS.map((tier) => (
													<option key={tier} value={tier}>
														{priceTierLabel(tier, isVi)}
													</option>
												))}
											</select>
										</label>
										<label>
											{isVi ? "Giá phổ biến (VND)" : "Typical price (VND)"}
											<input
												type="number"
												min="1"
												value={profTypicalPrice}
												onChange={(event) =>
													setProfTypicalPrice(event.target.value)
												}
											/>
										</label>
										<label>
											{isVi ? "Số chỗ ngồi" : "Seating capacity"}
											<input
												type="number"
												min="0"
												value={profSeating}
												onChange={(event) => setProfSeating(event.target.value)}
											/>
										</label>
										<label>
											{isVi ? "Lấp đầy giờ cao điểm (%)" : "Peak occupancy (%)"}
											<input
												type="number"
												min="0"
												max="100"
												value={profOccupancy}
												onChange={(event) =>
													setProfOccupancy(event.target.value)
												}
											/>
										</label>
										<label>
											{isVi ? "Điểm đánh giá (0–5)" : "Rating (0–5)"}
											<input
												type="number"
												min="0"
												max="5"
												step="0.1"
												value={profRating}
												onChange={(event) => setProfRating(event.target.value)}
											/>
										</label>
										<label>
											{isVi ? "Số lượt đánh giá" : "Review count"}
											<input
												type="number"
												min="0"
												step="1"
												value={profReviewCount}
												onChange={(event) =>
													setProfReviewCount(event.target.value)
												}
											/>
										</label>
										<label>
											{isVi ? "Nền tảng đánh giá" : "Rating platform"}
											<select
												value={profPlatform}
												onChange={(event) =>
													setProfPlatform(
														event.target.value as CompetitorRatingPlatform | "",
													)
												}
											>
												<option value="">
													{isVi ? "— Chưa rõ —" : "— Unset —"}
												</option>
												{COMPETITOR_RATING_PLATFORMS.map((plat) => (
													<option key={plat} value={plat}>
														{ratingPlatformLabel(plat, isVi)}
													</option>
												))}
											</select>
										</label>
										<label>
											{isVi ? "Khoảng cách (m)" : "Distance (m)"}
											<input
												type="number"
												min="0"
												value={profDistanceM}
												onChange={(event) =>
													setProfDistanceM(event.target.value)
												}
											/>
										</label>
										<label>
											{isVi ? "Ngày quan sát" : "Observed date"}
											<input
												type="date"
												value={profDate}
												onChange={(event) => setProfDate(event.target.value)}
											/>
										</label>
										<label className="rf-survey-consent">
											<input
												type="checkbox"
												checked={profOutsideMap}
												onChange={(event) => {
													const checked = event.target.checked;
													setProfOutsideMap(checked);
													if (checked) setProfMatchedPoiId("");
												}}
											/>
											<span>
												{isVi ? "Ngoài danh sách bản đồ" : "Outside map list"}
											</span>
										</label>
										<label className="rf-survey-span-full">
											{isVi ? "Điểm mạnh / USP" : "USP / strengths"}
											<textarea
												className="rf-p1-textarea"
												rows={2}
												value={profUsp}
												onChange={(event) => setProfUsp(event.target.value)}
											/>
										</label>
										<label className="rf-survey-span-full">
											{isVi ? "Điểm yếu / khoảng trống" : "Weaknesses / gaps"}
											<textarea
												className="rf-p1-textarea"
												rows={2}
												value={profWeakness}
												onChange={(event) =>
													setProfWeakness(event.target.value)
												}
											/>
										</label>
										<div className="rf-survey-actions">
											<button type="submit" className="rf-survey-btn-primary">
												{editingId
													? isVi
														? "Cập nhật hồ sơ"
														: "Update profile"
													: isVi
														? "Lưu hồ sơ đối thủ"
														: "Save profile"}
											</button>
											{editingId ? (
												<button
													type="button"
													className="rf-survey-btn"
													onClick={resetEditing}
												>
													{isVi ? "Hủy sửa" : "Cancel"}
												</button>
											) : null}
										</div>
									</form>

									{competitorProfileRows.length > 0 ? (
										<ul className="rf-survey-list">
											{competitorProfileRows.map((row) => (
												<li key={row.id} className="rf-survey-item">
													<div>
														<strong>
															{row.shopName}
															<span
																className="rf-p1-status-badge"
																data-status={row.operatingStatus}
															>
																{operatingStatusLabel(
																	row.operatingStatus,
																	isVi,
																)}
															</span>
															{row.matchedPoiId ? (
																<span className="rf-survey-badge-poi">
																	POI: {row.matchedPoiId}
																</span>
															) : null}
														</strong>
														<p className="rf-survey-item-meta">
															{priceTierLabel(row.priceTier, isVi)} ·{" "}
															{numberFmt.format(row.typicalPriceVnd)} đ
															{row.distanceM != null
																? ` · ${numberFmt.format(Math.round(row.distanceM))}m`
																: ""}
															{row.ratingScore != null
																? ` · ★${numberFmt.format(row.ratingScore)}${
																		row.reviewCount != null
																			? ` (${numberFmt.format(row.reviewCount)})`
																			: ""
																	}`
																: ""}
															{row.seatingCapacity != null
																? ` · ${numberFmt.format(row.seatingCapacity)} ${isVi ? "chỗ" : "seats"}`
																: ""}
															{" · "}
															{toVnDateOnly(row.observedAt) ?? row.observedAt}
														</p>
													</div>
													<div className="rf-survey-item-actions">
														<button
															type="button"
															className="rf-survey-btn"
															onClick={() => handleEditCompetitorProfile(row)}
														>
															{isVi ? "Sửa" : "Edit"}
														</button>
														<button
															type="button"
															className="rf-survey-btn"
															onClick={() => handleDelete(row.id)}
														>
															{isVi ? "Xóa" : "Delete"}
														</button>
													</div>
												</li>
											))}
										</ul>
									) : null}
								</>
							)}
						</div>
					) : null}

					{activeTab === "traffic" ? (
						<div className="rf-survey-section" role="tabpanel">
							<p className="rf-survey-note">
								{isVi
									? "Lưu lượng người qua đường ≠ đơn hàng hoặc tổng cả ngày. Thời lượng đếm bắt buộc > 0 phút (phiếu cũ thiếu thời lượng giữ trống, không tự gán 15 phút)."
									: "Passersby rate ≠ orders or daily total. Duration must be > 0 minutes (legacy entries missing duration stay blank, never defaulted to 15 min)."}
							</p>
							<p className="rf-survey-note">
								{isVi
									? "Giờ theo giờ Việt Nam (UTC+7). Khung giờ HH:mm-HH:mm cùng ngày; qua nửa đêm ghi rõ ngày kết thúc, ví dụ 2026-12-22 22:00–2026-12-23 01:00. Thời lượng (phút) phải khớp độ dài khung giờ."
									: "Times follow Vietnam time (UTC+7). Same-day windows use HH:mm-HH:mm; overnight windows need explicit end dates, e.g. 2026-12-22 22:00–2026-12-23 01:00. Duration (minutes) must match the window length."}
							</p>

							{trafficRows.length === 0 ? (
								<p className="rf-survey-banner" data-tone="warning">
									{isVi
										? "Chưa có lượt đếm lưu lượng nào tại điểm này."
										: "No traffic counts recorded yet for this site."}
								</p>
							) : (
								<div
									className="rf-survey-banner"
									data-tone="info"
									data-testid="traffic-session-summary"
									role="status"
								>
									<strong>
										{trafficSummary.latestOrderingAmbiguous
											? isVi
												? "Ca tham khảo (thiếu giờ)"
												: "Reference count (time missing)"
											: isVi
												? "Ca muộn nhất"
												: "Latest session"}
										: {trafficSummary.latestObservedAt ?? "—"} ·{" "}
										{trafficSummary.latestTimeWindow ??
											(isVi ? "chưa rõ khung giờ" : "unknown window")}{" "}
										·{" "}
										{trafficSummary.latestPeopleCount === null
											? "—"
											: numberFmt.format(trafficSummary.latestPeopleCount)}{" "}
										{isVi ? "người" : "people"}
										{trafficSummary.latestDurationMinutes !== null
											? ` / ${numberFmt.format(
													trafficSummary.latestDurationMinutes,
												)} ${isVi ? "phút" : "min"}`
											: ""}{" "}
										·{" "}
										{trafficSummary.latestRatePerHour === null
											? isVi
												? "chưa có tốc độ (thiếu thời lượng)"
												: "rate unavailable (missing duration)"
											: `${numberFmt.format(
													Math.round(trafficSummary.latestRatePerHour),
												)} ${isVi ? "người qua/giờ" : "passersby/hr"}`}
									</strong>
									<p className="rf-survey-item-meta">
										{isVi
											? `Số ca: ${trafficSummary.sessionCount} ca`
											: `Sessions: ${trafficSummary.sessionCount}`}
										{trafficSummary.combinedRatePerHour !== null
											? isVi
												? ` · Gộp ${trafficSummary.combinedSessionCount} ca tương thích: ${numberFmt.format(
														Math.round(trafficSummary.combinedRatePerHour),
													)} người qua/giờ (tổng người × 60 / tổng phút)`
												: ` · Compatible ${trafficSummary.combinedSessionCount}-session combined: ${numberFmt.format(
														Math.round(trafficSummary.combinedRatePerHour),
													)} passersby/hr (total people × 60 / total minutes)`
											: ""}
									</p>
									{trafficSummary.latestOrderingAmbiguous ? (
										<p className="rf-survey-item-meta" role="note">
											{isVi
												? "Thiếu giờ hoặc khung giờ cũ dạng chữ: chưa xác định được lần đếm muộn nhất nên tạm xếp theo ngày."
												: "Missing or legacy text time window: latest session cannot be confirmed, so entries are sorted by date."}
										</p>
									) : null}
								</div>
							)}

							<form
								id={`${drawerId}-traffic`}
								className="rf-survey-form"
								onSubmit={handleSaveTraffic}
							>
								<label>
									{isVi ? "Ngày đếm" : "Date"}
									<input
										type="date"
										value={trafficDate}
										onChange={(event) => setTrafficDate(event.target.value)}
									/>
								</label>
								<label>
									{isVi ? "Khung giờ" : "Time window"}
									<input
										type="text"
										value={trafficWindow}
										onChange={(event) => {
											const nextWindow = event.target.value;
											setTrafficWindow(nextWindow);
											const observedDate =
												parseHueObservedAt(trafficDate)?.date ?? null;
											const parsed = parseHueTimeWindow(
												nextWindow,
												observedDate,
											);
											if (
												parsed.kind === "range" &&
												parsed.validRange &&
												parsed.durationMinutes !== null
											) {
												setTrafficDuration(String(parsed.durationMinutes));
											}
										}}
										placeholder={DEFAULT_TRAFFIC_WINDOW}
									/>
								</label>
								<label>
									{isVi ? "Thời lượng (phút > 0)" : "Duration (min > 0)"}
									<input
										type="number"
										min="1"
										value={trafficDuration}
										onChange={(event) => setTrafficDuration(event.target.value)}
									/>
								</label>
								<label>
									{isVi ? "Số người qua" : "People counted"}
									<input
										type="number"
										min="0"
										value={trafficPeople}
										onChange={(event) => setTrafficPeople(event.target.value)}
									/>
								</label>
								<label>
									{isVi ? "Hướng đếm" : "Direction"}
									<input
										type="text"
										value={trafficDirection}
										onChange={(event) =>
											setTrafficDirection(event.target.value)
										}
									/>
								</label>
								<label>
									{isVi ? "Mốc đứng" : "Stand point"}
									<input
										type="text"
										value={trafficStand}
										onChange={(event) => setTrafficStand(event.target.value)}
									/>
								</label>
								<label>
									{isVi ? "Thời tiết" : "Weather"}
									<input
										type="text"
										value={trafficWeather}
										onChange={(event) => setTrafficWeather(event.target.value)}
									/>
								</label>
								<label className="rf-survey-span-full">
									{isVi
										? "Ghi chú bất thường (mưa, lễ hội, công trình...)"
										: "Anomaly note (rain, festival, roadwork...)"}
									<input
										type="text"
										value={trafficAnomaly}
										onChange={(event) => setTrafficAnomaly(event.target.value)}
									/>
								</label>
							</form>

							{trafficRows.length > 0 ? (
								<ul className="rf-survey-list">
									{orderedTrafficRows.map((row) => {
										const rate = computeTrafficRatePerHour(row);
										return (
											<li key={row.id} className="rf-survey-item">
												<div>
													<strong>
														{toVnDateOnly(row.observedAt) ?? row.observedAt} ·{" "}
														{row.timeWindow} ·{" "}
														{numberFmt.format(row.peopleCount)}{" "}
														{isVi ? "người" : "people"}
													</strong>
													<p className="rf-survey-item-meta">
														{row.durationMinutes === null
															? isVi
																? "Thiếu thời lượng (phiếu cũ)"
																: "Missing duration (legacy)"
															: `${row.durationMinutes} ${isVi ? "phút" : "min"} · ${
																	rate === null
																		? "—"
																		: `${numberFmt.format(Math.round(rate))} ${
																				isVi
																					? "người qua/giờ (quy đổi — không phải đơn hàng)"
																					: "passersby/hr (converted — not orders)"
																			}`
																}`}
														{row.standPoint ? ` · ${row.standPoint}` : ""}
														{row.anomalyNote ? ` · ${row.anomalyNote}` : ""}
													</p>
												</div>
												<div className="rf-survey-item-actions">
													<button
														type="button"
														className="rf-survey-btn"
														onClick={() => handleEditTraffic(row)}
													>
														{isVi ? "Sửa" : "Edit"}
													</button>
													<button
														type="button"
														className="rf-survey-btn"
														onClick={() => handleDelete(row.id)}
													>
														{isVi ? "Xóa" : "Delete"}
													</button>
												</div>
											</li>
										);
									})}
								</ul>
							) : null}
						</div>
					) : null}

					{/* Collapsible JSON Export / Import with preview */}
					<details className="rf-survey-guide rf-survey-io">
						<summary>
							{isVi
								? "Xuất / Nhập JSON có phiên bản & xem trước"
								: "Versioned JSON Export / Import with preview"}
						</summary>
						<div className="rf-survey-guide-body">
							<div className="rf-survey-actions">
								<label className="rf-survey-consent">
									<input
										type="checkbox"
										checked={exportAllSites}
										onChange={(event) =>
											setExportAllSites(event.target.checked)
										}
									/>
									<span>
										{isVi
											? "Xuất tất cả điểm trong phiên"
											: "Export all sites in session"}
									</span>
								</label>
								<label className="rf-survey-consent">
									<input
										type="checkbox"
										checked={includePrivateNotes}
										onChange={(event) =>
											setIncludePrivateNotes(event.target.checked)
										}
									/>
									<span>
										{isVi
											? "Kèm ghi chú phỏng vấn ẩn danh"
											: "Include anonymous interview notes"}
									</span>
								</label>
								<button
									type="button"
									className="rf-survey-btn"
									onClick={handleGenerateExport}
								>
									{isVi ? "Tạo JSON xuất" : "Generate export JSON"}
								</button>
								<button
									type="button"
									className="rf-survey-btn"
									onClick={handleDownloadExport}
								>
									{isVi ? "Tải tệp .json" : "Download .json"}
								</button>
								<button
									type="button"
									className="rf-survey-btn"
									onClick={handleCopyExport}
								>
									{isVi ? "Sao chép JSON" : "Copy JSON"}
								</button>
								{copyStatus ? (
									<span className="rf-survey-muted" role="status">
										{copyStatus}
									</span>
								) : null}
							</div>
							{exportJsonText ? (
								<textarea
									className="rf-survey-textarea"
									readOnly
									rows={4}
									value={exportJsonText}
									aria-label={isVi ? "JSON đã xuất" : "Exported JSON"}
								/>
							) : null}

							<label className="rf-survey-span-full">
								{isVi
									? "Tải lên tệp .json để xem trước"
									: "Upload .json file to preview"}
								<input
									type="file"
									accept=".json,application/json"
									onChange={handleImportFileChange}
								/>
							</label>
							<label className="rf-survey-span-full">
								{isVi
									? "Dán JSON để xem trước nhập"
									: "Paste JSON to preview import"}
								<textarea
									className="rf-survey-textarea"
									rows={4}
									value={importJsonText}
									onChange={(event) => setImportJsonText(event.target.value)}
									placeholder='{"version": 1, "records": [...]}'
								/>
							</label>
							<div className="rf-survey-actions">
								<button
									type="button"
									className="rf-survey-btn"
									onClick={handlePreviewImport}
								>
									{isVi ? "Xem trước nhập" : "Preview import"}
								</button>
								<select
									value={conflictStrategy}
									onChange={(event) =>
										setConflictStrategy(
											event.target.value as
												| "keep_existing"
												| "replace_conflicts",
										)
									}
									aria-label={isVi ? "Xử lý xung đột" : "Conflict strategy"}
								>
									<option value="keep_existing">
										{isVi ? "Giữ bản ghi hiện có" : "Keep existing"}
									</option>
									<option value="replace_conflicts">
										{isVi ? "Ghi đè bản ghi xung đột" : "Replace conflicts"}
									</option>
								</select>
								{importPreview?.ok ? (
									<button
										type="button"
										className="rf-survey-btn-primary"
										onClick={handleApplyImport}
									>
										{isVi ? "Áp dụng nhập" : "Apply import"}
									</button>
								) : null}
							</div>
							{importPreview ? (
								<p
									className="rf-survey-banner"
									data-tone={importPreview.ok ? "info" : "error"}
									role="status"
								>
									{importPreview.ok
										? isVi
											? `Xem trước: +${importPreview.toAdd.length} thêm mới, ${importPreview.duplicates.length} trùng, ${importPreview.conflicts.length} xung đột, ${importPreview.rejected.length} bị loại.`
											: `Preview: +${importPreview.toAdd.length} to add, ${importPreview.duplicates.length} duplicate, ${importPreview.conflicts.length} conflict, ${importPreview.rejected.length} rejected.`
										: importPreview.error}
								</p>
							) : null}
							{importPreview?.ok && importPreview.conflicts.length > 0 ? (
								<ul
									className="rf-survey-conflict-list"
									aria-label={
										isVi
											? "Chi tiết xung đột nhập JSON"
											: "Import conflict details"
									}
								>
									{importPreview.conflicts.map((pair) => (
										<li
											key={pair.existing.id}
											className="rf-survey-conflict-pair"
										>
											<strong className="rf-survey-conflict-id">
												{observationKindLabel(pair.existing.kind, isVi)} ·{" "}
												{toVnDateOnly(pair.existing.observedAt) ??
													pair.existing.observedAt}
											</strong>
											<div className="rf-survey-conflict-cols">
												<div
													className="rf-survey-conflict-col"
													data-side="existing"
												>
													<span>{isVi ? "Hiện có" : "Existing"}</span>
													<p>
														{summarizeObservationForDiff(
															pair.existing,
															numberFmt,
															isVi,
														)}
													</p>
												</div>
												<div
													className="rf-survey-conflict-col"
													data-side="incoming"
												>
													<span>{isVi ? "Mới nhập" : "Incoming"}</span>
													<p>
														{summarizeObservationForDiff(
															pair.incoming,
															numberFmt,
															isVi,
														)}
													</p>
												</div>
											</div>
										</li>
									))}
								</ul>
							) : null}
						</div>
					</details>
				</section>
				{activeTab === "traffic" && (
					<div className="rf-survey-actions">
						<button
							form={`${drawerId}-traffic`}
							type="submit"
							className="rf-survey-btn-primary"
						>
							{editingId
								? isVi
									? "Cập nhật lượt đếm"
									: "Update count"
								: isVi
									? "Lưu lượt đếm"
									: "Save count"}
						</button>
						{editingId ? (
							<button
								type="button"
								className="rf-survey-btn"
								onClick={resetEditing}
							>
								{isVi ? "Hủy sửa" : "Cancel"}
							</button>
						) : null}
					</div>
				)}
			</dialog>
		</>
	);
}
