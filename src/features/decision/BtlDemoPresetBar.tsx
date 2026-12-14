"use client";

import Link from "next/link";
import { useI18n } from "../../lib/i18n/provider";
import type { BtlDemoStep } from "./btl-demo-preset";

export function BtlDemoPresetBar({
	steps,
	loaded,
	hydrated = true,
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
	hydrated?: boolean;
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
						{isVi ? "Kịch bản mẫu" : "Sample scenario"}
					</h2>
				</div>
				<div className="action-row">
					<button
						type="button"
						className="btn btn-primary btn-sm"
						disabled={!hydrated}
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
									? "Ẩn lối tắt"
									: "Hide shortcuts"
								: isVi
									? "Mở lối tắt"
									: "Show shortcuts"}
						</button>
					)}
				</div>
			</div>

			{loaded && guideOpen && (
				<div className="btl-demo-guide">
					{selectedProvinceNames.length > 0 && (
						<p className="muted">{selectedProvinceNames.join(" · ")}</p>
					)}
					<ol className="legal-checklist">
						{steps.map((step) => (
							<li key={step.code} className="legal-checklist-item">
								<div className="legal-item-head">
									<strong>{pick(step.title)}</strong>
								</div>
								<p className="muted">{pick(step.description)}</p>
								<div className="action-row">
									{step.action === "map" && (
										<Link href="/" className="btn btn-quiet btn-sm">
											{isVi ? "Mở bản đồ" : "Open map"}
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
											{isVi ? "Xem xếp hạng What-if" : "Show What-If ranking"}
										</button>
									)}
									{step.action === "ai_chat" && (
										<button
											type="button"
											className="btn btn-quiet btn-sm"
											onClick={onOpenAiChat}
										>
											{isVi ? "Mở trợ lý" : "Open assistant"}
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
												{isVi ? "Xuất hồ sơ (.md)" : "Export dossier (.md)"}
											</button>
											<button
												type="button"
												className="btn btn-quiet btn-sm"
												disabled={!canExport}
												onClick={onExportDossierJson}
											>
												{isVi ? "Xuất hồ sơ (.json)" : "Export dossier (.json)"}
											</button>
											{onOpenPdfReport && (
												<button
													type="button"
													className="btn btn-primary btn-sm"
													onClick={onOpenPdfReport}
												>
													{isVi ? "Xuất PDF (A4)" : "Export PDF (A4)"}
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
