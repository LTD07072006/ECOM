"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
	type Account,
	ApiProviderPanel,
	ProviderSlug,
} from "./ApiProviderPanel";
import { CodexOAuthPanel, safeCodexAuthUrl } from "./CodexOAuthPanel";
import { ModelRoutingEditor } from "./ModelRoutingEditor";

const names = { codex: "OpenAI (Codex)", xkiro: "xKiro" };
type Settings = {
	available: string[];
	selected: string[];
	accounts: Account[];
	approvedBaseUrls?: string[];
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
	const [provider, setProvider] = useState("codex");
	const [draftModels, setDraftModels] = useState<string[] | null>(null);
	const [confirm, setConfirm] = useState<string | null>(null);
	const [codexAuthUrl, setCodexAuthUrl] = useState<string | null>(null);
	const oauthTarget = useRef("codex");

	const refreshSettings = useCallback(async (resetDraft: boolean) => {
		const response = await fetch(endpoint, { cache: "no-store" });
		if (!response.ok) throw response.status;
		const data: Settings = await response.json();
		setSettings(data);
		setDraftModels((draft) =>
			(resetDraft || draft === null ? data.selected : draft).filter((model) =>
				data.available.includes(model),
			),
		);
		setProvider((previous) =>
			previous.startsWith("new-") ||
			previous in names ||
			data.accounts.some((a) => a.provider === previous)
				? previous
				: "codex",
		);
	}, []);

	const handleAuthError = useCallback((code: unknown) => {
		if (code === 401 || code === 403) {
			setSettings(null);
			setDraftModels(null);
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
						setDraftModels(null);
						setCodexAuthUrl(null);
						setMessage("Đã đăng xuất.");
						return;
					}
					if (body.action === "connect") setProvider(String(body.provider));
					if (body.action === "disconnect")
						setProvider(body.provider === "xkiro" ? "xkiro" : "codex");
					if (body.action === "codex-start") {
						const url = safeCodexAuthUrl((await response.json())?.url);
						setCodexAuthUrl(url);
						oauthTarget.current = String(body.provider ?? "codex");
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
						setProvider(oauthTarget.current);
						setCodexAuthUrl(null);
					}
				}
				await refreshSettings(body?.action === "save");
				setMessage(success);
			} catch (code) {
				handleAuthError(code);
				if (
					body?.action === "codex-finish" &&
					(code === 409 ||
						code === 410 ||
						code === 503 ||
						typeof code !== "number")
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
						draft={draftModels ?? []}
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
						Liên kết từng tài khoản ChatGPT qua OAuth cho Codex. Với xKiro và
						các nhà cung cấp tương thích OpenAI, dùng khóa API. Chỉ thêm tài
						khoản được phép dùng cho ECOM.
					</p>
					<label className="form-field">
						Nhà cung cấp
						<select
							className="control-select"
							value={provider}
							disabled={busy || Boolean(codexAuthUrl)}
							onChange={(e) => {
								setProvider(e.target.value);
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
							{settings.accounts
								.filter((a) => !(a.provider in names))
								.map((a) => (
									<option key={a.provider} value={a.provider}>
										{a.provider}
									</option>
								))}
							<option value="new-codex">Thêm tài khoản ChatGPT (Codex)</option>
							<option value="new-custom">
								Thêm nhà cung cấp OpenAI-compatible
							</option>
						</select>
					</label>
					{provider === "new-codex" && !codexAuthUrl ? (
						<form
							className="form-stack"
							onSubmit={(e) => {
								e.preventDefault();
								const slug = new FormData(e.currentTarget).get("slug");
								void run({ action: "codex-start", provider: `codex-${slug}` });
							}}
						>
							<ProviderSlug prefix="codex" />
							<p>
								Đăng nhập bằng tài khoản khác với những tài khoản đã liên kết.
							</p>
							<div className="action-row">
								<button
									className="btn btn-primary"
									type="submit"
									disabled={busy}
								>
									Liên kết OpenAI (Codex)
								</button>
							</div>
						</form>
					) : provider.startsWith("codex") || provider === "new-codex" ? (
						<CodexOAuthPanel
							linked={Boolean(current)}
							models={current?.models ?? []}
							active={active}
							busy={busy}
							authUrl={codexAuthUrl}
							confirmDisconnect={confirm === provider}
							onStart={() => void run({ action: "codex-start" })}
							onFinish={(redirectUrl) =>
								void run(
									{ action: "codex-finish", redirectUrl },
									"Đã liên kết OpenAI (Codex). Hãy chọn mô hình ở phía trên.",
								)
							}
							onCancel={() => void run({ action: "codex-cancel" })}
							onRequestDisconnect={() => setConfirm(provider)}
							onConfirmDisconnect={() =>
								void run(
									{ action: "disconnect", provider },
									"Đã gỡ tài khoản khỏi gateway.",
								)
							}
							onCancelDisconnect={() => setConfirm(null)}
						/>
					) : (
						<ApiProviderPanel
							key={`${provider}:${current?.models.join(",") ?? ""}`}
							provider={provider}
							current={current}
							active={active}
							busy={busy}
							urls={(settings.approvedBaseUrls ?? []).filter(
								(url) => !settings.accounts.some((a) => a.baseUrl === url),
							)}
							run={run}
						/>
					)}
				</>
			)}
		</>
	);
}
