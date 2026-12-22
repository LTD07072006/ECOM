"use client";

import type { EvaluationResult } from "./evaluation";
import "./research-flow.css";

export type VerificationPanelProps = {
	evaluation: EvaluationResult | null;
	mapFacts?: readonly string[];
	observedFacts?: readonly string[];
	checks?: readonly string[];
	locale?: "vi" | "en";
};

export function VerificationPanel({
	evaluation,
	mapFacts = [],
	observedFacts = [],
	checks = [],
	locale = "vi",
}: VerificationPanelProps) {
	if (!evaluation)
		return (
			<section className="rf-verify-panel" aria-live="polite">
				{locale === "vi"
					? "Chưa chọn địa điểm để kiểm chứng."
					: "Select a site to verify."}
			</section>
		);
	return (
		<section className="rf-verify-panel" aria-labelledby="rf-verify-title">
			<div className="rf-verify-header">
				<div>
					<div className="rf-verify-kicker">A5 · KIỂM CHỨNG</div>
					<h2 id="rf-verify-title">
						Đánh giá {evaluation.label ?? evaluation.siteId}
					</h2>
				</div>
				<strong
					className={`rf-verify-status rf-verify-status--${evaluation.feasibilityStatus}`}
				>
					{evaluation.statusLabel}
				</strong>
			</div>
			<div className="rf-verify-columns">
				<VerificationColumn
					title="Bản đồ ghi nhận"
					items={[
						`GIS score: ${evaluation.gisScoreRaw ?? "Chưa có dữ liệu"}`,
						...mapFacts,
					]}
				/>
				<VerificationColumn
					title="Đã quan sát"
					items={[
						...(evaluation.capacityOrdersPerDay == null
							? []
							: [`Công suất: ${evaluation.capacityOrdersPerDay} đơn/ngày`]),
						...(evaluation.contributionPerOrderVnd == null
							? []
							: [
									`Biên đóng góp: ${evaluation.contributionPerOrderVnd.toLocaleString("vi-VN")}đ/đơn`,
								]),
						...observedFacts,
					]}
					empty="Chưa có dữ liệu"
				/>
				<VerificationColumn
					title="Việc cần kiểm tra"
					items={[...evaluation.missingItems, ...checks]}
					empty="Không có mục bắt buộc mới"
				/>
			</div>
			{evaluation.warnings.length > 0 && (
				<div className="rf-verify-limitations">
					<b>Hạn chế cần giữ nguyên khi trình bày</b>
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
