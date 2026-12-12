"use client";

import { useEffect, useRef, useState } from "react";
import { MAX_CHAT_MODELS } from "@/features/ai/model-routing";
import styles from "./ModelRoutingEditor.module.css";

type FocusTarget =
	| { kind: "select"; index: number }
	| { kind: "up"; index: number }
	| { kind: "down"; index: number };

type ModelRoutingEditorProps = {
	available: string[];
	saved: string[];
	draft: string[];
	busy: boolean;
	onChange: (next: string[]) => void;
	onSave: (models: string[]) => void;
};

export function hydrateRoutingDraft(
	selected: string[],
	available: string[],
): string[] {
	const availableSet = new Set(available);
	const next: string[] = [];
	const seen = new Set<string>();
	for (const model of selected) {
		if (!availableSet.has(model) || seen.has(model)) continue;
		seen.add(model);
		next.push(model);
		if (next.length >= MAX_CHAT_MODELS) break;
	}
	return next;
}

export function sanitizeRoutingSelection(
	draft: string[],
	available: string[],
): string[] {
	return hydrateRoutingDraft(draft, available);
}

export function ModelRoutingEditor({
	available,
	saved,
	draft,
	busy,
	onChange,
	onSave,
}: ModelRoutingEditorProps) {
	const uniqueAvailable = Array.from(new Set(available));
	const availableSet = new Set(uniqueAvailable);
	const staleModels = saved.filter((model) => !availableSet.has(model));
	const preservedValidCount = saved.filter((model) =>
		availableSet.has(model),
	).length;
	const unusedModels = uniqueAvailable.filter(
		(model) => !draft.includes(model),
	);
	const primary = draft[0] ?? "";
	const fallbacks = draft.slice(1);
	const canAddFallback =
		draft.length > 0 &&
		draft.length < MAX_CHAT_MODELS &&
		unusedModels.length > 0;
	const hasUnsavedChanges =
		draft.length !== saved.length ||
		draft.some((model, index) => model !== saved[index]);

	const selectRefs = useRef<(HTMLSelectElement | null)[]>([]);
	const upRefs = useRef<(HTMLButtonElement | null)[]>([]);
	const downRefs = useRef<(HTMLButtonElement | null)[]>([]);
	const [pendingFocus, setPendingFocus] = useState<FocusTarget | null>(null);

	useEffect(() => {
		if (!pendingFocus) return;
		const element =
			pendingFocus.kind === "select"
				? selectRefs.current[pendingFocus.index]
				: pendingFocus.kind === "up"
					? upRefs.current[pendingFocus.index]
					: downRefs.current[pendingFocus.index];
		element?.focus();
		setPendingFocus(null);
	}, [pendingFocus]);

	const optionsForSlot = (index: number) => {
		const usedElsewhere = new Set(draft.filter((_, i) => i !== index));
		return uniqueAvailable.filter((model) => !usedElsewhere.has(model));
	};

	const handlePrimaryChange = (value: string) => {
		if (!value) {
			onChange([]);
			return;
		}
		if (draft.length === 0) {
			onChange([value]);
			return;
		}
		onChange([value, ...draft.slice(1)]);
	};

	const handleFallbackChange = (index: number, value: string) => {
		if (!value) return;
		const next = [...draft];
		next[index] = value;
		onChange(next);
	};

	const handleMove = (index: number, delta: -1 | 1) => {
		const targetIndex = index + delta;
		if (targetIndex < 0 || targetIndex >= draft.length) return;
		const next = [...draft];
		[next[index], next[targetIndex]] = [next[targetIndex], next[index]];
		if (delta === -1) {
			setPendingFocus(
				targetIndex > 0
					? { kind: "up", index: targetIndex }
					: { kind: "down", index: 0 },
			);
		} else {
			setPendingFocus(
				targetIndex < next.length - 1
					? { kind: "down", index: targetIndex }
					: { kind: "up", index: targetIndex },
			);
		}
		onChange(next);
	};

	const handleRemoveFallback = (index: number) => {
		const next = draft.filter((_, i) => i !== index);
		const focusIndex = Math.min(index, next.length - 1);
		setPendingFocus({
			kind: "select",
			index: Math.max(0, focusIndex),
		});
		onChange(next);
	};

	const handleAddFallback = () => {
		if (!canAddFallback) return;
		const nextModel = unusedModels[0];
		if (!nextModel) return;
		setPendingFocus({ kind: "select", index: draft.length });
		onChange([...draft, nextModel]);
	};

	const capacityHint =
		draft.length >= MAX_CHAT_MODELS
			? `Đã đủ tối đa ${MAX_CHAT_MODELS} mô hình.`
			: unusedModels.length === 0
				? "Đã chọn hết mô hình trên gateway."
				: `${draft.length}/${MAX_CHAT_MODELS} mô hình`;

	return (
		<div className={styles.routingSection}>
			<p className={styles.savedOrder}>
				Đang dùng:{" "}
				<strong>
					{saved.length > 0 ? saved.join(" → ") : "Quy tắc dữ liệu ECOM"}
				</strong>
				.
			</p>
			<p className={styles.explanation}>
				Thử lần lượt từ mô hình chính đến các mô hình dự phòng (tối đa{" "}
				{MAX_CHAT_MODELS} mô hình) trong tổng thời gian 44 giây; nếu tất cả lỗi
				hoặc hết hạn sẽ tự chuyển về quy tắc dữ liệu ECOM. Chỉ áp dụng cho các
				lượt trò chuyện được phép dùng AI.
			</p>
			{staleModels.length > 0 && (
				<p
					role="alert"
					className={`banner banner--warning ${styles.staleAlert}`}
				>
					{preservedValidCount > 0
						? `Mô hình không còn trên gateway: ${staleModels.join(", ")}. Các mô hình hợp lệ còn lại đã được giữ bên dưới (chưa tự lưu) — hãy kiểm tra rồi bấm Lưu cấu hình.`
						: `Mô hình không còn trên gateway: ${staleModels.join(", ")}. Chưa tự lưu — hãy chọn lại hoặc bấm Lưu cấu hình để dùng quy tắc dữ liệu ECOM.`}
				</p>
			)}
			<form
				className="form-stack"
				onSubmit={(e) => {
					e.preventDefault();
					onSave(sanitizeRoutingSelection(draft, uniqueAvailable));
				}}
			>
				<ol className={styles.chainList}>
					<li className={styles.slotCard}>
						<div className={styles.slotHeader}>
							<span
								className={`${styles.slotIndex} ${styles.slotIndexPrimary}`}
								aria-hidden="true"
							>
								1
							</span>
							<label htmlFor="ai-routing-model-0" className={styles.slotLabel}>
								Mô hình chính
							</label>
						</div>
						<select
							id="ai-routing-model-0"
							ref={(el) => {
								selectRefs.current[0] = el;
							}}
							className={`control-select ${styles.modelSelect}`}
							value={primary}
							disabled={busy}
							onChange={(e) => handlePrimaryChange(e.target.value)}
						>
							<option value="">Chỉ dùng quy tắc dữ liệu ECOM</option>
							{optionsForSlot(0).map((model) => (
								<option key={model} value={model}>
									{model}
								</option>
							))}
						</select>
						{draft.length > 1 && (
							<div className={styles.slotActions}>
								<button
									ref={(el) => {
										upRefs.current[0] = el;
									}}
									type="button"
									className="btn btn-secondary btn-sm"
									disabled
									aria-label="Chuyển vị trí 1 lên"
								>
									Lên
								</button>
								<button
									ref={(el) => {
										downRefs.current[0] = el;
									}}
									type="button"
									className="btn btn-secondary btn-sm"
									disabled={busy}
									aria-label="Chuyển vị trí 1 xuống"
									onClick={() => handleMove(0, 1)}
								>
									Xuống
								</button>
							</div>
						)}
					</li>
					{fallbacks.map((model, fallbackIndex) => {
						const slotIndex = fallbackIndex + 1;
						const fallbackNumber = slotIndex;
						const isLast = slotIndex === draft.length - 1;
						return (
							<li key={slotIndex} className={styles.slotCard}>
								<div className={styles.slotHeader}>
									<span className={styles.slotIndex} aria-hidden="true">
										{slotIndex + 1}
									</span>
									<label
										htmlFor={`ai-routing-model-${slotIndex}`}
										className={styles.slotLabel}
									>
										{`Mô hình dự phòng ${fallbackNumber}`}
									</label>
								</div>
								<select
									id={`ai-routing-model-${slotIndex}`}
									ref={(el) => {
										selectRefs.current[slotIndex] = el;
									}}
									className={`control-select ${styles.modelSelect}`}
									value={model}
									disabled={busy}
									onChange={(e) =>
										handleFallbackChange(slotIndex, e.target.value)
									}
								>
									{optionsForSlot(slotIndex).map((optionModel) => (
										<option key={optionModel} value={optionModel}>
											{optionModel}
										</option>
									))}
								</select>
								<div className={styles.slotActions}>
									<button
										ref={(el) => {
											upRefs.current[slotIndex] = el;
										}}
										type="button"
										className="btn btn-secondary btn-sm"
										disabled={busy}
										aria-label={`Chuyển vị trí ${slotIndex + 1} lên`}
										onClick={() => handleMove(slotIndex, -1)}
									>
										Lên
									</button>
									<button
										ref={(el) => {
											downRefs.current[slotIndex] = el;
										}}
										type="button"
										className="btn btn-secondary btn-sm"
										disabled={busy || isLast}
										aria-label={`Chuyển vị trí ${slotIndex + 1} xuống`}
										onClick={() => handleMove(slotIndex, 1)}
									>
										Xuống
									</button>
									<button
										type="button"
										className="btn btn-quiet btn-sm"
										disabled={busy}
										aria-label={`Xóa vị trí ${slotIndex + 1}`}
										onClick={() => handleRemoveFallback(slotIndex)}
									>
										Xóa
									</button>
								</div>
							</li>
						);
					})}
				</ol>
				{draft.length > 0 && (
					<div className={styles.toolbar}>
						<button
							type="button"
							className="btn btn-secondary btn-sm"
							disabled={busy || !canAddFallback}
							onClick={handleAddFallback}
						>
							Thêm mô hình dự phòng
						</button>
						<span className={styles.metaHint}>{capacityHint}</span>
					</div>
				)}
				<div className="action-row">
					<button className="btn btn-primary" type="submit" disabled={busy}>
						Lưu cấu hình
					</button>
					{hasUnsavedChanges && (
						<span className={styles.unsavedHint}>Chưa lưu thay đổi.</span>
					)}
				</div>
			</form>
		</div>
	);
}
