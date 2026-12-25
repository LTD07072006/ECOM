"use client";

import { useEffect, useId, useRef } from "react";
import { invalidateOutOfScopeConclusions } from "./brief";
import type { Locale, ResearchBrief, ResearchScope } from "./types";
import "./research-flow.css";

type Copy = {
	title: string;
	hypothesis: string;
	customer: string;
	item: string;
	serving: string;
	channel: string;
	expectedPrice: string;
	observedPrice: string;
	constraints: string;
	rentCost: string;
	otherFixedCost: string;
	fixedCost: string;
	fixedCostHint: string;
	variableCost: string;
	openDays: string;
	maxOrders: string;
	decision: string;
	prioritizeSurvey: string;
	deferBoth: string;
	switchCondition: string;
	storageAllowed: string;
	storageDisabled: string;
	staleScope: string;
};

const copy: Record<Locale, Copy> = {
	vi: {
		title: "Đề cương nghiên cứu",
		hypothesis: "Giả thuyết",
		customer: "Khách hàng mục tiêu",
		item: "Tên món hoặc sản phẩm",
		serving: "Khẩu phần",
		channel: "Kênh bán",
		expectedPrice: "Giá dự kiến",
		observedPrice: "Giá đã quan sát",
		constraints: "Chi phí và công suất (không bắt buộc)",
		rentCost: "Tiền thuê mặt bằng / tháng (₫)",
		otherFixedCost: "Chi phí cố định khác / tháng (₫)",
		fixedCost: "Tổng chi phí cố định (₫, khi chưa tách)",
		fixedCostHint:
			"Khi nhập riêng tiền thuê và chi phí cố định khác, hệ thống tách bạch hai khoản để không cộng trùng với tổng chi phí cố định.",
		variableCost: "Chi phí biến đổi mỗi đơn (₫)",
		openDays: "Số ngày mở cửa mỗi tháng",
		maxOrders: "Số đơn tối đa mỗi ngày",
		decision: "Quyết định",
		prioritizeSurvey: "Ưu tiên khảo sát",
		deferBoth: "Hoãn cả hai",
		switchCondition: "Điều kiện thay đổi quyết định",
		storageAllowed: "Đã đồng ý lưu bản nháp trên thiết bị.",
		storageDisabled: "Chưa đồng ý lưu bản nháp trên thiết bị.",
		staleScope: "Phạm vi đã thay đổi. Hãy lập đề cương cho phạm vi mới.",
	},
	en: {
		title: "Research brief",
		hypothesis: "Hypothesis",
		customer: "Target customer",
		item: "Item or product name",
		serving: "Serving size",
		channel: "Sales channel",
		expectedPrice: "Expected price",
		observedPrice: "Observed price",
		constraints: "Costs and capacity (optional)",
		rentCost: "Monthly rent (₫)",
		otherFixedCost: "Other fixed costs / month (₫)",
		fixedCost: "Total fixed cost (₫, when not split)",
		fixedCostHint:
			"When rent and other fixed costs are entered separately, they are kept distinct and never double-counted with total fixed cost.",
		variableCost: "Variable cost per order (₫)",
		openDays: "Open days per month",
		maxOrders: "Maximum orders per day",
		decision: "Decision",
		prioritizeSurvey: "Prioritize survey",
		deferBoth: "Defer both",
		switchCondition: "Condition for changing the decision",
		storageAllowed: "Device storage consent granted.",
		storageDisabled: "Device storage consent pending.",
		staleScope: "The scope changed. Start a brief for the new scope.",
	},
};

export type ResearchBriefCardProps = {
	scope: ResearchScope;
	brief: ResearchBrief;
	onChange: (brief: ResearchBrief) => void;
	consent: boolean;
	locale: Locale;
	compact?: boolean;
};

type NumberFieldProps = {
	label: string;
	value: number | null;
	onChange: (value: number | null) => void;
	integer?: boolean;
	max?: number;
};

function NumberField({
	label,
	value,
	onChange,
	integer,
	max,
}: NumberFieldProps) {
	return (
		<label>
			{label}
			<input
				className="research-brief-number"
				type="number"
				min={0}
				max={max}
				step={integer ? 1 : "any"}
				value={value ?? ""}
				onChange={({ currentTarget }) => {
					if (currentTarget.validity.valid) {
						if (currentTarget.value === "") {
							onChange(null);
						} else if (Number.isFinite(currentTarget.valueAsNumber)) {
							onChange(currentTarget.valueAsNumber);
						}
					}
				}}
			/>
		</label>
	);
}

export function ResearchBriefCard({
	scope,
	brief,
	onChange,
	consent,
	locale,
	compact = false,
}: ResearchBriefCardProps) {
	const id = useId();
	const labels = copy[locale];
	const draft = invalidateOutOfScopeConclusions(brief, scope);
	const aligned = draft === brief;
	const onChangeRef = useRef(onChange);
	const draftRef = useRef(draft);
	const lastInvalidatedRef = useRef<string | null>(null);
	onChangeRef.current = onChange;
	draftRef.current = draft;

	useEffect(() => {
		if (aligned) {
			lastInvalidatedRef.current = null;
			return;
		}
		const transitionKey = `${brief.scopeKey}->${draft.scopeKey}`;
		if (lastInvalidatedRef.current === transitionKey) return;
		lastInvalidatedRef.current = transitionKey;
		onChangeRef.current({
			...draftRef.current,
			updatedAt: new Date().toISOString(),
		});
	}, [aligned, brief.scopeKey, draft.scopeKey]);

	function update(change: Partial<ResearchBrief>) {
		onChange({ ...draft, ...change, updatedAt: new Date().toISOString() });
	}

	return (
		<details className="research-brief" open={!compact}>
			<summary className="research-brief-summary">
				<span className="research-brief-title">{labels.title}</span>
				<span className="research-brief-hypothesis">{labels.hypothesis}</span>
			</summary>
			<div className="research-brief-body" aria-describedby={id}>
				<p className="research-brief-storage" id={id}>
					{consent ? labels.storageAllowed : labels.storageDisabled}
				</p>
				{!aligned && (
					<p className="research-brief-stale" role="status">
						{labels.staleScope}
					</p>
				)}
				<label>
					{labels.decision}
					<select
						value={draft.decision}
						onChange={({ currentTarget }) =>
							update({
								decision:
									currentTarget.value === "prioritize_survey"
										? "prioritize_survey"
										: "defer_both",
							})
						}
					>
						<option value="prioritize_survey">{labels.prioritizeSurvey}</option>
						<option value="defer_both">{labels.deferBoth}</option>
					</select>
				</label>
				<label>
					{labels.customer}
					<textarea
						rows={2}
						value={draft.targetCustomer.description}
						onChange={({ currentTarget }) =>
							update({
								targetCustomer: {
									description: currentTarget.value,
									isHypothesis: true,
								},
							})
						}
					/>
				</label>
				<div className="research-brief-grid">
					{(
						[
							["itemName", labels.item],
							["servingSize", labels.serving],
							["channel", labels.channel],
						] as const
					).map(([field, label]) => (
						<label key={field}>
							{label}
							<input
								type="text"
								value={draft.productSpec[field]}
								onChange={({ currentTarget }) =>
									update({
										productSpec: {
											...draft.productSpec,
											[field]: currentTarget.value,
										},
									})
								}
							/>
						</label>
					))}
					<NumberField
						label={`${labels.expectedPrice} (₫)`}
						value={draft.productSpec.expectedPriceVnd}
						onChange={(expectedPriceVnd) =>
							update({
								productSpec: { ...draft.productSpec, expectedPriceVnd },
							})
						}
					/>
					<NumberField
						label={`${labels.observedPrice} (₫)`}
						value={draft.productSpec.observedPriceVnd}
						onChange={(observedPriceVnd) =>
							update({
								productSpec: { ...draft.productSpec, observedPriceVnd },
							})
						}
					/>
					<label>
						{locale === "vi"
							? "Giá áp dụng để tính hòa vốn"
							: "Price used for break-even"}
						<select
							value={
								draft.productSpec.scenarioPriceSource === "observed"
									? "observed"
									: "expected"
							}
							onChange={(event) =>
								update({
									productSpec: {
										...draft.productSpec,
										scenarioPriceSource:
											event.target.value === "observed"
												? "observed"
												: "expected",
									},
								})
							}
						>
							<option value="expected">{labels.expectedPrice}</option>
							<option value="observed">{labels.observedPrice}</option>
						</select>
					</label>
				</div>
				<fieldset>
					<legend>{labels.constraints}</legend>
					<p className="research-brief-storage">{labels.fixedCostHint}</p>
					<div className="research-brief-grid">
						<NumberField
							label={labels.rentCost}
							value={draft.constraints.rentVndMonth ?? null}
							onChange={(rentVndMonth) =>
								update({ constraints: { ...draft.constraints, rentVndMonth } })
							}
						/>
						<NumberField
							label={labels.otherFixedCost}
							value={draft.constraints.otherFixedCostVndMonth ?? null}
							onChange={(otherFixedCostVndMonth) =>
								update({
									constraints: {
										...draft.constraints,
										otherFixedCostVndMonth,
									},
								})
							}
						/>
						<NumberField
							label={labels.fixedCost}
							value={draft.constraints.fixedCostVnd}
							onChange={(fixedCostVnd) =>
								update({ constraints: { ...draft.constraints, fixedCostVnd } })
							}
						/>
						<NumberField
							label={labels.variableCost}
							value={draft.constraints.variableCostPerOrderVnd}
							onChange={(variableCostPerOrderVnd) =>
								update({
									constraints: {
										...draft.constraints,
										variableCostPerOrderVnd,
									},
								})
							}
						/>
						<NumberField
							label={labels.openDays}
							value={draft.constraints.openDaysPerMonth}
							integer
							max={31}
							onChange={(openDaysPerMonth) =>
								update({
									constraints: { ...draft.constraints, openDaysPerMonth },
								})
							}
						/>
						<NumberField
							label={labels.maxOrders}
							value={draft.constraints.maxOrdersPerDay}
							integer
							onChange={(maxOrdersPerDay) =>
								update({
									constraints: { ...draft.constraints, maxOrdersPerDay },
								})
							}
						/>
					</div>
				</fieldset>
				<label>
					{labels.switchCondition}
					<textarea
						rows={2}
						value={draft.switchCondition}
						onChange={({ currentTarget }) =>
							update({ switchCondition: currentTarget.value })
						}
					/>
				</label>
			</div>
		</details>
	);
}
