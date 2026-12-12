import { useState } from "react";

export type Account = {
	provider: string;
	models: string[];
	keyCount?: number;
	baseUrl?: string;
};

export function ProviderSlug({ prefix }: { prefix: string }) {
	return (
		<label className="form-field">
			Tên định danh
			<input
				className="control-input"
				name="slug"
				pattern="[a-z][a-z0-9\-]{0,23}"
				maxLength={24}
				required
				placeholder="team-a"
			/>
			<small>
				Ví dụ: team-a sẽ có tiền tố {prefix}-team-a/. Không dùng email hoặc tên
				cá nhân.
			</small>
		</label>
	);
}

function KeyField({ label }: { label: string }) {
	return (
		<label className="form-field">
			{label}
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
	);
}

export function ApiProviderPanel({
	provider,
	current,
	active,
	busy,
	urls,
	run,
}: {
	provider: string;
	current?: Account;
	active: boolean;
	busy: boolean;
	urls: string[];
	run: (body: Record<string, unknown>, success: string) => void;
}) {
	const [confirm, setConfirm] = useState(false);
	const adding = provider === "new-custom";
	const blocked = provider.startsWith("custom-") && !current?.baseUrl;
	if (adding && !urls.length)
		return (
			<p>
				Chưa có địa chỉ API mới được duyệt. Hãy thêm địa chỉ HTTPS vào
				ECOM_AI_PROVIDER_URLS trên máy chủ trước.
			</p>
		);
	return (
		<div className="form-stack" style={{ overflowWrap: "anywhere" }}>
			{current && (
				<>
					<p>
						{current.baseUrl && `${current.baseUrl} · `}
						{current.keyCount ?? 1} khóa API. Mô hình:{" "}
						{current.models.join(", ")}.
					</p>
					{blocked ? (
						<p role="alert">
							Địa chỉ API không còn trong danh sách được duyệt.
						</p>
					) : (
						(current.keyCount ?? 1) < 8 && (
							<form
								className="form-stack"
								method="post"
								onSubmit={(e) => {
									e.preventDefault();
									const key = new FormData(e.currentTarget).get("key");
									e.currentTarget.reset();
									run(
										{ action: "add-key", provider, key },
										"Đã thêm khóa. Các khóa cũ vẫn được giữ lại.",
									);
								}}
							>
								<KeyField label="Khóa API bổ sung" />
								<div className="action-row">
									<button
										className="btn btn-secondary"
										type="submit"
										disabled={busy}
									>
										Thêm khóa
									</button>
								</div>
							</form>
						)
					)}
				</>
			)}
			{active && (
				<p>
					Để thay toàn bộ khóa hoặc gỡ tài khoản, hãy bỏ chọn các mô hình của
					tài khoản này rồi lưu cấu hình.
				</p>
			)}
			{!active && !blocked && (
				<form
					className="form-stack"
					method="post"
					onSubmit={(e) => {
						e.preventDefault();
						const data = new FormData(e.currentTarget);
						const models = String(data.get("models"))
							.split(/[\n,]/)
							.map((s) => s.trim())
							.filter(Boolean);
						const key = data.get("key");
						const target = adding ? `custom-${data.get("slug")}` : provider;
						e.currentTarget.reset();
						run(
							{
								action: "connect",
								provider: target,
								key,
								models,
								...(adding ? { baseUrl: data.get("baseUrl") } : {}),
							},
							"Đã lưu tài khoản. Chọn mô hình chính ở phía trên để sử dụng.",
						);
					}}
				>
					{adding && (
						<>
							<ProviderSlug prefix="custom" />
							<label className="form-field">
								Địa chỉ API
								<select
									className="control-select"
									name="baseUrl"
									required
									defaultValue=""
								>
									<option value="" disabled>
										Chọn địa chỉ đã được duyệt
									</option>
									{urls.map((url) => (
										<option key={url}>{url}</option>
									))}
								</select>
							</label>
						</>
					)}
					{current && (
						<p>
							Thay cấu hình sẽ xóa toàn bộ khóa hiện tại. Nếu chỉ muốn bổ sung
							khóa, dùng mục phía trên.
						</p>
					)}
					<KeyField label={current ? "Khóa API mới" : "Khóa API"} />
					<label className="form-field">
						Tên mô hình, mỗi dòng một tên, không kèm tiền tố của gateway
						<textarea
							name="models"
							required
							rows={3}
							maxLength={3400}
							className="control-textarea"
							placeholder={
								provider === "xkiro"
									? "deepseek/deepseek-v4.1-flash"
									: "model-name"
							}
							defaultValue={current?.models.join("\n")}
						/>
					</label>
					<div className="action-row">
						<button className="btn btn-primary" type="submit" disabled={busy}>
							{adding
								? "Thêm nhà cung cấp"
								: current
									? "Thay toàn bộ khóa và mô hình"
									: "Thêm tài khoản"}
						</button>
					</div>
				</form>
			)}
			{current && !active && (
				<div className="action-row">
					<button
						className="btn btn-destructive"
						type="button"
						disabled={busy}
						onClick={() => {
							if (confirm)
								run(
									{ action: "disconnect", provider },
									"Đã gỡ tài khoản khỏi gateway.",
								);
							setConfirm(!confirm);
						}}
					>
						{confirm ? "Xác nhận gỡ" : "Gỡ tài khoản"}
					</button>
					{confirm && (
						<button
							type="button"
							className="btn btn-quiet"
							onClick={() => setConfirm(false)}
						>
							Hủy
						</button>
					)}
				</div>
			)}
		</div>
	);
}
