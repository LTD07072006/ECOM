"use client";

import { useCallback, useEffect, useState } from "react";

const names = { codex: "OpenAI (Codex)", xkiro: "xKiro" };
type Provider = keyof typeof names;
type Settings = {
	available: string[];
	selected: string[];
	accounts: { provider: Provider; models: string[] }[];
};
const endpoint = "/api/admin/ai";

export function AdminAi() {
	const [settings, setSettings] = useState<Settings | null>(null);
	const [busy, setBusy] = useState(true);
	const [message, setMessage] = useState("");
	const [provider, setProvider] = useState<Provider>("codex");
	const [primary, setPrimary] = useState("");
	const [fallback, setFallback] = useState("");
	const [confirm, setConfirm] = useState<Provider | null>(null);
	const run = useCallback(
		async (body?: Record<string, unknown>, success = "") => {
			setBusy(true);
			setMessage("");
			setConfirm(null);
			try {
				if (body) {
					const logout = body.action === "logout";
					const response = await fetch(endpoint, {
						method: logout ? "DELETE" : "POST",
						headers: { "Content-Type": "application/json" },
						body: logout ? undefined : JSON.stringify(body),
					});
					if (!response.ok) throw response.status;
					if (logout) {
						setSettings(null);
						setPrimary("");
						setFallback("");
						setMessage("Đã đăng xuất.");
						return;
					}
				}
				const response = await fetch(endpoint, { cache: "no-store" });
				if (!response.ok) throw response.status;
				const data: Settings = await response.json();
				setSettings(data);
				const [first, second] = data.selected;
				const validPrimary = data.available.includes(first);
				setPrimary(validPrimary ? first : "");
				setFallback(
					validPrimary && data.available.includes(second) ? second : "",
				);
				setMessage(success);
			} catch (code) {
				if (code === 401 || code === 403) setSettings(null);
				setMessage(
					code === 401
						? body
							? "Phiên đã hết hạn. Hãy đăng nhập lại."
							: ""
						: code === 403
							? "Không có quyền quản trị. Kiểm tra mã đăng nhập."
							: code === 409
								? "Hãy bỏ chọn mô hình của tài khoản này và lưu trước khi thay đổi."
								: code === 400
									? "Kiểm tra khóa và tên mô hình rồi thử lại."
									: code === 429
										? "Quá nhiều yêu cầu. Hãy thử lại sau một phút."
										: "Không kết nối được CLIProxyAPI. Hãy tải lại để kiểm tra cấu hình.",
				);
			} finally {
				setBusy(false);
			}
		},
		[],
	);
	useEffect(() => {
		void run();
	}, [run]);
	const current = settings?.accounts.find((a) => a.provider === provider);
	const active = settings?.selected.some((m) => m.startsWith(`${provider}/`));
	return (
		<>
			<p role="status" aria-live="polite">
				{busy ? "Đang kiểm tra…" : message}
			</p>
			{!settings ? (
				<form
					method="post"
					className="form-stack"
					onSubmit={(e) => {
						e.preventDefault();
						const form = e.currentTarget;
						const token = new FormData(form).get("token");
						form.reset();
						void run({ action: "login", token });
					}}
				>
					<p>
						Đăng nhập bằng mã quản trị ECOM (steward) để cấu hình CLIProxyAPI.
					</p>
					<label className="form-field">
						Mã quản trị
						<input
							className="control-input"
							type="password"
							name="token"
							autoComplete="current-password"
							required
							maxLength={128}
						/>
					</label>
					<div className="action-row">
						<button type="submit" className="btn btn-primary" disabled={busy}>
							Đăng nhập
						</button>
					</div>
				</form>
			) : (
				<>
					<div className="action-row">
						<button
							className="btn btn-secondary"
							type="button"
							disabled={busy}
							onClick={() =>
								void run(
									undefined,
									"Đã kết nối gateway và đọc danh sách mô hình. Chưa gọi nhà cung cấp.",
								)
							}
						>
							Kiểm tra kết nối
						</button>
						<button
							type="button"
							className="btn btn-quiet"
							disabled={busy}
							onClick={() => void run({ action: "logout" })}
						>
							Đăng xuất
						</button>
					</div>
					<h2>Trợ lý thị trường</h2>
					<p style={{ overflowWrap: "anywhere" }}>
						Đang dùng:{" "}
						<strong>
							{settings.selected.join(" → ") || "Quy tắc dữ liệu ECOM"}
						</strong>
						. Chỉ áp dụng cho các lượt trò chuyện được phép dùng AI.
					</p>
					{settings.selected.some((m) => !settings.available.includes(m)) && (
						<p role="alert">Có mô hình không còn trên gateway. Hãy chọn lại.</p>
					)}
					<form
						className="form-stack"
						onSubmit={(e) => {
							e.preventDefault();
							void run(
								{ action: "save", models: [primary, fallback].filter(Boolean) },
								"Đã lưu. Cấu hình áp dụng từ câu hỏi tiếp theo.",
							);
						}}
					>
						<label className="form-field">
							Mô hình chính
							<select
								className="control-select"
								value={primary}
								onChange={(e) => {
									setPrimary(e.target.value);
									setFallback("");
								}}
							>
								<option value="">Chỉ dùng quy tắc dữ liệu ECOM</option>
								{settings.available.map((m) => (
									<option key={m}>{m}</option>
								))}
							</select>
						</label>
						{primary && (
							<label className="form-field">
								Mô hình dự phòng
								<select
									className="control-select"
									value={fallback}
									onChange={(e) => setFallback(e.target.value)}
								>
									<option value="">Không dùng mô hình dự phòng</option>
									{settings.available
										.filter((m) => m !== primary)
										.map((m) => (
											<option key={m}>{m}</option>
										))}
								</select>
							</label>
						)}
						<div className="action-row">
							<button className="btn btn-primary" type="submit" disabled={busy}>
								Lưu cấu hình
							</button>
						</div>
					</form>
					<h2>Tài khoản CLIProxyAPI</h2>
					<p>
						Chỉ dùng khóa API được cấp cho ECOM. Không nhập mật khẩu, cookie hay
						mã đăng nhập ChatGPT.
					</p>
					<label className="form-field">
						Nhà cung cấp
						<select
							className="control-select"
							value={provider}
							onChange={(e) => {
								setProvider(e.target.value as Provider);
								setConfirm(null);
							}}
						>
							{(["codex", "xkiro"] as const).map((id) => (
								<option key={id} value={id}>
									{names[id]} ·{" "}
									{settings.accounts.some((x) => x.provider === id)
										? "Đã cấu hình"
										: "Chưa có khóa"}
								</option>
							))}
						</select>
					</label>
					{active ? (
						<p>
							Để đổi hoặc gỡ khóa, hãy bỏ chọn các mô hình của {names[provider]}{" "}
							rồi lưu cấu hình.
						</p>
					) : (
						<form
							className="form-stack"
							method="post"
							key={provider}
							onSubmit={(e) => {
								e.preventDefault();
								const data = new FormData(e.currentTarget);
								const models = String(data.get("models"))
									.split(/[\n,]/)
									.map((s) => s.trim())
									.filter(Boolean);
								const key = data.get("key");
								e.currentTarget.reset();
								void run(
									{ action: "connect", provider, key, models },
									"Đã lưu tài khoản. Chọn mô hình chính ở phía trên để sử dụng.",
								);
							}}
						>
							<label className="form-field">
								{current ? "Khóa API mới" : "Khóa API"}
								<input
									className="control-input"
									type="password"
									name="key"
									required
									minLength={12}
									maxLength={512}
									autoComplete="off"
								/>
							</label>
							<label className="form-field">
								Tên mô hình, mỗi dòng một tên, không kèm codex/ hoặc xkiro/
								<textarea
									name="models"
									required
									rows={3}
									maxLength={3400}
									className="control-textarea"
									placeholder={
										provider === "codex"
											? "gpt-5-codex"
											: "deepseek/deepseek-v4.1-flash"
									}
									defaultValue={current?.models.join("\n")}
								/>
							</label>
							<div className="action-row">
								<button
									className="btn btn-primary"
									type="submit"
									disabled={busy}
								>
									{current ? "Thay khóa và mô hình" : "Thêm tài khoản"}
								</button>
								{current && (
									<button
										className="btn btn-destructive"
										type="button"
										disabled={busy}
										onClick={() => {
											if (confirm === provider)
												void run(
													{ action: "disconnect", provider },
													"Đã gỡ tài khoản khỏi gateway.",
												);
											else setConfirm(provider);
										}}
									>
										{confirm === provider ? "Xác nhận gỡ" : "Gỡ tài khoản"}
									</button>
								)}
								{confirm && (
									<button
										className="btn btn-quiet"
										type="button"
										onClick={() => setConfirm(null)}
									>
										Hủy
									</button>
								)}
							</div>
						</form>
					)}
				</>
			)}
		</>
	);
}
