import { useLayoutEffect, useRef } from "react";
import { MAX_CHAT_MODELS } from "@/features/ai/model-routing";
import styles from "./ModelRoutingEditor.module.css";

type ModelRoutingEditorProps = {
	available: string[];
	saved: string[];
	draft: string[];
	busy: boolean;
	onChange: (next: string[]) => void;
	onSave: (models: string[]) => void;
};

export function ModelRoutingEditor({
	available,
	saved,
	draft,
	busy,
	onChange,
	onSave,
}: ModelRoutingEditorProps) {
	const missing = saved.filter((model) => !available.includes(model));
	const unused = available.filter((model) => !draft.includes(model));
	const changed =
		draft.length !== saved.length ||
		draft.some((model, i) => model !== saved[i]);
	const full = draft.length >= MAX_CHAT_MODELS;
	const form = useRef<HTMLFormElement>(null);
	const focusAfterEdit = useRef("");

	useLayoutEffect(() => {
		if (!focusAfterEdit.current) return;
		const control = form.current?.elements.namedItem(focusAfterEdit.current);
		if (control instanceof HTMLElement) control.focus();
		focusAfterEdit.current = "";
	});

	function move(index: number, delta: -1 | 1) {
		const target = index + delta;
		const next = [...draft];
		[next[index], next[target]] = [next[target], next[index]];
		// Follow the moved model. At either end only the reverse move is enabled.
		const up = target > 0 && (delta < 0 || target === next.length - 1);
		focusAfterEdit.current = `${up ? "up" : "down"}-${target}`;
		onChange(next);
	}

	function remove(index: number) {
		const next = draft.filter((_, i) => i !== index);
		focusAfterEdit.current = `model-${Math.min(index, next.length - 1)}`;
		onChange(next);
	}

	return (
		<div className={styles.routingSection}>
			<p className={styles.savedOrder}>
				Đã lưu: <strong>{saved.join(" → ") || "Quy tắc dữ liệu ECOM"}</strong>
			</p>
			<p className={styles.explanation}>
				Mỗi câu hỏi được phép dùng AI sẽ bắt đầu với mô hình chính. Nếu gặp lỗi,
				trợ lý thử lần lượt các mô hình dự phòng. Nếu tất cả đều lỗi hoặc hết 44
				giây, trợ lý dùng quy tắc dữ liệu ECOM.
			</p>
			{missing.length > 0 && (
				<p
					role="alert"
					className={`banner banner--warning ${styles.staleAlert}`}
				>
					Không còn trên gateway: {missing.join(", ")}. Hãy kiểm tra lại thứ tự
					bên dưới trước khi lưu.
				</p>
			)}
			<form
				ref={form}
				className="form-stack"
				onSubmit={(e) => {
					e.preventDefault();
					onSave(draft);
				}}
			>
				<ol className={styles.chainList}>
					{(draft.length ? draft : [""]).map((model, index) => {
						const label = index ? `Mô hình dự phòng ${index}` : "Mô hình chính";
						return (
							<li key={label} className={styles.slotCard}>
								<label
									className={styles.slotHeader}
									htmlFor={`ai-routing-model-${index}`}
								>
									<span className={styles.slotIndex} aria-hidden="true">
										{index + 1}
									</span>
									{label}
								</label>
								<select
									id={`ai-routing-model-${index}`}
									name={`model-${index}`}
									className={`control-select ${styles.modelSelect}`}
									value={model}
									disabled={busy}
									onChange={(e) => {
										const next = [...draft];
										next[index] = e.target.value;
										onChange(e.target.value ? next : []);
									}}
								>
									{index === 0 && (
										<option value="">Chỉ dùng quy tắc dữ liệu ECOM</option>
									)}
									{available
										.filter((m) => m === model || !draft.includes(m))
										.map((m) => (
											<option key={m}>{m}</option>
										))}
								</select>
								{draft.length > 1 && (
									<div className={styles.slotActions}>
										<button
											name={`up-${index}`}
											type="button"
											className="btn btn-secondary btn-sm"
											disabled={busy || index === 0}
											aria-label={`Chuyển vị trí ${index + 1} lên`}
											onClick={() => move(index, -1)}
										>
											Lên
										</button>
										<button
											name={`down-${index}`}
											type="button"
											className="btn btn-secondary btn-sm"
											disabled={busy || index === draft.length - 1}
											aria-label={`Chuyển vị trí ${index + 1} xuống`}
											onClick={() => move(index, 1)}
										>
											Xuống
										</button>
										<button
											type="button"
											className="btn btn-quiet btn-sm"
											disabled={busy}
											aria-label={`Xóa vị trí ${index + 1}`}
											onClick={() => remove(index)}
										>
											Xóa
										</button>
									</div>
								)}
							</li>
						);
					})}
				</ol>
				{draft.length > 0 && (
					<div className={styles.toolbar}>
						<button
							type="button"
							className="btn btn-secondary"
							disabled={busy || full || !unused.length}
							onClick={() => {
								focusAfterEdit.current = `model-${draft.length}`;
								onChange([...draft, unused[0]]);
							}}
						>
							Thêm mô hình dự phòng
						</button>
						<span className={styles.metaHint}>
							{!full && !unused.length
								? "Đã chọn hết mô hình hiện có."
								: `${draft.length}/${MAX_CHAT_MODELS} mô hình`}
						</span>
					</div>
				)}
				<div className="action-row">
					<button
						className="btn btn-primary"
						type="submit"
						disabled={busy || !changed}
					>
						Lưu cấu hình
					</button>
					{changed && (
						<span className={styles.unsavedHint}>Chưa lưu thay đổi.</span>
					)}
				</div>
			</form>
		</div>
	);
}
