"use client";

import { type FormEvent, useCallback, useEffect, useState } from "react";
import type { MemoShareSummary } from "./shares";

export function MemoSharesPanel({
	projectId,
	canEdit,
}: {
	projectId: string;
	canEdit: boolean;
}) {
	const base = `/api/projects/${encodeURIComponent(projectId)}/memo-shares`;
	const [shares, setShares] = useState<MemoShareSummary[]>([]);
	const [form, setForm] = useState({
		label: "Hồ sơ HĐQT",
		password: "",
		days: 7,
	});
	const [created, setCreated] = useState<string | null>(null);
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);

	const load = useCallback(async () => {
		const r = await fetch(base, { cache: "no-store" });
		const b = await r.json().catch(() => null);
		if (r.ok && Array.isArray(b?.data)) setShares(b.data);
	}, [base]);
	useEffect(() => {
		void load();
	}, [load]);

	async function create(e: FormEvent) {
		e.preventDefault();
		setBusy(true);
		setError("");
		setCreated(null);
		const r = await fetch(base, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				label: form.label,
				password: form.password,
				expiresInDays: form.days,
			}),
		});
		const b = await r.json().catch(() => null);
		setBusy(false);
		if (!r.ok) {
			setError(
				typeof b?.error === "string" ? b.error : "Không tạo được liên kết.",
			);
			return;
		}
		setCreated(`${window.location.origin}${b.data.url}`);
		setForm({ ...form, password: "" });
		void load();
	}

	async function revoke(id: string) {
		await fetch(`${base}?shareId=${encodeURIComponent(id)}`, {
			method: "DELETE",
		});
		void load();
	}

	return (
		<section aria-labelledby="memo-shares-title">
			<h3 id="memo-shares-title">Hồ sơ trình Hội đồng Đầu tư</h3>
			<p>
				Gom ứng viên, bản đồ vùng tiếp cận, rủi ro ngập, vận tải, chồng lấn, ma
				trận RFI và độ nhạy NPV vào một liên kết chỉ-đọc có mật khẩu và hạn
				dùng. Nội dung được chốt tại thời điểm tạo; người xem có thể lưu PDF
				hoặc xem dạng trình chiếu.
			</p>
			{canEdit && (
				<form onSubmit={create}>
					<label>
						Nhãn{" "}
						<input
							required
							maxLength={160}
							value={form.label}
							onChange={(e) => setForm({ ...form, label: e.target.value })}
						/>
					</label>
					<label>
						Mật khẩu (≥ 10 ký tự){" "}
						<input
							type="password"
							autoComplete="new-password"
							required
							minLength={10}
							maxLength={128}
							value={form.password}
							onChange={(e) => setForm({ ...form, password: e.target.value })}
						/>
					</label>
					<label>
						Hạn dùng (ngày){" "}
						<input
							type="number"
							min={1}
							max={30}
							value={form.days}
							onChange={(e) =>
								setForm({ ...form, days: Number(e.target.value) })
							}
						/>
					</label>
					<button type="submit" className="btn" disabled={busy}>
						{busy ? "Đang tổng hợp…" : "Tạo liên kết"}
					</button>
				</form>
			)}
			{error && <p role="alert">{error}</p>}
			{created && (
				<p role="status">
					Liên kết (chỉ hiện một lần, gửi mật khẩu qua kênh khác):{" "}
					<code>{created}</code>{" "}
					<button
						type="button"
						className="btn btn-quiet btn-sm"
						onClick={() => void navigator.clipboard.writeText(created)}
					>
						Sao chép
					</button>
				</p>
			)}
			{shares.length > 0 && (
				<table>
					<caption>Liên kết đã tạo</caption>
					<thead>
						<tr>
							<th scope="col">Nhãn</th>
							<th scope="col">Tạo bởi</th>
							<th scope="col">Hết hạn</th>
							<th scope="col">Lượt xem</th>
							<th scope="col">Trạng thái</th>
						</tr>
					</thead>
					<tbody>
						{shares.map((s) => {
							const expired = new Date(s.expiresAt) <= new Date();
							return (
								<tr key={s.id}>
									<th scope="row">{s.label}</th>
									<td>{s.createdBy}</td>
									<td>{new Date(s.expiresAt).toLocaleString("vi-VN")}</td>
									<td>{s.viewCount}</td>
									<td>
										{s.revokedAt
											? "Đã thu hồi"
											: expired
												? "Hết hạn"
												: "Đang mở"}{" "}
										{canEdit && !s.revokedAt && !expired && (
											<button
												type="button"
												className="btn btn-quiet btn-sm"
												onClick={() => void revoke(s.id)}
											>
												Thu hồi
											</button>
										)}
									</td>
								</tr>
							);
						})}
					</tbody>
				</table>
			)}
		</section>
	);
}
