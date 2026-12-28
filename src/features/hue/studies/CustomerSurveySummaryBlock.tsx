import { formatNumber } from "../../../lib/i18n";
import { selectObservationMetrics } from "../research-flow/evidence-selector";
import type { PrimaryObservation } from "../research-flow/surveys";
import { customerSampleMinimum } from "./customers-analysis";

export function CustomerSurveySummaryBlock({
	locale,
	consent,
	observations,
	mapPoiIds,
}: {
	locale: "vi" | "en";
	consent: boolean;
	observations: readonly PrimaryObservation[];
	mapPoiIds?: readonly string[];
}) {
	const vi = locale === "vi";
	if (!consent)
		return (
			<p role="status">
				{vi
					? "Mở một phiếu và bật “Đồng ý lưu trên thiết bị này” để xem tổng hợp."
					: "Open a form and enable local storage to see the summary."}
			</p>
		);
	const m = selectObservationMetrics(observations, {
		minSample: customerSampleMinimum,
		mapPoiIds,
	});
	if (!m.latestObservedAt)
		return (
			<p role="status">
				{vi
					? "Chưa có phiếu tại tâm này trong phạm vi đang chọn. Nạp kịch bản chỉ đặt phạm vi, không tạo phiếu."
					: "No entries for this centre and scope. Loading a case does not create survey records."}
			</p>
		);
	const customer = m.customerSummary;
	const traffic = m.trafficSummary;
	const money = (v: number | null) =>
		v === null ? "—" : `${formatNumber(locale, v)} ₫`;
	return (
		<>
			<p className="hue-customers-note">
				{m.earliestObservedAt}
				{m.earliestObservedAt !== m.latestObservedAt &&
					` – ${m.latestObservedAt}`}
			</p>
			<div className="study-table">
				<table className="hue-customers-table">
					<caption className="hue-customers-caption">
						{vi ? "Kết quả theo loại phiếu" : "Results by form"}
					</caption>
					<tbody>
						<tr>
							<th scope="row">{vi ? "Khách hàng" : "Customers"}</th>
							<td>
								{customer.individualValidCount}/{customer.minSample}{" "}
								{vi
									? "phiếu hợp lệ để tính trung vị"
									: "valid responses for medians"}{" "}
								· {vi ? "Đã hỏi" : "Asked"} {m.customerAskedCount}
								{m.groupSummaryValidCount > 0 && (
									<>
										{" "}
										· {vi ? "Mẫu nhóm riêng" : "Separate group sample"}{" "}
										{m.groupSummaryValidCount}
									</>
								)}
							</td>
							<td>
								{customer.status === "ready" ? (
									<>
										{vi ? "Trung vị mức chi" : "Median spend"}{" "}
										{money(customer.medianSpendVnd)} · WTP{" "}
										{customer.willingnessToPayCount >= customer.minSample
											? money(customer.medianWillingnessToPayVnd)
											: customer.willingnessToPayCount +
												"/" +
												customer.minSample}
									</>
								) : vi ? (
									"Chưa đủ mẫu"
								) : (
									"Insufficient sample"
								)}
							</td>
						</tr>
						<tr>
							<th scope="row">{vi ? "Giá đối thủ" : "Competitor prices"}</th>
							<td>
								{m.priceRows.length} {vi ? "phiếu giá" : "price records"} ·{" "}
								{m.competitorProfileRows.length} {vi ? "hồ sơ" : "profiles"}
							</td>
							<td>
								{vi ? "Đã kiểm tra trên bản đồ" : "Checked on map"}{" "}
								{m.competitorListTotal === null
									? "—"
									: m.checkedCompetitorsCount +
										"/" +
										m.competitorListTotal}{" "}
								· {vi ? "Ngoài danh sách" : "Outside list"}{" "}
								{m.discoveredOutsideMapCount}
							</td>
						</tr>
						{m.priceGroups.map((g) => (
							<tr key={g.groupKey}>
								<th scope="row">
									{g.itemName} · {g.servingSize} ·{" "}
									{g.channel === "app"
										? vi
											? "Ứng dụng"
											: "App"
										: vi
											? "Tại quán"
											: "In store"}
								</th>
								<td>
									{g.observationCount} {vi ? "báo giá" : "quotes"} ·{" "}
									{g.uniqueShopCount} {vi ? "quán" : "shops"}
								</td>
								<td>
									{g.uniqueShopCount >= customerSampleMinimum ? (
										<>
											{vi ? "Trung vị giá thường" : "Median regular price"}{" "}
											{money(g.medianRegularPriceVnd)}
										</>
									) : (
										<>
											{g.uniqueShopCount}/{customerSampleMinimum}{" "}
											{vi ? "quán để tính trung vị" : "shops for median"}
										</>
									)}
								</td>
							</tr>
						))}
						<tr>
							<th scope="row">{vi ? "Lưu lượng" : "Foot traffic"}</th>
							<td>
								{traffic.recordCount} {vi ? "lần đếm" : "counts"}
							</td>
							<td>
								{traffic.latestPeopleCount == null ? (
									vi ? (
										"Chưa đo"
									) : (
										"Not measured"
									)
								) : (
									<>
										{vi ? "Lần gần nhất" : "Latest"} ·{" "}
										{traffic.latestPeopleCount} {vi ? "lượt" : "people"}
										{traffic.latestDurationMinutes != null && (
											<>
												{" "}
												/ {traffic.latestDurationMinutes} {vi ? "phút" : "min"}
											</>
										)}
										{traffic.latestRatePerHour != null && (
											<>
												{" "}
												· {formatNumber(locale, traffic.latestRatePerHour)}{" "}
												{vi ? "lượt/giờ" : "people/hour"}
											</>
										)}
									</>
								)}
							</td>
						</tr>
					</tbody>
				</table>
			</div>
			<p className="hue-customers-note">
				{vi
					? "Mỗi quán dùng báo giá mới nhất cùng món, cỡ và kênh bán. Lưu lượng là lượt người qua lại."
					: "Each shop contributes its latest quote per item, size and channel. Traffic counts passersby."}
			</p>
		</>
	);
}
