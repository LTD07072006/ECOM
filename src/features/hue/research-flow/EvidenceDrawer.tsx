"use client";

import { useEffect, useId, useRef, useState } from "react";
import type {
	EvidenceCoverage,
	EvidenceGroupKey,
	EvidenceKind,
	EvidenceRow,
	EvidenceSiteSummary,
	EvidenceStatus,
} from "./evidence";
import type { Locale } from "./types";
import "./research-flow.css";

export type EvidenceDrawerProps = {
	siteEvidence: EvidenceSiteSummary | null;
	locale: Locale;
	triggerLabel?: string;
	defaultOpen?: boolean;
	open?: boolean;
	focusCode?: string | null;
	focusGroup?: EvidenceGroupKey | null;
	onOpenChange?: (open: boolean) => void;
};

const COPY: Record<
	Locale,
	{
		defaultTrigger: string;
		heading: string;
		close: string;
		missingValue: string;
		unknownDate: string;
		retrievedPrefix: string;
		spatialScopePrefix: string;
		periodPrefix: string;
		coveragePrefix: string;
		formulaPrefix: string;
		inputsPrefix: string;
		limitationLabel: string;
		nextActionLabel: string;
		nextStepPrefix: string;
		samplePrefix: string;
		emptyState: string;
		missingBadge: (count: number) => string;
		allCoveredBadge: string;
		status: Record<EvidenceStatus, string>;
		kind: Record<EvidenceKind, string>;
	}
> = {
	vi: {
		defaultTrigger: "Xem căn cứ",
		heading: "Bảng căn cứ bốn phía",
		close: "Đóng",
		missingValue: "Chưa có dữ liệu",
		unknownDate: "Chưa có ngày cập nhật",
		retrievedPrefix: "Truy xuất",
		spatialScopePrefix: "Phạm vi",
		periodPrefix: "Kỳ",
		coveragePrefix: "Bao phủ",
		formulaPrefix: "Công thức",
		inputsPrefix: "Đầu vào",
		limitationLabel: "Hạn chế chính",
		nextActionLabel: "Bước tiếp theo",
		nextStepPrefix: "Cần thu tiếp",
		samplePrefix: "Cỡ mẫu",
		emptyState: "Chưa chọn mốc địa điểm để hiển thị căn cứ.",
		missingBadge: (count) => `Thiếu ${count}`,
		allCoveredBadge: "Đủ mục",
		status: {
			ok: "Đã có nguồn",
			zero_recorded: "0 ghi nhận",
			thin_sample: "Mẫu mỏng",
			not_collected: "Chưa khảo sát",
			missing_layer: "Thiếu lớp",
			scenario: "Kịch bản",
		},
		kind: {
			published: "Công bố",
			observed: "Quan sát",
			assumed: "Giả định",
			computed: "Suy tính",
		},
	},
	en: {
		defaultTrigger: "View evidence",
		heading: "Four-pillar evidence table",
		close: "Close",
		missingValue: "No data",
		unknownDate: "No update date",
		retrievedPrefix: "Retrieved",
		spatialScopePrefix: "Scope",
		periodPrefix: "Period",
		coveragePrefix: "Coverage",
		formulaPrefix: "Formula",
		inputsPrefix: "Inputs",
		limitationLabel: "Main limitation",
		nextActionLabel: "Next step",
		nextStepPrefix: "To collect next",
		samplePrefix: "Sample size",
		emptyState: "No site pin selected to inspect evidence.",
		missingBadge: (count) => `${count} missing`,
		allCoveredBadge: "Complete",
		status: {
			ok: "Sourced",
			zero_recorded: "0 recorded",
			thin_sample: "Thin sample",
			not_collected: "Not surveyed",
			missing_layer: "Layer missing",
			scenario: "Scenario",
		},
		kind: {
			published: "Published",
			observed: "Observed",
			assumed: "Assumed",
			computed: "Computed",
		},
	},
};

function formatRowValue(
	row: EvidenceRow,
	locale: Locale,
	missingValue: string,
): string {
	if (row.value === null) return missingValue;
	const formatted =
		typeof row.value === "number"
			? new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US").format(
					row.value,
				)
			: row.value;
	return row.unit ? `${formatted} ${row.unit}` : formatted;
}

function formatCoverage(coverage: EvidenceCoverage): string {
	const unit = coverage.unit ? ` ${coverage.unit}` : "";
	if (coverage.denominator === null) return `${coverage.numerator}${unit}`;
	if (coverage.denominator === 0) return `${coverage.numerator}/0${unit}`;
	return `${coverage.numerator}/${coverage.denominator}${unit}`;
}

function isSafeHttpUrl(url: string | null | undefined): url is string {
	if (typeof url !== "string") return false;
	return /^https?:\/\//i.test(url.trim());
}

export function EvidenceDrawer({
	siteEvidence,
	locale,
	triggerLabel,
	defaultOpen = false,
	open: controlledOpen,
	focusCode = null,
	focusGroup = null,
	onOpenChange,
}: EvidenceDrawerProps) {
	const isControlled = controlledOpen !== undefined;
	const [internalOpen, setInternalOpen] = useState(defaultOpen);
	const open = isControlled ? controlledOpen : internalOpen;
	const triggerRef = useRef<HTMLButtonElement | null>(null);
	const closeRef = useRef<HTMLButtonElement | null>(null);
	const drawerBodyRef = useRef<HTMLDivElement | null>(null);
	const titleId = useId();
	const dialogId = useId();
	const onOpenChangeRef = useRef(onOpenChange);
	onOpenChangeRef.current = onOpenChange;
	const t = COPY[locale];

	const totalMissing = siteEvidence
		? siteEvidence.groups.reduce((sum, g) => sum + g.missingCount, 0)
		: 0;

	const setDrawerOpen = (next: boolean) => {
		if (!isControlled) setInternalOpen(next);
		onOpenChange?.(next);
		if (!next) {
			queueMicrotask(() => {
				triggerRef.current?.focus();
			});
		}
	};

	useEffect(() => {
		if (!open) return;
		closeRef.current?.focus();
		if (focusCode || focusGroup) {
			const container = drawerBodyRef.current;
			const target = focusCode
				? container?.querySelector(`[data-evidence-code="${focusCode}"]`)
				: container?.querySelector(`[data-evidence-group="${focusGroup}"]`);
			if (target && "scrollIntoView" in target) {
				target.scrollIntoView({ block: "nearest" });
			}
		}
		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				event.preventDefault();
				if (!isControlled) setInternalOpen(false);
				onOpenChangeRef.current?.(false);
				queueMicrotask(() => {
					triggerRef.current?.focus();
				});
			}
		};
		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, [open, focusCode, focusGroup, isControlled]);

	return (
		<div className="rf-evidence-trigger-wrap">
			<button
				ref={triggerRef}
				type="button"
				className="rf-evidence-trigger"
				aria-expanded={open}
				aria-controls={open ? dialogId : undefined}
				onClick={() => setDrawerOpen(!open)}
			>
				<span>{triggerLabel ?? t.defaultTrigger}</span>
				{siteEvidence ? (
					<span className="rf-evidence-trigger-badge">
						{totalMissing > 0
							? t.missingBadge(totalMissing)
							: t.allCoveredBadge}
					</span>
				) : null}
			</button>

			{open ? (
				<div className="rf-evidence-backdrop" role="presentation">
					<button
						type="button"
						className="rf-evidence-scrim"
						aria-label={t.close}
						tabIndex={-1}
						onClick={() => setDrawerOpen(false)}
					/>
					<div
						id={dialogId}
						className="rf-evidence-drawer"
						role="dialog"
						aria-modal="true"
						aria-labelledby={titleId}
					>
						<header className="rf-evidence-head">
							<div>
								<h2 id={titleId} className="rf-evidence-title">
									{t.heading}
								</h2>
								{siteEvidence ? (
									<p className="rf-evidence-subtitle">
										{siteEvidence.slotLabel
											? `${siteEvidence.slotLabel} · ${siteEvidence.name}`
											: siteEvidence.name}
									</p>
								) : null}
							</div>
							<button
								ref={closeRef}
								type="button"
								className="rf-evidence-close"
								onClick={() => setDrawerOpen(false)}
							>
								{t.close}
							</button>
						</header>

						<div ref={drawerBodyRef} className="rf-evidence-body">
							{!siteEvidence ? (
								<p className="rf-evidence-empty">{t.emptyState}</p>
							) : (
								<>
									<section
										className="rf-evidence-summary-strip"
										data-blocked={!siteEvidence.canDeclareLeader}
									>
										<p className="rf-evidence-headline">
											{siteEvidence.headline}
										</p>
										<p className="rf-evidence-meta-line">
											<strong>{t.limitationLabel}:</strong>{" "}
											{siteEvidence.topLimitation}
										</p>
										<p className="rf-evidence-meta-line">
											<strong>{t.nextActionLabel}:</strong>{" "}
											{siteEvidence.nextAction}
										</p>
									</section>

									{siteEvidence.groups.map((group) => (
										<section
											key={group.key}
											className="rf-evidence-group"
											data-evidence-group={group.key}
											data-group-focused={
												focusGroup === group.key && !focusCode
													? "true"
													: undefined
											}
										>
											<header className="rf-evidence-group-head">
												<h3 className="rf-evidence-group-title">
													{group.title}
												</h3>
												<span className="rf-evidence-group-meta">
													{group.missingCount > 0
														? t.missingBadge(group.missingCount)
														: t.allCoveredBadge}
												</span>
											</header>

											<div className="rf-evidence-list">
												{group.rows.map((row) => (
													<div
														key={`${row.code}:${row.siteId}`}
														className="rf-evidence-row"
														data-evidence-code={row.code}
														data-evidence-status={row.status}
														data-evidence-focused={
															focusCode === row.code ? "true" : undefined
														}
													>
														<div className="rf-evidence-row-top">
															<span className="rf-evidence-row-label">
																{row.label}
															</span>
															<span className="rf-evidence-row-value">
																{formatRowValue(row, locale, t.missingValue)}
															</span>
														</div>
														<div className="rf-evidence-row-tags">
															<span
																className="rf-evidence-badge"
																data-status={row.status}
															>
																{t.status[row.status]}
															</span>
															<span>{t.kind[row.evidenceKind]}</span>
															{isSafeHttpUrl(row.sourceUrl) ? (
																<a
																	href={row.sourceUrl}
																	target="_blank"
																	rel="noreferrer"
																>
																	{row.source}
																</a>
															) : (
																<span>{row.source}</span>
															)}
															<span>{row.sourceDate ?? t.unknownDate}</span>
															{row.retrievedAt ? (
																<span>
																	{t.retrievedPrefix}: {row.retrievedAt}
																</span>
															) : null}
															{row.spatialScope ? (
																<span>
																	{t.spatialScopePrefix}: {row.spatialScope}
																</span>
															) : null}
															{row.period ? (
																<span>
																	{t.periodPrefix}: {row.period}
																</span>
															) : null}
															{row.coverage ? (
																<span>
																	{t.coveragePrefix}:{" "}
																	{formatCoverage(row.coverage)}
																</span>
															) : null}
															{row.sampleSize !== null ? (
																<span>
																	{t.samplePrefix}: {row.sampleSize}
																</span>
															) : null}
														</div>
														{row.formula ? (
															<p className="rf-evidence-caveat">
																<strong>{t.formulaPrefix}:</strong>{" "}
																{row.formula}
																{row.inputs && row.inputs.length > 0 ? (
																	<>
																		{" · "}
																		<strong>{t.inputsPrefix}:</strong>{" "}
																		{row.inputs
																			.map(
																				(item) => `${item.label}=${item.value}`,
																			)
																			.join(", ")}
																	</>
																) : null}
															</p>
														) : null}
														{row.caveat ? (
															<p className="rf-evidence-caveat">{row.caveat}</p>
														) : null}
													</div>
												))}
											</div>

											{group.nextStep ? (
												<p className="rf-evidence-next">
													<strong>{t.nextStepPrefix}:</strong> {group.nextStep}
												</p>
											) : null}
										</section>
									))}
								</>
							)}
						</div>
					</div>
				</div>
			) : null}
		</div>
	);
}
