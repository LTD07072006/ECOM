"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "../../lib/i18n/provider";
import type { CustomerResearchRecord } from "../customer-research/types";
import type { Profile } from "../geography/types";
import {
	buildOpportunityMatrixPoints,
	QUADRANT_META,
} from "./MarketOpportunityMatrix";
import {
	type ProvinceWhitespaceRow,
	WHITESPACE_TIER_META,
} from "./market-whitespace";
import type { PublishedSurveyStudy } from "./survey-evidence-repository";

export function buildStpStrategyFallback(
	rows: readonly ProvinceWhitespaceRow[],
	sector: string,
	targetSegment: string,
	locale: "vi" | "en",
): {
	segmentation: string;
	targeting: string;
	positioning: string;
	actionChecklist: string[];
} {
	const isVi = locale === "vi";
	const sectorLabel = sector || "retail";
	const segmentLabel =
		targetSegment ||
		(isVi ? "Khách hàng tiêu dùng đa kênh (B2C)" : "Omnichannel B2C buyers");

	if (rows.length === 0) {
		return isVi
			? {
					segmentation: `Phân khúc ngành ${sectorLabel}: ${segmentLabel}, nhóm theo mật độ đô thị và bán lẻ bình quân đầu người.`,
					targeting:
						"Chọn 2–3 tỉnh cân bằng giữa sức mua (GRDP/người, bán lẻ) và mức độ cạnh tranh.",
					positioning:
						"Tập trung giao nhanh (SLA ≤ 24–36h) và đáp ứng các điểm đau ghi nhận trong khảo sát MIS.",
					actionChecklist: [
						"Đồng bộ khảo sát nhu cầu khách hàng trong mục Nghiên cứu khách hàng để theo dõi mức sẵn sàng chi trả (WTP).",
						"Kiểm tra độ phủ kho/bưu cục trong bán kính giao hàng 24h tại phường/xã mục tiêu.",
						"Thử nghiệm tại 1 tỉnh có cầu cao, cạnh tranh thấp trước khi mở rộng.",
					],
				}
			: {
					segmentation: `Target segment for ${sectorLabel}: ${segmentLabel}, grouped by urban density and retail sales per capita.`,
					targeting:
						"Select 2–3 provinces balancing consumer demand with lower competition.",
					positioning:
						"Focus on 24h–36h delivery SLA and addressing unmet needs logged in the MIS survey set.",
					actionChecklist: [
						"Sync provincial and ward customer surveys from Customer Research.",
						"Verify warehouse and courier hub coverage within the 24h–36h SLA radius.",
						"Run a pilot in the top-ranked province before scaling inventory.",
					],
				};
	}

	const sorted = [...rows].sort(
		(a, b) => b.whitespaceScore - a.whitespaceScore,
	);
	const lead = sorted[0];
	const runnerUp = sorted[1];
	const fastestSla = [...rows].sort(
		(a, b) => a.deliverySlaHours - b.deliverySlaHours,
	)[0];
	const provinceList = rows.map((r) => r.name).join(", ");
	const avgOnline = Math.round(
		rows.reduce((sum, r) => sum + r.onlinePenetrationPct, 0) / rows.length,
	);

	if (isVi) {
		return {
			segmentation: `Nhóm tỉnh (${provinceList}) có tỷ lệ mua sắm trực tuyến ước tính ~${avgOnline}% cho ngành ${sectorLabel}, tập trung vào ${segmentLabel}.`,
			targeting: runnerUp
				? `Ưu tiên ${lead.name} (điểm cơ hội ${lead.whitespaceScore}/100, cầu ${lead.demandScore}/100, cạnh tranh ${lead.competitionDensity}/100) cùng ${runnerUp.name} (SLA ~${runnerUp.deliverySlaHours}h).`
				: `Ưu tiên ${lead.name} (điểm cơ hội ${lead.whitespaceScore}/100, cầu ${lead.demandScore}/100, TMĐT ~${lead.onlinePenetrationPct}%).`,
			positioning: `Tận dụng tốc độ giao hàng (hub ${fastestSla.name}, SLA ~${fastestSla.deliverySlaHours}h) và xử lý các nhu cầu chưa đáp ứng từ khảo sát MIS.`,
			actionChecklist: [
				`Bố trí điểm trung chuyển hoặc kho vệ tinh cho ${lead.name} (hiện có ${lead.fulfillmentDensity} điểm/100k dân).`,
				`Phân bổ kênh theo tỷ lệ TMĐT ~${avgOnline}% kết hợp điểm bán địa phương.`,
				"Đánh giá lại WTP và phản hồi khách hàng sau 30 ngày thử nghiệm trong mục Nghiên cứu khách hàng.",
			],
		};
	}

	return {
		segmentation: `Target provinces (${provinceList}) show ~${avgOnline}% estimated online retail penetration for ${sectorLabel}, focused on ${segmentLabel}.`,
		targeting: runnerUp
			? `Prioritize ${lead.name} (opportunity ${lead.whitespaceScore}/100, demand ${lead.demandScore}/100, rivalry ${lead.competitionDensity}/100), paired with ${runnerUp.name} (${runnerUp.deliverySlaHours}h SLA).`
			: `Prioritize ${lead.name} (opportunity ${lead.whitespaceScore}/100, demand ${lead.demandScore}/100, ~${lead.onlinePenetrationPct}% online).`,
		positioning: `Build around delivery speed (${fastestSla.name} hub at ~${fastestSla.deliverySlaHours}h SLA) and unmet needs recorded in MIS surveys.`,
		actionChecklist: [
			`Add micro-fulfillment coverage for ${lead.name} (${lead.fulfillmentDensity} hubs/100k baseline).`,
			`Align channel mix to ~${avgOnline}% online adoption alongside local partners.`,
			"Review WTP and customer pain points 30 days post-pilot via Customer Research.",
		],
	};
}

export function ExecutivePdfReport({
	onClose,
	sector,
	targetSegment,
	provinces,
	chosenProvinces,
	whitespaceRows,
	surveyStudies,
	customerRecords,
}: {
	onClose: () => void;
	sector: string;
	targetSegment: string;
	provinces: readonly Profile[];
	chosenProvinces: readonly Profile[];
	whitespaceRows: readonly ProvinceWhitespaceRow[];
	surveyStudies: readonly PublishedSurveyStudy[];
	customerRecords: readonly CustomerResearchRecord[];
}) {
	const { locale, formatNumber } = useI18n();
	const isVi = locale === "vi";
	const [aiMemo, setAiMemo] = useState<string>("");
	const [aiBusy, setAiBusy] = useState(false);
	const [aiError, setAiError] = useState<string | null>(null);

	const dialogRef = useRef<HTMLDialogElement>(null);
	const requestRef = useRef<AbortController | null>(null);
	useLayoutEffect(() => {
		const dialog = dialogRef.current;
		if (!dialog) return;
		const opener = document.activeElement;
		dialog.showModal();
		return () => {
			requestRef.current?.abort();
			dialog.close();
			document.body.classList.remove("ecom-printing-pdf");
			if (opener instanceof HTMLElement && opener.isConnected)
				opener.focus({ preventScroll: true });
		};
	}, []);

	const focusProvinces = useMemo(() => {
		if (chosenProvinces.length > 0) return chosenProvinces;
		const topIds = new Set(whitespaceRows.slice(0, 3).map((r) => r.id));
		return provinces.filter((p) => topIds.has(p.id)).slice(0, 3);
	}, [chosenProvinces, whitespaceRows, provinces]);

	const focusIds = useMemo(
		() => new Set(focusProvinces.map((p) => p.id)),
		[focusProvinces],
	);
	const focusCodes = useMemo(
		() => new Set(focusProvinces.map((p) => p.code)),
		[focusProvinces],
	);

	const focusWhitespace = useMemo(
		() => whitespaceRows.filter((row) => focusIds.has(row.id)),
		[whitespaceRows, focusIds],
	);

	const matrix = useMemo(
		() => buildOpportunityMatrixPoints(provinces, "retail"),
		[provinces],
	);

	const matchingMisRecords = useMemo(() => {
		const matched = customerRecords.filter((rec) =>
			focusCodes.has(rec.provinceCode),
		);
		return (matched.length > 0 ? matched : customerRecords).slice(0, 8);
	}, [customerRecords, focusCodes]);

	const stpFallback = useMemo(
		() =>
			buildStpStrategyFallback(focusWhitespace, sector, targetSegment, locale),
		[focusWhitespace, sector, targetSegment, locale],
	);

	const triggerPrintPdf = () => {
		document.body.classList.add("ecom-printing-pdf");
		const mql =
			typeof window.matchMedia === "function"
				? window.matchMedia("print")
				: null;
		const cleanup = () => {
			document.body.classList.remove("ecom-printing-pdf");
			window.removeEventListener("afterprint", cleanup);
			mql?.removeEventListener("change", onPrintMediaChange);
		};
		const onPrintMediaChange = (event: MediaQueryListEvent) => {
			if (!event.matches) cleanup();
		};
		window.addEventListener("afterprint", cleanup);
		mql?.addEventListener("change", onPrintMediaChange);
		window.print();
	};

	const generateAiStpMemo = async () => {
		if (requestRef.current) return;
		const controller = new AbortController();
		requestRef.current = controller;
		setAiBusy(true);
		setAiMemo("");
		setAiError(null);
		const targetNames =
			focusWhitespace
				.map(
					(r) =>
						`${r.name} (${isVi ? "điểm cơ hội" : "opportunity score"} ${r.whitespaceScore}/100, SLA ${r.deliverySlaHours}h)`,
				)
				.join("; ") || focusProvinces.map((p) => p.displayName).join(", ");
		const prompt = isVi
			? `Viết tóm tắt chiến lược Segmentation – Targeting – Positioning (STP) cho ngành ${sector || "retail"}, phân khúc ${targetSegment || "B2C"} tại các tỉnh: ${targetNames}. Trích dẫn số liệu đã công bố và nêu khuyến nghị vận hành TMĐT ngắn gọn.`
			: `Write a concise Segmentation–Targeting–Positioning (STP) executive memo for ${sector || "retail"} (${targetSegment || "B2C"}) across: ${targetNames}. Cite published metrics and e-commerce fulfillment recommendations.`;
		try {
			const response = await fetch("/api/ai/chat", {
				method: "POST",
				signal: AbortSignal.any([
					controller.signal,
					AbortSignal.timeout(60000),
				]),
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					messages: [{ role: "user", content: prompt }],
					locale,
				}),
			});
			const payload = (await response.json().catch(() => null)) as {
				data?: { answer?: string; model?: string; requiresLogin?: boolean };
				error?: string;
			} | null;
			if (controller.signal.aborted) return;
			if (payload?.data?.requiresLogin) {
				setAiError(
					isVi
						? "Đăng nhập để tạo tóm tắt AI. Báo cáo vẫn có khuyến nghị từ dữ liệu hiện có."
						: "Sign in to generate an AI summary. The report still includes recommendations based on available data.",
				);
				return;
			}
			if (
				!response.ok ||
				!payload?.data?.answer?.trim() ||
				!payload.data.model ||
				payload.data.model === "grounded-rules"
			) {
				setAiError(
					payload?.error ??
						(isVi
							? "Trợ lý AI đang bận — đã dùng khuyến nghị STP chuẩn từ số liệu."
							: "AI assistant unavailable — showing grounded STP summary."),
				);
				return;
			}
			setAiMemo(payload.data.answer);
		} catch {
			if (controller.signal.aborted) return;
			setAiError(
				isVi
					? "Không kết nối được /api/ai/chat — sử dụng khuyến nghị STP mặc định."
					: "Unable to reach /api/ai/chat — using data-grounded STP fallback.",
			);
		} finally {
			requestRef.current = null;
			if (!controller.signal.aborted) setAiBusy(false);
		}
	};

	// Map SVG projection helpers (Vietnam bounding box)
	const mapX = (lng: number) => 20 + ((lng - 101.8) / (110.4 - 101.8)) * 220;
	const mapY = (lat: number) => 300 - ((lat - 8.2) / (23.7 - 8.2)) * 280;

	// Opportunity Matrix SVG helpers
	const points = matrix.points;
	const minX = points.length ? Math.min(...points.map((p) => p.xValue)) : 0;
	const maxX = points.length ? Math.max(...points.map((p) => p.xValue)) : 1;
	const minY = points.length ? Math.min(...points.map((p) => p.yValue)) : 0;
	const maxY = points.length ? Math.max(...points.map((p) => p.yValue)) : 1;
	const mx = (val: number) =>
		48 + ((val - minX) / Math.max(maxX - minX, 1)) * 412;
	const my = (val: number) =>
		226 - ((val - minY) / Math.max(maxY - minY, 1)) * 200;

	const reportDate = new Date().toLocaleDateString(isVi ? "vi-VN" : "en-US");

	return (
		<dialog
			ref={dialogRef}
			className="pdf-report-backdrop"
			aria-labelledby="pdf-report-heading"
			onCancel={(event) => {
				event.preventDefault();
				onClose();
			}}
			onClick={(event) => {
				if (event.target === event.currentTarget) onClose();
			}}
			onKeyDown={(event) => {
				if (event.key !== "Tab") return;
				const controls = event.currentTarget.querySelectorAll<HTMLElement>(
					"button:enabled,a[href],input:enabled,select:enabled,textarea:enabled,[tabindex='0']",
				);
				const first = controls[0],
					last = controls[controls.length - 1];
				if (event.shiftKey && document.activeElement === first) {
					event.preventDefault();
					last?.focus();
				} else if (!event.shiftKey && document.activeElement === last) {
					event.preventDefault();
					first?.focus();
				}
			}}
		>
			<div className="pdf-report-modal">
				<div className="pdf-report-toolbar no-print">
					<div>
						<strong id="pdf-report-heading">
							{isVi
								? "Xem trước báo cáo thị trường (PDF A4)"
								: "Market report preview (PDF A4)"}
						</strong>
					</div>
					<div className="pdf-report-actions">
						<button
							type="button"
							className="btn btn-secondary btn-sm"
							disabled={aiBusy}
							onClick={() => void generateAiStpMemo()}
						>
							{aiBusy
								? isVi
									? "Đang tạo tóm tắt…"
									: "Generating summary…"
								: isVi
									? "Tạo tóm tắt STP"
									: "Generate STP summary"}
						</button>
						<button
							type="button"
							className="btn btn-primary btn-sm"
							onClick={triggerPrintPdf}
						>
							{isVi ? "Xuất / In PDF (A4)" : "Print / Save PDF (A4)"}
						</button>
						<button
							type="button"
							className="btn btn-quiet btn-sm"
							onClick={onClose}
						>
							{isVi ? "Đóng" : "Close"}
						</button>
					</div>
				</div>

				{aiError && (
					<p className="banner banner--warning no-print" role="status">
						{aiError}
					</p>
				)}

				<article id="ecom-pdf-report-sheet" className="pdf-report-sheet">
					<header className="pdf-sheet-header">
						<div>
							<span className="pdf-eyebrow">Vietnam Market Intelligence</span>
							<h1>
								{isVi
									? "Báo cáo nghiên cứu thị trường & chiến lược thâm nhập (STP)"
									: "Market Entry & E-commerce STP Report"}
							</h1>
						</div>
						<dl className="pdf-meta-grid">
							<div>
								<dt>{isVi ? "Ngày xuất" : "Date"}</dt>
								<dd>{reportDate}</dd>
							</div>
							<div>
								<dt>{isVi ? "Ngành hàng" : "Sector"}</dt>
								<dd>{sector || "retail"}</dd>
							</div>
							<div>
								<dt>{isVi ? "Phân khúc" : "Segment"}</dt>
								<dd>{targetSegment || "B2C Omnichannel"}</dd>
							</div>
							<div>
								<dt>{isVi ? "Địa bàn trọng tâm" : "Focus provinces"}</dt>
								<dd>
									{focusProvinces.map((p) => p.displayName).join(" · ") || "—"}
								</dd>
							</div>
						</dl>
					</header>

					<section className="pdf-visual-pair">
						<div className="pdf-card">
							<h2>
								{isVi
									? "1. Bản đồ cơ hội theo địa bàn"
									: "1. Market opportunities by province"}
							</h2>
							<svg
								viewBox="0 0 260 320"
								className="pdf-vector-svg"
								role="img"
								aria-label={
									isVi
										? "Bản đồ vị trí tỉnh thành"
										: "Vietnam province locator map"
								}
							>
								<rect width="260" height="320" fill="#f4f6f4" rx="8" />
								{provinces
									.filter((p) => p.latitude !== null && p.longitude !== null)
									.map((p) => {
										const isChosen = focusIds.has(p.id);
										const cx = mapX(p.longitude as number);
										const cy = mapY(p.latitude as number);
										return (
											<g key={p.id}>
												<circle
													cx={cx}
													cy={cy}
													r={isChosen ? 6.5 : 2.6}
													fill={isChosen ? "#086b60" : "#94a3b8"}
													stroke={isChosen ? "#ffffff" : "none"}
													strokeWidth={isChosen ? 1.5 : 0}
												/>
												{isChosen && (
													<text
														x={cx > 165 ? cx - 8 : cx + 8}
														y={cy + 3}
														textAnchor={cx > 165 ? "end" : "start"}
														fontSize="8.5"
														fontWeight="700"
														fill="#142d43"
													>
														{p.displayName}
													</text>
												)}
											</g>
										);
									})}
							</svg>
						</div>

						<div className="pdf-card">
							<h2>
								{isVi
									? "2. Ma trận Cơ hội Thị trường (Quy mô × Sức mua)"
									: "2. Market Opportunity Matrix (Scale × Purchasing Power)"}
							</h2>
							<svg
								viewBox="0 0 480 260"
								className="pdf-vector-svg"
								role="img"
								aria-label={
									isVi ? "Biểu đồ ma trận cơ hội" : "Opportunity matrix chart"
								}
							>
								<rect width="480" height="260" fill="#fafaf7" rx="8" />
								{points.length < 3 ? (
									<text
										x="240"
										y="132"
										textAnchor="middle"
										fontSize="10"
										fill="#57534e"
									>
										{isVi
											? "Cần tối thiểu 3 tỉnh có đủ chỉ số bán lẻ & GRDP để vẽ ma trận."
											: "At least 3 provinces with retail and GRDP figures are required."}
									</text>
								) : (
									<>
										<line
											x1={mx(matrix.medianX)}
											x2={mx(matrix.medianX)}
											y1={16}
											y2={232}
											stroke="#cbd5e1"
											strokeDasharray="4 4"
										/>
										<line
											x1={44}
											x2={464}
											y1={my(matrix.medianY)}
											y2={my(matrix.medianY)}
											stroke="#cbd5e1"
											strokeDasharray="4 4"
										/>
										<text
											x="462"
											y="26"
											textAnchor="end"
											fontSize="8"
											fill="#3E7C67"
										>
											{isVi ? "Ưu tiên thâm nhập" : "Priority entry"}
										</text>
										<text
											x="48"
											y="26"
											textAnchor="start"
											fontSize="8"
											fill="#26406B"
										>
											{isVi ? "Ngách sức mua cao" : "High-income niche"}
										</text>
										<text
											x="462"
											y="226"
											textAnchor="end"
											fontSize="8"
											fill="#9a6b10"
										>
											{isVi ? "Tiềm năng quy mô" : "Scale market"}
										</text>
										<text
											x="462"
											y="250"
											textAnchor="end"
											fontSize="8.5"
											fill="#57534e"
										>
											{isVi ? "Quy mô bán lẻ →" : "Retail scale →"}
										</text>
										<text
											x="12"
											y="24"
											textAnchor="start"
											fontSize="8.5"
											fill="#57534e"
										>
											{isVi ? "↑ GRDP/ng" : "↑ GRDP/cap"}
										</text>
										{points.map((pt) => {
											const isChosen = focusIds.has(pt.id);
											const cx = mx(pt.xValue);
											const cy = my(pt.yValue);
											const labelX = Math.min(424, Math.max(56, cx));
											const labelY = Math.max(22, cy - 10);
											return (
												<g key={pt.id}>
													<circle
														cx={cx}
														cy={cy}
														r={isChosen ? 8 : 4.2}
														fill={QUADRANT_META[pt.quadrant].color}
														fillOpacity={isChosen ? 0.92 : 0.45}
														stroke={isChosen ? "#142d43" : "none"}
														strokeWidth={isChosen ? 1.8 : 0}
													/>
													{isChosen && (
														<text
															x={labelX}
															y={labelY}
															textAnchor="middle"
															fontSize="8.5"
															fontWeight="700"
															fill="#142d43"
														>
															{pt.name}
														</text>
													)}
												</g>
											);
										})}
									</>
								)}
							</svg>
						</div>
					</section>

					<section className="pdf-card">
						<h2>
							{isVi
								? "3. Cơ hội mở rộng & giao nhận TMĐT"
								: "3. Market Expansion & E-commerce Logistics"}
						</h2>
						<table className="pdf-table">
							<thead>
								<tr>
									<th>{isVi ? "Tỉnh / Thành" : "Province"}</th>
									<th>{isVi ? "Cầu" : "Demand"}</th>
									<th>{isVi ? "Cạnh tranh" : "Rivalry"}</th>
									<th>{isVi ? "Điểm cơ hội" : "Opportunity"}</th>
									<th>{isVi ? "Nhóm" : "Tier"}</th>
									<th>{isVi ? "% TMĐT" : "Online %"}</th>
									<th>Fulfillment</th>
									<th>SLA</th>
								</tr>
							</thead>
							<tbody>
								{focusWhitespace.map((row) => (
									<tr key={row.id}>
										<td>
											<strong>{row.name}</strong> ({row.code})
										</td>
										<td>{row.demandScore}/100</td>
										<td>{row.competitionDensity}/100</td>
										<td>
											<strong>{row.whitespaceScore}</strong>/100
										</td>
										<td>
											{isVi
												? WHITESPACE_TIER_META[row.tier].vi
												: WHITESPACE_TIER_META[row.tier].en}
										</td>
										<td>{row.onlinePenetrationPct}%</td>
										<td>{row.fulfillmentDensity}</td>
										<td>≤ {row.deliverySlaHours}h</td>
									</tr>
								))}
							</tbody>
						</table>
					</section>

					<section className="pdf-card">
						<h2>
							{isVi
								? `4. Khảo sát nhu cầu khách hàng & MIS (${surveyStudies.length} công bố · ${matchingMisRecords.length} MIS)`
								: `4. Customer Needs & MIS Evidence (${surveyStudies.length} published · ${matchingMisRecords.length} MIS)`}
						</h2>
						<table className="pdf-table">
							<thead>
								<tr>
									<th>{isVi ? "Địa bàn" : "Location"}</th>
									<th>{isVi ? "Phân khúc" : "Segment"}</th>
									<th>{isVi ? "Chưa đáp ứng" : "Unmet %"}</th>
									<th>{isVi ? "Kênh ưu tiên" : "Top Channel"}</th>
									<th>WTP</th>
									<th>n</th>
								</tr>
							</thead>
							<tbody>
								{matchingMisRecords.length === 0 ? (
									<tr>
										<td colSpan={6} className="muted">
											{isVi
												? "Chưa có khảo sát khách hàng cho địa bàn này — hãy nhập hoặc đồng bộ trong mục Nghiên cứu khách hàng."
												: "No customer surveys available for this province yet — add or sync records on Customer Research."}
										</td>
									</tr>
								) : (
									matchingMisRecords.map((rec) => (
										<tr key={rec.id}>
											<td>
												{rec.provinceName}
												{rec.wardOrCommune ? ` · ${rec.wardOrCommune}` : ""}
											</td>
											<td>{rec.segmentLabel}</td>
											<td>{rec.unmetNeedsRate}%</td>
											<td>
												{rec.preferredChannels[0]?.channel ?? "—"} (
												{rec.preferredChannels[0]?.sharePercent ?? 0}%)
											</td>
											<td>{rec.wtpBand}</td>
											<td>{formatNumber(rec.sampleSize)}</td>
										</tr>
									))
								)}
							</tbody>
						</table>
					</section>

					<section className="pdf-card pdf-stp-card">
						<h2>
							{isVi
								? "5. Khuyến nghị chiến lược STP"
								: "5. STP strategic recommendations"}
						</h2>
						<div className="pdf-stp-grid">
							<div>
								<strong>Segmentation:</strong>
								<p>{stpFallback.segmentation}</p>
							</div>
							<div>
								<strong>Targeting:</strong>
								<p>{stpFallback.targeting}</p>
							</div>
							<div>
								<strong>Positioning:</strong>
								<p>{stpFallback.positioning}</p>
							</div>
						</div>
						{aiMemo && (
							<div className="pdf-ai-memo">
								<strong>
									{isVi ? "Tóm tắt từ trợ lý:" : "Assistant summary:"}
								</strong>
								<pre className="pdf-ai-pre">{aiMemo}</pre>
							</div>
						)}
						<ul className="pdf-checklist">
							{stpFallback.actionChecklist.map((step) => (
								<li key={step}>{step}</li>
							))}
						</ul>
					</section>
				</article>
			</div>
		</dialog>
	);
}
