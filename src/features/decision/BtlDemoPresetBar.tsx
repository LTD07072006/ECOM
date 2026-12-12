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
						{isVi ? "Kịch bản trình diễn nhanh" : "Quick demo scenario"}
					</h2>
					<p className="muted">
						{isVi
							? "Nạp sẵn ngành Bán lẻ, Hà Nội · TP.HCM · Đà Nẵng và giả thuyết mẫu; dữ liệu khảo sát đã xác minh vẫn để trống."
							: "Prefills the Retail sector, Ha Noi · HCMC · Da Nang and sample assumptions; verified survey evidence stays empty."}
					</p>
				</div>
				<div className="action-row">
					<button
						type="button"
						className="btn btn-primary btn-sm"
						onClick={onLoadPreset}
					>
						{isVi ? "Nạp kịch bản mẫu" : "Load demo scenario"}
					</button>
					{onOpenPdfReport && (
						<button
							type="button"
							className="btn btn-secondary btn-sm"
							onClick={onOpenPdfReport}
						>
							{isVi ? "Xuất báo cáo PDF" : "Export PDF report"}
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
									? "Ẩn hướng dẫn"
									: "Hide demo guide"
								: isVi
									? "Mở hướng dẫn"
									: "Show demo guide"}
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
											{isVi ? "Chấm điểm chính thức" : "Official scoring"}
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
											{isVi ? "Mở Trợ lý AI" : "Open AI assistant"}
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
