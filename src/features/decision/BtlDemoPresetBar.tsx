"use client";

import Link from "next/link";
import { useI18n } from "../../lib/i18n/provider";
import type { BtlDemoStep } from "./btl-demo-preset";

export function BtlDemoPresetBar({
	steps,
	loaded,
	guideOpen,
	selectedProvinceNames,
	canExport,
	onLoadPreset,
	onToggleGuide,
	onJumpCompare,
	onTriggerOfficialScore,
	onTriggerWhatIf,
	onOpenAiChat,
	onExportDossierMd,
	onExportDossierJson,
	onOpenPdfReport,
}: {
	steps: readonly BtlDemoStep[];
	loaded: boolean;
	guideOpen: boolean;
	selectedProvinceNames: readonly string[];
	canExport: boolean;
	onLoadPreset: () => void;
	onToggleGuide: () => void;
	onJumpCompare: () => void;
	onTriggerOfficialScore: () => void;
	onTriggerWhatIf: () => void;
	onOpenAiChat: () => void;
	onExportDossierMd: () => void;
	onExportDossierJson: () => void;
	onOpenPdfReport?: () => void;
}) {
	const { locale } = useI18n();
	const isVi = locale === "vi";
	const pick = (pair: { vi: string; en: string }) => (isVi ? pair.vi : pair.en);

	return (
		<section
			aria-labelledby="btl-demo-title"
			className="legal-readiness btl-demo-bar"
		>
			<div className="legal-readiness-header">
				<div>
					<h2 id="btl-demo-title">
						{isVi
							? "Kịch bản trình diễn BTL nhanh (Luồng T01 → T06)"
							: "1-Click Demo Walkthrough (Flow T01 → T06)"}
					</h2>
					<p className="muted">
						{isVi
							? "Nạp sẵn ngành Bán lẻ, 3 tỉnh/thành (Hà Nội · TP.HCM · Đà Nẵng) và giả thuyết mẫu — không tạo dữ liệu khảo sát giả để giữ nguyên kiểm soát M03."
							: "Prefills Retail sector, Ha Noi · HCMC · Da Nang, and sample assumptions — keeps verified survey evidence empty to preserve M03 governance."}
					</p>
				</div>
				<div className="action-row">
					<button
						type="button"
						className="btn btn-primary btn-sm"
						onClick={onLoadPreset}
					>
						{isVi
							? "Tải kịch bản Demo BTL 1-click"
							: "Load 1-Click BTL Demo Scenario"}
					</button>
					{onOpenPdfReport && (
						<button
							type="button"
							className="btn btn-secondary btn-sm"
							onClick={onOpenPdfReport}
						>
							{isVi
								? "Xuất báo cáo PDF hoàn chỉnh (1-Click)"
								: "Export Complete PDF Report (1-Click)"}
						</button>
					)}
					{loaded && (
						<button
							type="button"
							className="btn btn-secondary btn-sm"
							aria-expanded={guideOpen}
							onClick={onToggleGuide}
						>
							{guideOpen
								? isVi
									? "Thu gọn lộ trình T01→T06"
									: "Hide T01→T06 guide"
								: isVi
									? "Mở lộ trình T01→T06"
									: "Show T01→T06 guide"}
						</button>
					)}
				</div>
			</div>

			{loaded && guideOpen && (
				<div className="btl-demo-guide">
					{selectedProvinceNames.length > 0 && (
						<p className="muted">
							<strong>{isVi ? "Địa bàn đã nạp:" : "Loaded provinces:"}</strong>{" "}
							{selectedProvinceNames.join(" · ")}
						</p>
					)}
					<ol className="legal-checklist">
						{steps.map((step) => (
							<li key={step.code} className="legal-checklist-item">
								<div className="legal-item-head">
									<strong>{pick(step.title)}</strong>
									<span className="status-badge status-badge--info">
										{step.code}
									</span>
								</div>
								<p className="muted">{pick(step.description)}</p>
								<div className="action-row">
									{step.action === "map" && (
										<Link href="/" className="btn btn-quiet btn-sm">
											{isVi ? "Mở Bản đồ (/)" : "Open Map (/)"}
										</Link>
									)}
									{step.action === "compare" && (
										<button
											type="button"
											className="btn btn-quiet btn-sm"
											onClick={onJumpCompare}
										>
											{isVi ? "Tới Bảng so sánh" : "Jump to Comparison"}
										</button>
									)}
									{step.action === "official_score" && (
										<button
											type="button"
											className="btn btn-quiet btn-sm"
											onClick={onTriggerOfficialScore}
										>
											{isVi
												? "Thử Chấm điểm T04/T05"
												: "Test Official Score (T04/T05)"}
										</button>
									)}
									{step.action === "what_if" && (
										<button
											type="button"
											className="btn btn-quiet btn-sm"
											onClick={onTriggerWhatIf}
										>
											{isVi ? "Xem Xếp hạng What-if" : "Show What-If Ranking"}
										</button>
									)}
									{step.action === "ai_chat" && (
										<button
											type="button"
											className="btn btn-quiet btn-sm"
											onClick={onOpenAiChat}
										>
											{isVi ? "Mở Trợ lý AI Copilot" : "Open AI Copilot"}
										</button>
									)}
									{step.action === "export_dossier" && (
										<>
											<button
												type="button"
												className="btn btn-quiet btn-sm"
												disabled={!canExport}
												onClick={onExportDossierMd}
											>
												{isVi ? "Xuất Hồ sơ (.md)" : "Export Dossier (.md)"}
											</button>
											<button
												type="button"
												className="btn btn-quiet btn-sm"
												disabled={!canExport}
												onClick={onExportDossierJson}
											>
												{isVi ? "Xuất Hồ sơ (.json)" : "Export Dossier (.json)"}
											</button>
											{onOpenPdfReport && (
												<button
													type="button"
													className="btn btn-primary btn-sm"
													onClick={onOpenPdfReport}
												>
													{isVi
														? "Xuất Báo cáo PDF A4"
														: "Export PDF Report (A4)"}
												</button>
											)}
										</>
									)}
								</div>
							</li>
						))}
					</ol>
				</div>
			)}
		</section>
	);
}
