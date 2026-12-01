"use client";

import { type FormEvent, useState } from "react";

export function MemoUnlockForm({ token }: { token: string }) {
	const [password, setPassword] = useState("");
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);

	async function submit(e: FormEvent) {
		e.preventDefault();
		setBusy(true);
		setError("");
		const r = await fetch(`/api/memo/${encodeURIComponent(token)}/unlock`, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ password }),
		});
		setBusy(false);
		if (r.ok) {
			window.location.reload();
			return;
		}
		const b = await r.json().catch(() => null);
		setError(typeof b?.error === "string" ? b.error : "Không mở được hồ sơ.");
	}

	return (
		<form onSubmit={submit} className="memo-unlock">
			<h1>Hồ sơ trình Hội đồng Đầu tư</h1>
			<p>Nhập mật khẩu do người chia sẻ cung cấp.</p>
			<label>
				Mật khẩu
				<input
					type="password"
					autoComplete="current-password"
					required
					value={password}
					onChange={(e) => setPassword(e.target.value)}
				/>
			</label>
			<button type="submit" className="btn" disabled={busy || !password}>
				Mở hồ sơ
			</button>
			{error && <p role="alert">{error}</p>}
		</form>
	);
}

export function MemoToolbar({
	token,
	slides,
}: {
	token: string;
	slides: boolean;
}) {
	return (
		<nav className="memo-toolbar" aria-label="Công cụ hồ sơ">
			<a
				className="btn btn-quiet btn-sm"
				href={`/memo/${token}${slides ? "" : "?view=slides"}`}
			>
				{slides ? "Dạng tài liệu" : "Dạng trình chiếu"}
			</a>
			<button
				type="button"
				className="btn btn-sm"
				onClick={() => window.print()}
			>
				Lưu PDF / In
			</button>
		</nav>
	);
}
