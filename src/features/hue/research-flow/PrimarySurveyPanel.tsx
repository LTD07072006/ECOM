"use client";

import { type FormEvent, useEffect, useMemo, useState } from "react";
import {
	type CustomerSurveyRecord,
	computeTrafficRatePerHour,
	deleteObservation,
	filterObservationsByScope,
	getInterviewGuide,
	type ObservationSourceType,
	type PriceObservationRecord,
	type PriceTradeoffChoice,
	type PrimaryObservation,
	type PurchaseChannel,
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
};

function todayIsoDate(): string {
	return new Date().toISOString().slice(0, 10);
}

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

export function PrimarySurveyPanel({
	locale,
	researchId,
	siteId,
	siteName,
	records,
	minSample,
	consent,
	onChange,
	onConsentChange,
}: PrimarySurveyPanelProps) {
	const isVi = locale === "vi";
	const guide = getInterviewGuide(locale);
	const [activeTab, setActiveTab] = useState<SurveyTab>("customer");
	const [error, setError] = useState<string | null>(null);
	const [editingId, setEditingId] = useState<string | null>(null);

	// Customer form state
	const [custPurpose, setCustPurpose] = useState("");
	const [custFreq, setCustFreq] = useState("");
	const [custSpend, setCustSpend] = useState("");
	const [custChannel, setCustChannel] = useState<PurchaseChannel | "">(
		"in_store",
	);
	const [custTradeoff, setCustTradeoff] = useState<PriceTradeoffChoice | "">(
		"near_35k",
	);
	const [custTradeoffReason, setCustTradeoffReason] = useState("");
	const [custValidCount, setCustValidCount] = useState("1");
	const [custAskedCount, setCustAskedCount] = useState("1");
	const [custSourceType, setCustSourceType] =
		useState<ObservationSourceType>("field");
	const [custSampling, setCustSampling] = useState("");
	const [custDate, setCustDate] = useState(todayIsoDate);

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
	const [priceDate, setPriceDate] = useState(todayIsoDate);

	// Traffic form state
	const [trafficDate, setTrafficDate] = useState(todayIsoDate);
	const [trafficWindow, setTrafficWindow] = useState("08:00-09:00");
	const [trafficDuration, setTrafficDuration] = useState("15");
	const [trafficDirection, setTrafficDirection] = useState("");
	const [trafficStand, setTrafficStand] = useState("");
	const [trafficWeather, setTrafficWeather] = useState("");
	const [trafficPeople, setTrafficPeople] = useState("");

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

	const customerSummary = useMemo(
		() => summarizeCustomerSurvey(scopedRecords, minSample),
		[scopedRecords, minSample],
	);
	const priceGroups = useMemo(
		() => summarizePriceObservations(scopedRecords),
		[scopedRecords],
	);

	const numberFmt = useMemo(
		() => new Intl.NumberFormat(isVi ? "vi-VN" : "en-US"),
		[isVi],
	);

	function resetEditing() {
		setEditingId(null);
		setError(null);
	}

	// biome-ignore lint/correctness/useExhaustiveDependencies: reset edit state whenever scope changes
	useEffect(() => {
		setEditingId(null);
		setError(null);
	}, [researchId, siteId]);

	function handleSaveCustomer(event: FormEvent) {
		event.preventDefault();
		const validCount = parseRequiredNumber(custValidCount);
		const askedCount = parseRequiredNumber(custAskedCount);
		const record: CustomerSurveyRecord = {
			kind: "customer",
			id: editingId ?? makeObservationId("customer"),
			researchId,
			siteId,
			observedAt: custDate || todayIsoDate(),
			sourceType: custSourceType,
			consentSaved: consent,
			purpose: custPurpose.trim(),
			weeklyFrequency: parseOptionalNumber(custFreq),
			recentSpendVnd: parseOptionalNumber(custSpend),
			channel: custChannel || null,
			tradeoffChoice: custTradeoff || null,
			tradeoffReason: custTradeoffReason.trim() || null,
			validCount,
			askedCount,
			samplingMethod: custSampling.trim(),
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
		setCustTradeoffReason("");
		setCustValidCount("1");
		setCustAskedCount("1");
		resetEditing();
	}

	function handleSavePrice(event: FormEvent) {
		event.preventDefault();
		const regularPriceVnd = parseRequiredNumber(priceRegular);
		const record: PriceObservationRecord = {
			kind: "price",
			id: editingId ?? makeObservationId("price"),
			researchId,
			siteId,
			observedAt: priceDate || todayIsoDate(),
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
		resetEditing();
	}

	function handleSaveTraffic(event: FormEvent) {
		event.preventDefault();
		const durationMinutes = parseOptionalNumber(trafficDuration);
		const peopleCount = parseRequiredNumber(trafficPeople);
		const record: TrafficCountRecord = {
			kind: "traffic",
			id: editingId ?? makeObservationId("traffic"),
			researchId,
			siteId,
			observedAt: trafficDate || todayIsoDate(),
			sourceType: "field",
			consentSaved: consent,
			timeWindow: trafficWindow.trim(),
			durationMinutes,
			direction: trafficDirection.trim(),
			standPoint: trafficStand.trim(),
			weather: trafficWeather.trim(),
			peopleCount,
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
		setCustChannel(row.channel ?? "");
		setCustTradeoff(row.tradeoffChoice ?? "");
		setCustTradeoffReason(row.tradeoffReason ?? "");
		setCustValidCount(String(row.validCount));
		setCustAskedCount(String(row.askedCount));
		setCustSourceType(row.sourceType);
		setCustSampling(row.samplingMethod);
		setCustDate(row.observedAt);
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
		setPriceDate(row.observedAt);
		setError(null);
	}

	function handleEditTraffic(row: TrafficCountRecord) {
		setActiveTab("traffic");
		setEditingId(row.id);
		setTrafficDate(row.observedAt);
		setTrafficWindow(row.timeWindow);
		setTrafficDuration(
			row.durationMinutes === null ? "" : String(row.durationMinutes),
		);
		setTrafficDirection(row.direction);
		setTrafficStand(row.standPoint);
		setTrafficWeather(row.weather);
		setTrafficPeople(String(row.peopleCount));
		setError(null);
	}

	function handleDelete(id: string) {
		onChange(deleteObservation(records, id));
		if (editingId === id) {
			resetEditing();
		}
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

	return (
		<section
			className="rf-survey-panel"
			aria-label={
				isVi ? "Thu thập dữ liệu sơ cấp" : "Primary observation collection"
			}
		>
			<header className="rf-survey-head">
				<div>
					<h3 className="rf-survey-title">
						{isVi ? "Thu thập sơ cấp" : "Primary collection"}
					</h3>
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

			{!consent ? (
				<p className="rf-survey-banner" data-tone="warning" role="status">
					{isVi
						? "Chưa đồng ý lưu cục bộ: dữ liệu chỉ giữ trong phiên hiện tại, không ghi vào bộ nhớ trình duyệt."
						: "Local storage consent is off: observations remain session-only and are not written to browser storage."}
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
							onClick={() => {
								setActiveTab(tab.key);
								resetEditing();
							}}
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
								<span>{isVi ? "Trung vị tần suất/7 ngày" : "Median / 7d"}</span>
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
						<label>
							{isVi ? "Mục đích đến khu vực" : "Trip purpose"}
							<input
								type="text"
								value={custPurpose}
								onChange={(event) => setCustPurpose(event.target.value)}
								placeholder={
									isVi ? "Đi làm, học tập, du lịch..." : "Work, study..."
								}
							/>
						</label>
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
							{isVi ? "Đánh đổi giá / khoảng cách" : "Price/distance trade-off"}
							<select
								value={custTradeoff}
								onChange={(event) =>
									setCustTradeoff(
										event.target.value as PriceTradeoffChoice | "",
									)
								}
							>
								<option value="near_35k">
									{isVi ? "3 phút · 35.000đ" : "3 min · 35,000 VND"}
								</option>
								<option value="walk_25k">
									{isVi ? "10 phút · 25.000đ" : "10 min · 25,000 VND"}
								</option>
								<option value="neither">
									{isVi ? "Không chọn bên nào" : "Neither"}
								</option>
								<option value="">{isVi ? "Chưa hỏi" : "Not asked"}</option>
							</select>
						</label>
						<label>
							{isVi ? "Nguồn thu thập" : "Source type"}
							<select
								value={custSourceType}
								onChange={(event) =>
									setCustSourceType(event.target.value as ObservationSourceType)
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
									isVi ? "Chọn thuận tiện tại mốc..." : "Convenience sample..."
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
								onChange={(event) => setCustTradeoffReason(event.target.value)}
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
											{row.observedAt} · {row.sourceType} · {row.validCount}/
											{row.askedCount}
											{row.recentSpendVnd !== null
												? ` · ${numberFmt.format(row.recentSpendVnd)} đ`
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
						<ul className="rf-survey-group-list">
							{priceGroups.map((group) => (
								<li key={group.groupKey} className="rf-survey-group-chip">
									<strong>
										{group.itemName} · {group.servingSize} · {group.channel}
									</strong>
									<span>
										{numberFmt.format(group.medianRegularPriceVnd)} đ (n=
										{group.observationCount})
									</span>
								</li>
							))}
						</ul>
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
						<label>
							{isVi ? "Khẩu phần / Size" : "Serving size"}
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
											{numberFmt.format(row.regularPriceVnd)} đ · {row.channel}{" "}
											· {row.observedAt}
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
							? "Lưu lượng người qua đường ≠ đơn hàng. Thời lượng đếm bắt buộc > 0 phút (phiếu cũ thiếu thời lượng giữ trống, không tự gán 15 phút)."
							: "Footfall does not equal orders. Duration must be > 0 minutes (legacy entries missing duration stay blank, never defaulted to 15 min)."}
					</p>

					{trafficRows.length === 0 ? (
						<p className="rf-survey-banner" data-tone="warning">
							{isVi
								? "Chưa có lượt đếm lưu lượng nào tại điểm này."
								: "No traffic counts recorded yet for this site."}
						</p>
					) : null}

					<form className="rf-survey-form" onSubmit={handleSaveTraffic}>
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
								placeholder="08:00-09:00"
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
								onChange={(event) => setTrafficDirection(event.target.value)}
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
						<div className="rf-survey-actions">
							<button type="submit" className="rf-survey-btn-primary">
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
					</form>

					{trafficRows.length > 0 ? (
						<ul className="rf-survey-list">
							{trafficRows.map((row) => {
								const rate = computeTrafficRatePerHour(row);
								return (
									<li key={row.id} className="rf-survey-item">
										<div>
											<strong>
												{row.observedAt} · {row.timeWindow} ·{" "}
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
																		isVi ? "người/giờ" : "people/hr"
																	}`
														}`}
												{row.standPoint ? ` · ${row.standPoint}` : ""}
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
		</section>
	);
}
