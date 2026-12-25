"use client";

import { useState } from "react";
import { type CompareFinance, SURPLUS_BASIS_NOTE } from "../compare-finance";
import { TornadoSensitivityChart } from "../HueCharts";
import type {
	MarketAndBreakEvenResult,
	MarketAndBreakEvenInput,
	TamSamSomField,
} from "./analysis-extension";
import {
	importFinance,
	productIdentity,
	resolveSiteScenario,
	scenarioSensitivity,
	type SiteScenarioDraft,
} from "./scenario";
import type { Locale, ResearchBrief } from "./types";

export type ScenarioSite = {
	siteId: string;
	label: string;
	legacy?: CompareFinance | null;
};
type SiteProps = {
	brief: ResearchBrief;
	site: ScenarioSite;
	locale: Locale;
	onChange: (siteId: string, draft: SiteScenarioDraft) => void;
};

const names = {
	priceVnd: ["Giá áp dụng (đ/đơn)", "Applied price (VND/order)"],
	variableCostPerOrderVnd: ["Biến phí (đ/đơn)", "Variable cost (VND/order)"],
	maxOrdersPerDay: ["Công suất (đơn/ngày)", "Capacity (orders/day)"],
	openDaysPerMonth: ["Ngày mở/tháng", "Open days/month"],
	fixedCostVnd: [
		"Tổng định phí gồm thuê (đ/tháng)",
		"Fixed cost including rent (VND/month)",
	],
	rentVndMonth: ["Tiền thuê (đ/tháng)", "Rent (VND/month)"],
	otherFixedCostVndMonth: [
		"Định phí khác (đ/tháng)",
		"Other fixed costs (VND/month)",
	],
} as const;

export function SiteScenarioFields({
	brief,
	site,
	locale,
	onChange,
}: SiteProps) {
	const { siteId, label, legacy } = site;
	const current = brief.siteScenarios?.[siteId] ?? {};
	const resolved = resolveSiteScenario(brief, siteId);
	const vi = locale === "vi";
	const index = vi ? 0 : 1;
	const split = resolved.costMode === "split";
	const update = (patch: SiteScenarioDraft) =>
		onChange(siteId, { ...current, ...patch });
	const effective = {
		...resolved,
		priceVnd: resolved.effectivePriceVnd,
		fixedCostVnd: resolved.effectiveFixedCostVnd,
	};
	const fields: (keyof typeof names)[] = [
		"priceVnd",
		"variableCostPerOrderVnd",
		"maxOrdersPerDay",
		"openDaysPerMonth",
	];
	if (split) fields.push("rentVndMonth", "otherFixedCostVndMonth");
	else fields.push("fixedCostVnd");
	const format = (v: number | null | undefined) =>
		v == null ? "—" : v.toLocaleString(vi ? "vi-VN" : "en-US");
	return (
		<fieldset className="rf-depth-section">
			<legend>
				{vi ? "Kịch bản riêng" : "Site assumptions"} · {label}
			</legend>
			<p className="rf-depth-note">
				{vi
					? "Để trống để dùng giá trị từ đề cương. Giá và chi phí nhập ở đây chỉ áp dụng cho điểm này."
					: "Leave blank to inherit brief values. These overrides apply only to this site."}
			</p>
			<label className="rf-depth-field">
				{vi ? "Cách nhập định phí" : "Fixed cost method"}
				<select
					className="rf-depth-input"
					value={current.costMode ?? ""}
					onChange={(e) =>
						update({
							costMode:
								e.target.value === "combined"
									? "combined"
									: e.target.value === "split"
										? "split"
										: undefined,
						})
					}
				>
					<option value="">{vi ? "Theo đề cương" : "From brief"}</option>
					<option value="combined">
						{vi ? "Tổng đã gồm thuê" : "Total includes rent"}
					</option>
					<option value="split">
						{vi ? "Tiền thuê + định phí khác" : "Rent + other fixed costs"}
					</option>
				</select>
			</label>
			<div className="rf-depth-fields">
				{fields.map((field) => (
					<label key={field} className="rf-depth-field">
						{names[field][index]}
						<span className="rf-depth-assumption">
							{current[field] == null
								? vi
									? "Kế thừa"
									: "Inherited"
								: vi
									? "Riêng"
									: "Override"}{" "}
							· {format(effective[field])}
						</span>
						<input
							type="number"
							min={0}
							max={field === "openDaysPerMonth" ? 31 : undefined}
							step={
								field === "openDaysPerMonth" || field === "maxOrdersPerDay"
									? 1
									: "any"
							}
							className="rf-depth-input"
							aria-label={`${label} · ${names[field][index]}`}
							value={current[field] ?? ""}
							placeholder={format(effective[field])}
							onChange={({ currentTarget }) =>
								update({
									[field]:
										currentTarget.value === ""
											? undefined
											: currentTarget.valueAsNumber,
								})
							}
						/>
					</label>
				))}
			</div>
			{legacy && (
				<button
					className="rf-depth-sync-btn"
					type="button"
					onClick={() => update(importFinance(legacy))}
				>
					{vi
						? "Dùng giá, chi phí và ngày mở từ bảng tài chính"
						: "Import price, costs and days from finance table"}{" "}
					· {label}
				</button>
			)}
			<p className="rf-depth-text">
				{vi ? "Hòa vốn" : "Break-even"} ·{" "}
				{format(resolved.breakEvenOrdersPerMonth)}{" "}
				{vi ? "đơn/tháng" : "orders/month"} ·{" "}
				{format(resolved.breakEvenOrdersPerDay)}{" "}
				{vi ? "đơn/ngày" : "orders/day"}
			</p>
			{resolved.invalid && (
				<p className="rf-depth-warning" role="alert">
					{vi
						? "Nhập số không âm, công suất nguyên và 1–31 ngày mở."
						: "Use non-negative values, integer capacity and 1–31 open days."}
				</p>
			)}
			{split &&
				(resolved.rentVndMonth == null ||
					resolved.otherFixedCostVndMonth == null) && (
					<p className="rf-depth-note">
						{vi
							? "Cần cả tiền thuê và định phí khác. Nhập 0 nếu khoản đó thực sự bằng 0."
							: "Enter both rent and other fixed costs, using zero only if known."}
					</p>
				)}
			{resolved.contributionPerOrderVnd != null &&
				resolved.contributionPerOrderVnd <= 0 && (
					<p className="rf-depth-warning">
						{vi
							? "Biên đóng góp không dương, chưa thể đạt hòa vốn."
							: "Non-positive contribution. No finite break-even."}
					</p>
				)}
		</fieldset>
	);
}

export function SiteLink({
	brief,
	site,
	locale,
	onChange,
	fields,
}: SiteProps & { fields: Record<TamSamSomField, string> }) {
	const vi = locale === "vi";
	const draft = brief.siteScenarios?.[site.siteId] ?? {};
	const resolved = resolveSiteScenario(brief, site.siteId);
	const values = {
		avgTicketVnd: resolved.effectivePriceVnd,
		maxOrdersPerDay: resolved.maxOrdersPerDay,
		openDaysPerMonth: resolved.openDaysPerMonth,
	};
	const different = (Object.keys(values) as (keyof typeof values)[]).filter(
		(key) => values[key] !== draft.market?.[key],
	);
	return (
		<div className="rf-depth-actions">
			{different.length > 0 && (
				<p className="rf-depth-note">
					{vi ? "Khác kịch bản tài chính" : "Differs from site finance"} ·{" "}
					{different.map((key) => fields[key]).join(", ")}
				</p>
			)}
			<button
				type="button"
				className="rf-depth-sync-btn"
				disabled={
					resolved.invalid || Object.values(values).some((v) => v == null)
				}
				onClick={() =>
					onChange(site.siteId, {
						...draft,
						market: { ...draft.market, ...values },
						linkedProduct: undefined,
					})
				}
			>
				{vi
					? "Sao chép giá áp dụng làm giá trị đơn, công suất và ngày mở"
					: "Copy applied price as ticket, capacity and days"}
			</button>
			<label>
				<input
					type="checkbox"
					checked={resolved.linked}
					disabled={!resolved.matches || resolved.invalid}
					onChange={(e) =>
						onChange(site.siteId, {
							...draft,
							linkedProduct: e.target.checked
								? productIdentity(brief)
								: undefined,
						})
					}
				/>
				{vi
					? "Xác nhận cùng tháng, phạm vi, nhóm khách, quy cách và một đơn tương ứng một sản phẩm để tính hòa vốn"
					: "Link break-even for the same month, scope, segment and product, with one item per order"}
			</label>
		</div>
	);
}

const sensitivityLabels = {
	orders: ["Đơn mỗi khách", "Orders/customer"],
	rent: ["Tiền thuê", "Rent"],
	price: ["Giá bán", "Price"],
	cost: ["Biến phí", "Variable cost"],
	share: ["Thị phần", "Share"],
	days: ["Ngày mở/tháng", "Open days/month"],
};

export function ScenarioResults({
	locale,
	result,
	input,
}: {
	locale: Locale;
	result: Extract<MarketAndBreakEvenResult, { status: "ok" }>;
	input: MarketAndBreakEvenInput;
}) {
	const vi = locale === "vi";
	const [shock, setShock] = useState("10");
	const rows = scenarioSensitivity(input, Number(shock) / 100);
	const money = (n: number | null) =>
		n == null
			? "—"
			: n.toLocaleString(vi ? "vi-VN" : "en-US", { maximumFractionDigits: 2 });
	return (
		<>
			<p className="rf-depth-text">
				{vi ? "Đơn có thể bán mỗi tháng" : "Sellable orders/month"} ·{" "}
				{money(result.sellableOrdersPerMonth)}
			</p>
			<p className="rf-depth-text">
				{vi ? "Trần thuê hòa vốn (đ/tháng)" : "Break-even rent (VND/month)"} ·{" "}
				{money(result.maxRentVnd)}
			</p>
			{result.maxRentVnd === null && (
				<p className="rf-depth-note">
					{vi
						? "Tách thuê và định phí khác để tính trần thuê."
						: "Separate rent and other fixed costs to calculate rent ceiling."}
				</p>
			)}
			{result.maxRentVnd != null && result.maxRentVnd < 0 && (
				<p className="rf-depth-warning">
					{vi
						? "Chưa hòa vốn ngay cả khi miễn thuê."
						: "Below break-even even without rent."}
				</p>
			)}
			<p className="rf-depth-text">
				{vi
					? "Giá hòa vốn (đ/đơn, sản lượng không đổi)"
					: "Break-even price (VND/order, constant volume)"}{" "}
				· {money(result.breakEvenPriceVnd)} ·{" "}
				{vi ? "Biên an toàn" : "Safety margin"} ·{" "}
				{result.safetyMarginRatio == null
					? "—"
					: `${money(100 * result.safetyMarginRatio)}%`}
			</p>
			<p className="rf-depth-note">{SURPLUS_BASIS_NOTE[locale]}</p>
			<label className="rf-depth-field">
				{vi
					? "Giả định thay đổi riêng từng biến (±%)"
					: "One-variable assumptions (±%)"}
				<input
					type="number"
					className="rf-depth-input"
					min="0"
					max="100"
					step="any"
					value={shock}
					onChange={(e) => setShock(e.target.value)}
				/>
			</label>
			{rows.length === 0 ? (
				<p className="rf-depth-warning">
					{vi
						? "Chọn mức trên 0 và không quá 100%."
						: "Choose a change above 0 and at most 100%."}
				</p>
			) : (
				<>
					<TornadoSensitivityChart
						rows={rows}
						shockPercent={Number(shock)}
						locale={locale}
					/>
					<div className="rf-depth-table-wrap">
						<table className="rf-depth-table">
							<caption>
								{vi
									? "Thay đổi chênh lệch sau định phí (đ/tháng). Mỗi hàng độc lập."
									: "Surplus change (VND/month). Each row is independent."}
							</caption>
							<thead>
								<tr>
									<th>{vi ? "Biến" : "Input"}</th>
									<th>−{shock}%</th>
									<th>+{shock}%</th>
								</tr>
							</thead>
							<tbody>
								{rows.map((row) => (
									<tr key={row.field}>
										<th scope="row">
											{sensitivityLabels[row.field][vi ? 0 : 1]}
										</th>
										<td>{money(row.lowerDeltaVnd)}</td>
										<td>{money(row.upperDeltaVnd)}</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				</>
			)}
		</>
	);
}
