import {
	coordinatesOf,
	distanceKm,
	pointProperties,
	type Coordinates,
} from "../points";
import type { ObservationMetrics } from "./evidence-selector";
import { toVnDateOnly } from "./evidence-selector";
import { isFieldVerifiedPriceObservation, latestShopQuotes } from "./surveys";
import type { Locale } from "./types";

type MarketSite = {
	siteId: string;
	label: string;
	site: { coords: Coordinates; name: string };
	metrics?: ObservationMetrics;
};

export function SiteMarkets({
	sites,
	locale,
	pois = [],
}: {
	sites: readonly MarketSite[];
	locale: Locale;
	pois?: readonly GeoJSON.Feature[];
}) {
	const vi = locale === "vi";
	const fmt = new Intl.NumberFormat(vi ? "vi-VN" : "en-US", {
		maximumFractionDigits: 2,
	});
	const n = (v: number | null | undefined) => (v == null ? "—" : fmt.format(v));
	const points = new Map<string, Coordinates>();
	if (sites.some((s) => s.metrics?.priceRows.length))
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
				const quotes = latestShopQuotes(metrics.priceRows);
				return (
					<section key={siteId}>
						<h3>
							{label} · {site.name}
						</h3>
						{!m.segments ? (
							<p>
								{total}/{m.minSample} ·{" "}
								{vi
									? "Chưa đủ mẫu để kết luận. Thu thêm phiếu cá nhân ở các ca còn thiếu."
									: "Insufficient sample. Collect individual responses across missing shifts."}
							</p>
						) : (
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
												[vi ? "Mục đích" : "Purpose", m.segments.purpose, null],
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
					</section>
				);
			})}
		</details>
	);
}
