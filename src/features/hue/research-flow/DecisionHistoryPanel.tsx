"use client";

import { useMemo, useRef, useState } from "react";
import {
	compareOutcomeVsExpected,
	createDecisionSnapshot,
	type DecisionCandidate,
	type DecisionSnapshot,
	deleteDecisionSnapshot,
	diffDecisionSnapshots,
	type OutcomeRecord,
	type OutcomeStatus,
	type ShortlistAction,
} from "./decision-log";
import { formatHistoryNumber, historyLabel } from "./history-display";
import type { Locale } from "./types";
import "./research-flow.css";

export type DecisionHistoryPanelProps = {
	researchId: string;
	snapshots: readonly DecisionSnapshot[];
	consent: boolean;
	locale?: Locale;
	scopeKey?: string;
	datasetVersion?: string;
	formulaVersion?: string;
	weights?: Record<string, number>;
	radiusKm?: number | null;
	candidates?: readonly DecisionCandidate[];
	returningFromFieldwork?: boolean;
	outcomes?: readonly OutcomeRecord[];
	onAddOutcome?: (record: OutcomeRecord) => void;
	onShortlistChange?: (siteId: string, action: ShortlistAction) => void;
	onDeferAll?: () => void;
	onSaveWeightVersion?: (reason: string) => void;
	onSave?: (snapshot: DecisionSnapshot) => void;
	onDelete?: (snapshotId: string) => void;
};

function parseNullableNumber(value: string): number | null {
	const trimmed = value.trim();
	if (!trimmed) return null;
	const parsed = Number(trimmed);
	return Number.isFinite(parsed) ? parsed : null;
}

function formatPct(value: number | null, locale: Locale): string {
	if (value === null || !Number.isFinite(value)) return "—";
	const sign = value > 0 ? "+" : "";
	return `${sign}${formatHistoryNumber(value, locale)}%`;
}

export function DecisionHistoryPanel({
	researchId,
	snapshots,
	consent,
	locale = "vi",
	scopeKey = "active",
	datasetVersion = "active",
	formulaVersion = "active",
	weights = {},
	radiusKm = null,
	candidates = [],
	returningFromFieldwork = false,
	outcomes = [],
	onAddOutcome,
	onShortlistChange,
	onDeferAll,
	onSaveWeightVersion,
	onSave,
	onDelete,
}: DecisionHistoryPanelProps) {
	const en = locale === "en";
	const [selected, setSelected] = useState<string[]>([]);
	const [note, setNote] = useState("");
	const [weightReason, setWeightReason] = useState("");
	const [outcomeSiteId, setOutcomeSiteId] = useState(
		candidates[0]?.siteId ?? "",
	);
	const [outcomePeriod, setOutcomePeriod] = useState("");
	const [outcomeStatus, setOutcomeStatus] =
		useState<OutcomeStatus>("not_opened");
	const [actualOrders, setActualOrders] = useState("");
	const [actualRevenue, setActualRevenue] = useState("");
	const [actualRent, setActualRent] = useState("");
	const [actualCost, setActualCost] = useState("");
	const [outcomeSource, setOutcomeSource] = useState("");

	const saveCounterRef = useRef(0);
	const lastSaveClickRef = useRef<{ key: string; at: number } | null>(null);

	const chosen = useMemo(
		() =>
			selected
				.map((id) => snapshots.find((snapshot) => snapshot.snapshotId === id))
				.filter((snapshot): snapshot is DecisionSnapshot => Boolean(snapshot)),
		[selected, snapshots],
	);

	const shortlistCounts = useMemo(() => {
		let keep = 0;
		let defer = 0;
		let reject = 0;
		for (const candidate of candidates) {
			const action =
				candidate.shortlistAction ??
				(candidate.feasibilityStatus === "shortlisted" ||
				candidate.feasibilityStatus === "priority_survey"
					? "keep"
					: "defer");
			if (action === "keep") keep += 1;
			else if (action === "reject") reject += 1;
			else defer += 1;
		}
		return { keep, defer, reject };
	}, [candidates]);

	const save = () => {
		const now = Date.now();
		const signature = `${researchId}|${scopeKey}|${note}`;
		if (
			lastSaveClickRef.current &&
			lastSaveClickRef.current.key === signature &&
			now - lastSaveClickRef.current.at < 250
		) {
			return;
		}
		saveCounterRef.current += 1;
		const idempotencyKey = `${researchId}-${now}-${saveCounterRef.current}`;
		lastSaveClickRef.current = { key: signature, at: now };

		const snapshot = createDecisionSnapshot({
			researchId,
			savedAt: new Date(now).toISOString(),
			scopeKey,
			datasetVersion,
			formulaVersion,
			weights,
			radiusKm,
			candidates,
			newEvidenceNote: note.trim() || null,
			idempotencyKey,
			consent,
		});
		if (snapshot) {
			onSave?.(snapshot);
			setNote("");
		}
	};

	const submitWeightVersion = () => {
		const trimmed = weightReason.trim();
		if (!trimmed || !onSaveWeightVersion) return;
		onSaveWeightVersion(trimmed);
		setWeightReason("");
	};

	const submitOutcome = () => {
		if (!onAddOutcome || !outcomePeriod.trim()) return;
		const siteId = outcomeSiteId || candidates[0]?.siteId || "site-unknown";
		const snapshotId = snapshots.at(-1)?.snapshotId ?? "unlinked";
		const record: OutcomeRecord = {
			outcomeId: `out-${Date.now()}-${outcomes.length + 1}`,
			researchId,
			snapshotId,
			siteId,
			period: outcomePeriod.trim(),
			status: outcomeStatus,
			actualOrders:
				outcomeStatus === "operating"
					? parseNullableNumber(actualOrders)
					: null,
			actualRevenueVnd:
				outcomeStatus === "operating"
					? parseNullableNumber(actualRevenue)
					: null,
			actualRentVnd:
				outcomeStatus === "operating" ? parseNullableNumber(actualRent) : null,
			actualCostVnd:
				outcomeStatus === "operating" ? parseNullableNumber(actualCost) : null,
			source: outcomeSource.trim() || (en ? "Owner log" : "Nhật ký chủ quán"),
			recordedAt: new Date().toISOString(),
		};
		onAddOutcome(record);
		setOutcomePeriod("");
		setActualOrders("");
		setActualRevenue("");
		setActualRent("");
		setActualCost("");
		setOutcomeSource("");
	};

	return (
		<section className="rf-history-panel" aria-labelledby="rf-history-title">
			<div className="rf-history-header">
				<div>
					<div className="rf-verify-kicker">
						{en ? "A6 · LOG" : "A6 · NHẬT KÝ"}
					</div>
					<h2 id="rf-history-title">
						{en ? "Decision history" : "Lịch sử quyết định"}
					</h2>
				</div>
				<button type="button" onClick={save}>
					{en ? "Save snapshot" : "Lưu kết quả"}
				</button>
			</div>

			{returningFromFieldwork && (
				<div className="rf-history-banner" role="status">
					{en
						? "New fieldwork data available — save the next evaluation without overwriting previous snapshots."
						: "Có dữ liệu thực địa mới — lưu lần đánh giá tiếp theo mà không ghi đè bản trước."}
				</div>
			)}

			<input
				value={note}
				onChange={(event) => setNote(event.target.value)}
				placeholder={
					en
						? "New evidence note (optional)"
						: "Ghi chú bằng chứng mới (tùy chọn)"
				}
				aria-label={en ? "New evidence note" : "Ghi chú bằng chứng mới"}
			/>

			{candidates.length > 0 && (
				<div className="rf-shortlist-summary">
					<div className="rf-shortlist-header">
						<span>
							{en
								? `Shortlist: ${shortlistCounts.keep} keep · ${shortlistCounts.defer} defer · ${shortlistCounts.reject} reject`
								: `Danh sách rút gọn: ${shortlistCounts.keep} giữ · ${shortlistCounts.defer} hoãn · ${shortlistCounts.reject} loại`}
						</span>
						{onDeferAll && (
							<button type="button" onClick={onDeferAll}>
								{en ? "Defer all" : "Hoãn tất cả"}
							</button>
						)}
					</div>
					{onShortlistChange && (
						<div className="rf-shortlist-rows">
							{candidates.map((candidate) => (
								<div key={candidate.siteId} className="rf-shortlist-row">
									<span>{candidate.label ?? candidate.siteId}</span>
									<select
										aria-label={`${en ? "Shortlist action for" : "Trạng thái chọn"} ${candidate.label ?? candidate.siteId}`}
										value={candidate.shortlistAction ?? "defer"}
										onChange={(event) =>
											onShortlistChange(
												candidate.siteId,
												event.target.value as ShortlistAction,
											)
										}
									>
										<option value="keep">{en ? "Keep" : "Giữ"}</option>
										<option value="defer">{en ? "Defer" : "Hoãn"}</option>
										<option value="reject">{en ? "Reject" : "Loại"}</option>
									</select>
								</div>
							))}
						</div>
					)}
				</div>
			)}

			{onSaveWeightVersion && (
				<div className="rf-weight-version-box">
					<input
						value={weightReason}
						onChange={(event) => setWeightReason(event.target.value)}
						placeholder={
							en
								? "Reason for new weight version"
								: "Lý do tạo phiên bản trọng số mới"
						}
						aria-label={
							en ? "Weight version reason" : "Lý do phiên bản trọng số"
						}
					/>
					<button
						type="button"
						onClick={submitWeightVersion}
						disabled={!weightReason.trim()}
					>
						{en ? "Save weights" : "Lưu trọng số"}
					</button>
				</div>
			)}

			<div className="rf-history-list">
				{snapshots.map((snapshot) => (
					<label key={snapshot.snapshotId} className="rf-history-row">
						<input
							type="checkbox"
							checked={selected.includes(snapshot.snapshotId)}
							onChange={(event) =>
								setSelected((current) =>
									event.target.checked
										? [...current, snapshot.snapshotId].slice(-2)
										: current.filter((id) => id !== snapshot.snapshotId),
								)
							}
						/>
						<span>
							{new Date(snapshot.savedAt).toLocaleString(
								en ? "en-US" : "vi-VN",
							)}{" "}
							· {snapshot.candidates.length} {en ? "sites" : "địa điểm"}
							{snapshot.newEvidenceNote ? ` · ${snapshot.newEvidenceNote}` : ""}
						</span>
						<button
							type="button"
							onClick={() => {
								if (
									window.confirm(
										en
											? "Delete this evaluation snapshot?"
											: "Xóa lần đánh giá này?",
									)
								) {
									onDelete?.(snapshot.snapshotId);
									deleteDecisionSnapshot(snapshot.snapshotId, consent);
								}
							}}
						>
							{en ? "Delete" : "Xóa"}
						</button>
					</label>
				))}
			</div>

			{chosen.length === 2 && (
				<HistoryDiff before={chosen[0]} after={chosen[1]} locale={locale} />
			)}

			<details className="rf-outcome-section">
				<summary>
					{en
						? `Outcome tracking (${outcomes.length})`
						: `Theo dõi kết quả thực tế (${outcomes.length})`}
				</summary>
				<div className="rf-outcome-body">
					{outcomes.length === 0 ? (
						<p>
							{en
								? "No operating results recorded yet — measurement plan only."
								: "Chưa có kết quả vận hành — chỉ hiển thị kế hoạch đo lường."}
						</p>
					) : (
						<ul className="rf-outcome-list">
							{outcomes.map((record) => {
								const comparison = compareOutcomeVsExpected(record);
								return (
									<li key={record.outcomeId} className="rf-outcome-item">
										<div>
											<strong>
												{record.siteId} · {record.period}
											</strong>{" "}
											({historyLabel(record.status, locale)})
											{comparison.mode === "measurement_plan_only"
												? ` — ${en ? "not opened yet (not counted as 0 orders)" : "chưa mở cửa (không tính là 0 đơn)"}`
												: ""}
										</div>
										{comparison.mode === "compared" && (
											<div className="rf-outcome-metrics">
												{comparison.comparisons.map((item) => (
													<span key={item.metric}>
														{historyLabel(item.metric, locale)}:{" "}
														{formatHistoryNumber(item.actual, locale)} /{" "}
														{formatHistoryNumber(item.expected, locale)} (
														{formatPct(item.pctDiff, locale)})
													</span>
												))}
											</div>
										)}
										{comparison.assumptionsToReview.length > 0 && (
											<div className="rf-outcome-review">
												{comparison.assumptionsToReview.join(" · ")}
											</div>
										)}
									</li>
								);
							})}
						</ul>
					)}

					{onAddOutcome && (
						<div className="rf-outcome-form">
							<input
								value={outcomeSiteId}
								onChange={(event) => setOutcomeSiteId(event.target.value)}
								placeholder={en ? "Site ID" : "Mã địa điểm"}
								aria-label={en ? "Outcome site ID" : "Mã địa điểm kết quả"}
							/>
							<input
								value={outcomePeriod}
								onChange={(event) => setOutcomePeriod(event.target.value)}
								placeholder={en ? "Period (e.g. 2026-06)" : "Kỳ (vd: 2026-06)"}
								aria-label={en ? "Outcome period" : "Kỳ theo dõi"}
							/>
							<select
								value={outcomeStatus}
								onChange={(event) =>
									setOutcomeStatus(event.target.value as OutcomeStatus)
								}
								aria-label={en ? "Outcome status" : "Trạng thái vận hành"}
							>
								<option value="not_opened">
									{en ? "Not opened" : "Chưa mở cửa"}
								</option>
								<option value="surveyed">
									{en ? "Surveyed" : "Đã khảo sát"}
								</option>
								<option value="operating">
									{en ? "Operating" : "Đang vận hành"}
								</option>
							</select>
							{outcomeStatus === "operating" && (
								<>
									<input
										value={actualOrders}
										onChange={(event) => setActualOrders(event.target.value)}
										placeholder={en ? "Actual orders" : "Số đơn thực tế"}
										aria-label={en ? "Actual orders" : "Số đơn thực tế"}
									/>
									<input
										value={actualRevenue}
										onChange={(event) => setActualRevenue(event.target.value)}
										placeholder={
											en ? "Actual revenue (VND)" : "Doanh thu (VND)"
										}
										aria-label={en ? "Actual revenue" : "Doanh thu thực tế"}
									/>
									<input
										value={actualRent}
										onChange={(event) => setActualRent(event.target.value)}
										placeholder={en ? "Actual rent (VND)" : "Giá thuê (VND)"}
										aria-label={en ? "Actual rent" : "Giá thuê thực tế"}
									/>
									<input
										value={actualCost}
										onChange={(event) => setActualCost(event.target.value)}
										placeholder={en ? "Actual cost (VND)" : "Chi phí (VND)"}
										aria-label={en ? "Actual cost" : "Chi phí thực tế"}
									/>
								</>
							)}
							<input
								value={outcomeSource}
								onChange={(event) => setOutcomeSource(event.target.value)}
								placeholder={en ? "Source" : "Nguồn số liệu"}
								aria-label={en ? "Outcome source" : "Nguồn số liệu"}
							/>
							<button
								type="button"
								onClick={submitOutcome}
								disabled={!outcomePeriod.trim()}
							>
								{en ? "Add outcome" : "Ghi kết quả"}
							</button>
						</div>
					)}
				</div>
			</details>
		</section>
	);
}

function HistoryDiff({
	before,
	after,
	locale,
}: {
	before: DecisionSnapshot;
	after: DecisionSnapshot;
	locale: Locale;
}) {
	const en = locale === "en";
	const diff = diffDecisionSnapshots(before, after);
	return (
		<div className="rf-history-diff">
			<h3>{en ? "Before → After" : "Trước → Sau"}</h3>
			{diff.comparabilityWarning && (
				<p className="rf-history-warning">{diff.comparabilityWarning}</p>
			)}
			<p>
				{en ? "Scope changed:" : "Phạm vi thay đổi:"}{" "}
				{diff.scopeChanged ? (en ? "Yes" : "Có") : en ? "No" : "Không"} ·{" "}
				{en ? "Weights changed:" : "Trọng số thay đổi:"}{" "}
				{diff.weightsChanged ? (en ? "Yes" : "Có") : en ? "No" : "Không"}
			</p>
			{diff.recommendationUnchanged && diff.unchangedReason && (
				<p className="rf-history-unchanged">{diff.unchangedReason}</p>
			)}
			{diff.siteDiffs.length > 0 && (
				<table className="rf-diff-table">
					<thead>
						<tr>
							<th>{en ? "Site" : "Địa điểm"}</th>
							<th>GIS</th>
							<th>{en ? "Feasibility" : "Khả thi"}</th>
							<th>{en ? "Shortlist" : "Rút gọn"}</th>
							<th>{en ? "Evidence" : "Bằng chứng"}</th>
							<th>{en ? "Recommendation" : "Khuyến nghị"}</th>
						</tr>
					</thead>
					<tbody>
						{diff.siteDiffs.map((row) => (
							<tr key={row.siteId}>
								<td>{row.label ?? row.siteId}</td>
								<td>
									{formatHistoryNumber(row.gisScoreBefore, locale)} →{" "}
									{formatHistoryNumber(row.gisScoreAfter, locale)}
								</td>
								<td>
									{historyLabel(row.feasibilityBefore, locale)} →{" "}
									{historyLabel(row.feasibilityAfter, locale)}
								</td>
								<td>
									{historyLabel(row.shortlistBefore, locale)} →{" "}
									{historyLabel(row.shortlistAfter, locale)}
								</td>
								<td>
									{row.evidenceChanged
										? en
											? "Updated"
											: "Đã cập nhật"
										: en
											? "Same"
											: "Giữ nguyên"}
								</td>
								<td>
									{row.recommendationChanged
										? en
											? "Changed"
											: "Đổi khuyến nghị"
										: en
											? "Unchanged"
											: "Chưa đổi"}
								</td>
							</tr>
						))}
					</tbody>
				</table>
			)}
			<p>
				{en ? "Changed sites:" : "Địa điểm thay đổi:"}{" "}
				{diff.changedSiteIds.join(", ") || (en ? "None" : "Không có")}
			</p>
		</div>
	);
}
