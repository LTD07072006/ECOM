"use client";

export function safeCodexAuthUrl(value: unknown): string | null {
	if (typeof value !== "string") return null;
	try {
		const url = new URL(value);
		if (
			url.protocol !== "https:" ||
			url.hostname !== "auth.openai.com" ||
			url.port !== "" ||
			url.username !== "" ||
			url.password !== ""
		) {
			return null;
		}
		return url.toString();
	} catch {
		return null;
	}
}

type CodexOAuthPanelProps = {
	linked: boolean;
	models: string[];
	active: boolean;
	busy: boolean;
	authUrl: string | null;
	confirmDisconnect: boolean;
	onStart: () => void;
	onFinish: (redirectUrl: string) => void;
	onCancel: () => void;
	onRequestDisconnect: () => void;
	onConfirmDisconnect: () => void;
	onCancelDisconnect: () => void;
};

export function CodexOAuthPanel({
	linked,
	models,
	active,
	busy,
	authUrl,
	confirmDisconnect,
	onStart,
	onFinish,
	onCancel,
	onRequestDisconnect,
	onConfirmDisconnect,
	onCancelDisconnect,
}: CodexOAuthPanelProps) {
	if (active) {
		return (
			<p>
				Để liên kết lại hoặc gỡ tài khoản, hãy bỏ chọn các mô hình của OpenAI
				(Codex) rồi lưu cấu hình.
			</p>
		);
	}

	const safeUrl = safeCodexAuthUrl(authUrl);
	if (safeUrl) {
		return (
			<div className="form-stack">
				<ol style={{ overflowWrap: "anywhere" }}>
					<li>
						Mở liên kết đăng nhập OpenAI ở tab mới và xác nhận quyền truy cập.
					</li>
					<li>
						Khi trình duyệt chuyển sang{" "}
						<code style={{ overflowWrap: "anywhere" }}>
							http://localhost:1455/auth/callback?...
						</code>{" "}
						(kể cả khi trang báo không kết nối được localhost), hãy sao chép
						toàn bộ địa chỉ trên thanh địa chỉ.
					</li>
					<li>
						Dán toàn bộ địa chỉ đó vào ô bên dưới (không dán vào khung trò
						chuyện) rồi bấm hoàn tất.
					</li>
				</ol>
				<div className="action-row">
					<a
						className="btn btn-secondary"
						href={safeUrl}
						target="_blank"
						rel="noopener noreferrer"
						referrerPolicy="no-referrer"
					>
						Mở trang đăng nhập OpenAI
					</a>
				</div>
				<form
					className="form-stack"
					method="post"
					onSubmit={(e) => {
						e.preventDefault();
						const form = e.currentTarget;
						const redirectUrl = String(
							new FormData(form).get("redirectUrl") ?? "",
						).trim();
						form.reset();
						if (!redirectUrl) return;
						onFinish(redirectUrl);
					}}
				>
					<label className="form-field">
						Liên kết chuyển hướng
						<input
							className="control-input"
							type="password"
							name="redirectUrl"
							autoComplete="off"
							spellCheck={false}
							required
							maxLength={4096}
						/>
					</label>
					<div className="action-row">
						<button className="btn btn-primary" type="submit" disabled={busy}>
							Hoàn tất liên kết
						</button>
						<button
							className="btn btn-quiet"
							type="button"
							disabled={busy}
							onClick={onCancel}
						>
							Hủy liên kết
						</button>
					</div>
				</form>
			</div>
		);
	}

	return (
		<div className="form-stack">
			<p style={{ overflowWrap: "anywhere" }}>
				{linked
					? models.length > 0
						? `Đã liên kết OpenAI (Codex) qua OAuth. Mô hình từ gateway: ${models.join(", ")}.`
						: "Đã liên kết OpenAI (Codex) qua OAuth. Danh sách mô hình được đọc trực tiếp từ gateway."
					: "OpenAI (Codex) chỉ liên kết qua OAuth, không dùng khóa API. Danh sách mô hình được đọc từ gateway sau khi liên kết."}
			</p>
			<div className="action-row">
				<button
					className="btn btn-primary"
					type="button"
					disabled={busy}
					onClick={onStart}
				>
					{linked ? "Liên kết lại OpenAI (Codex)" : "Liên kết OpenAI (Codex)"}
				</button>
				{linked && (
					<button
						className="btn btn-destructive"
						type="button"
						disabled={busy}
						onClick={
							confirmDisconnect ? onConfirmDisconnect : onRequestDisconnect
						}
					>
						{confirmDisconnect ? "Xác nhận gỡ" : "Gỡ tài khoản"}
					</button>
				)}
				{confirmDisconnect && (
					<button
						className="btn btn-quiet"
						type="button"
						onClick={onCancelDisconnect}
					>
						Hủy
					</button>
				)}
			</div>
		</div>
	);
}
