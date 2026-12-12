"use client";

import { useCallback, useEffect, useState } from "react";
import { CodexOAuthPanel, safeCodexAuthUrl } from "./CodexOAuthPanel";
import { hydrateRoutingDraft, ModelRoutingEditor } from "./ModelRoutingEditor";

const names = { codex: "OpenAI (Codex)", xkiro: "xKiro" };
type Provider = keyof typeof names;
type Settings = {
	available: string[];
	selected: string[];
	accounts: { provider: Provider; models: string[] }[];
};
const endpoint = "/api/admin/ai";

function statusError(
	code: unknown,
	context: "initial" | "default" | "codex-finish",
) {
	if (code === 401) {
		return context === "initial" ? "" : "Phiên đã hết hạn. Hãy đăng nhập lại.";
	}
	if (code === 403) {
		return "Không có quyền quản trị. Kiểm tra mã đăng nhập.";
	}
	if (code === 409) {
		return "Tài khoản đang được sử dụng hoặc có phiên liên kết khác. Hãy kiểm tra cấu hình và thử lại sau.";
	}
	if (code === 400) {
		return context === "codex-finish"
			? "Liên kết chuyển hướng không hợp lệ hoặc đã hết hạn. Hãy kiểm tra địa chỉ đã dán. Nếu quá 5 phút, hãy hủy và đăng nhập lại."
			: "Kiểm tra khóa và tên mô hình rồi thử lại.";
	}
	if (code === 410)
		return "Phiên liên kết đã kết thúc. Hãy bắt đầu lại để nhận liên kết mới.";
	if (code === 429) {
		return "Quá nhiều yêu cầu. Hãy thử lại sau một phút.";
	}
	return "Không kết nối được CLIProxyAPI. Hãy tải lại để kiểm tra cấu hình.";
}

export function AdminAi() {
	const [settings, setSettings] = useState<Settings | null>(null);
	const [busy, setBusy] = useState(true);
	const [message, setMessage] = useState("");
	const [provider, setProvider] = useState<Provider>("codex");
	const [draftModels, setDraftModels] = useState<string[]>([]);
	const [confirm, setConfirm] = useState<Provider | null>(null);
	const [codexAuthUrl, setCodexAuthUrl] = useState<string | null>(null);

	const refreshSettings = useCallback(async () => {
		const response = await fetch(endpoint, { cache: "no-store" });
		if (!response.ok) throw response.status;
		const data: Settings = await response.json();
		setSettings(data);
		setDraftModels(hydrateRoutingDraft(data.selected, data.available));
		if (data.accounts.some((a) => a.provider === "codex")) {
			setCodexAuthUrl(null);
		}
	}, []);

	const handleAuthError = useCallback((code: unknown) => {
		if (code === 401 || code === 403) {
			setSettings(null);
			setDraftModels([]);
			setCodexAuthUrl(null);
		}
	}, []);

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
						setDraftModels([]);
						setCodexAuthUrl(null);
						setMessage("Đã đăng xuất.");
						return;
					}
					if (body.action === "codex-start") {
						const url = safeCodexAuthUrl((await response.json())?.url);
						setCodexAuthUrl(url);
						setMessage(
							url
								? "Hoàn tất đăng nhập trong 5 phút."
								: "Không nhận được liên kết đăng nhập OpenAI hợp lệ.",
						);
						return;
					}
					if (body.action === "codex-cancel") {
						setCodexAuthUrl(null);
						setMessage("Đã hủy đăng nhập OpenAI.");
						return;
					}
					if (body.action === "codex-finish") {
						if ((await response.json())?.ok !== true) throw 400;
						setCodexAuthUrl(null);
					}
				}
				await refreshSettings();
				setMessage(success);
			} catch (code) {
				handleAuthError(code);
				if (
					body?.action === "codex-finish" &&
					(code === 410 || code === 503 || typeof code !== "number")
				)
					setCodexAuthUrl(null);
				setMessage(
					statusError(
						code,
						body?.action === "codex-finish"
							? "codex-finish"
							: body
								? "default"
								: "initial",
					),
				);
			} finally {
				setBusy(false);
			}
		},
		[handleAuthError, refreshSettings],
	);

	useEffect(() => {
		void run();
	}, [run]);

	const current = settings?.accounts.find((a) => a.provider === provider);
	const active = Boolean(
		settings?.selected.some((m) => m.startsWith(`${provider}/`)),
	);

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
					<ModelRoutingEditor
						available={settings.available}
						saved={settings.selected}
						draft={draftModels}
						busy={busy}
						onChange={setDraftModels}
						onSave={(models) =>
							void run(
								{ action: "save", models },
								"Đã lưu. Cấu hình áp dụng từ câu hỏi tiếp theo.",
							)
						}
					/>
					<h2>Tài khoản CLIProxyAPI</h2>
					<p>
						OpenAI (Codex) liên kết qua OAuth; xKiro dùng khóa API được cấp cho
						ECOM. Không dán mật khẩu, cookie hay liên kết xác thực vào khung trò
						chuyện.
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
							{(["codex", "xkiro"] as const).map((id) => {
								const configured = settings.accounts.some(
									(x) => x.provider === id,
								);
								const stateLabel =
									id === "codex"
										? configured
											? "Đã liên kết"
											: "Chưa liên kết"
										: configured
											? "Đã cấu hình"
											: "Chưa có khóa";
								return (
									<option key={id} value={id}>
										{names[id]} · {stateLabel}
									</option>
								);
							})}
						</select>
					</label>
					{provider === "codex" ? (
						<CodexOAuthPanel
							linked={Boolean(current)}
							models={current?.models ?? []}
							active={active}
							busy={busy}
							authUrl={codexAuthUrl}
							confirmDisconnect={confirm === "codex"}
							onStart={() => void run({ action: "codex-start" })}
							onFinish={(redirectUrl) =>
								void run(
									{ action: "codex-finish", redirectUrl },
									"Đã liên kết OpenAI (Codex). Hãy chọn mô hình ở phía trên.",
								)
							}
							onCancel={() => void run({ action: "codex-cancel" })}
							onRequestDisconnect={() => setConfirm("codex")}
							onConfirmDisconnect={() =>
								void run(
									{ action: "disconnect", provider: "codex" },
									"Đã gỡ tài khoản khỏi gateway.",
								)
							}
							onCancelDisconnect={() => setConfirm(null)}
						/>
					) : active ? (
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
									{ action: "connect", provider: "xkiro", key, models },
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
								Tên mô hình, mỗi dòng một tên, không kèm xkiro/
								<textarea
									name="models"
									required
									rows={3}
									maxLength={3400}
									className="control-textarea"
									placeholder="deepseek/deepseek-v4.1-flash"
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
											if (confirm === "xkiro")
												void run(
													{ action: "disconnect", provider: "xkiro" },
													"Đã gỡ tài khoản khỏi gateway.",
												);
											else setConfirm("xkiro");
										}}
									>
										{confirm === "xkiro" ? "Xác nhận gỡ" : "Gỡ tài khoản"}
									</button>
								)}
								{confirm === "xkiro" && (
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
