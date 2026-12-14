"use client";

import { useEffect, useRef, useState } from "react";
import { usePrintDetails } from "../../components/usePrintDetails";
import { useI18n } from "../../lib/i18n/provider";
import "./guide-print.css";
import styles from "./investor-guide.module.css";
import {
	estimateTimelineSummary,
	getRoadmapForTrack,
	isValidProjectTrack,
	PROJECT_TRACK_OPTIONS,
	type ProjectTrack,
	sanitizeCompletedByTrack,
} from "./licensing-roadmap";

const STORAGE_KEY = "tmdt.fdiRoadmap.v1";

type PersistedState = {
	track: ProjectTrack;
	completedByTrack: Partial<Record<ProjectTrack, string[]>>;
};

const COPY = {
	vi: {
		heading: "Lộ trình cấp phép FDI và hồ sơ cần chuẩn bị",
		print: "In danh mục hồ sơ",
		reset: "Đặt lại tiến độ",
		trackSelectorAria: "Chọn loại hình dự án đầu tư",
		projectTypeLabel: "Loại hình dự án",
		totalSteps: "Bước đã hoàn thành",
		completion: "Tiến độ chuẩn bị",
		statutoryTotal: "Tổng thời gian luật định",
		remainingDays: "Thời gian còn lại dự kiến",
		workingDaysUnit: "ngày làm việc",
		authorityLabel: "Cơ quan giải quyết:",
		docsSummary: "Hồ sơ cần chuẩn bị",
		legalLabel: "Căn cứ pháp lý:",
		disclaimer:
			"Lưu ý: thời gian trên là thời hạn thẩm định theo luật, kể từ khi nhận đủ hồ sơ hợp lệ; không gồm thời gian bổ sung hồ sơ hay giải phóng mặt bằng.",
		stepPrefix: "Bước",
	},
	en: {
		heading: "FDI Licensing Roadmap and Document Checklist",
		print: "Print checklist",
		reset: "Reset progress",
		trackSelectorAria: "Select investment project track",
		projectTypeLabel: "Project track",
		totalSteps: "Completed steps",
		completion: "Readiness progress",
		statutoryTotal: "Statutory duration",
		remainingDays: "Remaining estimated SLA",
		workingDaysUnit: "working days",
		authorityLabel: "Competent authority:",
		docsSummary: "Documents to prepare",
		legalLabel: "Legal basis:",
		disclaimer:
			"Durations are statutory review times from receipt of a complete dossier; they exclude dossier revision and site clearance.",
		stepPrefix: "Step",
	},
} as const;

export function InvestorLicensingRoadmap() {
	const { locale } = useI18n();
	const text = COPY[locale];
	const [track, setTrack] = useState<ProjectTrack>("manufacturing_in_ip");
	const [completedByTrack, setCompletedByTrack] = useState<
		Partial<Record<ProjectTrack, string[]>>
	>({});
	const [hydrated, setHydrated] = useState(false);
	const roadmapRef = useRef<HTMLElement>(null);
	const printChecklist = usePrintDetails(
		roadmapRef,
		"details[data-guide-docs]",
	);

	useEffect(() => {
		try {
			const raw = window.localStorage.getItem(STORAGE_KEY);
			if (raw) {
				const parsed = JSON.parse(raw) as Partial<PersistedState>;
				if (isValidProjectTrack(parsed.track)) {
					setTrack(parsed.track);
				}
				const sanitized = sanitizeCompletedByTrack(parsed.completedByTrack);
				if (Object.keys(sanitized).length > 0) {
					setCompletedByTrack(sanitized);
				}
			}
		} catch {
			// Ignore corrupted localStorage payloads.
		} finally {
			setHydrated(true);
		}
	}, []);

	useEffect(() => {
		if (!hydrated) return;
		try {
			const payload: PersistedState = { track, completedByTrack };
			window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
		} catch {
			// Ignore quota / private-browsing storage errors.
		}
	}, [track, completedByTrack, hydrated]);

	const activeTrackOption =
		PROJECT_TRACK_OPTIONS.find((item) => item.id === track) ??
		PROJECT_TRACK_OPTIONS[0];
	const steps = getRoadmapForTrack(track);
	const completedIds = completedByTrack[track] ?? [];
	const summary = estimateTimelineSummary(track, completedIds);

	function toggleStep(stepId: string) {
		setCompletedByTrack((prev) => {
			const current = prev[track] ?? [];
			const exists = current.includes(stepId);
			const next = exists
				? current.filter((id) => id !== stepId)
				: [...current, stepId];
			return { ...prev, [track]: next };
		});
	}

	function resetCurrentTrack() {
		setCompletedByTrack((prev) => ({ ...prev, [track]: [] }));
	}

	function formatDaysRange(min: number, max: number): string {
		if (min === 0 && max === 0) return `0 ${text.workingDaysUnit}`;
		if (min === max) return `${min} ${text.workingDaysUnit}`;
		return `${min}–${max} ${text.workingDaysUnit}`;
	}

	return (
		<section
			ref={roadmapRef}
			className={styles.roadmap}
			aria-labelledby="fdi-roadmap-heading"
			data-testid="fdi-licensing-roadmap"
			aria-busy={!hydrated}
		>
			<div className={styles.headerRow}>
				<div className={styles.titleGroup}>
					<h2 id="fdi-roadmap-heading">{text.heading}</h2>
				</div>
				<div className={styles.actions}>
					<button
						type="button"
						className={styles.actionBtn}
						onClick={resetCurrentTrack}
						disabled={!hydrated || completedIds.length === 0}
					>
						{text.reset}
					</button>
					<button
						type="button"
						className={styles.actionBtn}
						onClick={printChecklist}
						disabled={!hydrated}
					>
						{text.print}
					</button>
				</div>
			</div>

			<div
				className={styles.trackGrid}
				role="group"
				aria-label={text.trackSelectorAria}
			>
				{PROJECT_TRACK_OPTIONS.map((option) => {
					const active = option.id === track;
					return (
						<button
							key={option.id}
							type="button"
							aria-pressed={active}
							disabled={!hydrated}
							className={
								active
									? `${styles.trackBtn} ${styles.trackBtnActive}`
									: styles.trackBtn
							}
							onClick={() => setTrack(option.id)}
						>
							<span className={styles.trackTitle}>{option.label[locale]}</span>
						</button>
					);
				})}
			</div>

			<p className={styles.printTrackBanner} data-testid="guide-print-track">
				<strong>{text.projectTypeLabel}:</strong>{" "}
				{activeTrackOption.label[locale]}
			</p>
			<p className={styles.trackNote}>{activeTrackOption.summary[locale]}</p>

			<div className={styles.kpiStrip}>
				<div className={styles.kpiCard}>
					<span className={styles.kpiLabel}>{text.totalSteps}</span>
					<span className={styles.kpiValue}>
						{summary.completedSteps}/{summary.totalSteps}
					</span>
				</div>
				<div className={styles.kpiCard}>
					<span className={styles.kpiLabel}>{text.completion}</span>
					<span className={styles.kpiValue}>{summary.progressPercent}%</span>
				</div>
				<div className={styles.kpiCard}>
					<span className={styles.kpiLabel}>{text.statutoryTotal}</span>
					<span className={styles.kpiValue}>
						{formatDaysRange(summary.totalMinDays, summary.totalMaxDays)}
					</span>
				</div>
				{summary.completedSteps > 0 && (
					<div className={styles.kpiCard}>
						<span className={styles.kpiLabel}>{text.remainingDays}</span>
						<span className={styles.kpiValue}>
							{formatDaysRange(
								summary.remainingMinDays,
								summary.remainingMaxDays,
							)}
						</span>
					</div>
				)}
			</div>

			<div
				className={styles.progressTrack}
				role="progressbar"
				aria-valuemin={0}
				aria-valuemax={100}
				aria-valuenow={summary.progressPercent}
			>
				<div
					className={styles.progressFill}
					style={{ width: `${summary.progressPercent}%` }}
				/>
			</div>

			<ol className={styles.stepList}>
				{steps.map((step, index) => {
					const checked = completedIds.includes(step.id);
					return (
						<li
							key={step.id}
							className={
								checked
									? `${styles.stepCard} ${styles.stepCardDone}`
									: styles.stepCard
							}
						>
							<div className={styles.stepTop}>
								<label className={styles.checkLabel}>
									<input
										type="checkbox"
										checked={checked}
										disabled={!hydrated}
										onChange={() => toggleStep(step.id)}
									/>
									<span>
										{text.stepPrefix} {index + 1}: {step.title[locale]}
									</span>
								</label>
								<span className={styles.slaBadge}>
									{formatDaysRange(
										step.statutoryWorkingDays.min,
										step.statutoryWorkingDays.max,
									)}
								</span>
							</div>
							<p className={styles.metaRow}>
								<strong>{text.authorityLabel}</strong> {step.authority[locale]}
							</p>
							<p className={styles.metaRow}>{step.notes[locale]}</p>
							<details className={styles.docsDetails} data-guide-docs="">
								<summary>{text.docsSummary}</summary>
								<ul>
									{step.documents[locale].map((doc) => (
										<li key={doc}>{doc}</li>
									))}
								</ul>
							</details>
							<p className={styles.legalMeta}>
								{text.legalLabel} {step.legalBasis}
							</p>
						</li>
					);
				})}
			</ol>

			<p className={styles.disclaimer}>{text.disclaimer}</p>
		</section>
	);
}
