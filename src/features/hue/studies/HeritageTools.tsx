import { useEffect, useState } from "react";
import type { Locale } from "../../../lib/i18n/locale";
import { FLOOD_RISK_NOTES } from "../case-study-data";
import { crafts, places } from "../craft-atlas";
import { dishes } from "../food-survey";
import { festivalEvents, heritageListing, vnToday } from "../heritage-calendar";
import type { Data } from "../model";
import type { Sight } from "../sights-data";
import styles from "./Heritage.module.css";
import {
	defaultHeritageRadiusKm,
	heritageFacets,
	heritageGates,
	heritageGroups,
	heritageProcedures,
	heritageStops,
	heritageTimeline,
} from "./heritage-study";
import {
	type HeritageToolSectionId,
	heritageToolSectionIds,
} from "./heritage-tools";
import { StudyAI } from "./StudyAI";

const sections = {
	"heritage-counts": { vi: "Phân tích quanh điểm", en: "Around a point" },
	"heritage-timeline": { vi: "Lịch 12 tháng", en: "12-month calendar" },
	"heritage-crafts": { vi: "Làng nghề & Ẩm thực", en: "Crafts & food" },
	"heritage-support": { vi: "Tư liệu & Hỗ trợ", en: "Records & support" },
	"heritage-ai": { vi: "Trợ lý AI", en: "AI assistant" },
};

type Props = {
	locale: Locale;
	section: HeritageToolSectionId | null;
	onSection: (id: HeritageToolSectionId) => void;
	onClose: () => void;
	onDiscover: () => void;
	selected: Sight | null;
	data: Data;
	missing: readonly ("pois" | "wards" | "companies")[];
	retry: () => void;
	onlineBasemap: boolean;
};

function AroundSight({
	locale,
	selected,
	data,
}: Pick<Props, "locale" | "selected" | "data">) {
	const vi = locale === "vi";
	if (!selected)
		return (
			<p>
				{vi
					? "Chọn một địa danh trên bản đồ để xem các điểm trong bán kính 2 km."
					: "Select a sight on the map to see places within 2 km."}
			</p>
		);
	const facets = heritageFacets(data, selected, defaultHeritageRadiusKm);
	const stops = heritageStops(data, selected, defaultHeritageRadiusKm);
	return (
		<>
			<h4>{selected.name[locale]}</h4>
			<p>{heritageGates.circleNotBoundary[locale]}</p>
			<table>
				<thead>
					<tr>
						<th scope="col">{vi ? "Nhóm" : "Group"}</th>
						<th scope="col">{vi ? "Trong 2 km" : "Within 2 km"}</th>
						<th scope="col">{vi ? "Toàn lớp" : "All"}</th>
					</tr>
				</thead>
				<tbody>
					{facets.map((facet, index) =>
						facet.unavailable === "roads" ? null : (
							<tr key={facet.id}>
								<th scope="row">{heritageGroups[index].label[locale]}</th>
								<td>{facet.inside ?? "—"}</td>
								<td>{facet.total ?? "—"}</td>
							</tr>
						),
					)}
				</tbody>
			</table>
			<p>
				{vi
					? "Cơ sở dịch vụ du lịch trong mẫu, trong 2 km"
					: "Sample travel services within 2 km"}
				: {stops.travel ?? "—"}
			</p>
			{stops.places.length > 0 && (
				<>
					<h4>{vi ? "Điểm gần nhất theo nhóm" : "Nearest places by group"}</h4>
					<ul>
						{stops.places.map((place) => (
							<li key={place.group}>
								{place.name} · {Math.round(place.km * 1000)} m
							</li>
						))}
					</ul>
				</>
			)}
		</>
	);
}

function parseFloodDaysDraft(draft: string): number {
	const trimmed = draft.trim();
	if (trimmed === "") return 0;
	const next = Number(trimmed);
	return Number.isFinite(next)
		? Math.max(0, Math.min(15, Math.trunc(next)))
		: 0;
}

function parseFloodOrderDeltaDraft(draft: string): number {
	const trimmed = draft.trim();
	if (trimmed === "" || trimmed === "-" || trimmed === "+") return 0;
	const next = Number(trimmed);
	return Number.isFinite(next)
		? Math.max(-50, Math.min(20, Math.round(next)))
		: 0;
}

function Calendar({ locale, data }: Pick<Props, "locale" | "data">) {
	const [today, setToday] = useState<string | null>(null);
	const [floodDaysDraft, setFloodDaysDraft] = useState("7");
	const [floodOrderDeltaDraft, setFloodOrderDeltaDraft] = useState("0");
	const floodDays = parseFloodDaysDraft(floodDaysDraft);
	const floodOrderDeltaPct = parseFloodOrderDeltaDraft(floodOrderDeltaDraft);
	useEffect(() => setToday(vnToday(new Date())), []);
	const timeline = heritageTimeline(festivalEvents, data, today);
	const vi = locale === "vi";
	const openDaysAfter = Math.max(1, 30 - floodDays);
	const compareHref = `/hue/compare?tab=finance&floodDays=${floodDays}${
		floodOrderDeltaPct !== 0 ? `&floodOrderDeltaPct=${floodOrderDeltaPct}` : ""
	}`;
	const meterFormat = new Intl.NumberFormat(vi ? "vi-VN" : "en-US", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	});
	return (
		<>
			<div data-testid="heritage-flood-risk">
				<h4>
					{vi
						? "Rủi ro mùa vụ & ngập lụt (T10–T11)"
						: "Seasonal & flood risk (Oct–Nov)"}
				</h4>
				<p>
					<strong>
						{vi ? "Lịch sử ngập lụt:" : "Historical flood records:"}
					</strong>{" "}
					{FLOOD_RISK_NOTES.reserveRecommendation[locale]}
				</p>
				<ul>
					{FLOOD_RISK_NOTES.events.map((event) => (
						<li key={event.period}>
							<strong>
								{event.period} · {event.station} ·{" "}
								{meterFormat.format(event.peakMeters)} m
							</strong>
							<br />
							{event.detail[locale]}{" "}
							{event.sources.map((source, idx) => (
								<span key={source.url}>
									{idx > 0 ? " · " : ""}
									<a
										href={source.url}
										target="_blank"
										rel="noopener noreferrer"
									>
										{source.label}
									</a>
								</span>
							))}
						</li>
					))}
				</ul>
				<div>
					<p>
						<strong>
							{vi ? "Mô phỏng kịch bản mưa lũ:" : "Flood scenario simulator:"}
						</strong>
					</p>
					<label>
						{vi
							? "Số ngày gián đoạn do mưa lũ (0–15 ngày)"
							: "Flood disruption days (0–15)"}
						<input
							type="number"
							min={0}
							max={15}
							step={1}
							value={floodDaysDraft}
							onChange={(event) => setFloodDaysDraft(event.target.value)}
							onBlur={() =>
								setFloodDaysDraft(String(parseFloodDaysDraft(floodDaysDraft)))
							}
						/>
					</label>
					<p data-testid="heritage-flood-open-days">
						{vi
							? `30 → ${openDaysAfter} ngày mở cửa/tháng (định phí giữ nguyên)`
							: `30 → ${openDaysAfter} open days/month (fixed cost unchanged)`}
					</p>
					<label>
						{vi
							? "Biến động đơn/ngày còn lại (% từ −50 đến +20)"
							: "Daily order delta on open days (% from −50 to +20)"}
						<input
							type="number"
							min={-50}
							max={20}
							step={5}
							value={floodOrderDeltaDraft}
							onChange={(event) => setFloodOrderDeltaDraft(event.target.value)}
							onBlur={() =>
								setFloodOrderDeltaDraft(
									String(parseFloodOrderDeltaDraft(floodOrderDeltaDraft)),
								)
							}
						/>
					</label>
					<p>
						<a href={compareHref} data-testid="heritage-flood-compare-link">
							{vi
								? "Mở kịch bản trong Tài chính so sánh"
								: "Open scenario in Compare Finance"}
						</a>
					</p>
				</div>
			</div>
			{timeline.bands.map((band) => (
				<div key={band.year}>
					<h4>{band.year}</h4>
					{band.months.map((month) => (
						<details key={month.key}>
							<summary>
								{month.label[locale]} ({month.entries.length})
							</summary>
							{month.entries.length ? (
								<ul>
									{month.entries.map(({ event }) => (
										<li key={event.id}>
											<strong>{event.title[locale]}</strong>
											<br />
											{event.startsOn} – {event.endsOn} · {event.venue[locale]}
											{event.sources.map((source) => (
												<p key={source.url}>
													<a
														href={source.url}
														target="_blank"
														rel="noopener noreferrer"
													>
														{source.label[locale]}
													</a>
												</p>
											))}
										</li>
									))}
								</ul>
							) : (
								<p>
									{vi
										? "Chưa có sự kiện trong dữ liệu đã công bố."
										: "No events in the published data."}
								</p>
							)}
						</details>
					))}
				</div>
			))}
		</>
	);
}

export function HeritageTools({
	locale,
	section,
	onSection,
	onClose,
	onDiscover,
	selected,
	data,
	missing,
	retry,
	onlineBasemap,
}: Props) {
	const vi = locale === "vi";
	const heading = vi ? "Công cụ nghiên cứu" : "Research tools";
	const names = {
		pois: "POI",
		wards: vi ? "phường, xã" : "wards",
		companies: vi ? "cơ sở kinh doanh mẫu" : "sample businesses",
	};
	return (
		<div className={styles.heritageDrawer} role="region" aria-label={heading}>
			<div className={styles.drawerHeader}>
				<h2>{heading}</h2>
				<button
					type="button"
					onClick={onClose}
					aria-label={vi ? "Đóng ngăn công cụ" : "Close tools"}
				>
					×
				</button>
			</div>
			<nav aria-label={heading}>
				{heritageToolSectionIds.map((id) => (
					<a
						key={id}
						href={`#${id}`}
						aria-current={section === id ? "location" : undefined}
						onClick={(event) => {
							event.preventDefault();
							onSection(id);
							window.history.replaceState(
								window.history.state,
								"",
								event.currentTarget.hash,
							);
						}}
					>
						{sections[id][locale]}
					</a>
				))}
			</nav>
			{missing.length > 0 ? (
				<p role="status">
					{vi ? "Không tải được" : "Could not load"}:{" "}
					{missing.map((key) => names[key]).join(", ")}.{" "}
					<button type="button" onClick={retry}>
						{vi ? "Thử lại" : "Retry"}
					</button>
				</p>
			) : (
				!data.pois && (
					<div className="skeleton-stack" role="status">
						<span className="sr-only">
							{vi ? "Đang tải dữ liệu…" : "Loading data…"}
						</span>
						<div className="skeleton skeleton-field" />
						<div className="skeleton skeleton-line skeleton-line--short" />
					</div>
				)
			)}
			{section && (
				<section id={section} aria-label={sections[section][locale]}>
					<h3>{sections[section][locale]}</h3>
					{section === "heritage-counts" && (
						<AroundSight locale={locale} data={data} selected={selected} />
					)}
					{section === "heritage-timeline" && (
						<Calendar locale={locale} data={data} />
					)}
					{section === "heritage-crafts" && (
						<>
							<p>{heritageGates.craftsNotWorkshops[locale]}</p>
							<ul>
								{crafts.map((craft) => (
									<li key={craft.id}>
										{craft.source ? (
											<a
												href={craft.source.url}
												target="_blank"
												rel="noopener noreferrer"
											>
												{craft.name[locale]}
											</a>
										) : (
											craft.name[locale]
										)}
										{places
											.filter((place) => place.craftId === craft.id)
											.map((place) => (
												<p key={place.id}>{place.name}</p>
											))}
									</li>
								))}
							</ul>
							<h4>{vi ? "Món ăn Huế" : "Huế dishes"}</h4>
							<p>{dishes.map((dish) => dish[locale]).join(" · ")}</p>
						</>
					)}
					{section === "heritage-support" && (
						<>
							<a
								href={heritageListing.url}
								target="_blank"
								rel="noopener noreferrer"
							>
								{heritageListing.label[locale]} · UNESCO{" "}
								{heritageListing.inscribed}
							</a>
							<p>{heritageListing.note[locale]}</p>
							{heritageProcedures.map((item) => (
								<details key={item.id}>
									<summary>{item.topic[locale]}</summary>
									<p>{item.question[locale]}</p>
									<p>{item.note[locale]}</p>
									<a href={item.url} target="_blank" rel="noopener noreferrer">
										{item.agency[locale]}
									</a>{" "}
									· {item.checkedOn ?? (vi ? "Chưa xác minh" : "Unverified")}
								</details>
							))}
						</>
					)}
					{section === "heritage-ai" && (
						<StudyAI
							page="heritage"
							embedded
							locale={locale}
							data={data}
							onlineBasemap={onlineBasemap}
							scope={{
								centers: selected
									? [{ lon: selected.lon, lat: selected.lat }]
									: [],
								wards: selected ? [selected.ward] : [],
								industry: "cafe",
								radiusKm: defaultHeritageRadiusKm,
							}}
						/>
					)}
				</section>
			)}
			<div className={styles.drawerLinks}>
				<button type="button" onClick={onDiscover}>
					{vi ? "Khám phá" : "Explore"}
				</button>
				<a href="/hue#discover-food">
					{vi ? "Ẩm thực và làng nghề" : "Food and crafts"}
				</a>
				<a href="/hue/fieldwork">{vi ? "Thực địa" : "Fieldwork"}</a>
			</div>
		</div>
	);
}
