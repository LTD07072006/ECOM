"use client";

import { type FormEvent, useCallback, useEffect, useState } from "react";

type Draft = {
	draft_id: string;
	kind: string;
	subject: string;
	source_name: string;
	payload: Record<string, unknown> & {
		evidence?: { field: string; page: number | null; quote: string }[];
		dropped?: string[];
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
	const [msg, setMsg] = useState("");
	const [busy, setBusy] = useState(false);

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
		const r = await fetch("/api/internal/ai/extract", {
			method: "POST",
			body: f,
		});
		const b = await r.json().catch(() => null);
		setBusy(false);
		setMsg(
			r.ok
				? `Đã tạo bản nháp${b?.data?.dropped?.length ? `; bỏ ${b.data.dropped.join(", ")} vì không có trích dẫn` : ""}.`
				: (b?.error ?? "Lỗi."),
		);
		void load();
	}

	async function act(draftId: string, action: "confirm" | "apply" | "discard") {
		const r = await fetch("/api/internal/ai/drafts", {
			method: "PATCH",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ draftId, action }),
		});
		const b = await r.json().catch(() => null);
		setMsg(r.ok ? "Đã cập nhật." : (b?.error ?? "Lỗi."));
		void load();
	}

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
			{drafts.map((d) => (
				<article
					key={d.draft_id}
					style={{
						borderTop: "1px solid #ddd6c8",
						marginTop: ".75rem",
						paddingTop: ".5rem",
					}}
				>
					<h3>
						{KIND[d.kind]} · {d.subject}{" "}
						<small>
							({STATUS[d.status]}, {d.model}, nguồn: {d.source_name})
						</small>
					</h3>
					<pre style={{ whiteSpace: "pre-wrap", fontSize: ".85rem" }}>
						{JSON.stringify(
							Object.fromEntries(
								Object.entries(d.payload).filter(([k]) => k !== "evidence"),
							),
							null,
							2,
						)}
					</pre>
					{d.payload.evidence && d.payload.evidence.length > 0 && (
						<details>
							<summary>
								Trích dẫn ({d.payload.evidence.length}) — đối chiếu với tài liệu
								gốc trước khi xác nhận
							</summary>
							<ul>
								{d.payload.evidence.map((e) => (
									<li key={`${e.field}-${e.quote.slice(0, 20)}`}>
										<strong>{e.field}</strong> (tr. {e.page ?? "?"}): “{e.quote}
										”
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
								onClick={() => void act(d.draft_id, "confirm")}
							>
								Xác nhận đã đối chiếu
							</button>
						)}{" "}
						{d.status === "confirmed" && d.kind === "park_specs" && (
							<button
								type="button"
								className="btn btn-sm"
								onClick={() => void act(d.draft_id, "apply")}
							>
								Áp dụng (steward khác)
							</button>
						)}{" "}
						{(d.status === "draft" || d.status === "confirmed") && (
							<button
								type="button"
								className="btn btn-quiet btn-sm"
								onClick={() => void act(d.draft_id, "discard")}
							>
								Bỏ
							</button>
						)}
						{d.confirmed_by && <small> Xác nhận: {d.confirmed_by}</small>}
						{d.applied_by && <small> · Áp dụng: {d.applied_by}</small>}
					</p>
				</article>
			))}
		</section>
	);
}
