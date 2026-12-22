"use client";

import { useMemo, useState } from "react";
import {
	createDecisionSnapshot,
	type DecisionSnapshot,
	deleteDecisionSnapshot,
	diffDecisionSnapshots,
} from "./decision-log";
import "./research-flow.css";

export type DecisionHistoryPanelProps = {
	researchId: string;
	snapshots: readonly DecisionSnapshot[];
	consent: boolean;
	onSave?: (snapshot: DecisionSnapshot) => void;
	onDelete?: (snapshotId: string) => void;
};

export function DecisionHistoryPanel({
	researchId,
	snapshots,
	consent,
	onSave,
	onDelete,
}: DecisionHistoryPanelProps) {
	const [selected, setSelected] = useState<string[]>([]);
	const [note, setNote] = useState("");
	const chosen = useMemo(
		() =>
			selected
				.map((id) => snapshots.find((snapshot) => snapshot.snapshotId === id))
				.filter((snapshot): snapshot is DecisionSnapshot => Boolean(snapshot)),
		[selected, snapshots],
	);
	const save = () => {
		const snapshot = createDecisionSnapshot({
			researchId,
			savedAt: new Date().toISOString(),
			scopeKey: "active",
			datasetVersion: "active",
			formulaVersion: "active",
			weights: {},
			candidates: [],
			newEvidenceNote: note || null,
			idempotencyKey: `${researchId}-${note}`,
			consent,
		});
		if (snapshot) onSave?.(snapshot);
	};
	return (
		<section className="rf-history-panel" aria-labelledby="rf-history-title">
			<div className="rf-history-header">
				<div>
					<div className="rf-verify-kicker">A6 · NHẬT KÝ</div>
					<h2 id="rf-history-title">Lịch sử quyết định</h2>
				</div>
				<button type="button" onClick={save}>
					Lưu kết quả
				</button>
			</div>
			<input
				value={note}
				onChange={(event) => setNote(event.target.value)}
				placeholder="Ghi chú bằng chứng mới (tùy chọn)"
				aria-label="Ghi chú bằng chứng mới"
			/>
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
							{new Date(snapshot.savedAt).toLocaleString("vi-VN")} ·{" "}
							{snapshot.candidates.length} địa điểm
						</span>
						<button
							type="button"
							onClick={() => {
								if (window.confirm("Xóa lần đánh giá này?")) {
									onDelete?.(snapshot.snapshotId);
									deleteDecisionSnapshot(snapshot.snapshotId, consent);
								}
							}}
						>
							Xóa
						</button>
					</label>
				))}
			</div>
			{chosen.length === 2 && (
				<HistoryDiff before={chosen[0]} after={chosen[1]} />
			)}
		</section>
	);
}

function HistoryDiff({
	before,
	after,
}: {
	before: DecisionSnapshot;
	after: DecisionSnapshot;
}) {
	const diff = diffDecisionSnapshots(before, after);
	return (
		<div className="rf-history-diff">
			<h3>Trước → Sau</h3>
			<p>
				Phạm vi thay đổi: {diff.scopeChanged ? "Có" : "Không"} · Trọng số thay
				đổi: {diff.weightsChanged ? "Có" : "Không"}
			</p>
			<p>Địa điểm thay đổi: {diff.changedSiteIds.join(", ") || "Không có"}</p>
		</div>
	);
}
