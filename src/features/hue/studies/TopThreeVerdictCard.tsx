"use client";

import type {
	TopThreeCandidateItem,
	TopThreeEvidenceRef,
	TopThreeExplainabilityModel,
} from "../top-three-explainability";

export type TopThreeVerdictCardProps = {
	model: TopThreeExplainabilityModel;
	onInspectEvidence?: (ref: TopThreeEvidenceRef) => void;
	onCompareSite?: (item: TopThreeCandidateItem) => void;
	getFieldworkHref?: (item: TopThreeCandidateItem) => string;
	onSendToFieldwork?: (item: TopThreeCandidateItem) => void;
};

function formatScore(score: number, locale: "vi" | "en"): string {
	return new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	}).format(score);
}

function formatRadius(radiusKm: number, locale: "vi" | "en"): string {
	const meters = Math.round(radiusKm * 1000);
	if (meters < 1000) return `${meters} m`;
	const formatted = new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US", {
		maximumFractionDigits: Number.isInteger(radiusKm) ? 0 : 1,
	}).format(radiusKm);
	return `${formatted} km`;
}

export function TopThreeVerdictCard({
	model,
	onInspectEvidence,
	onCompareSite,
	getFieldworkHref,
	onSendToFieldwork,
}: TopThreeVerdictCardProps) {
	const vi = model.locale === "vi";
	const heading = vi
		? `Top ${model.items.length || 3} & giải thích lựa chọn`
		: `Top ${model.items.length || 3} & selection rationale`;
	const subtitle = vi
		? `Sàng lọc GIS bán kính ${formatRadius(model.radiusKm, model.locale)} — ưu tiên khảo sát thực địa.`
		: `GIS screening at ${formatRadius(model.radiusKm, model.locale)} — prioritize field visits.`;
	const scoreUnit = vi ? "điểm" : "pts";
	const reasonsLabel = vi ? "2 lý do nổi bật" : "2 standout reasons";
	const riskLabel = vi ? "Rủi ro chính" : "Main risk";
	const thinBadge = vi ? "Ít dữ liệu" : "Limited data";
	const btnEvidence = vi ? "Mở căn cứ" : "Open evidence";
	const btnCompare =
		model.scope === "compared-sites"
			? vi
				? "So sánh"
				: "Compare"
			: vi
				? "Đưa Top 3 vào so sánh"
				: "Compare Top 3";
	const btnFieldwork = vi ? "Lập kế hoạch khảo sát" : "Plan fieldwork";

	const renderCandidate = (
		item: TopThreeCandidateItem,
		isLowEvidence = false,
	) => {
		const fieldworkHref = getFieldworkHref?.(item) ?? "";
		const title = item.letter ? `${item.letter} · ${item.name}` : item.name;
		const compareDisabled =
			model.scope !== "compared-sites" &&
			(isLowEvidence || model.items.length < 2);
		return (
			<li
				key={`${isLowEvidence ? "low" : "top"}-${item.id}`}
				className={`study-compare-top3-card${item.rank === 1 && !isLowEvidence ? " is-leader" : ""}${item.thinSample || isLowEvidence ? " is-thin" : ""}`}
				data-top3-rank={isLowEvidence ? undefined : item.rank}
				data-top3-site-id={item.id}
				data-top3-thin={item.thinSample || isLowEvidence ? "true" : "false"}
			>
				<div className="study-compare-top3-card-head">
					<span className="study-compare-top3-rank">
						{isLowEvidence ? (vi ? "Tham khảo" : "Ref") : `#${item.rank}`}
					</span>
					<div className="study-compare-top3-score-wrap">
						<strong className="study-compare-top3-score">
							{formatScore(item.score, model.locale)}
						</strong>
						<span className="study-compare-top3-unit">{scoreUnit}</span>
					</div>
				</div>

				<div className="study-compare-top3-identity">
					<h3 className="study-compare-top3-name">{title}</h3>
					<p className="study-compare-top3-ward">
						<span>
							{item.wardName || (vi ? "Chưa rõ phường" : "Ward unknown")}
						</span>
						{item.thinSample || isLowEvidence ? (
							<span className="study-compare-top3-thin-badge">{thinBadge}</span>
						) : null}
					</p>
				</div>

				<div className="study-compare-top3-block">
					<span className="study-compare-top3-label">{reasonsLabel}</span>
					<ul className="study-compare-top3-reasons">
						<li>{item.reasons[0]}</li>
						<li>{item.reasons[1]}</li>
					</ul>
				</div>

				<p className="study-compare-top3-risk">
					<strong>{riskLabel}:</strong> {item.mainRisk}
				</p>

				<div className="study-compare-top3-actions">
					{item.evidenceRef && onInspectEvidence ? (
						<button
							type="button"
							onClick={() => {
								const ref = item.evidenceRef;
								if (ref) onInspectEvidence(ref);
							}}
						>
							{btnEvidence}
						</button>
					) : (
						<button type="button" disabled aria-disabled="true">
							{btnEvidence}
						</button>
					)}
					{onCompareSite ? (
						<button
							type="button"
							disabled={compareDisabled}
							aria-disabled={compareDisabled || undefined}
							onClick={() => {
								if (!compareDisabled) onCompareSite(item);
							}}
						>
							{btnCompare}
						</button>
					) : null}
					{fieldworkHref ? (
						<a
							href={fieldworkHref}
							className="study-compare-top3-link"
							onClick={() => onSendToFieldwork?.(item)}
						>
							{btnFieldwork}
						</a>
					) : null}
				</div>
			</li>
		);
	};

	return (
		<section
			id="compare-top-three"
			className="study-section study-compare-top3"
			aria-labelledby="compare-top-three-title"
			data-top3-scope={model.scope}
			data-top3-narrow-margin={model.narrowMargin ? "true" : "false"}
		>
			<div className="study-compare-top3-head">
				<div className="study-compare-top3-title-group">
					<h2 id="compare-top-three-title">{heading}</h2>
					<p className="hue-hint">{subtitle}</p>
				</div>
				<span className="study-compare-top3-scope-badge">
					{model.scopeLabel}
				</span>
			</div>

			{model.narrowMargin && model.narrowMarginNote ? (
				<p
					className="study-compare-top3-narrow"
					role="status"
					data-top3-narrow-warning="true"
				>
					{model.narrowMarginNote}
				</p>
			) : null}

			{model.items.length > 0 ? (
				<ol className="study-compare-top3-grid">
					{model.items.map((item) => renderCandidate(item, false))}
				</ol>
			) : (
				<p className="hue-hint">
					{vi
						? "Chưa có ứng viên đủ dữ liệu cho Top 3 chính; xem nhóm tham khảo bên dưới."
						: "No candidates met the threshold for the main Top 3; see reference group below."}
				</p>
			)}

			{model.lowEvidenceItems.length > 0 ? (
				<details
					className="study-compare-top3-low"
					data-top3-low-evidence-count={model.lowEvidenceItems.length}
				>
					<summary>
						{vi
							? `Nhóm ít dữ liệu (${model.lowEvidenceItems.length}) — tách riêng khỏi Top 3 chính`
							: `Limited-data group (${model.lowEvidenceItems.length}) — separate from main Top 3`}
					</summary>
					<ol className="study-compare-top3-grid">
						{model.lowEvidenceItems.map((item) => renderCandidate(item, true))}
					</ol>
				</details>
			) : null}
		</section>
	);
}
