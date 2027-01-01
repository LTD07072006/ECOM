import { useMemo, useState } from "react";
import { discoveryLabel, discoverySectors } from "../discovery-sectors";
import { centerName } from "./customers-analysis";
import type { StudyProps } from "./study";
import styles from "./WhatToOpen.module.css";
import { compareSectors, minimumSample, minimumSector } from "./what-to-open";

export function WhatToOpen({
	data,
	scope,
	locale,
	credit,
}: StudyProps & { credit?: string }) {
	const { centers, radiusKm } = scope;
	const [filter, setFilter] = useState("");
	const results = useMemo(
		() => compareSectors(data.pois?.features ?? [], centers, radiusKm),
		[data.pois, centers, radiusKm],
	);
	const vi = locale === "vi";
	const number = new Intl.NumberFormat(vi ? "vi-VN" : "en");
	const percent = new Intl.NumberFormat(vi ? "vi-VN" : "en", {
		style: "percent",
		maximumFractionDigits: 2,
	});
	const share = (count: number, total: number) =>
		`${number.format(count)}/${number.format(total)} (${percent.format(count / total)})`;
	return (
		<section id="nen-mo" className={`study-section ${styles.study}`}>
			<h2>{vi ? "Nên mở gì ở đây?" : "What should I open here?"}</h2>
			{credit && (
				<p>
					{vi ? "Địa điểm bổ sung" : "Additional places"}: {credit}
				</p>
			)}
			{!data.pois ? (
				<p>{vi ? "Chưa tải dữ liệu địa điểm." : "Place data not loaded."}</p>
			) : !centers.length ? (
				<p>
					{vi
						? "Chọn một điểm trên bản đồ để so sánh các ngành quanh đó với toàn thành phố Huế."
						: "Select a point on the map to compare nearby sectors with Huế citywide."}{" "}
					<a href="#customer-map">{vi ? "Đến bản đồ" : "Go to map"}</a>
				</p>
			) : (
				<>
					<p>
						{vi
							? `Trong 21 nhóm ngành, nhóm nào ít gặp quanh đây hơn so với toàn Huế? Chỉ gợi ý tối đa 3 nhóm khi quanh bạn có ít nhất ${minimumSample} điểm đã phân ngành và mỗi nhóm được gợi ý có từ ${minimumSector} điểm.`
							: `Shares use places with a recorded sector. We require at least ${minimumSample} places in the radius and ${minimumSector} in a sector. Up to three sectors are shown, starting with the largest shortfall in share compared with Huế.`}
					</p>
					<label>
						{vi ? "Xem từng ngành" : "Check a sector"}{" "}
						<select value={filter} onChange={(e) => setFilter(e.target.value)}>
							<option value="">
								{vi ? "Gợi ý cho tôi" : "Show suggestions"}
							</option>
							{discoverySectors.map((key) => (
								<option value={key} key={key}>
									{discoveryLabel(key, locale)}
								</option>
							))}
						</select>
					</label>
					{results.map(
						({ localTotal, cityTotal, ideas, counts, city }, index) => (
							<div className={styles.site} key={centerName(index)}>
								<h3>
									{vi ? "Vị trí" : "Site"} {centerName(index)} ·{" "}
									{number.format(radiusKm)} km · {number.format(localTotal)}{" "}
									{vi ? "địa điểm" : "places"}
								</h3>
								{filter && localTotal > 0 ? (
									<p>
										{vi ? "Trong bán kính" : "Within radius"}:{" "}
										{share(counts.get(filter) ?? 0, localTotal)} ·{" "}
										{vi ? "Toàn Huế" : "Citywide"}:{" "}
										{share(city.get(filter) ?? 0, cityTotal)}.{" "}
										{vi
											? "Chỉ tính điểm trên bản đồ, không phải số cửa hàng thực tế."
											: "Mapped places only, not a census."}
									</p>
								) : localTotal < minimumSample ? (
									<p>
										{vi
											? "Chưa đủ dữ liệu để gợi ý. Hãy khảo sát tại chỗ hoặc tăng bán kính."
											: "Too few recorded places to suggest a sector. Check on site or widen the radius."}
									</p>
								) : !ideas.length ? (
									<p>
										{vi
											? "Không có ngành nào đủ mẫu và có tỷ trọng thấp hơn toàn Huế."
											: "No sector with enough records has a lower share than in Huế overall."}
									</p>
								) : (
									<ul>
										{ideas.map(({ sector, local, city }) => (
											<li key={sector}>
												<strong>{discoveryLabel(sector, locale)}</strong>
												<span>
													{vi ? "Trong bán kính" : "Within radius"}:{" "}
													{share(local, localTotal)}
												</span>
												<span>
													{vi ? "Toàn Huế" : "Citywide"}:{" "}
													{share(city, cityTotal)}
												</span>
											</li>
										))}
									</ul>
								)}
							</div>
						),
					)}
					<p>
						{vi
							? "Tỷ trọng thấp có thể do bản đồ thiếu địa điểm, không chứng minh có nhu cầu. Hãy đếm khách qua lại và kiểm tra các cơ sở đang hoạt động trước khi quyết định."
							: "A lower share may reflect missing map records, not unmet demand. Count passers-by and check which businesses are open before deciding."}
					</p>
				</>
			)}
		</section>
	);
}
