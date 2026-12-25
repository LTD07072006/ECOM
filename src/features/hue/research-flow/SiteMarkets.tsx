import { useState } from "react";
import {
	coordinatesOf,
	distanceKm,
	pointProperties,
	type Coordinates,
} from "../points";
import {
	buildPositioningScatterData,
	latestCompetitorProfiles,
	summarizeCompetitorMatrix,
} from "./competitor-matrix";
import {
	classifySampleTier,
	computeCustomerCrossTabs,
	computeNpsSummary,
	computeResponseRate,
	computeVanWestendorpPsm,
	computeWtpDemandCurve,
	type CrossTabEntry,
	FIELD_TARGET_SAMPLE,
	formatTradeoffChoiceLabel,
	summarizeThemeTags,
} from "./customer-analytics";
import type { ObservationMetrics } from "./evidence-selector";
import { toVnDateOnly } from "./evidence-selector";
import {
	CompetitorPositioningChart,
	VanWestendorpChart,
	WtpDemandCurveChart,
} from "./ResearchCharts";
import {
	type CompetitorOperatingStatus,
	type CompetitorPriceTier,
	isFieldVerifiedPriceObservation,
	latestShopQuotes,
} from "./surveys";
import type { Locale } from "./types";

type MarketSite = {
	siteId: string;
	label: string;
	site: { coords: Coordinates; name: string };
	metrics?: ObservationMetrics;
};

function tierLabel(tier: CompetitorPriceTier, vi: boolean): string {
	switch (tier) {
		case "budget":
			return vi ? "Bình dân" : "Budget";
		case "mid":
			return vi ? "Trung cấp" : "Mid-range";
		case "specialty":
			return vi ? "Đặc sản / Specialty" : "Specialty";
		case "premium":
			return vi ? "Cao cấp" : "Premium";
	}
}

function statusLabel(status: CompetitorOperatingStatus, vi: boolean): string {
	if (status === "open") return vi ? "Đang hoạt động" : "Open";
	if (status === "temporarily_closed") {
		return vi ? "Tạm đóng cửa" : "Temporarily closed";
	}
	return vi ? "Đóng cửa vĩnh viễn" : "Permanently closed";
}

function formatCrossTabKey(key: string, vi: boolean): string {
	if (key === "unspecified") return vi ? "Chưa ghi" : "Unspecified";
	if (key === "in_store") return vi ? "Tại quán" : "In store";
	if (key === "app") return vi ? "Ứng dụng" : "App";
	if (key === "local_resident") return vi ? "Người dân" : "Local resident";
	if (key === "student") return vi ? "Sinh viên" : "Student";
	if (key === "office_worker") return vi ? "Văn phòng" : "Office worker";
	if (key === "domestic_tourist") {
		return vi ? "Khách nội địa" : "Domestic tourist";
	}
	if (key === "international_tourist") {
		return vi ? "Khách quốc tế" : "International tourist";
	}
	return key;
}

export function SiteMarkets({
	sites,
	locale,
	pois = [],
	industry,
	targetPriceVnd = null,
}: {
	sites: readonly MarketSite[];
	locale: Locale;
	pois?: readonly GeoJSON.Feature[];
	industry?: string;
	targetPriceVnd?: number | null;
}) {
	const vi = locale === "vi";
	const [xAxis, setXAxis] = useState<"distanceM" | "ratingScore">("distanceM");
	const fmt = new Intl.NumberFormat(vi ? "vi-VN" : "en-US", {
		maximumFractionDigits: 2,
	});
	const n = (v: number | null | undefined) => (v == null ? "—" : fmt.format(v));
	const points = new Map<string, Coordinates>();
	if (
		sites.some(
			(s) =>
				s.metrics?.priceRows.length || s.metrics?.competitorProfileRows.length,
		)
	)
		for (const feature of pois) {
			const id = pointProperties(feature).id;
			const point = coordinatesOf(feature);
			if (id && point) points.set(id, point);
		}
	return (
		<details className="rf-site-markets">
			<summary>
				{vi
					? "Phân khúc khách và báo giá từng điểm"
					: "Customer segments and quotes by site"}
			</summary>
			{sites.map(({ siteId, site, label, metrics }) => {
				if (!metrics) return null;
				const m = metrics.customerSummary;
				const total = m.individualValidCount;
				const sampleTier = classifySampleTier(
					total,
					m.minSample,
					FIELD_TARGET_SAMPLE,
				);
				const responseRate = computeResponseRate(metrics.customerRows);
				const crossTabs = computeCustomerCrossTabs(
					metrics.customerRows,
					m.minSample,
				);
				const wtpCurve = computeWtpDemandCurve(
					metrics.customerRows,
					m.minSample,
				);
				const psm = computeVanWestendorpPsm(metrics.customerRows, m.minSample);
				const nps = computeNpsSummary(metrics.customerRows, m.minSample);
				const themeTags = summarizeThemeTags(metrics.customerRows);
				const quotes = latestShopQuotes(metrics.priceRows);
				const latestProfiles = latestCompetitorProfiles(
					metrics.competitorProfileRows,
				);
				const matrixSummary = summarizeCompetitorMatrix(
					metrics.competitorProfileRows,
					metrics.priceRows,
				);
				const scatterData = buildPositioningScatterData(
					metrics.competitorProfileRows,
					{
						xAxis,
						targetPriceVnd,
					},
				);
				return (
					<section key={siteId}>
						<h3>
							{label} · {site.name}
						</h3>
						<div className="rf-p1-badge-row">
							<span className="rf-p1-threshold-badge" data-tier={sampleTier}>
								{total}/{m.minSample} {vi ? "phiếu hợp lệ" : "valid"} ·{" "}
								{vi ? "mục tiêu" : "target"} {total}/{FIELD_TARGET_SAMPLE}
							</span>
							{responseRate.totalAsked > 0 ? (
								<span className="rf-p1-pill" data-tone="accent">
									{vi ? "Phản hồi" : "Response"}:{" "}
									{responseRate.responseRatePct === null
										? "—"
										: `${Math.round(responseRate.responseRatePct)}%`}{" "}
									({responseRate.totalValid}/{responseRate.totalAsked})
								</span>
							) : null}
							{nps.status === "ready" && nps.npsScore !== null ? (
								<span className="rf-p1-pill" data-tone="accent">
									NPS: {nps.npsScore > 0 ? "+" : ""}
									{nps.npsScore}
								</span>
							) : null}
						</div>

						{!m.segments ? (
							<p>
								{total}/{m.minSample} ·{" "}
								{vi
									? "Chưa đủ mẫu để kết luận. Thu thêm phiếu cá nhân ở các ca còn thiếu."
									: "Insufficient sample. Collect individual responses across missing shifts."}
							</p>
						) : (
							<>
								<div className="rf-p1-pill-row">
									{m.channelCounts ? (
										<>
											<span className="rf-p1-pill">
												{vi ? "Tại quán" : "In store"}:{" "}
												{n(m.channelCounts.in_store)}
											</span>
											<span className="rf-p1-pill">
												{vi ? "Ứng dụng" : "App"}: {n(m.channelCounts.app)}
											</span>
										</>
									) : null}
									{m.tradeoffCounts
										? (["near_35k", "walk_25k", "neither"] as const).map(
												(choice) => (
													<span key={choice} className="rf-p1-pill">
														{formatTradeoffChoiceLabel(
															choice,
															locale,
															industry,
														)}
														: {n(m.tradeoffCounts?.[choice] ?? 0)}
													</span>
												),
											)
										: null}
									{themeTags.slice(0, 5).map((tag) => (
										<span key={tag.normalizedKey} className="rf-p1-pill">
											#{tag.tag}: {n(tag.count)} ({Math.round(tag.sharePct)}%)
										</span>
									))}
								</div>
								<div className="rf-depth-table-wrap">
									<table className="rf-depth-table">
										<caption>
											{vi
												? "Phiếu cá nhân hợp lệ · WTP là mức sẵn lòng trả, tách khỏi lần mua thật"
												: "Valid individual responses · WTP and actual spending are separate"}
										</caption>
										<thead>
											<tr>
												{(vi
													? ["Chỉ tiêu", "Phân khúc (n/N)", "Trung vị", "Thiếu"]
													: ["Metric", "Segments (n/N)", "Median", "Missing"]
												).map((h) => (
													<th key={h}>{h}</th>
												))}
											</tr>
										</thead>
										<tbody>
											{(
												[
													[
														vi ? "Mục đích" : "Purpose",
														m.segments.purpose,
														null,
													],
													[
														vi ? "Lần/tuần" : "Per week",
														m.segments.frequencyBand,
														m.medianFrequency,
													],
													[
														vi ? "Đã chi (đ)" : "Spent (VND)",
														m.segments.spendBand,
														m.medianSpendVnd,
													],
													[
														"WTP (VND)",
														m.segments.wtpBand,
														m.medianWillingnessToPayVnd,
													],
												] as const
											).map(([name, entries, median]) => (
												<tr key={name}>
													<th scope="row">{name}</th>
													<td>
														{entries
															.map(
																(e) =>
																	(vi
																		? e.label
																		: e.label.replace("lần/tuần", "per week")) +
																	" " +
																	e.count +
																	"/" +
																	e.denominator,
															)
															.join(" · ") || "—"}
													</td>
													<td>{n(median)}</td>
													<td>{entries[0]?.missingCount ?? total}</td>
												</tr>
											))}
										</tbody>
									</table>
								</div>
								<details className="rf-p1-details">
									<summary>
										{vi
											? "Bảng chéo & Biểu đồ định giá (WTP / PSM)"
											: "Cross-tabs & Pricing Charts (WTP / PSM)"}
									</summary>
									<div className="rf-p1-details-body">
										{(
											[
												[
													vi ? "Theo mục đích" : "By purpose",
													crossTabs.byPurpose,
												],
												[
													vi ? "Theo kênh mua" : "By channel",
													crossTabs.byChannel,
												],
												[
													vi ? "Theo phân khúc" : "By segment",
													crossTabs.bySegment,
												],
											] as readonly [string, readonly CrossTabEntry[] | null][]
										).map(([title, rows]) =>
											rows && rows.length > 0 ? (
												<div key={title} className="rf-depth-table-wrap">
													<table className="rf-depth-table">
														<caption>{title}</caption>
														<thead>
															<tr>
																<th>{vi ? "Nhóm" : "Group"}</th>
																<th>n (%)</th>
																<th>
																	{vi ? "Trung vị chi (đ)" : "Med. spend"}
																</th>
																<th>{vi ? "Trung vị WTP (đ)" : "Med. WTP"}</th>
															</tr>
														</thead>
														<tbody>
															{rows.map((entry) => (
																<tr key={entry.key}>
																	<th scope="row">
																		{formatCrossTabKey(entry.key, vi)}
																	</th>
																	<td>
																		{entry.count} ({Math.round(entry.sharePct)}
																		%)
																	</td>
																	<td>{n(entry.medianSpendVnd)}</td>
																	<td>{n(entry.medianWtpVnd)}</td>
																</tr>
															))}
														</tbody>
													</table>
												</div>
											) : null,
										)}
										<div className="rf-p1-chart-wrap">
											<WtpDemandCurveChart data={wtpCurve} locale={locale} />
										</div>
										<div className="rf-p1-chart-wrap">
											<VanWestendorpChart data={psm} locale={locale} />
										</div>
									</div>
								</details>
							</>
						)}
						{!quotes.length ? (
							<p>
								{vi
									? "Cần kiểm tra menu của các quán cùng ngành, cùng quy cách."
									: "Collect comparable menus from local competitors."}
							</p>
						) : (
							<>
								{metrics.priceGroups.map((g) => (
									<p key={g.groupKey}>
										{g.itemName} · {g.servingSize} ·{" "}
										{g.channel === "app"
											? vi
												? "Ứng dụng"
												: "App"
											: vi
												? "Tại quán"
												: "In store"}{" "}
										·{" "}
										{vi
											? "Trung vị giá thường mới nhất mỗi quán"
											: "Median of latest regular prices per shop"}{" "}
										{n(g.medianRegularPriceVnd)} ₫ · {g.uniqueShopCount}{" "}
										{vi ? "quán" : "shops"} / {g.observationCount}{" "}
										{vi ? "báo giá" : "quotes"}
									</p>
								))}
								<div className="rf-depth-table-wrap">
									<table className="rf-depth-table">
										<caption>
											{vi
												? "Báo giá gần nhất từng quán và quy cách · khoảng cách đường thẳng"
												: "Latest quote per shop and specification · straight-line distances"}
										</caption>
										<thead>
											<tr>
												{(vi
													? [
															"Quán",
															"Mét",
															"Món",
															"Cỡ",
															"Kênh",
															"Giá (đ)",
															"Ưu đãi (đ)",
															"Điều kiện",
															"Ngày",
															"Nguồn",
															"Kiểm tra",
														]
													: [
															"Shop",
															"Metres",
															"Item",
															"Size",
															"Channel",
															"VND",
															"Promo (VND)",
															"Terms",
															"Date",
															"Source",
															"Verified",
														]
												).map((h) => (
													<th key={h}>{h}</th>
												))}
											</tr>
										</thead>
										<tbody>
											{quotes.map((r) => {
												const p = points.get(r.matchedPoiId ?? "");
												return (
													<tr key={r.id}>
														<th scope="row">{r.shopName}</th>
														<td>
															{p
																? n(
																		Math.round(
																			distanceKm(site.coords, p) * 1000,
																		),
																	)
																: "—"}
														</td>
														<td>{r.itemName}</td>
														<td>{r.servingSize}</td>
														<td>
															{r.channel === "app"
																? vi
																	? "Ứng dụng"
																	: "App"
																: vi
																	? "Tại quán"
																	: "In store"}
														</td>
														<td>{n(r.regularPriceVnd)}</td>
														<td>{n(r.promoPriceVnd)}</td>
														<td>{r.promoCondition || "—"}</td>
														<td>{toVnDateOnly(r.observedAt) ?? "—"}</td>
														<td>{r.sourceNote || "—"}</td>
														<td>
															{isFieldVerifiedPriceObservation(r)
																? vi
																	? "Đã kiểm tra"
																	: "Verified"
																: vi
																	? "Chưa kiểm tra"
																	: "Unchecked"}
														</td>
													</tr>
												);
											})}
										</tbody>
									</table>
								</div>
							</>
						)}

						{latestProfiles.length > 0 ? (
							<div className="rf-p1-details-body">
								<div className="rf-p1-matrix-head">
									<strong className="rf-p1-subtitle">
										{vi
											? `Ma trận đối thủ (${matrixSummary.totalUniqueCompetitors} quán · ${matrixSummary.openCount} đang mở)`
											: `Competitor matrix (${matrixSummary.totalUniqueCompetitors} total · ${matrixSummary.openCount} open)`}
									</strong>
									<div className="rf-p1-segmented">
										<button
											type="button"
											className="rf-p1-segmented-btn"
											aria-pressed={xAxis === "distanceM"}
											onClick={() => setXAxis("distanceM")}
										>
											{vi ? "Khoảng cách (m)" : "Distance (m)"}
										</button>
										<button
											type="button"
											className="rf-p1-segmented-btn"
											aria-pressed={xAxis === "ratingScore"}
											onClick={() => setXAxis("ratingScore")}
										>
											{vi ? "Đánh giá" : "Rating"}
										</button>
									</div>
								</div>
								<div className="rf-depth-table-wrap">
									<table className="rf-depth-table">
										<caption>
											{vi
												? "Hồ sơ đối thủ mới nhất từng quán"
												: "Latest competitor profile per shop"}
										</caption>
										<thead>
											<tr>
												{(vi
													? [
															"Quán",
															"Trạng thái",
															"Phân khúc",
															"Giá (đ)",
															"Chỗ",
															"Lấp đầy %",
															"Đánh giá",
															"Khoảng cách (m)",
														]
													: [
															"Shop",
															"Status",
															"Tier",
															"Price (VND)",
															"Seats",
															"Peak %",
															"Rating",
															"Dist (m)",
														]
												).map((h) => (
													<th key={h}>{h}</th>
												))}
											</tr>
										</thead>
										<tbody>
											{latestProfiles.map((row) => {
												const p = points.get(row.matchedPoiId ?? "");
												const distM =
													row.distanceM != null
														? Math.round(row.distanceM)
														: p
															? Math.round(distanceKm(site.coords, p) * 1000)
															: null;
												return (
													<tr key={row.id}>
														<th scope="row">{row.shopName}</th>
														<td>{statusLabel(row.operatingStatus, vi)}</td>
														<td>{tierLabel(row.priceTier, vi)}</td>
														<td>{n(row.typicalPriceVnd)}</td>
														<td>{n(row.seatingCapacity)}</td>
														<td>{n(row.peakOccupancyPct)}</td>
														<td>
															{row.ratingScore != null
																? `★${n(row.ratingScore)}${row.reviewCount != null ? ` (${n(row.reviewCount)})` : ""}`
																: "—"}
														</td>
														<td>{n(distM)}</td>
													</tr>
												);
											})}
										</tbody>
									</table>
								</div>
								<div className="rf-p1-chart-wrap">
									<CompetitorPositioningChart
										data={scatterData}
										locale={locale}
									/>
								</div>
							</div>
						) : null}
					</section>
				);
			})}
		</details>
	);
}
