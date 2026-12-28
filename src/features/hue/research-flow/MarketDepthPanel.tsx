"use client";

import { useId, useState } from "react";
import {
	type CapacityFeasibility,
	type CompetitorBreakdown,
	type CompetitorBreakdownInput,
	checkCapacityFeasibility,
	computeLowBaseHighScenarios,
	computeMarketAndBreakEven,
	computeTamSamSom,
	type StabilityMatrix,
	summarizeCompetitorBreakdown,
	summarizeStabilityFromMatrix,
	type TamSamSomField,
	type TamSamSomInput,
	type TamSamSomIssue,
	tamSamSomFields,
} from "./analysis-extension";
import {
	scenarioPrice,
	resolveSiteScenario,
	type SiteScenarioDraft,
} from "./scenario";
import {
	type ScenarioSite,
	SiteScenarioFields,
	SiteLink,
	ScenarioResults,
} from "./SiteScenarioFields";
import type { CustomerSurveySummary, PriceGroupSummary } from "./surveys";
import type { Locale, ResearchBrief } from "./types";
import "./research-flow.css";

const copy = {
	vi: {
		title: "Phân tích thị trường và vận hành",
		missing: "Chưa có dữ liệu",
		customer: "Khách mục tiêu",
		hypothesis: "Giả thuyết khách mục tiêu",
		validResponses: "Phản hồi cá nhân hợp lệ",
		surveyNotReady: "Chưa đủ phản hồi để tổng hợp khảo sát.",
		customerNote:
			"POI trường học chỉ cung cấp bối cảnh vị trí. Tuổi và thu nhập cần dữ liệu khảo sát riêng.",
		competitors: "Đối thủ và giá",
		fourGroups: "POI 4 nhóm (Khách hàng)",
		allGroups: "POI mọi nhóm (So sánh)",
		sameIndustry: "Đối thủ cùng ngành",
		checked: "Số quán đã kiểm tra",
		combined: "Tổng theo phạm vi",
		dedup:
			"Không đủ mã điểm để loại trùng giữa các vùng có thể giao nhau. Bảng chỉ hiển thị số liệu từng vùng.",
		invalidCounts: "Số liệu hoặc mã định danh theo vùng không hợp lệ.",
		expectedPrice: "Giá dự kiến",
		observedPrice: "Giá đã quan sát",
		medianPrice: "Trung vị giá thường",
		priceObservations: "lần ghi giá",
		priceNote: "Đối chiếu giá theo cùng món, khẩu phần và kênh bán.",
		stability: "Độ ổn định ma trận",
		flips: "Cấu hình đảo hạng so với cấu hình đang áp dụng",
		noBaseline:
			"Cấu hình đang áp dụng chưa có một vị trí dẫn đầu duy nhất để đối chiếu đảo hạng.",
		noFlips: "Không có cấu hình hợp lệ đảo vị trí dẫn đầu.",
		operations: "Vận hành và trần công suất",
		breakEven: "Ngưỡng hòa vốn",
		capacity: "Trần công suất",
		capacityStatus: {
			incomplete: "Cần đủ dữ liệu hòa vốn và công suất.",
			feasible: "Trần công suất đáp ứng ngưỡng hòa vốn.",
			insufficient_capacity: "Trần công suất thấp hơn ngưỡng hòa vốn.",
			nonpositive_contribution:
				"Biên đóng góp mỗi đơn bằng 0 hoặc âm. Không tính ngưỡng hòa vốn.",
			invalid_assumptions:
				"Ngưỡng hòa vốn, trần công suất hoặc biên đóng góp không hợp lệ.",
		},
		ordersPerDay: "đơn/ngày",
		scenario: "Kịch bản giả định",
		marketTitle: "TAM / SAM / SOM theo kịch bản",
		marketNote:
			"Dùng cùng phân khúc khách mục tiêu và quy cách sản phẩm cho cả ba mức. SAM chỉ tính khách có thể phục vụ và đã khử trùng vùng giao nhau.",
		incomplete: "Nhập các giả định còn thiếu để tính quy mô tháng.",
		monthlyUnit: "đồng/tháng",
		ratioNote: "Ba thanh dùng chung mẫu số TAM.",
		zeroTam: "TAM bằng 0 nên không tính tỷ lệ so với TAM.",
		capHit: "SOM bị giới hạn bởi trần công suất tháng.",
		fields: {
			totalTargetCustomers: "Tổng số khách mục tiêu (TAM)",
			serviceableTargetCustomers: "Số khách mục tiêu có thể phục vụ (SAM)",
			monthlyFrequency: "Số đơn mỗi khách mỗi tháng",
			avgTicketVnd: "Giá trị trung bình mỗi đơn (đồng)",
			expectedShareRatio: "Thị phần kỳ vọng (tỷ lệ từ 0 đến 1)",
			maxOrdersPerDay: "Số đơn tối đa mỗi ngày",
			openDaysPerMonth: "Số ngày mở cửa mỗi tháng",
		},
		errors: {
			sam_exceeds_tam:
				"SAM vượt TAM vì số khách có thể phục vụ lớn hơn tổng số khách mục tiêu.",
			share_exceeds_one: "Thị phần kỳ vọng phải nằm trong khoảng 0 đến 1.",
			nonnegative_finite_required: "Giá trị phải là số hữu hạn và không âm.",
			invalid_order_capacity:
				"Số đơn tối đa mỗi ngày phải là số nguyên không âm.",
			invalid_open_days: "Số ngày mở cửa phải là số nguyên từ 1 đến 31.",
			nonfinite_result: "Giả định tạo kết quả vượt phạm vi tính toán.",
			market_order_violation: "Giả định làm SOM vượt SAM hoặc SAM vượt TAM.",
		},
	},
	en: {
		title: "Market and operating analysis",
		missing: "No data yet",
		customer: "Target customers",
		hypothesis: "Target customer hypothesis",
		validResponses: "Valid individual responses",
		surveyNotReady: "More responses are needed to summarize the survey.",
		customerNote:
			"School POIs provide location context. Age and income require separate survey data.",
		competitors: "Competitors and pricing",
		fourGroups: "Four-group POIs (Customers)",
		allGroups: "All-group POIs (Compare)",
		sameIndustry: "Same-industry competitors",
		checked: "Competitors checked",
		combined: "Scope totals",
		dedup:
			"There are not enough point IDs to rule out double counting. Only individual areas are shown.",
		invalidCounts: "Area counts or identifiers are invalid.",
		expectedPrice: "Expected price",
		observedPrice: "Observed price",
		medianPrice: "Median regular price",
		priceObservations: "price observations",
		priceNote:
			"Compare prices for the same item, serving size, and sales channel.",
		stability: "Matrix stability",
		flips: "Rank reversals relative to the active configuration",
		noBaseline:
			"The active configuration needs a unique leader before reversals can be identified.",
		noFlips: "No valid configuration changes the leader.",
		operations: "Operations and capacity",
		breakEven: "Break-even threshold",
		capacity: "Capacity limit",
		capacityStatus: {
			incomplete: "Break-even and capacity data are needed.",
			feasible: "Capacity meets the break-even threshold.",
			insufficient_capacity: "Capacity is below the break-even threshold.",
			nonpositive_contribution:
				"Contribution per order is zero or negative. A break-even threshold cannot be calculated.",
			invalid_assumptions:
				"Break-even, capacity, or contribution data are invalid.",
		},
		ordersPerDay: "orders/day",
		scenario: "Scenario assumption",
		marketTitle: "TAM / SAM / SOM scenario",
		marketNote:
			"Use the same customer segment and product specification for all three estimates. SAM counts serviceable target customers after deduplicating overlapping areas.",
		incomplete:
			"Enter the missing assumptions to estimate monthly market size.",
		monthlyUnit: "VND/month",
		ratioNote: "All bars use TAM as the denominator.",
		zeroTam: "TAM is zero, so shares of TAM are unavailable.",
		capHit: "SOM is limited by monthly capacity.",
		fields: {
			totalTargetCustomers: "Total target customers (TAM)",
			serviceableTargetCustomers: "Serviceable target customers (SAM)",
			monthlyFrequency: "Orders per customer per month",
			avgTicketVnd: "Average order value (VND)",
			expectedShareRatio: "Expected market share (ratio from 0 to 1)",
			maxOrdersPerDay: "Maximum orders per day",
			openDaysPerMonth: "Opening days per month",
		},
		errors: {
			sam_exceeds_tam:
				"SAM exceeds TAM because serviceable target customers outnumber total target customers.",
			share_exceeds_one: "Expected market share must be between 0 and 1.",
			nonnegative_finite_required: "The value must be finite and non-negative.",
			invalid_order_capacity:
				"Maximum daily orders must be a non-negative integer.",
			invalid_open_days: "Opening days must be a whole number from 1 to 31.",
			nonfinite_result:
				"The assumptions produce a result outside the calculation range.",
			market_order_violation:
				"The assumptions put SOM above SAM or SAM above TAM.",
		},
	},
} satisfies Record<
	Locale,
	{
		capacityStatus: Record<CapacityFeasibility["status"], string>;
		fields: Record<TamSamSomField, string>;
		errors: Record<TamSamSomIssue, string>;
		[key: string]: unknown;
	}
>;

type DepthLabels = (typeof copy)[Locale];
type Formatter = Intl.NumberFormat;

export type CustomerSegmentItem = {
	label: string;
	count: number | null;
	note?: string;
};

export type MarketBreakEvenDefaults = {
	fixedCostVnd?: number | null;
	rentVndMonth?: number | null;
	otherFixedCostVndMonth?: number | null;
	variableCostPerOrderVnd?: number | null;
};

export type MarketDepthPanelProps = {
	scenarioSites?: readonly ScenarioSite[];
	onScenarioChange?: (siteId: string, draft: SiteScenarioDraft) => void;
	locale: Locale;
	/** A1 scope key. Change it when the industry, dataset, radius or sites change. */
	scopeKey: string;
	brief?: ResearchBrief | null;
	/** Pass only A3 observations filtered to this research run and scope. */
	customerSurvey?: Pick<
		CustomerSurveySummary,
		"status" | "individualValidCount"
	> | null;
	customerSegments?: readonly CustomerSegmentItem[];
	priceGroup?:
		| (Pick<
				PriceGroupSummary,
				| "itemName"
				| "servingSize"
				| "channel"
				| "observationCount"
				| "medianRegularPriceVnd"
		  > & { uniqueShopCount?: number | null })
		| null;
	competitors?: CompetitorBreakdownInput;
	matrix?: StabilityMatrix;
	capacity?: {
		breakEvenOrdersPerDay: number | null;
		maxOrdersPerDay: number | null;
		contributionPerOrderVnd?: number | null;
	};
	breakEvenDefaults?: MarketBreakEvenDefaults;
};

function CompetitorCounts({
	breakdown,
	labels,
	number,
}: {
	breakdown: CompetitorBreakdown;
	labels: DepthLabels;
	number: Formatter;
}) {
	const areas = breakdown.areas;
	const rows = [
		["customersFourGroupPoi", labels.fourGroups],
		["compareAllGroupPoi", labels.allGroups],
		["sameIndustry", labels.sameIndustry],
		["checkedCompetitors", labels.checked],
	] as const;
	const showTotals = breakdown.status === "ok" && areas.length > 1;
	const warning =
		breakdown.status === "deduplication_required"
			? labels.dedup
			: breakdown.status === "invalid_counts"
				? labels.invalidCounts
				: null;
	return (
		<>
			{warning && (
				<p
					className={
						breakdown.status === "deduplication_required"
							? "rf-depth-note"
							: "rf-depth-warning"
					}
					role="status"
				>
					{warning}
				</p>
			)}
			{areas.length === 0 ? (
				<p className="rf-depth-note">{labels.missing}</p>
			) : (
				<div className="rf-depth-table-wrap">
					<table className="rf-depth-table">
						<caption>{labels.competitors}</caption>
						<thead>
							<tr>
								<td />
								{areas.map((area) => (
									<th key={area.areaId} scope="col">
										{area.areaId}
									</th>
								))}
								{showTotals && <th scope="col">{labels.combined}</th>}
							</tr>
						</thead>
						<tbody>
							{rows.map(([key, label]) => (
								<tr key={key}>
									<th scope="row">{label}</th>
									{areas.map((area) => (
										<td key={area.areaId}>
											{area[key] === null
												? labels.missing
												: number.format(area[key])}
										</td>
									))}
									{showTotals && (
										<td>
											{breakdown.totals[key] === null
												? labels.missing
												: number.format(breakdown.totals[key])}
										</td>
									)}
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}
		</>
	);
}

function MarketScenario({
	site,
	onScenarioChange,
	labels,
	number,
	locale,
	activeBrief,
	capacity,
	breakEvenDefaults,
}: {
	site?: ScenarioSite;
	onScenarioChange?: MarketDepthPanelProps["onScenarioChange"];
	labels: DepthLabels;
	number: Formatter;
	locale: Locale;
	activeBrief: ResearchBrief | null;
	capacity?: MarketDepthPanelProps["capacity"];
	breakEvenDefaults?: MarketBreakEvenDefaults;
}) {
	const id = useId();
	const isVi = locale === "vi";
	const [localDraft, setDraft] = useState<
		Partial<Record<TamSamSomField, string>>
	>({});
	const [showLinkedBreakEven, setShowLinkedBreakEven] = useState(false);
	const [showRange, setShowRange] = useState(false);
	const [fixedCostDraft, setFixedCostDraft] = useState(
		breakEvenDefaults?.fixedCostVnd != null
			? String(breakEvenDefaults.fixedCostVnd)
			: "",
	);
	const [variableCostDraft, setVariableCostDraft] = useState(
		breakEvenDefaults?.variableCostPerOrderVnd != null
			? String(breakEvenDefaults.variableCostPerOrderVnd)
			: "",
	);
	const [lowShareDraft, setLowShareDraft] = useState("");
	const [baseShareDraft, setBaseShareDraft] = useState("");
	const [highShareDraft, setHighShareDraft] = useState("");

	const siteProps =
		site && activeBrief && onScenarioChange
			? { site, brief: activeBrief, onChange: onScenarioChange, locale }
			: null;
	const siteDraft = siteProps?.brief.siteScenarios?.[siteProps.site.siteId];
	const scenario = siteProps
		? resolveSiteScenario(siteProps.brief, siteProps.site.siteId)
		: null;
	const input: TamSamSomInput = { ...siteDraft?.market };
	if (!siteProps) {
		for (const field of tamSamSomFields) {
			const value = localDraft[field];
			input[field] =
				value === undefined || value.trim() === "" ? null : Number(value);
		}
	}
	const result = computeTamSamSom(input);
	const financeInput = scenario?.marketInput ?? {
		...input,
		fixedCostVnd: fixedCostDraft.trim() === "" ? null : Number(fixedCostDraft),
		rentVndMonth: breakEvenDefaults?.rentVndMonth ?? null,
		otherFixedCostVndMonth: breakEvenDefaults?.otherFixedCostVndMonth ?? null,
		variableCostPerOrderVnd:
			variableCostDraft.trim() === "" ? null : Number(variableCostDraft),
	};
	const linkedResult = scenario
		? scenario.market
		: showLinkedBreakEven
			? computeMarketAndBreakEven(financeInput)
			: null;
	const baseShare = scenario
		? input.expectedShareRatio
		: baseShareDraft.trim() === ""
			? null
			: Number(baseShareDraft);
	const rangeResult =
		showRange &&
		(!scenario || scenario.linked) &&
		lowShareDraft.trim() !== "" &&
		baseShare != null &&
		highShareDraft.trim() !== ""
			? computeLowBaseHighScenarios(financeInput, {
					lowShareRatio: Number(lowShareDraft),
					baseShareRatio: baseShare,
					highShareRatio: Number(highShareDraft),
				})
			: null;
	const measures =
		result.status === "ok"
			? [
					{ label: "TAM", value: result.tamVnd, ratio: result.ratiosOfTam.tam },
					{ label: "SAM", value: result.samVnd, ratio: result.ratiosOfTam.sam },
					{ label: "SOM", value: result.somVnd, ratio: result.ratiosOfTam.som },
				]
			: [];

	const selectedPrice = activeBrief
		? scenarioPrice(activeBrief.productSpec)
		: null;
	const syncFromBrief = () => {
		setDraft((current) => ({
			...current,
			...(selectedPrice != null ? { avgTicketVnd: String(selectedPrice) } : {}),
			...(capacity?.maxOrdersPerDay != null
				? { maxOrdersPerDay: String(capacity.maxOrdersPerDay) }
				: {}),
		}));
	};

	return (
		<details className="rf-depth-scenario">
			<summary className="rf-depth-summary">
				{site ? `${site.label} · ` : ""}
				{labels.marketTitle}
			</summary>
			{siteProps && <SiteScenarioFields {...siteProps} />}
			<p className="rf-depth-note">{labels.marketNote}</p>
			<p className="rf-depth-note">
				{activeBrief
					? isVi
						? "Tương thích phạm vi: đang gắn với hồ sơ nghiên cứu hiện tại."
						: "Scope compatibility: aligned with the active research brief."
					: isVi
						? "Chưa có hồ sơ nghiên cứu khớp phạm vi; số liệu đang là kịch bản nhập tay."
						: "No matching research brief for this scope; values are manual scenario inputs."}
			</p>
			{!siteProps &&
				(selectedPrice != null || capacity?.maxOrdersPerDay != null) && (
					<button
						type="button"
						className="rf-depth-sync-btn"
						onClick={syncFromBrief}
					>
						{isVi
							? "Đồng bộ giá & công suất từ đề cương"
							: "Sync price & capacity"}
					</button>
				)}
			<div className="rf-depth-fields">
				{tamSamSomFields.map((field) => {
					const integer =
						field === "openDaysPerMonth" || field === "maxOrdersPerDay";
					const max =
						field === "expectedShareRatio"
							? 1
							: field === "openDaysPerMonth"
								? 31
								: undefined;
					const invalid =
						result.status === "invalid_assumptions" && result.field === field;
					return (
						<label className="rf-depth-field" key={field}>
							{labels.fields[field]}
							<span className="rf-depth-assumption">{labels.scenario}</span>
							<input
								className="rf-depth-input"
								type="number"
								min={0}
								max={max}
								step={integer ? 1 : "any"}
								value={
									siteProps ? (input[field] ?? "") : (localDraft[field] ?? "")
								}
								aria-invalid={invalid || undefined}
								aria-describedby={invalid ? id : undefined}
								onChange={({ currentTarget }) => {
									const value = currentTarget.value;
									if (siteProps)
										siteProps.onChange(siteProps.site.siteId, {
											...siteDraft,
											market: {
												...input,
												[field]: value === "" ? null : Number(value),
											},
											linkedProduct: [
												"avgTicketVnd",
												"openDaysPerMonth",
												"maxOrdersPerDay",
											].includes(field)
												? undefined
												: siteDraft?.linkedProduct,
										});
									else setDraft((current) => ({ ...current, [field]: value }));
								}}
							/>
						</label>
					);
				})}
			</div>
			{result.status === "incomplete" && (
				<p className="rf-depth-note">{labels.incomplete}</p>
			)}
			{result.status === "invalid_assumptions" && (
				<p className="rf-depth-warning" role="alert" id={id}>
					{result.field && <strong>{labels.fields[result.field]} · </strong>}
					{labels.errors[result.reason]}
				</p>
			)}
			{result.status === "ok" && (
				<div className="rf-depth-results" aria-live="polite">
					<p className="rf-depth-note">
						{result.tamVnd === 0 ? labels.zeroTam : labels.ratioNote}
					</p>
					{measures.map(({ label, value, ratio }) => (
						<div className="rf-depth-measure" key={label}>
							<span>
								<strong>{label}</strong> · {number.format(value)}{" "}
								{labels.monthlyUnit}
							</span>
							{result.tamVnd > 0 && (
								<meter
									className="rf-depth-meter"
									min={0}
									max={1}
									value={ratio}
									aria-label={label}
								/>
							)}
						</div>
					))}
					{result.capacityLimited && (
						<p className="rf-depth-note">{labels.capHit}</p>
					)}
				</div>
			)}
			<div className="rf-depth-actions">
				{siteProps ? (
					<SiteLink {...siteProps} fields={labels.fields} />
				) : (
					<button
						type="button"
						onClick={() => setShowLinkedBreakEven((v) => !v)}
					>
						{isVi
							? showLinkedBreakEven
								? "Ẩn liên kết hòa vốn"
								: "Liên kết TAM/SAM/SOM với hòa vốn"
							: showLinkedBreakEven
								? "Hide break-even linkage"
								: "Link with break-even"}
					</button>
				)}
				<button type="button" onClick={() => setShowRange((v) => !v)}>
					{isVi
						? showRange
							? "Ẩn kịch bản Thấp/Cơ sở/Cao"
							: "So sánh Thấp/Cơ sở/Cao"
						: showRange
							? "Hide Low/Base/High"
							: "Compare Low/Base/High"}
				</button>
			</div>
			{(scenario?.linked || showLinkedBreakEven) && (
				<div className="rf-depth-results">
					{!scenario && (
						<div className="rf-depth-fields">
							<label className="rf-depth-field">
								{isVi
									? "Chi phí cố định tháng gồm tiền thuê (đồng)"
									: "Monthly fixed cost incl. rent (VND)"}
								<input
									className="rf-depth-input"
									type="number"
									min={0}
									step="any"
									value={fixedCostDraft}
									onChange={({ currentTarget }) =>
										setFixedCostDraft(currentTarget.value)
									}
								/>
							</label>
							<label className="rf-depth-field">
								{isVi
									? "Chi phí biến đổi mỗi đơn (đồng)"
									: "Variable cost per order (VND)"}
								<input
									className="rf-depth-input"
									type="number"
									min={0}
									step="any"
									value={variableCostDraft}
									onChange={({ currentTarget }) =>
										setVariableCostDraft(currentTarget.value)
									}
								/>
							</label>
						</div>
					)}
					{linkedResult?.status === "invalid_assumptions" && (
						<p className="rf-depth-warning">
							{isVi
								? "Kiểm tra biên đóng góp, định phí và số ngày mở."
								: "Check contribution, fixed cost and opening days."}
						</p>
					)}
					{linkedResult?.status === "incomplete" && (
						<p className="rf-depth-note">
							{isVi
								? "Chưa đủ dữ liệu tài chính và thị trường."
								: "Incomplete finance and market inputs."}
						</p>
					)}
					{linkedResult?.status === "ok" && (
						<div>
							<p className="rf-depth-text">
								{isVi ? "Hòa vốn" : "Break-even"} ·{" "}
								{number.format(linkedResult.breakEvenOrdersPerMonth)}{" "}
								{isVi ? "đơn/tháng" : "orders/month"} (
								{number.format(linkedResult.breakEvenOrdersPerDay)}{" "}
								{labels.ordersPerDay})
							</p>
							<p className="rf-depth-text">
								{isVi ? "Nhu cầu dự kiến" : "Expected demand"} ·{" "}
								{number.format(linkedResult.demandOrdersPerMonth)} ·{" "}
								{isVi ? "Công suất" : "Capacity"} ·{" "}
								{number.format(linkedResult.capacityOrdersPerMonth)} ·{" "}
								{isVi ? "Giới hạn bởi" : "Limited by"}:{" "}
								{linkedResult.limitingFactor === "both"
									? isVi
										? "Cả hai"
										: "Both"
									: linkedResult.limitingFactor === "capacity"
										? isVi
											? "Công suất"
											: "Capacity"
										: isVi
											? "Nhu cầu"
											: "Demand"}
							</p>
							<p className="rf-depth-text">
								{isVi ? "Chênh lệch sau định phí" : "Monthly operating surplus"}{" "}
								· {number.format(linkedResult.netMonthlySurplusVnd)}{" "}
								{labels.monthlyUnit}
							</p>
							{
								<ScenarioResults
									locale={locale}
									result={linkedResult}
									input={financeInput}
								/>
							}
							{linkedResult.capacityWarning && (
								<p className="rf-depth-warning" role="status">
									{isVi
										? linkedResult.capacityWarning
										: "Monthly capacity is below break-even."}
								</p>
							)}
							{linkedResult.demandWarning && (
								<p className="rf-depth-warning" role="status">
									{isVi
										? linkedResult.demandWarning
										: "Expected demand is below break-even."}
								</p>
							)}
						</div>
					)}
				</div>
			)}
			{showRange && (
				<div className="rf-depth-results">
					<div className="rf-depth-fields">
						<label className="rf-depth-field">
							{isVi ? "Thị phần thấp (0–1)" : "Low share (0–1)"}
							<input
								className="rf-depth-input"
								type="number"
								min={0}
								max={1}
								step="any"
								value={lowShareDraft}
								onChange={({ currentTarget }) =>
									setLowShareDraft(currentTarget.value)
								}
							/>
						</label>
						<label className="rf-depth-field">
							{isVi ? "Thị phần cơ sở (0–1)" : "Base share (0–1)"}
							<input
								className="rf-depth-input"
								type="number"
								min={0}
								max={1}
								step="any"
								value={scenario ? (baseShare ?? "") : baseShareDraft}
								readOnly={!!scenario}
								onChange={({ currentTarget }) =>
									setBaseShareDraft(currentTarget.value)
								}
							/>
						</label>
						<label className="rf-depth-field">
							{isVi ? "Thị phần cao (0–1)" : "High share (0–1)"}
							<input
								className="rf-depth-input"
								type="number"
								min={0}
								max={1}
								step="any"
								value={highShareDraft}
								onChange={({ currentTarget }) =>
									setHighShareDraft(currentTarget.value)
								}
							/>
						</label>
					</div>
					{scenario && !scenario.linked && (
						<p className="rf-depth-note">
							{isVi
								? "Xác nhận cùng kịch bản để so sánh ba mức."
								: "Confirm the same scenario to compare ranges."}
						</p>
					)}
					{rangeResult?.status === "ok" && (
						<div>
							<p className="rf-depth-text">
								{isVi ? "Thấp" : "Low"}: {number.format(rangeResult.low.somVnd)}{" "}
								· {isVi ? "Cơ sở" : "Base"}:{" "}
								{number.format(rangeResult.base.somVnd)} ·{" "}
								{isVi ? "Cao" : "High"}:{" "}
								{number.format(rangeResult.high.somVnd)} {labels.monthlyUnit}
							</p>
							<p className="rf-depth-text">
								{isVi
									? "Chênh lệch sau định phí (thấp / cơ sở / cao)"
									: "Operating surplus (low / base / high)"}{" "}
								·{" "}
								{[rangeResult.low, rangeResult.base, rangeResult.high]
									.map((r) => number.format(r.netMonthlySurplusVnd))
									.join(" / ")}{" "}
								{labels.monthlyUnit}
							</p>
							<p className="rf-depth-note">
								{isVi
									? rangeResult.disclaimer
									: "User-defined scenarios, not statistical confidence intervals."}
							</p>
						</div>
					)}
					{rangeResult?.status === "invalid_range" && (
						<p className="rf-depth-warning" role="alert">
							{isVi
								? "Khoảng thị phần phải thỏa 0 ≤ Thấp ≤ Cơ sở ≤ Cao ≤ 1."
								: "Share range must satisfy 0 ≤ Low ≤ Base ≤ High ≤ 1."}
						</p>
					)}
				</div>
			)}
		</details>
	);
}

export function MarketDepthPanel({
	scenarioSites,
	onScenarioChange,
	locale,
	scopeKey,
	brief,
	customerSurvey,
	customerSegments,
	priceGroup,
	competitors,
	matrix,
	capacity,
	breakEvenDefaults,
}: MarketDepthPanelProps) {
	const id = useId();
	const labels = copy[locale];
	const number = new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US", {
		maximumFractionDigits: 2,
	});
	const money = (value: number | null | undefined) =>
		value == null ? labels.missing : `${number.format(value)} ₫`;
	const activeBrief = brief?.scopeKey === scopeKey ? brief : null;
	const breakdown = competitors && summarizeCompetitorBreakdown(competitors);
	const stability = matrix && summarizeStabilityFromMatrix(matrix);
	const feasibility = checkCapacityFeasibility(
		capacity?.breakEvenOrdersPerDay,
		capacity?.maxOrdersPerDay,
		capacity?.contributionPerOrderVnd,
	);

	return (
		<section className="rf-depth-panel" aria-labelledby={id}>
			<h2 className="rf-depth-heading" id={id}>
				{labels.title}
			</h2>
			<section className="rf-depth-section">
				<h3 className="rf-depth-subheading">{labels.customer}</h3>
				<p className="rf-depth-text">
					<strong>{labels.hypothesis}</strong> ·{" "}
					{activeBrief?.targetCustomer.description.trim() || labels.missing}
				</p>
				{customerSurvey && (
					<p className="rf-depth-text">
						{labels.validResponses} ·{" "}
						{number.format(customerSurvey.individualValidCount)}
						{customerSurvey.status !== "ready" && ` · ${labels.surveyNotReady}`}
					</p>
				)}
				{customerSegments && customerSegments.length > 0 && (
					<ul className="rf-depth-segments">
						{customerSegments.map((segment) => (
							<li key={segment.label}>
								<strong>{segment.label}</strong>:{" "}
								{segment.count == null
									? labels.missing
									: number.format(segment.count)}
								{segment.note ? ` · ${segment.note}` : ""}
							</li>
						))}
					</ul>
				)}
				<p className="rf-depth-note">{labels.customerNote}</p>
			</section>
			<section className="rf-depth-section">
				<h3 className="rf-depth-subheading">{labels.competitors}</h3>
				{breakdown ? (
					<CompetitorCounts
						breakdown={breakdown}
						labels={labels}
						number={number}
					/>
				) : (
					<p className="rf-depth-note">{labels.missing}</p>
				)}
				<p className="rf-depth-text">
					{labels.expectedPrice} ·{" "}
					{money(activeBrief?.productSpec.expectedPriceVnd)}
				</p>
				<p className="rf-depth-text">
					{labels.observedPrice} ·{" "}
					{money(activeBrief?.productSpec.observedPriceVnd)}
				</p>
				{priceGroup && (
					<p className="rf-depth-text">
						{labels.medianPrice} · {money(priceGroup.medianRegularPriceVnd)} ·{" "}
						{priceGroup.itemName} · {priceGroup.servingSize} ·{" "}
						{priceGroup.channel === "app"
							? locale === "vi"
								? "Ứng dụng"
								: "App"
							: locale === "vi"
								? "Tại quán"
								: "In store"}{" "}
						· {number.format(priceGroup.observationCount)}{" "}
						{labels.priceObservations}
						{priceGroup.uniqueShopCount != null &&
							` · ${number.format(priceGroup.uniqueShopCount)} ${locale === "vi" ? "quán duy nhất" : "unique shops"}`}
					</p>
				)}
				<p className="rf-depth-note">{labels.priceNote}</p>
			</section>
			<section className="rf-depth-section">
				<h3 className="rf-depth-subheading">{labels.stability}</h3>
				{stability ? (
					<>
						<p className="rf-depth-text">{stability.text[locale]}</p>
						<p className="rf-depth-note">{stability.note[locale]}</p>
						{stability.flips.length > 0 ? (
							<details className="rf-depth-flips">
								<summary className="rf-depth-summary">{labels.flips}</summary>
								<ul className="rf-depth-flip-list">
									{stability.flips.map(
										({ leader, radiusKm, weightsLabel, presetIndex }) => (
											<li key={`${radiusKm}-${presetIndex}-${weightsLabel}`}>
												{leader} · {number.format(radiusKm)} km · {weightsLabel}
											</li>
										),
									)}
								</ul>
							</details>
						) : (
							<p className="rf-depth-note">
								{stability.baselineLeader === null
									? labels.noBaseline
									: labels.noFlips}
							</p>
						)}
					</>
				) : (
					<p className="rf-depth-note">{labels.missing}</p>
				)}
			</section>
			<section className="rf-depth-section">
				<h3 className="rf-depth-subheading">{labels.operations}</h3>
				{"headroomOrdersPerDay" in feasibility && (
					<p className="rf-depth-text">
						{labels.breakEven} ·{" "}
						{number.format(feasibility.breakEvenOrdersPerDay)}{" "}
						{labels.ordersPerDay}
						{" · "}
						{labels.capacity} · {number.format(feasibility.maxOrdersPerDay)}{" "}
						{labels.ordersPerDay}
					</p>
				)}
				<p
					className={
						feasibility.status === "feasible" ||
						feasibility.status === "incomplete"
							? "rf-depth-note"
							: "rf-depth-warning"
					}
				>
					{labels.capacityStatus[feasibility.status]}
				</p>
			</section>
			{scenarioSites?.length && activeBrief && onScenarioChange ? (
				scenarioSites.map((site) => (
					<MarketScenario
						key={scopeKey + site.siteId}
						site={site}
						onScenarioChange={onScenarioChange}
						labels={labels}
						number={number}
						locale={locale}
						activeBrief={activeBrief}
					/>
				))
			) : (
				<MarketScenario
					key={scopeKey}
					labels={labels}
					number={number}
					locale={locale}
					activeBrief={activeBrief}
					capacity={capacity}
					breakEvenDefaults={breakEvenDefaults}
				/>
			)}
		</section>
	);
}
