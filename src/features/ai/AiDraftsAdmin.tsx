"use client";

import { type FormEvent, useCallback, useEffect, useState } from "react";

type Draft = {
	draft_id: string;
	kind: string;
	subject: string;
	source_name: string;
	payload: Record<string, unknown> & {
		parkName?: string | null;
		powerCapacityMva?: number | null;
		waterSupplyM3Day?: number | null;
		wastewaterCapacityM3Day?: number | null;
		availableLandHa?: number | null;
		documentDate?: string | null;
		documentNumber?: string | null;
		title?: string | null;
		issuedDate?: string | null;
		effectiveDate?: string | null;
		requirements?: {
			text: string;
			article: string | null;
			sectors: string[];
		}[];
		evidence?: { field: string; page: number | null; quote: string }[];
		dropped?: string[];
		quoteWarnings?: string[];
		warnings?: string[];
		droppedRequirements?: number;
	};
	model: string;
	status: string;
	created_by: string;
	confirmed_by: string | null;
	applied_by: string | null;
};

const STATUS: Record<string, string> = {
	draft: "Bản nháp",
	confirmed: "Đã xác nhận",
	applied: "Đã áp dụng",
	discarded: "Đã bỏ",
};

const KIND: Record<string, string> = {
	park_specs: "Thông số KCN",
	legal_requirement: "Văn bản pháp lý",
	rfi_comparison: "So sánh RFI",
};

export function AiDraftsAdmin() {
	const [drafts, setDrafts] = useState<Draft[]>([]);
	const [available, setAvailable] = useState(false);
	const [form, setForm] = useState({ kind: "park_specs", parkCode: "" });
	const [file, setFile] = useState<File | null>(null);
	const [statusFilter, setStatusFilter] = useState("all");
	const [kindFilter, setKindFilter] = useState("all");
	const [msg, setMsg] = useState("");
	const [busy, setBusy] = useState(false);
	const [busyDraftId, setBusyDraftId] = useState<string | null>(null);

	const load = useCallback(async () => {
		const r = await fetch("/api/internal/ai/drafts");
		if (!r.ok) return;
		const b = await r.json();
		setDrafts((b.data ?? []).filter((d: Draft) => d.kind !== "rfi_comparison"));
		setAvailable(Boolean(b.meta?.aiAvailable));
	}, []);

	useEffect(() => {
		void load();
	}, [load]);

	async function upload(e: FormEvent) {
		e.preventDefault();
		if (!file) return;
		setBusy(true);
		setMsg("Đang đọc tài liệu bằng AI…");
		const f = new FormData();
		f.set("file", file);
		f.set("kind", form.kind);
		if (form.kind === "park_specs") f.set("parkCode", form.parkCode);
		try {
			const r = await fetch("/api/internal/ai/extract", {
				method: "POST",
				body: f,
			});
			const b = await r.json().catch(() => null);
			if (!r.ok) {
				setMsg(b?.error ?? "Không đọc được tài liệu.");
				return;
			}
			const droppedNote = b?.data?.dropped?.length
				? `; bỏ ${b.data.dropped.join(", ")} vì thiếu trích dẫn/không hợp lệ`
				: "";
			const duplicateNote = b?.data?.duplicate
				? "Tệp PDF này đã có bản nháp đang hoạt động — dùng lại bản hiện có"
				: `Đã tạo bản nháp${droppedNote}`;
			setMsg(`${duplicateNote}.`);
			void load();
		} catch {
			setMsg("Mất kết nối khi tải tài liệu. Hãy thử lại.");
		} finally {
			setBusy(false);
		}
	}

	async function act(draftId: string, action: "confirm" | "apply" | "discard") {
		setBusyDraftId(draftId);
		try {
			const r = await fetch("/api/internal/ai/drafts", {
				method: "PATCH",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ draftId, action }),
			});
			const b = await r.json().catch(() => null);
			setMsg(r.ok ? "Đã cập nhật." : (b?.error ?? "Lỗi."));
			void load();
		} finally {
			setBusyDraftId(null);
		}
	}

	const filteredDrafts = drafts.filter(
		(d) =>
			(statusFilter === "all" || d.status === statusFilter) &&
			(kindFilter === "all" || d.kind === kindFilter),
	);

	return (
		<section className="panel" aria-labelledby="ai-drafts-title">
			<h2 id="ai-drafts-title">
				Trợ lý trích xuất tài liệu (AI, chỉ tạo bản nháp)
			</h2>
			<p>
				Đọc PDF hồ sơ năng lực KCN hoặc văn bản pháp luật để điền nháp. Giá trị
				không kèm trích dẫn nguyên văn bị loại bỏ. Áp dụng vào dữ liệu cần một
				người xác nhận và một steward khác áp dụng.
			</p>
			<p role="note">
				<small>
					Lưu ý Luật 91/2025/QH15: chỉ tải lên tài liệu công khai hoặc được phép
					chuyển tới nhà cung cấp AI; không tải tài liệu chứa CCCD, số điện
					thoại hoặc email cá nhân.
				</small>
			</p>
			{!available && (
				<p role="status">
					Chưa cấu hình ANTHROPIC_API_KEY trên máy chủ: chức năng đọc PDF đang
					tắt.
				</p>
			)}
			<form onSubmit={upload}>
				<label>
					Loại{" "}
					<select
						value={form.kind}
						onChange={(e) => setForm({ ...form, kind: e.target.value })}
					>
						<option value="park_specs">Thông số KCN</option>
						<option value="legal_requirement">Văn bản pháp lý</option>
					</select>
				</label>{" "}
				{form.kind === "park_specs" && (
					<label>
						Mã KCN{" "}
						<input
							required
							value={form.parkCode}
							onChange={(e) =>
								setForm({ ...form, parkCode: e.target.value.toUpperCase() })
							}
						/>
					</label>
				)}{" "}
				<label>
					PDF (≤ 20 MB){" "}
					<input
						type="file"
						accept="application/pdf"
						required
						onChange={(e) => setFile(e.target.files?.[0] ?? null)}
					/>
				</label>{" "}
				<button type="submit" className="btn" disabled={busy || !available}>
					Trích xuất
				</button>
			</form>
			{msg && <p role="status">{msg}</p>}
			{drafts.length > 0 && (
				<div
					style={{
						display: "flex",
						flexWrap: "wrap",
						gap: ".75rem",
						marginTop: ".75rem",
					}}
				>
					<label>
						Lọc trạng thái{" "}
						<select
							value={statusFilter}
							onChange={(e) => setStatusFilter(e.target.value)}
						>
							<option value="all">Tất cả ({drafts.length})</option>
							<option value="draft">Bản nháp</option>
							<option value="confirmed">Đã xác nhận</option>
							<option value="applied">Đã áp dụng</option>
							<option value="discarded">Đã bỏ</option>
						</select>
					</label>
					<label>
						Lọc loại{" "}
						<select
							value={kindFilter}
							onChange={(e) => setKindFilter(e.target.value)}
						>
							<option value="all">Tất cả</option>
							<option value="park_specs">Thông số KCN</option>
							<option value="legal_requirement">Văn bản pháp lý</option>
						</select>
					</label>
				</div>
			)}
			{filteredDrafts.map((d) => {
				const allWarnings = [
					...(d.payload.quoteWarnings ?? []),
					...(d.payload.warnings ?? []),
				];
				const isDraftBusy = busyDraftId === d.draft_id;
				return (
					<article
						key={d.draft_id}
						style={{
							borderTop: "1px solid #ddd6c8",
							marginTop: ".75rem",
							paddingTop: ".5rem",
						}}
					>
						<h3>
							{KIND[d.kind] ?? d.kind} · {d.subject}{" "}
							<small>
								({STATUS[d.status] ?? d.status}, {d.model}, nguồn:{" "}
								{d.source_name})
							</small>
						</h3>
						{d.kind === "park_specs" && (
							<table>
								<tbody>
									<tr>
										<th scope="row">Tên KCN</th>
										<td>{d.payload.parkName ?? "—"}</td>
										<th scope="row">Ngày tài liệu</th>
										<td>{d.payload.documentDate ?? "—"}</td>
									</tr>
									<tr>
										<th scope="row">Điện (MVA)</th>
										<td>{d.payload.powerCapacityMva ?? "—"}</td>
										<th scope="row">Đất sẵn có (ha)</th>
										<td>{d.payload.availableLandHa ?? "—"}</td>
									</tr>
									<tr>
										<th scope="row">Cấp nước (m³/ngày)</th>
										<td>{d.payload.waterSupplyM3Day ?? "—"}</td>
										<th scope="row">Xử lý nước thải (m³/ngày)</th>
										<td>{d.payload.wastewaterCapacityM3Day ?? "—"}</td>
									</tr>
								</tbody>
							</table>
						)}
						{d.kind === "legal_requirement" && (
							<div>
								<p>
									<strong>Số hiệu:</strong> {d.payload.documentNumber ?? "—"} ·{" "}
									<strong>Ban hành:</strong> {d.payload.issuedDate ?? "—"} ·{" "}
									<strong>Hiệu lực:</strong> {d.payload.effectiveDate ?? "—"}
								</p>
								{d.payload.title && <p>{d.payload.title}</p>}
								{d.payload.requirements &&
									d.payload.requirements.length > 0 && (
										<ul>
											{d.payload.requirements.map((req, index) => (
												<li key={`${req.article ?? "req"}-${index}`}>
													<strong>{req.article ?? "Chung"}</strong> [
													{req.sectors.join(", ")}]: {req.text}
												</li>
											))}
										</ul>
									)}
							</div>
						)}
						{d.payload.dropped && d.payload.dropped.length > 0 && (
							<p role="note">
								<small>
									<strong>Đã tự động loại do thiếu trích dẫn/lỗi:</strong>{" "}
									{d.payload.dropped.join(", ")}
								</small>
							</p>
						)}
						{allWarnings.length > 0 && (
							<ul>
								{allWarnings.map((warning) => (
									<li key={warning}>
										<small>{warning}</small>
									</li>
								))}
							</ul>
						)}
						<details>
							<summary>JSON chi tiết</summary>
							<pre style={{ whiteSpace: "pre-wrap", fontSize: ".85rem" }}>
								{JSON.stringify(
									Object.fromEntries(
										Object.entries(d.payload).filter(([k]) => k !== "evidence"),
									),
									null,
									2,
								)}
							</pre>
						</details>
						{d.payload.evidence && d.payload.evidence.length > 0 && (
							<details>
								<summary>
									Trích dẫn ({d.payload.evidence.length}) — đối chiếu với tài
									liệu gốc trước khi xác nhận
								</summary>
								<ul>
									{d.payload.evidence.map((e) => (
										<li key={`${e.field}-${e.quote.slice(0, 20)}`}>
											<strong>{e.field}</strong> (tr. {e.page ?? "?"}): “
											{e.quote}”
										</li>
									))}
								</ul>
							</details>
						)}
						<p>
							{d.status === "draft" && (
								<button
									type="button"
									className="btn btn-sm"
									disabled={isDraftBusy}
									onClick={() => void act(d.draft_id, "confirm")}
								>
									Xác nhận đã đối chiếu
								</button>
							)}{" "}
							{d.status === "confirmed" && d.kind === "park_specs" && (
								<button
									type="button"
									className="btn btn-sm"
									disabled={isDraftBusy}
									onClick={() => void act(d.draft_id, "apply")}
								>
									Áp dụng (steward khác)
								</button>
							)}{" "}
							{(d.status === "draft" || d.status === "confirmed") && (
								<button
									type="button"
									className="btn btn-quiet btn-sm"
									disabled={isDraftBusy}
									onClick={() => void act(d.draft_id, "discard")}
								>
									Bỏ
								</button>
							)}
							{d.confirmed_by && <small> Xác nhận: {d.confirmed_by}</small>}
							{d.applied_by && <small> · Áp dụng: {d.applied_by}</small>}
						</p>
					</article>
				);
			})}
		</section>
	);
}
