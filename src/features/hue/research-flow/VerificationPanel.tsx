"use client";

import { useId } from "react";
import type {
	EvaluationResult,
	VerificationChecks,
	VerificationStatus,
} from "./evaluation";
import "./research-flow.css";

export type VerificationPanelProps = {
	evaluation: EvaluationResult | null;
	priceSource?: "expected" | "observed" | "override";
	onCheck?: (key: keyof VerificationChecks, status: VerificationStatus) => void;
	mapFacts?: readonly string[];
	observedFacts?: readonly string[];
	checks?: readonly string[];
	locale?: "vi" | "en";
};

const VERIFICATION_TYPE_LABELS = {
	vi: {
		presence: "Hiện diện",
		price: "Giá",
		rent: "Giá thuê",
		access: "Lối vào phù hợp",
		legal: "Pháp lý",
	},
	en: {
		presence: "Presence",
		price: "Price",
		rent: "Rent",
		access: "Suitable access",
		legal: "Legal",
	},
} as const;

const VERIFICATION_STATUS_LABELS: Record<
	"vi" | "en",
	Record<VerificationStatus, string>
> = {
	vi: {
		verified: "Đã xác minh",
		conflict: "Mâu thuẫn",
		not_checked: "Chưa kiểm tra",
		not_applicable: "Không áp dụng",
	},
	en: {
		verified: "Verified",
		conflict: "Conflict",
		not_checked: "Not checked",
		not_applicable: "N/A",
	},
};

const RECONCILIATION_STATUS_LABELS = {
	vi: {
		match: "Khớp",
		conflict: "Mâu thuẫn",
		unverifiable: "Chưa thể kiểm chứng",
	},
	en: {
		match: "Match",
		conflict: "Conflict",
		unverifiable: "Unverifiable",
	},
} as const;

const LIMIT_REASON_LABELS: Record<"vi" | "en", Record<string, string>> = {
	vi: {
		missing_required_data: "Thiếu dữ liệu bắt buộc",
		nonpositive_contribution: "Biên đóng góp không dương",
		access: "Lối vào không phù hợp",
		access_unchecked: "Chưa kiểm tra lối vào",
		capacity: "Giới hạn công suất",
		demand: "Nhu cầu dự kiến thấp hơn hòa vốn",
		invalid_scenario: "Giả định không hợp lệ",
		capacity_unknown: "Chưa rõ công suất",
		rent_unconfirmed: "Chưa xác nhận giá thuê",
		open_days_missing: "Thiếu số ngày mở cửa",
		demand_unverified: "Chưa xác minh nhu cầu",
	},
	en: {
		missing_required_data: "Missing required data",
		nonpositive_contribution: "Non-positive contribution",
		access: "Unsuitable access",
		access_unchecked: "Access unchecked",
		capacity: "Capacity limit",
		demand: "Expected demand below break-even",
		invalid_scenario: "Invalid assumptions",
		capacity_unknown: "Capacity unknown",
		rent_unconfirmed: "Rent unconfirmed",
		open_days_missing: "Open days missing",
		demand_unverified: "Demand unverified",
	},
};

export function VerificationPanel({
	evaluation,
	onCheck,
	priceSource = "expected",
	mapFacts = [],
	observedFacts = [],
	checks = [],
	locale = "vi",
}: VerificationPanelProps) {
	const titleId = useId();
	if (!evaluation)
		return (
			<section className="rf-verify-panel" aria-live="polite">
				{locale === "vi"
					? "Chưa chọn địa điểm để kiểm chứng."
					: "Select a site to verify."}
			</section>
		);
	const isVi = locale === "vi";
	const { gisScreening, evidenceQuality, feasibility } = evaluation.axes;
	const checkKeys = ["presence", "price", "rent", "access", "legal"] as const;
	const format = new Intl.NumberFormat(isVi ? "vi-VN" : "en-US", {
		maximumFractionDigits: 2,
	});
	const score =
		gisScreening.scoreRaw == null
			? isVi
				? "Chưa có dữ liệu"
				: "No data yet"
			: format.format(gisScreening.scoreRaw);

	return (
		<section className="rf-verify-panel" aria-labelledby={titleId}>
			<div className="rf-verify-header">
				<div>
					<h2 id={titleId}>
						{isVi ? "Đánh giá" : "Evaluation"}{" "}
						{evaluation.label ?? evaluation.siteId}
					</h2>
				</div>
				<strong
					className={`rf-verify-status rf-verify-status--${evaluation.feasibilityStatus}`}
				>
					{evaluation.statusLabel}
				</strong>
			</div>

			<section
				className="rf-verify-columns"
				aria-label={
					isVi ? "Ba trục đánh giá độc lập" : "Three independent axes"
				}
			>
				<div className="rf-verify-column">
					<h3>{isVi ? "1. Sàng lọc GIS" : "1. GIS Screening"}</h3>
					<p>
						<strong>{score}</strong>
					</p>
					<p className="rf-verify-empty">{gisScreening.note}</p>
				</div>
				<div className="rf-verify-column">
					<h3>{isVi ? "2. Chất lượng bằng chứng" : "2. Evidence Quality"}</h3>
					<p>
						<strong>
							{isVi ? evidenceQuality.labelVi : evidenceQuality.labelEn}
						</strong>
					</p>
					<ul>
						{evidenceQuality.criteria.map((criterion) => (
							<li key={criterion.key}>
								{isVi ? criterion.labelVi : criterion.labelEn}:{" "}
								{criterion.detail}
							</li>
						))}
					</ul>
					<p className="rf-verify-empty">{evidenceQuality.conventionNote}</p>
				</div>
				<div className="rf-verify-column">
					<h3>{isVi ? "3. Khả thi vận hành" : "3. Feasibility"}</h3>
					<p>
						<strong>{feasibility.statusLabel}</strong>
					</p>
					<ul>
						<li>
							{isVi ? "Nguồn giá tính hòa vốn" : "Break-even price source"}:{" "}
							{priceSource === "override"
								? isVi
									? "Giá riêng của điểm"
									: "Site override"
								: priceSource === "observed"
									? isVi
										? "Giá đã quan sát"
										: "Observed price"
									: isVi
										? "Giá dự kiến"
										: "Expected price"}
						</li>
						{evaluation.contributionPerOrderVnd != null && (
							<li>
								{isVi
									? "Biên đóng góp (tính toán)"
									: "Contribution (calculated)"}
								: {format.format(evaluation.contributionPerOrderVnd)}{" "}
								{isVi ? "₫/đơn" : "VND/order"}
							</li>
						)}
						{feasibility.breakEvenOrdersPerDay != null && (
							<li>
								{isVi ? "Hòa vốn (tính toán)" : "Break-even (calculated)"}:{" "}
								{format.format(feasibility.breakEvenOrdersPerDay)}{" "}
								{isVi ? "đơn/ngày" : "orders/day"}
							</li>
						)}
						{feasibility.capacityOrdersPerDay != null && (
							<li>
								{isVi ? "Công suất (giả định)" : "Capacity (assumed)"}:{" "}
								{feasibility.capacityOrdersPerDay}{" "}
								{isVi ? "đơn/ngày" : "orders/day"}
							</li>
						)}
						{feasibility.shortfallOrdersPerDay != null &&
							feasibility.shortfallOrdersPerDay > 0 && (
								<li>
									{isVi ? "Thiếu hụt" : "Shortfall"}:{" "}
									{feasibility.shortfallOrdersPerDay}{" "}
									{isVi ? "đơn/ngày" : "orders/day"}
								</li>
							)}
						{feasibility.limitingReasons.map((reason) => (
							<li key={reason}>
								{LIMIT_REASON_LABELS[locale][reason] ?? reason}
							</li>
						))}
					</ul>
				</div>
			</section>

			<section
				className="rf-verify-checks"
				aria-label={
					isVi
						? "Kiểm chứng từng hạng mục tại địa điểm"
						: "Independent site checks"
				}
			>
				{checkKeys.map((key) => {
					const status = evaluation.verificationChecks[key];
					return (
						<span
							key={key}
							className={`rf-verify-badge rf-verify-badge--${status}`}
						>
							{VERIFICATION_TYPE_LABELS[locale][key]}:{" "}
							{onCheck ? (
								<select
									aria-label={`${evaluation.label ?? evaluation.siteId} · ${VERIFICATION_TYPE_LABELS[locale][key]}`}
									value={status}
									onChange={(event) =>
										onCheck(key, event.target.value as VerificationStatus)
									}
								>
									{Object.entries(VERIFICATION_STATUS_LABELS[locale]).map(
										([value, label]) => (
											<option key={value} value={value}>
												{label}
											</option>
										),
									)}
								</select>
							) : (
								VERIFICATION_STATUS_LABELS[locale][status]
							)}
						</span>
					);
				})}
			</section>
			<p className="rf-verify-empty">
				{isVi
					? "Các nhãn xác minh là checklist do người dùng ghi nhận. Chúng không tự tạo ngày quan sát, cỡ mẫu, nguồn hoặc số quán đã khảo sát."
					: "Verification labels are user-entered checks. They do not create an observation date, sample size, source, or checked competitors by themselves."}
			</p>

			<div className="rf-verify-columns">
				<VerificationColumn
					title={isVi ? "Bản đồ ghi nhận" : "Map record"}
					items={[`${isVi ? "Điểm GIS" : "GIS score"}: ${score}`, ...mapFacts]}
				/>
				<VerificationColumn
					title={isVi ? "Đã quan sát" : "Observed"}
					items={observedFacts}
					empty={isVi ? "Chưa có dữ liệu" : "No data yet"}
				/>
				<VerificationColumn
					title={isVi ? "Việc cần kiểm tra" : "Next checks"}
					items={[...evaluation.missingItems, ...checks]}
					empty={isVi ? "Không có mục bắt buộc mới" : "No new required checks"}
				/>
			</div>

			{evaluation.reconciliationRows.length > 0 && (
				<div className="rf-depth-table-wrap">
					<table className="rf-depth-table">
						<caption>
							{isVi
								? "Đối chiếu bản đồ và hiện trường"
								: "Map vs field reconciliation"}
						</caption>
						<thead>
							<tr>
								<th scope="col">{isVi ? "Hạng mục" : "Claim"}</th>
								<th scope="col">{isVi ? "Nguồn bản đồ" : "Map basis"}</th>
								<th scope="col">
									{isVi ? "Quan sát thực tế" : "Field observation"}
								</th>
								<th scope="col">{isVi ? "Thời điểm" : "Observed at"}</th>
								<th scope="col">{isVi ? "Trạng thái" : "Status"}</th>
								<th scope="col">{isVi ? "Bước tiếp theo" : "Next action"}</th>
							</tr>
						</thead>
						<tbody>
							{evaluation.reconciliationRows.map((row) => (
								<tr key={row.id}>
									<th scope="row">{row.claim}</th>
									<td>{row.mapBasis}</td>
									<td>{row.fieldObservation}</td>
									<td>{row.observedAt ?? (isVi ? "Chưa rõ" : "Unknown")}</td>
									<td>{RECONCILIATION_STATUS_LABELS[locale][row.status]}</td>
									<td>{row.nextAction}</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}

			{evaluation.warnings.length > 0 && (
				<div className="rf-verify-limitations">
					<b>
						{isVi
							? "Hạn chế cần giữ nguyên khi trình bày"
							: "Limitations to preserve when presenting"}
					</b>
					<ul>
						{evaluation.warnings.map((warning) => (
							<li key={warning}>{warning}</li>
						))}
					</ul>
				</div>
			)}
		</section>
	);
}

function VerificationColumn({
	title,
	items,
	empty = "Chưa có dữ liệu",
}: {
	title: string;
	items: readonly string[];
	empty?: string;
}) {
	return (
		<div className="rf-verify-column">
			<h3>{title}</h3>
			{items.length ? (
				<ul>
					{items.map((item) => (
						<li key={item}>{item}</li>
					))}
				</ul>
			) : (
				<p className="rf-verify-empty">{empty}</p>
			)}
		</div>
	);
}
