"use client";

import { useEffect, useMemo, useState } from "react";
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
					segmentation: `Phân khúc trọng tâm ngành ${sectorLabel}: ${segmentLabel}, phân tách theo mật độ đô thị và sức mua bán lẻ bình quân đầu người.`,
					targeting:
						"Ưu tiên chọn 2–3 tỉnh dẫn đầu về cân bằng giữa quy mô sức mua (GRDP/người, bán lẻ) và dư địa cạnh tranh (White-space).",
					positioning:
						"Định vị chuỗi cung ứng giao nhanh (SLA ≤ 24–36h), tối ưu danh mục theo điểm đau chưa được đáp ứng từ dữ liệu khảo sát MIS.",
					actionChecklist: [
						"Đồng bộ khảo sát nhu cầu khách hàng tại /customer-research vào PostGIS để đo mức sẵn sàng chi trả (WTP).",
						"Kiểm tra bán kính phục vụ kho/bưu cục (Fulfillment SLA 24h) tại cụm phường/xã mục tiêu.",
						"Khởi chạy chiến dịch thử nghiệm ở 1 địa bàn Khoảng trống vàng (Blue Ocean) trước khi nhân rộng.",
					],
				}
			: {
					segmentation: `Core segmentation for ${sectorLabel}: ${segmentLabel}, tiered by urban density and retail sales per capita.`,
					targeting:
						"Select 2–3 provinces balancing strong consumer demand with lower fulfillment saturation (Blue Ocean White-space).",
					positioning:
						"Position around fast-SLA omnichannel fulfillment (24h–36h) tailored to unmet needs logged in the MIS survey set.",
					actionChecklist: [
						"Sync provincial & ward customer surveys from /customer-research into PostGIS.",
						"Verify last-mile warehouse / courier hub coverage within the 24h–36h SLA radius.",
						"Pilot entry in the highest white-space province before scaling regional inventory.",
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
			segmentation: `Tập địa bàn phân tích (${provinceList}) đạt độ phủ mua sắm trực tuyến bình quân ~${avgOnline}% cho ngành ${sectorLabel}, tập trung vào nhóm ${segmentLabel}.`,
			targeting: runnerUp
				? `Mục tiêu số 1 là ${lead.name} (White-space ${lead.whitespaceScore}/100, Cầu ${lead.demandScore}/100, Cạnh tranh ${lead.competitionDensity}/100) kết hợp bàn đạp ${runnerUp.name} (SLA ~${runnerUp.deliverySlaHours}h).`
				: `Tập trung nguồn lực vào ${lead.name} (White-space ${lead.whitespaceScore}/100, Cầu ${lead.demandScore}/100, TMĐT ~${lead.onlinePenetrationPct}%).`,
			positioning: `Định vị giá trị dựa trên tốc độ giao hàng (tâm hub ${fastestSla.name} đạt SLA ~${fastestSla.deliverySlaHours}h) và giải quyết trực tiếp nhóm nhu cầu chưa được đáp ứng từ khảo sát MIS.`,
			actionChecklist: [
				`Thiết lập điểm trung chuyển / kho vệ tinh phục vụ cụm ${lead.name} (mật độ fulfillment hiện ${lead.fulfillmentDensity} điểm/100k dân).`,
				`Ưu tiên kênh phân phối phù hợp tỷ lệ TMĐT ~${avgOnline}% kết hợp điểm chạm bán lẻ địa phương.`,
				"Đối chiếu lại WTP và rào cản mua hàng sau 30 ngày pilot thông qua /customer-research & Trợ lý AI xKiro.",
			],
		};
	}

	return {
		segmentation: `Target cohort (${provinceList}) shows ~${avgOnline}% estimated online retail penetration for ${sectorLabel}, centered on ${segmentLabel}.`,
		targeting: runnerUp
			? `Primary target: ${lead.name} (White-space ${lead.whitespaceScore}/100, Demand ${lead.demandScore}/100, Rivalry ${lead.competitionDensity}/100), paired with ${runnerUp.name} (${runnerUp.deliverySlaHours}h SLA).`
			: `Prioritize ${lead.name} (White-space ${lead.whitespaceScore}/100, Demand ${lead.demandScore}/100, ~${lead.onlinePenetrationPct}% e-commerce).`,
		positioning: `Differentiate via reliable delivery speed (${fastestSla.name} hub anchor at ~${fastestSla.deliverySlaHours}h SLA) and unmet pain-point resolution grounded in MIS surveys.`,
		actionChecklist: [
			`Deploy micro-fulfillment coverage for ${lead.name} (${lead.fulfillmentDensity} hubs/100k baseline).`,
			`Align channel mix to ~${avgOnline}% e-commerce adoption alongside verified local partners.`,
			"Re-assess WTP elasticity and pain points 30 days post-pilot via /customer-research & AI Assistant.",
		],
	};
}

export function ExecutivePdfReport({
	open,
	onClose,
	sector,
	targetSegment,
	provinces,
	chosenProvinces,
	whitespaceRows,
	surveyStudies,
	customerRecords,
	initialAiMemo,
}: {
	open: boolean;
	onClose: () => void;
	sector: string;
	targetSegment: string;
	provinces: readonly Profile[];
	chosenProvinces: readonly Profile[];
	whitespaceRows: readonly ProvinceWhitespaceRow[];
	surveyStudies: readonly PublishedSurveyStudy[];
	customerRecords: readonly CustomerResearchRecord[];
	initialAiMemo?: string | null;
}) {
	const { locale, formatNumber } = useI18n();
	const isVi = locale === "vi";
	const [aiMemo, setAiMemo] = useState<string>(initialAiMemo ?? "");
	const [aiBusy, setAiBusy] = useState(false);
	const [aiError, setAiError] = useState<string | null>(null);

	useEffect(() => {
		if (!open) return;
		if (initialAiMemo?.trim()) {
			setAiMemo(initialAiMemo.trim());
		} else {
			try {
				const cached = window.sessionStorage.getItem("ecom:last-ai-stp-reply");
				if (cached) {
					const parsed = JSON.parse(cached) as { content?: string };
					if (parsed?.content?.trim()) setAiMemo(parsed.content.trim());
				}
			} catch {
				// Ignore storage access errors
			}
		}
	}, [open, initialAiMemo]);

	useEffect(() => {
		if (!open) return;
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") onClose();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [open, onClose]);

	useEffect(() => {
		if (!open) {
			document.body.classList.remove("ecom-printing-pdf");
		}
		return () => {
			document.body.classList.remove("ecom-printing-pdf");
		};
	}, [open]);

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

	if (!open) return null;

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
		setAiBusy(true);
		setAiError(null);
		const targetNames =
			focusWhitespace
				.map(
					(r) =>
						`${r.name} (White-space ${r.whitespaceScore}/100, SLA ${r.deliverySlaHours}h)`,
				)
				.join("; ") || focusProvinces.map((p) => p.displayName).join(", ");
		const prompt = isVi
			? `Viết tóm tắt chiến lược Segmentation – Targeting – Positioning (STP) cho ngành ${sector || "retail"}, phân khúc ${targetSegment || "B2C"} tại các tỉnh: ${targetNames}. Trích dẫn số liệu đã công bố và nêu khuyến nghị vận hành TMĐT ngắn gọn.`
			: `Write a concise Segmentation–Targeting–Positioning (STP) executive memo for ${sector || "retail"} (${targetSegment || "B2C"}) across: ${targetNames}. Cite published metrics and e-commerce fulfillment recommendations.`;
		try {
			const response = await fetch("/api/ai/chat", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					messages: [{ role: "user", content: prompt }],
					locale,
				}),
			});
			const payload = (await response.json().catch(() => null)) as {
				data?: { answer?: string };
				error?: string;
			} | null;
			if (!response.ok || !payload?.data?.answer) {
				setAiError(
					payload?.error ??
						(isVi
							? "Trợ lý AI xKiro đang bận — đã dùng khuyến nghị STP chuẩn từ số liệu."
							: "AI assistant unavailable — showing grounded STP summary."),
				);
				return;
			}
			setAiMemo(payload.data.answer);
			try {
				window.sessionStorage.setItem(
					"ecom:last-ai-stp-reply",
					JSON.stringify({
						content: payload.data.answer,
						updatedAt: new Date().toISOString(),
					}),
				);
			} catch {
				// Ignore storage quota issues
			}
		} catch {
			setAiError(
				isVi
					? "Không kết nối được /api/ai/chat — sử dụng khuyến nghị STP mặc định."
					: "Unable to reach /api/ai/chat — using data-grounded STP fallback.",
			);
		} finally {
			setAiBusy(false);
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
		<div
			className="pdf-report-backdrop"
			role="dialog"
			aria-modal="true"
			aria-labelledby="pdf-report-heading"
			onClick={(event) => {
				if (event.target === event.currentTarget) onClose();
			}}
			onKeyDown={(event) => {
				if (event.key === "Escape") onClose();
			}}
		>
			<div className="pdf-report-modal">
				<div className="pdf-report-toolbar no-print">
					<div>
						<strong id="pdf-report-heading">
							{isVi
								? "Xem trước Báo cáo Market Entry & TMĐT (PDF A4)"
								: "Executive Market Entry & E-commerce Report Preview (PDF A4)"}
						</strong>
						<p className="muted">
							{isVi
								? "Bố cục in A4 gồm Bản đồ, Ma trận Cơ hội, White-space & SLA, Khảo sát MIS và STP."
								: "Print-ready A4 dossier combining Locator Map, Opportunity Matrix, White-space/SLA, MIS Surveys & STP."}
						</p>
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
									? "Đang gọi AI xKiro…"
									: "Generating AI STP…"
								: isVi
									? "Tạo khuyến nghị STP bằng AI xKiro"
									: "Generate AI xKiro STP Memo"}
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
							<span className="pdf-eyebrow">
								VIETNAM MARKETPLACE & E-COMMERCE INTELLIGENCE
							</span>
							<h1>
								{isVi
									? "Báo cáo Nghiên cứu Thị trường, Nhu cầu Khách hàng & Chiến lược Thâm nhập (STP)"
									: "Market Entry, Customer Needs & E-commerce STP Report"}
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
									? "1. Bản đồ Định vị Địa bàn & Khoảng trống"
									: "1. Geographic Locator & White-space Pins"}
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
								? "3. Chỉ số Khoảng trống Thị trường (White-space) & Lớp TMĐT"
								: "3. Market White-space & E-commerce Layers"}
						</h2>
						<table className="pdf-table">
							<thead>
								<tr>
									<th>{isVi ? "Tỉnh / Thành" : "Province"}</th>
									<th>{isVi ? "Cầu" : "Demand"}</th>
									<th>{isVi ? "Cạnh tranh" : "Rivalry"}</th>
									<th>White-space</th>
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
								? `4. Bằng chứng Khảo sát Nhu cầu Khách hàng & MIS (${surveyStudies.length} PostGIS · ${matchingMisRecords.length} MIS)`
								: `4. Customer Needs & MIS Evidence (${surveyStudies.length} PostGIS · ${matchingMisRecords.length} MIS)`}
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
												? "Chưa có khảo sát khách hàng cho địa bàn này — hãy nhập hoặc đồng bộ tại /customer-research."
												: "No customer surveys available for this province yet — add or sync records on /customer-research."}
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
								? "5. Khuyến nghị Chiến lược STP & Phân tích Trợ lý AI xKiro"
								: "5. STP Strategic Recommendations & xKiro AI Analysis"}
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
									{isVi
										? "Tổng hợp từ Trợ lý AI xKiro:"
										: "xKiro AI Assistant Synthesis:"}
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
		</div>
	);
}
