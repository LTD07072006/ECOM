"use client";

import { type FormEvent, useCallback, useEffect, useState } from "react";

type Sent = { referenceCode: string; createdAt: string; createdBy: string };

/** Convert a ready project into an inquiry routed to the IPAs of the candidates' provinces. */
export function ProjectInquiryPanel({
	projectId,
	canEdit,
	needsEmail,
}: {
	projectId: string;
	canEdit: boolean;
	needsEmail: boolean;
}) {
	const base = `/api/projects/${encodeURIComponent(projectId)}/inquiry`;
	const [sent, setSent] = useState<Sent[]>([]);
	const [form, setForm] = useState({
		message: "",
		email: "",
		name: "",
		organization: "",
		consent: false,
	});
	const [result, setResult] = useState("");
	const [busy, setBusy] = useState(false);

	const load = useCallback(async () => {
		const r = await fetch(base, { cache: "no-store" });
		if (r.ok) setSent((await r.json()).data ?? []);
	}, [base]);
	useEffect(() => {
		void load();
	}, [load]);

	async function submit(e: FormEvent) {
		e.preventDefault();
		setBusy(true);
		const r = await fetch(base, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				message: form.message,
				email: needsEmail ? form.email : undefined,
				name: form.name || undefined,
				organization: form.organization || undefined,
				consent: form.consent,
			}),
		});
		const b = await r.json().catch(() => null);
		setBusy(false);
		if (!r.ok) return setResult(b?.error ?? "Không gửi được.");
		setResult(
			`Đã gửi yêu cầu hỗ trợ tới IPA. Mã tra cứu: ${b.data.referenceCode}`,
		);
		setForm({ ...form, message: "" });
		void load();
	}

	return (
		<section aria-labelledby="project-inquiry-title">
			<h3 id="project-inquiry-title">Gửi yêu cầu hỗ trợ tới IPA</h3>
			<p>
				Khi đã sẵn sàng, gửi dự án (tên, ngành, danh sách ứng viên) tới Trung
				tâm xúc tiến đầu tư của các tỉnh có ứng viên. Có thể theo dõi bằng mã
				tra cứu tại trang Theo dõi yêu cầu.
			</p>
			{sent.length > 0 && (
				<ul>
					{sent.map((s) => (
						<li key={s.referenceCode}>
							{s.referenceCode} —{" "}
							{new Date(s.createdAt).toLocaleString("vi-VN")}
						</li>
					))}
				</ul>
			)}
			{canEdit && (
				<form
					onSubmit={submit}
					style={{ display: "grid", gap: ".4rem", maxWidth: "40rem" }}
				>
					<label>
						Nội dung cần hỗ trợ{" "}
						<textarea
							required
							minLength={10}
							maxLength={4000}
							value={form.message}
							onChange={(e) => setForm({ ...form, message: e.target.value })}
						/>
					</label>
					{needsEmail && (
						<label>
							Email liên hệ{" "}
							<input
								type="email"
								required
								value={form.email}
								onChange={(e) => setForm({ ...form, email: e.target.value })}
							/>
						</label>
					)}
					<label>
						Người liên hệ{" "}
						<input
							maxLength={160}
							value={form.name}
							onChange={(e) => setForm({ ...form, name: e.target.value })}
						/>
					</label>
					<label>
						Tổ chức{" "}
						<input
							maxLength={200}
							value={form.organization}
							onChange={(e) =>
								setForm({ ...form, organization: e.target.value })
							}
						/>
					</label>
					<label>
						<input
							type="checkbox"
							required
							checked={form.consent}
							onChange={(e) => setForm({ ...form, consent: e.target.checked })}
						/>{" "}
						Tôi đồng ý với <a href="/privacy">thông báo bảo mật</a> và việc chia
						sẻ thông tin dự án với IPA liên quan.
					</label>
					<button type="submit" className="btn" disabled={busy}>
						Gửi tới IPA
					</button>
				</form>
			)}
			{result && <p role="status">{result}</p>}
		</section>
	);
}
