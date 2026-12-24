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
	compareObservationOrder,
	isValidHueObservedAt,
	parseHueObservedAt,
	parseHueTimeWindow,
	toVnDateOnly,
} from "./date-time";
import { buildTrafficSummary, todayVnIsoDate } from "./evidence-selector";
import {
	applySurveysImport,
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
};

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
const SERVING_SIZE_PRESETS = ["S", "M", "L", "350ml", "500ml"] as const;
const DEFAULT_TRAFFIC_WINDOW = "08:00-08:15";
const DEFAULT_TRAFFIC_DURATION = "15";

function makeObservationId(kind: SurveyTab): string {
	return `${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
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
}: PrimarySurveyPanelProps) {
	const isVi = locale === "vi";
	const drawerRef = useRef<HTMLDialogElement>(null);
	const panelRef = useRef<HTMLElement>(null);
	const drawerId = useId();
	const drawerTitle = isVi ? "Thu thập sơ cấp" : "Primary collection";
	const guide = getInterviewGuide(locale);
	const purposePresets = isVi ? PURPOSE_PRESETS_VI : PURPOSE_PRESETS_EN;

	const [activeTab, setActiveTab] = useState<SurveyTab>("customer");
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
	const [priceDate, setPriceDate] = useState(todayVnIsoDate);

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
	const priceGroups = useMemo(
		() => summarizePriceObservations(scopedRecords),
		[scopedRecords],
	);
	const checkedCompetitors = useMemo(
		() => summarizeCheckedCompetitors(scopedRecords, mapPoiIds),
		[scopedRecords, mapPoiIds],
	);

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
				? "Khung giờ qua nửa đêm cần ghi rõ ngày kết thúc (ví dụ 2026-12-22 22:00–2026-12-23 01:00) hoặc tách ca; giờ theo Asia/Ho_Chi_Minh."
				: "An overnight time window needs an explicit end date (e.g. 2026-12-22 22:00–2026-12-23 01:00) or split into two sessions; times follow Asia/Ho_Chi_Minh.";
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
		const regularPriceVnd = parseRequiredNumber(priceRegular);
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
			promoPriceVnd: parseOptionalNumber(pricePromo),
			promoCondition: pricePromoCond.trim() || null,
			sourceNote: priceSourceNote.trim(),
			verificationMethod: priceVerifyMethod || null,
			outsideMapList: priceOutsideMap,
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
		setError(null);
	}

	function handleEditPrice(row: PriceObservationRecord) {
		setActiveTab("price");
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
		setPriceDate(toVnDateOnly(row.observedAt) ?? "");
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

	function handleGenerateExport() {
		setExportJsonText(
			exportSurveysJson(scopedRecords, { includePrivateNotes }),
		);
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
									? `Điểm khảo sát: ${siteName} (${siteId})`
									: `Site: ${siteName} (${siteId})`}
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
								? `Có ${numberFmt.format(invalidDateRecords.length)} bản ghi ngày/giờ quan sát không hợp lệ (${invalidDateRecords.map((row) => row.id).join(", ")}): giữ nguyên để sửa, loại khỏi chỉ số cho đến khi sửa đúng ngày lịch/giờ Huế.`
								: `${numberFmt.format(invalidDateRecords.length)} observation(s) have an invalid observed date/time (${invalidDateRecords.map((row) => row.id).join(", ")}): kept for editing and excluded from metrics until corrected to a valid Hue date/time.`}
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
								<div className="rf-survey-kpi-strip">
									<div>
										<span>{isVi ? "Mẫu hợp lệ" : "Valid sample"}</span>
										<strong>
											{numberFmt.format(customerSummary.individualValidCount)}/
											{numberFmt.format(customerSummary.minSample)}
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
											{isVi ? "3 phút · 35.000đ" : "3 min · 35,000 VND"}
										</option>
										<option value="walk_25k">
											{isVi ? "10 phút · 25.000đ" : "10 min · 25,000 VND"}
										</option>
										<option value="neither">
											{isVi ? "Không chọn bên nào" : "Neither"}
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
										: "Anonymous summary note (no PII)"}
									<input
										type="text"
										value={custNote}
										onChange={(event) => setCustNote(event.target.value)}
									/>
								</label>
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
													· {row.sourceType} · {row.validCount}/{row.askedCount}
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
											<li key={group.groupKey} className="rf-survey-group-chip">
												<strong>
													{group.itemName} · {group.servingSize} ·{" "}
													{group.channel}
												</strong>
												<span>
													{numberFmt.format(group.medianRegularPriceVnd)} đ (n=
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
										min="1"
										value={priceRegular}
										onChange={(event) => setPriceRegular(event.target.value)}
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
										onChange={(event) => setPricePromoCond(event.target.value)}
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
										<option value="field">{isVi ? "Tại chỗ" : "Field"}</option>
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
										<option value="">{isVi ? "Không rõ" : "Unknown"}</option>
									</select>
								</label>
								<label className="rf-survey-consent">
									<input
										type="checkbox"
										checked={priceOutsideMap}
										onChange={(event) =>
											setPriceOutsideMap(event.target.checked)
										}
									/>
									<span>
										{isVi ? "Ngoài danh sách bản đồ" : "Outside map list"}
									</span>
								</label>
								<label>
									{isVi ? "Ghi chú nguồn" : "Source note"}
									<input
										type="text"
										value={priceSourceNote}
										onChange={(event) => setPriceSourceNote(event.target.value)}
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
													{row.shopName} — {row.itemName} ({row.servingSize})
												</strong>
												<p className="rf-survey-item-meta">
													{numberFmt.format(row.regularPriceVnd)} đ ·{" "}
													{row.channel} ·{" "}
													{toVnDateOnly(row.observedAt) ?? row.observedAt}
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
									? "Giờ theo Asia/Ho_Chi_Minh (UTC+07:00). Khung giờ HH:mm-HH:mm cùng ngày; qua nửa đêm ghi rõ ngày kết thúc, ví dụ 2026-12-22 22:00–2026-12-23 01:00. Thời lượng (phút) phải khớp độ dài khung giờ."
									: "Times follow Asia/Ho_Chi_Minh (UTC+07:00). Same-day windows use HH:mm-HH:mm; overnight windows need explicit end dates, e.g. 2026-12-22 22:00–2026-12-23 01:00. Duration (minutes) must match the window length."}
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
												? "Thiếu giờ hoặc khung giờ cũ dạng chữ: không thể xác định chắc chắn ca muộn nhất; chỉ xếp theo ngày và mã ổn định, không suy diễn 00:00 hay giờ nhập."
												: "Missing or legacy text time window: the latest session is ambiguous; ordered only by date and stable ID, never inferred as 00:00 or entry time."}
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
										onChange={(event) => setTrafficWindow(event.target.value)}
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
															: `${row.durationMinutes} min · ${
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
