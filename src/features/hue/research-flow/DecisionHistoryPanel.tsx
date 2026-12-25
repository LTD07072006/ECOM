"use client";

import { useMemo, useRef, useState } from "react";
import {
	compareOutcomeVsExpected,
	createDecisionSnapshot,
	type DecisionCandidate,
	type DecisionSnapshot,
	decisionContentKey,
	deleteDecisionSnapshot,
	diffDecisionSnapshots,
	hasUpdatedEvidence,
	type OutcomeRecord,
	type OutcomeStatus,
	type ShortlistAction,
	type SnapshotEvidence,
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
	storageError?: boolean;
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
	return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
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
	storageError = false,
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
	const [saveError, setSaveError] = useState<string | null>(null);
	const [weightReason, setWeightReason] = useState("");
	const [outcomeSiteId, setOutcomeSiteId] = useState(
		candidates[0]?.siteId ?? "",
	);
	const [outcomePeriod, setOutcomePeriod] = useState("");
	const [outcomeStatus, setOutcomeStatus] =
		useState<OutcomeStatus>("not_opened");
	const [expected, setExpected] = useState<Record<string, string>>({});
	const [actualOrders, setActualOrders] = useState("");
	const [actualRevenue, setActualRevenue] = useState("");
	const [actualRent, setActualRent] = useState("");
	const [actualCost, setActualCost] = useState("");
	const [outcomeSource, setOutcomeSource] = useState("");

	const saveCounterRef = useRef(0);
	const latest = snapshots.at(-1);
	const hasNewEvidence = hasUpdatedEvidence(latest, candidates);

	const chosen = useMemo(
		() =>
			snapshots.filter((snapshot) => selected.includes(snapshot.snapshotId)),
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
		if (!consent) {
			setSaveError(
				en
					? "Saving history requires enabling local-storage consent first."
					: "Lưu lịch sử quyết định cần bật đồng ý lưu cục bộ trước.",
			);
			return;
		}
		const now = Date.now();
		const content = {
			researchId,
			scopeKey,
			datasetVersion,
			formulaVersion,
			weights,
			radiusKm,
			candidates,
		};
		if (
			latest &&
			(!note.trim() || note.trim() === latest.newEvidenceNote) &&
			decisionContentKey(content) === decisionContentKey(latest)
		) {
			setSaveError(
				en
					? "This evaluation is already in history."
					: "Đã có lần đánh giá này trong lịch sử.",
			);
			return;
		}
		saveCounterRef.current += 1;
		const idempotencyKey = `${researchId}-${now}-${saveCounterRef.current}`;

		const snapshot = createDecisionSnapshot({
			...content,
			savedAt: new Date(now).toISOString(),
			newEvidenceNote: note.trim() || null,
			idempotencyKey,
			consent,
		});
		if (snapshot) {
			setSaveError(null);
			onSave?.(snapshot);
			setNote("");
		} else {
			setSaveError(
				en
					? "Could not save snapshot because local storage write failed."
					: "Không thể lưu kết quả do ghi bộ nhớ cục bộ thất bại.",
			);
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
		const siteId = outcomeSiteId || candidates[0]?.siteId;
		if (!siteId || !candidates.some((c) => c.siteId === siteId)) return;
		const snapshotId = snapshots.at(-1)?.snapshotId ?? "unlinked";
		const record: OutcomeRecord = {
			outcomeId: `out-${Date.now()}-${outcomes.length + 1}`,
			researchId,
			snapshotId,
			siteId,
			period: outcomePeriod.trim(),
			status: outcomeStatus,
			...(outcomeStatus === "operating"
				? {
						expectedOrders: parseNullableNumber(expected.orders ?? ""),
						expectedRevenueVnd: parseNullableNumber(expected.revenue ?? ""),
						expectedRentVnd: parseNullableNumber(expected.rent ?? ""),
						expectedCostVnd: parseNullableNumber(expected.cost ?? ""),
					}
				: {}),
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
		setExpected({});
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
						{en ? "DECISION LOG" : "NHẬT KÝ QUYẾT ĐỊNH"}
					</div>
					<h2 id="rf-history-title">
						{en ? "Decision history" : "Lịch sử quyết định"}
					</h2>
				</div>
				{!consent && (
					<span className="hue-hint">
						{en
							? "Allow device storage before saving."
							: "Cần cho phép lưu trên thiết bị trước khi lưu kết quả."}
					</span>
				)}
				<button id="rf-save-snapshot" type="button" onClick={save}>
					{en ? "Save snapshot" : "Lưu kết quả"}
				</button>
			</div>

			{storageError && consent ? (
				<p className="rf-history-warning" role="alert">
					{en
						? "Could not read or update device storage. Check free space and the saved version. Keep this tab open to retain unsaved changes."
						: "Không đọc hoặc ghi được bộ nhớ thiết bị. Kiểm tra dung lượng và phiên bản dữ liệu. Giữ tab này mở để không mất thay đổi chưa lưu."}
				</p>
			) : (
				saveError && (
					<p className="rf-history-warning" role="status">
						{saveError}
					</p>
				)
			)}

			{hasNewEvidence && (
				<div className="rf-history-banner" role="status">
					{returningFromFieldwork
						? en
							? "New fieldwork data available — save the next evaluation without overwriting previous snapshots."
							: "Có dữ liệu thực địa mới. Lưu lần đánh giá tiếp theo mà không ghi đè bản trước."
						: en
							? "Evidence has changed. Save a new evaluation to compare it with the last one."
							: "Bằng chứng đã thay đổi. Lưu lần đánh giá tiếp theo để so sánh với bản trước."}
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
						{candidates.length >= 2 && onDeferAll && (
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
									setSelected((ids) =>
										ids.filter((id) => id !== snapshot.snapshotId),
									);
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
								: "Chưa có kết quả vận hành. Chỉ hiển thị kế hoạch đo lường."}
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
												? ` · ${en ? "not opened yet (not counted as 0 orders)" : "chưa mở cửa (không tính là 0 đơn)"}`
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
							<select
								value={outcomeSiteId || candidates[0]?.siteId || ""}
								onChange={(e) => setOutcomeSiteId(e.target.value)}
								aria-label={en ? "Outcome site ID" : "Mã địa điểm kết quả"}
							>
								{candidates.map((c) => (
									<option key={c.siteId} value={c.siteId}>
										{c.label ?? c.siteId}
									</option>
								))}
							</select>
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
									<fieldset>
										<legend>
											{en
												? "Expected totals for the same site and period only. Leave unknowns blank."
												: "Dự kiến cùng điểm và cùng kỳ theo dõi. Để trống nếu chưa biết."}
										</legend>
										{[
											["orders", en ? "Orders" : "Số đơn"],
											["revenue", en ? "Revenue (VND)" : "Doanh thu (đ)"],
											["rent", en ? "Rent (VND)" : "Giá thuê (đ)"],
											["cost", en ? "Cost (VND)" : "Chi phí (đ)"],
										].map(([key, label]) => (
											<label key={key}>
												{label}
												<input
													type="number"
													min={0}
													value={expected[key] ?? ""}
													onChange={(e) =>
														setExpected({ ...expected, [key]: e.target.value })
													}
												/>
											</label>
										))}
									</fieldset>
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

function trafficText(evidence: SnapshotEvidence | undefined, locale: Locale) {
	const en = locale === "en";
	if (!evidence) return "—";
	const { people, minutes, perHour } = evidence.traffic;
	if (people === null) return en ? "Not measured" : "Chưa đo";
	const count = `${formatHistoryNumber(people, locale)} ${en ? "people" : "lượt"}`;
	if (minutes === null || minutes <= 0 || perHour === null)
		return `${count} (${en ? "unknown duration" : "chưa rõ thời lượng"})`;
	return `${count}/${formatHistoryNumber(minutes, locale)} ${en ? "min" : "phút"} (${formatHistoryNumber(perHour, locale)} ${en ? "people/hour" : "lượt/giờ"})`;
}

export function HistoryDiff({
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
	const changed =
		diff.changedSiteIds.length > 0 ||
		diff.scopeChanged ||
		diff.weightsChanged ||
		diff.datasetChanged ||
		diff.formulaChanged;
	const legacy = diff.siteDiffs.some((row) => row.legacyEvidence);
	return (
		<div className="rf-history-diff">
			<h3>{en ? "Before → After" : "Trước → Sau"}</h3>
			{diff.comparabilityWarning && (
				<p className="rf-history-warning">
					{en
						? "The scope, dataset or formula changed. The results are not directly comparable."
						: diff.comparabilityWarning}
				</p>
			)}
			{legacy && (
				<p className="rf-history-warning">
					{en
						? "Older snapshots lack the evidence needed for comparison."
						: "Phiên cũ chưa lưu đủ căn cứ để so sánh"}
				</p>
			)}
			<p>
				{en ? "Scope changed:" : "Phạm vi thay đổi:"}{" "}
				{diff.scopeChanged ? (en ? "Yes" : "Có") : en ? "No" : "Không"} ·{" "}
				{en ? "Weights changed:" : "Trọng số thay đổi:"}{" "}
				{diff.weightsChanged ? (en ? "Yes" : "Có") : en ? "No" : "Không"}
				{diff.datasetChanged &&
					` · ${en ? "Dataset" : "Dữ liệu"}: ${before.datasetVersion} → ${after.datasetVersion}`}
				{diff.formulaChanged &&
					` · ${en ? "Formula" : "Công thức"}: ${before.formulaVersion} → ${after.formulaVersion}`}
			</p>
			{diff.recommendationUnchanged &&
				diff.unchangedReason &&
				(!legacy || changed) && (
					<p className="rf-history-unchanged">
						{en
							? changed
								? "Inputs or evidence changed without changing the recommendation."
								: "No changes between evaluations."
							: diff.unchangedReason}
					</p>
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
						{diff.siteDiffs.map((row) => {
							const previous = before.candidates.find(
								(candidate) => candidate.siteId === row.siteId,
							);
							const next = after.candidates.find(
								(candidate) => candidate.siteId === row.siteId,
							);
							const a = previous?.evidence;
							const b = next?.evidence;
							return (
								<tr key={row.siteId} data-site-id={row.siteId}>
									<td>
										{row.label ?? row.siteId}
										{row.change === "added" &&
											(en ? " · Added" : " · Mới thêm")}
										{row.change === "removed" &&
											(en ? " · Removed" : " · Đã bỏ")}
									</td>
									<td>
										{formatHistoryNumber(row.gisScoreBefore, locale)} →{" "}
										{formatHistoryNumber(row.gisScoreAfter, locale)}
										{(previous?.rank != null || next?.rank != null) && (
											<div>
												{en ? "Rank" : "Hạng"}: {previous?.rank ?? "—"} →{" "}
												{next?.rank ?? "—"}
											</div>
										)}
									</td>
									<td>
										{historyLabel(row.feasibilityBefore, locale)} →{" "}
										{historyLabel(row.feasibilityAfter, locale)}
										{row.inputsChanged && (
											<div>{en ? "Scenario changed" : "Kịch bản thay đổi"}</div>
										)}
									</td>
									<td>
										{historyLabel(row.shortlistBefore, locale)} →{" "}
										{historyLabel(row.shortlistAfter, locale)}
									</td>
									<td>
										{row.legacyEvidence || !a || !b
											? "—"
											: row.evidenceChanged
												? en
													? "Updated"
													: "Đã cập nhật"
												: en
													? "Same"
													: "Giữ nguyên"}
										{a && b && (
											<>
												<div>
													{en ? "Valid responses" : "Phiếu hợp lệ"}: {a.valid} →{" "}
													{b.valid}
												</div>
												<div>
													{en ? "Traffic" : "Lưu lượng"}:{" "}
													{trafficText(a, locale)} → {trafficText(b, locale)}
												</div>
												<div>
													{en ? "Counts" : "Lần đếm"}: {a.traffic.count} →{" "}
													{b.traffic.count}
												</div>
												{(a.traffic.date || b.traffic.date) && (
													<div>
														{en ? "Last count" : "Lần đếm gần nhất"}:{" "}
														{a.traffic.date ?? "—"} {a.traffic.window} →{" "}
														{b.traffic.date ?? "—"} {b.traffic.window}
													</div>
												)}
												<div>
													{en ? "Shops" : "Quán đã kiểm tra"}: {a.checkedShops}{" "}
													→ {b.checkedShops}
												</div>
												<div>
													{en ? "Matching quotes" : "Báo giá cùng quy cách"}:{" "}
													{a.matchingQuotes} → {b.matchingQuotes}
												</div>
												<div>
													{en ? "Conflicts" : "Mâu thuẫn"}: {a.conflicts ?? "—"}{" "}
													→ {b.conflicts ?? "—"}
												</div>
											</>
										)}
									</td>
									<td>
										{row.recommendationChanged
											? en
												? "Changed"
												: "Đổi khuyến nghị"
											: en
												? "Unchanged"
												: "Chưa đổi"}
										{next && (
											<div>
												{en ? "Next step" : "Tiếp theo"}: {next.nextAction}
											</div>
										)}
										{next?.reconsiderCondition && (
											<div>
												{en ? "Reassess when" : "Xem lại khi"}:{" "}
												{next.reconsiderCondition}
											</div>
										)}
									</td>
								</tr>
							);
						})}
					</tbody>
				</table>
			)}
			<p>
				{en ? "Changed sites:" : "Địa điểm thay đổi:"}{" "}
				{diff.siteDiffs
					.filter((row) => diff.changedSiteIds.includes(row.siteId))
					.map((row) => row.label ?? row.siteId)
					.join(", ") || (en ? "None" : "Không có")}
			</p>
		</div>
	);
}
