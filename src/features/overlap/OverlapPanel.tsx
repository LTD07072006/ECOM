"use client";

import { useState } from "react";
import { useLocale } from "../../lib/i18n/provider";
import type { ProjectCandidate } from "../projects/types";
import {
	OVERLAP_NOTICE_EN,
	OVERLAP_NOTICE_VI,
	type OverlapRow,
	type OverlapSummary,
} from "./model";
import { pivotRows } from "./ui-helpers";

const copy = {
	vi: {
		title: "Phân tích chồng lấn",
		candidate: "Điểm ứng viên",
		analyze: "Phân tích chồng lấn",
		loading: "Đang tính toán vùng phục vụ…",
		error: "Không thể tải phân tích chồng lấn.",
		choose: "Chọn một điểm ứng viên để bắt đầu.",
		noCandidates: "Chưa có điểm ứng viên.",
		noReferences:
			"Chưa có điểm tham chiếu. Hãy thêm cửa hàng hiện hữu hoặc đối thủ vào các điểm tham chiếu của dự án để phân tích.",
		farOnly: "Không có điểm tham chiếu nào trong bán kính 60 km.",
		simulated: "Vùng mô phỏng",
		customerNotice: OVERLAP_NOTICE_VI.customer,
		band: "phút",
		competitor: "Đối thủ",
		ownStore: "Cửa hàng hiện hữu",
		points: "Điểm bán",
		count: "điểm có chồng lấn",
		share: "Tỷ lệ",
		area: "km²",
		point: "Điểm",
		kind: "Loại",
	},
	en: {
		title: "Overlap analysis",
		candidate: "Candidate site",
		analyze: "Analyze overlap",
		loading: "Calculating catchment overlap…",
		error: "Unable to load overlap analysis.",
		choose: "Choose a candidate site to begin.",
		noCandidates: "No candidate sites yet.",
		noReferences:
			"No reference points yet. Add existing stores or competitors as project reference points to run this analysis.",
		farOnly: "No reference points are within 60 km.",
		simulated: "Simulated area",
		customerNotice: OVERLAP_NOTICE_EN.customer,
		band: "min",
		competitor: "Competitor",
		ownStore: "Existing store",
		points: "Point of sale",
		count: "points overlapping",
		share: "Share",
		area: "km²",
		point: "Point",
		kind: "Type",
	},
} as const;

type Analysis = {
	mode: "network" | "simulated";
	rows: OverlapRow[];
	summary: OverlapSummary[];
	skippedFar: number;
	referencePointCount?: number;
};

function bodyError(value: unknown, fallback: string) {
	return typeof value === "object" &&
		value !== null &&
		"error" in value &&
		typeof value.error === "string"
		? value.error
		: fallback;
}
function percent(value: number) {
	return `${(value * 100).toFixed(1)}%`;
}
function area(value: number) {
	return value.toFixed(2);
}

export function OverlapPanel({
	projectId,
	candidates,
}: {
	projectId: string;
	candidates: ProjectCandidate[];
}) {
	const locale = useLocale();
	const labels = copy[locale];
	const [candidateId, setCandidateId] = useState(candidates[0]?.id ?? "");
	const [analysis, setAnalysis] = useState<Analysis | null>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");

	async function analyze() {
		if (!candidateId) return;
		setBusy(true);
		setError("");
		try {
			const response = await fetch(
				`/api/projects/${encodeURIComponent(projectId)}/overlap?candidateId=${encodeURIComponent(candidateId)}`,
				{ cache: "no-store" },
			);
			const payload = await response.json().catch(() => null);
			if (!response.ok) throw new Error(bodyError(payload, labels.error));
			if (
				!payload?.data ||
				!Array.isArray(payload.data.rows) ||
				!Array.isArray(payload.data.summary)
			)
				throw new Error(labels.error);
			setAnalysis(payload.data as Analysis);
		} catch (reason) {
			setAnalysis(null);
			setError(reason instanceof Error ? reason.message : labels.error);
		} finally {
			setBusy(false);
		}
	}

	const rows = analysis ? pivotRows(analysis.rows) : [];
	const bands = analysis
		? [...new Set(analysis.summary.map((item) => item.minutes))].sort(
				(a, b) => a - b,
			)
		: [];
	const summaryByMinutes = new Map(
		(analysis?.summary ?? []).map((item) => [item.minutes, item]),
	);
	const kindLabel = (kind: OverlapRow["kind"]) =>
		kind === "own_store"
			? labels.ownStore
			: kind === "competitor"
				? labels.competitor
				: labels.points;

	return (
		<section className="panel overlap-panel">
			<h2>{labels.title}</h2>
			<div className="overlap-panel__controls">
				<label htmlFor="overlap-candidate">{labels.candidate}</label>
				<select
					id="overlap-candidate"
					className="control-input"
					value={candidateId}
					onChange={(event) => setCandidateId(event.target.value)}
					disabled={busy || candidates.length === 0}
				>
					{candidates.length === 0 ? (
						<option value="">{labels.noCandidates}</option>
					) : (
						candidates.map((candidate) => (
							<option key={candidate.id} value={candidate.id}>
								{candidate.name}
							</option>
						))
					)}
				</select>
				<button
					className="btn btn-primary"
					type="button"
					onClick={() => void analyze()}
					disabled={busy || !candidateId}
				>
					{busy ? labels.loading : labels.analyze}
				</button>
			</div>
			{error && <p role="alert">{error}</p>}
			<p className="overlap-panel__notice">{labels.customerNotice}</p>
			{!analysis && !error && <p>{labels.choose}</p>}
			{analysis && (
				<>
					{analysis.mode === "simulated" && (
						<p className="overlap-panel__simulated" role="status">
							<strong>{labels.simulated}</strong>:{" "}
							{locale === "vi"
								? OVERLAP_NOTICE_VI.simulated
								: OVERLAP_NOTICE_EN.simulated}
						</p>
					)}
					<p className="overlap-panel__notice">{labels.customerNotice}</p>
					{analysis.referencePointCount === 0 ? (
						<p>{labels.noReferences}</p>
					) : rows.length === 0 ? (
						<p>{labels.farOnly}</p>
					) : (
						<>
							<div className="overlap-panel__summary">
								{bands.map((minutes) => {
									const item = summaryByMinutes.get(minutes);
									return item ? (
										<article
											className="overlap-panel__summary-card"
											key={minutes}
										>
											<h3>
												{minutes} {labels.band}
											</h3>
											<p>
												{labels.competitor}:{" "}
												<strong>{percent(item.competitorMaxShare)}</strong>
											</p>
											<p>
												{item.competitorCount} {labels.count}
											</p>
											<p>
												{labels.ownStore}:{" "}
												<strong>{percent(item.ownStoreMaxShare)}</strong>
											</p>
											<p>
												{item.ownStoreCount} {labels.count}
											</p>
										</article>
									) : null;
								})}
							</div>
							<div className="table-wrap">
								<table>
									<thead>
										<tr>
											<th>{labels.point}</th>
											<th>{labels.kind}</th>
											{bands.map((minutes) => (
												<th key={minutes}>
													{minutes} {labels.band}
													<br />
													{labels.share} / {labels.area}
												</th>
											))}
										</tr>
									</thead>
									<tbody>
										{rows.map((row) => (
											<tr key={row.pointId}>
												<td>{row.name}</td>
												<td>{kindLabel(row.kind)}</td>
												{bands.map((minutes) => {
													const value = row.byMinutes[minutes] ?? {
														share: 0,
														km2: 0,
													};
													return (
														<td key={minutes}>
															{percent(value.share)} / {area(value.km2)}{" "}
															{labels.area}
														</td>
													);
												})}
											</tr>
										))}
									</tbody>
								</table>
							</div>
						</>
					)}
					{analysis.skippedFar > 0 && (
						<small>
							{analysis.skippedFar}{" "}
							{locale === "vi" ? "điểm ở xa đã bỏ qua." : "far points skipped."}
						</small>
					)}
				</>
			)}
		</section>
	);
}
