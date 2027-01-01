import { useMemo } from "react";
import { discoveryLabel } from "../discovery-sectors";
import { centerName } from "./customers-analysis";
import type { StudyProps } from "./study";
import styles from "./WhatToOpen.module.css";
import { compareSectors, minimumSample, minimumSector } from "./what-to-open";

export function WhatToOpen({ data, scope, locale }: StudyProps) {
	const { centers, radiusKm } = scope;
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
		<section className={`study-section ${styles.study}`}>
			<h2>{vi ? "Nên mở gì ở đây?" : "What should I open here?"}</h2>
			{!centers.length ? (
				<p>
					{vi
						? "Chọn một điểm trên bản đồ để so sánh các ngành quanh đó với toàn thành phố Huế."
						: "Select a point on the map to compare nearby sectors with Huế citywide."}
				</p>
			) : (
				<>
					<p>
						{vi
							? `So sánh tỷ trọng từng ngành trong số địa điểm đã phân ngành. Chỉ xét khu vực có ít nhất ${minimumSample} địa điểm và ngành có ít nhất ${minimumSector} địa điểm trong bán kính. Ưu tiên tối đa ba ngành có tỷ trọng thấp hơn toàn Huế nhiều nhất.`
							: `Shares use places with a recorded sector. We require at least ${minimumSample} places in the radius and ${minimumSector} in a sector. Up to three sectors are shown, starting with the largest shortfall in share compared with Huế.`}
					</p>
					{results.map(({ localTotal, cityTotal, ideas }, index) => (
						<div className={styles.site} key={centerName(index)}>
							<h3>
								{vi ? "Tâm" : "Centre"} {centerName(index)} ·{" "}
								{number.format(radiusKm)} km · {number.format(localTotal)}{" "}
								{vi ? "địa điểm" : "places"}
							</h3>
							{localTotal < minimumSample ? (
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
												{vi ? "Toàn Huế" : "Citywide"}: {share(city, cityTotal)}
											</span>
										</li>
									))}
								</ul>
							)}
						</div>
					))}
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
