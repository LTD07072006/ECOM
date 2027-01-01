"use client";

import { type ChangeEvent, useEffect, useRef, useState } from "react";
import masterCaseRaw from "./master-hue-cafe-market-research.json";
import {
	downloadDemoCaseJson,
	type HueDemoCase,
	type HueDemoPageId,
	type HueMasterDemoCase,
	masterCaseToPageCase,
	parseDemoCaseJson,
	parseMasterDemoCaseJson,
} from "./schema";
import {
	clearActiveMasterDemoCase,
	MASTER_DEMO_EVENT,
	readActiveMasterDemoCase,
	storeActiveMasterDemoCase,
} from "./storage";
import "./demo-case-bar.css";

const BUILT_IN_MASTER_CASE: HueMasterDemoCase | null = (() => {
	const parsed = parseMasterDemoCaseJson(JSON.stringify(masterCaseRaw));
	return parsed.ok ? parsed.master : null;
})();

const COPY = {
	vi: {
		trigger: "Kịch bản",
		panelTitle: "Kịch bản",
		close: "Đóng",
		masterLabel: "Kịch bản tổng · Cà phê Huế",
		masterTag: "5 trang",
		emptyNote: "Chưa có kịch bản dựng sẵn.",
		importJson: "Nhập JSON",
		exportCurrent: "Lưu JSON",
		reset: "Mặc định",
		importedNotice: (count: number) => `Đã nạp ${count} kịch bản.`,
		importedMasterNotice: "Đã nạp kịch bản tổng (5 trang).",
		readFailed: "Không đọc được tệp JSON.",
	},
	en: {
		trigger: "Scenarios",
		panelTitle: "Scenarios",
		close: "Close",
		masterLabel: "Master · Huế Café",
		masterTag: "5 tabs",
		emptyNote: "No built-in scenarios yet.",
		importJson: "Import JSON",
		exportCurrent: "Save JSON",
		reset: "Reset",
		importedNotice: (count: number) => `Loaded ${count} scenario(s).`,
		importedMasterNotice: "Loaded master scenario (5 tabs).",
		readFailed: "Could not read JSON file.",
	},
} as const;

export type DemoCaseBarProps<TState> = {
	locale: "vi" | "en";
	page: HueDemoPageId;
	align?: "start" | "end";
	cases: readonly HueDemoCase<TState>[];
	validateState: (raw: unknown) => TState;
	onApplyCase: (demoCase: HueDemoCase<TState>) => void;
	getCurrentState: () => TState;
	onReset: () => void;
};

export function DemoCaseBar<TState>({
	locale,
	page,
	align = "start",
	cases: builtInCases,
	validateState,
	onApplyCase,
	getCurrentState,
	onReset,
}: DemoCaseBarProps<TState>) {
	const copy = COPY[locale];
	const [open, setOpen] = useState(false);
	const [customCases, setCustomCases] = useState<HueDemoCase<TState>[]>([]);
	const [activeId, setActiveId] = useState<string | null>(null);
	const [activeMaster, setActiveMaster] = useState<HueMasterDemoCase | null>(
		null,
	);
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const rootRef = useRef<HTMLDivElement | null>(null);
	const triggerRef = useRef<HTMLButtonElement | null>(null);
	const fileInputRef = useRef<HTMLInputElement | null>(null);

	useEffect(() => {
		const sync = () => {
			setActiveMaster(readActiveMasterDemoCase());
		};
		sync();
		window.addEventListener(MASTER_DEMO_EVENT, sync);
		return () => window.removeEventListener(MASTER_DEMO_EVENT, sync);
	}, []);

	const allCases = [...builtInCases, ...customCases];
	const displayedMaster = activeMaster ?? BUILT_IN_MASTER_CASE;
	const isMasterActive = activeMaster !== null;
	const activeTitle = isMasterActive
		? copy.masterLabel
		: allCases.find((item) => item.id === activeId)?.title[locale];

	useEffect(() => {
		if (!open) return;
		const panel = rootRef.current?.querySelector(".hue-demo-bar-panel");
		const first =
			panel?.querySelector<HTMLButtonElement>('[aria-pressed="true"]') ??
			panel?.querySelector<HTMLButtonElement>(
				".hue-demo-tile, .hue-demo-bar-btn",
			);
		first?.focus({ preventScroll: true });
		if (first && panel) {
			const bounds = panel.getBoundingClientRect();
			const tile = first.getBoundingClientRect();
			if (tile.bottom > bounds.bottom)
				panel.scrollTop += tile.bottom - bounds.bottom;
			else if (tile.top < bounds.top) panel.scrollTop -= bounds.top - tile.top;
		}
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				setOpen(false);
				triggerRef.current?.focus();
			}
		};
		const onPointerDown = (event: PointerEvent) => {
			if (
				rootRef.current &&
				event.target instanceof Node &&
				!rootRef.current.contains(event.target)
			) {
				setOpen(false);
			}
		};
		document.addEventListener("keydown", onKeyDown);
		document.addEventListener("pointerdown", onPointerDown);
		return () => {
			document.removeEventListener("keydown", onKeyDown);
			document.removeEventListener("pointerdown", onPointerDown);
		};
	}, [open]);

	const closePanel = () => {
		setOpen(false);
		triggerRef.current?.focus({ preventScroll: true });
	};

	const runMaster = (master: HueMasterDemoCase, closeAfter = true) => {
		setError(null);
		setNotice(null);
		storeActiveMasterDemoCase(master);
		setActiveMaster(master);
		setActiveId(master.id);
		onApplyCase(
			masterCaseToPageCase(master, page) as unknown as HueDemoCase<TState>,
		);
		if (closeAfter) closePanel();
	};

	const runCase = (demoCase: HueDemoCase<TState>, closeAfter = true) => {
		setError(null);
		setNotice(null);
		clearActiveMasterDemoCase();
		setActiveMaster(null);
		setActiveId(demoCase.id);
		onApplyCase(demoCase);
		if (closeAfter) closePanel();
	};

	const handleImport = async (event: ChangeEvent<HTMLInputElement>) => {
		const file = event.target.files?.[0];
		event.target.value = "";
		if (!file) return;
		setError(null);
		setNotice(null);
		try {
			const text = await file.text();
			let peek: unknown = null;
			try {
				peek = JSON.parse(text);
			} catch {
				// Let parseDemoCaseJson produce the standard syntax error message.
			}
			if (
				typeof peek === "object" &&
				peek !== null &&
				!Array.isArray(peek) &&
				(peek as { page?: unknown }).page === "all"
			) {
				const masterResult = parseMasterDemoCaseJson(text);
				if (!masterResult.ok) {
					setError(masterResult.error);
					return;
				}
				runMaster(masterResult.master, false);
				setNotice(copy.importedMasterNotice);
				return;
			}

			const result = parseDemoCaseJson(text, page, validateState);
			if (!result.ok) {
				setError(result.error);
				return;
			}
			clearActiveMasterDemoCase();
			setActiveMaster(null);
			const existingIds = new Set(builtInCases.map((item) => item.id));
			const incoming = result.cases.filter((item) => !existingIds.has(item.id));
			setCustomCases((prev) => {
				const prevMap = new Map(prev.map((item) => [item.id, item]));
				for (const entry of incoming) prevMap.set(entry.id, entry);
				return [...prevMap.values()];
			});
			if (result.cases[0]) {
				setActiveId(result.cases[0].id);
				onApplyCase(result.cases[0]);
			}
			setNotice(copy.importedNotice(result.cases.length));
		} catch {
			setError(copy.readFailed);
		}
	};

	const handleExportCurrent = () => {
		const payload: HueDemoCase<TState> = {
			id: `${page}-custom-${Date.now()}`,
			page,
			title: {
				vi: `Kịch bản tùy chỉnh (${page})`,
				en: `Custom scenario (${page})`,
			},
			question: {
				vi: "Câu hỏi nghiên cứu từ trạng thái đang mở.",
				en: "Research question captured from the active state.",
			},
			expectedTakeaway: {
				vi: "Ghi chú kết luận cho kịch bản này.",
				en: "Expected takeaway for this scenario.",
			},
			state: getCurrentState(),
		};
		downloadDemoCaseJson(`ecom-${page}-case.json`, payload);
	};

	const handleReset = () => {
		clearActiveMasterDemoCase();
		setActiveMaster(null);
		setActiveId(null);
		setError(null);
		setNotice(null);
		onReset();
		closePanel();
	};

	return (
		<div
			ref={rootRef}
			className="hue-demo-bar"
			data-demo-page={page}
			data-align={align}
		>
			<button
				ref={triggerRef}
				type="button"
				className="hue-demo-bar-trigger"
				title={activeTitle}
				aria-expanded={open}
				aria-haspopup="dialog"
				onClick={() => setOpen((prev) => !prev)}
			>
				{activeTitle ? (
					<span className="hue-demo-bar-dot" aria-hidden="true" />
				) : null}
				<span>{copy.trigger}</span>
				{activeTitle && <span className="sr-only">: {activeTitle}</span>}
			</button>

			{open ? (
				<div
					className="hue-demo-bar-panel"
					role="dialog"
					aria-label={copy.panelTitle}
				>
					<div className="hue-demo-bar-head">
						<span className="hue-demo-bar-title">{copy.panelTitle}</span>
						<button
							type="button"
							className="hue-demo-bar-close"
							aria-label={copy.close}
							onClick={closePanel}
						>
							×
						</button>
					</div>

					<div className="hue-demo-bar-body">
						{displayedMaster ? (
							<button
								type="button"
								className="hue-demo-tile hue-demo-tile-master"
								data-case-id={displayedMaster.id}
								data-master="true"
								data-active={isMasterActive ? "true" : undefined}
								aria-pressed={isMasterActive}
								onClick={() => runMaster(displayedMaster)}
							>
								<span className="hue-demo-tile-label">{copy.masterLabel}</span>
								<span className="hue-demo-tile-tag">{copy.masterTag}</span>
							</button>
						) : null}

						{displayedMaster && allCases.length > 0 ? (
							<div className="hue-demo-divider" aria-hidden="true" />
						) : null}

						{allCases.length > 0 ? (
							<div className="hue-demo-tile-list">
								{allCases.map((item) => {
									const isActive = !isMasterActive && item.id === activeId;
									return (
										<button
											key={item.id}
											type="button"
											className="hue-demo-tile"
											data-case-id={item.id}
											data-active={isActive ? "true" : undefined}
											aria-pressed={isActive}
											onClick={() => runCase(item)}
										>
											<span className="hue-demo-tile-label">
												{item.title[locale]}
											</span>
											{isActive ? (
												<span className="hue-demo-bar-dot" aria-hidden="true" />
											) : null}
										</button>
									);
								})}
							</div>
						) : (
							<p className="hue-demo-bar-empty">{copy.emptyNote}</p>
						)}

						{notice ? (
							<p className="hue-hint" role="status">
								{notice}
							</p>
						) : null}
						{error ? (
							<p className="hue-demo-bar-error" role="alert">
								{error}
							</p>
						) : null}

						<div className="hue-demo-bar-tools">
							<input
								ref={fileInputRef}
								type="file"
								accept="application/json,.json"
								className="hue-demo-bar-file-input"
								aria-label={copy.importJson}
								onChange={handleImport}
							/>
							<button
								type="button"
								className="hue-demo-bar-btn"
								onClick={() => fileInputRef.current?.click()}
							>
								{copy.importJson}
							</button>
							<button
								type="button"
								className="hue-demo-bar-btn"
								onClick={handleExportCurrent}
							>
								{copy.exportCurrent}
							</button>
							<button
								type="button"
								className="hue-demo-bar-btn"
								onClick={handleReset}
							>
								{copy.reset}
							</button>
						</div>
					</div>
				</div>
			) : null}
		</div>
	);
}
