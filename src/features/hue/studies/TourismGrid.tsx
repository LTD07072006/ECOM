import { useMemo, useState } from "react";
import type { StudyProps } from "./study";
import styles from "./TourismGrid.module.css";
import { tourismGrid } from "./tourism-grid";

export function TourismGrid({ data, locale }: StudyProps) {
	const vi = locale === "vi";
	const { cells, coverage } = useMemo(
		() => tourismGrid(data.pois?.features ?? []),
		[data.pois],
	);
	const [selected, select] = useState("");
	const active = cells.find((cell) => cell.id === selected) ?? cells[0];
	const labels = vi
		? {
				lodging: "Lưu trú",
				cafe: "Cà phê",
				food: "Ăn uống khác",
				pharmacy: "Nhà thuốc",
			}
		: {
				lodging: "Lodging",
				cafe: "Cafés",
				food: "Other food & drink",
				pharmacy: "Pharmacies",
			};
	const categories = ["lodging", "cafe", "food", "pharmacy"] as const;
	const missing = categories
		.filter((key) => !coverage[key])
		.map((key) => labels[key]);
	return (
		<section
			className={`study-section ${styles.study}`}
			id="hue-customers-tourism"
		>
			<h2>{vi ? "Du lịch" : "Tourism"}</h2>
			<p>
				{vi
					? "Xếp các ô vuông 400 × 400 m theo số điểm lưu trú trong toàn bộ dữ liệu Huế. Số điểm không cho biết lượng khách hay nhu cầu."
					: "400 × 400 m squares across the Huế dataset, ranked by recorded lodging places. Counts do not measure visitors or demand."}
			</p>
			{!data.pois ? (
				<p>{vi ? "Chưa tải dữ liệu địa điểm." : "Place data not loaded."}</p>
			) : (
				<>
					{missing.length > 0 && (
						<p>
							{vi
								? "Chưa có dữ liệu trong lớp điểm (—): "
								: "No records in the layer (—): "}
							{missing.join(", ")}.
						</p>
					)}
					{active && (
						<>
							<p>
								{vi
									? "0 là không ghi nhận điểm trong ô, không có nghĩa là ngoài thực địa không có."
									: "0 means no record in this square, not confirmed absence on the ground."}
							</p>
							<div className={styles.list}>
								{cells.map((cell, index) => (
									<button
										type="button"
										key={cell.id}
										aria-pressed={active === cell}
										onClick={() => select(cell.id)}
									>
										<strong>
											{index + 1}.{" "}
											{cell.place ||
												`${cell.center.lat.toFixed(4)}, ${cell.center.lon.toFixed(4)}`}
										</strong>
										{categories.map((key) => (
											<span key={key}>
												{labels[key]} <b>{coverage[key] ? cell[key] : "—"}</b>
											</span>
										))}
									</button>
								))}
							</div>
							<div aria-live="polite" className={styles.detail}>
								<span>
									{vi ? "Tâm ô" : "Square centre"}{" "}
									{active.center.lat.toFixed(5)}, {active.center.lon.toFixed(5)}{" "}
									· {active.place}
								</span>
								<a
									target="_blank"
									rel="noreferrer"
									href={`https://www.openstreetmap.org/?mlat=${active.center.lat}&mlon=${active.center.lon}#map=16/${active.center.lat}/${active.center.lon}`}
								>
									{vi
										? "Mở tâm ô trên OpenStreetMap"
										: "Open square centre on OpenStreetMap"}{" "}
									↗
								</a>
							</div>
						</>
					)}
				</>
			)}
		</section>
	);
}
