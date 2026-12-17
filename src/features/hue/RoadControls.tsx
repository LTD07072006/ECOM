"use client";

import { useId, useMemo, useState } from "react";
import { SearchableSelect } from "../../components/SearchableSelect";
import type { Locale } from "../../lib/i18n/locale";
import { useLocale } from "../../lib/i18n/provider";
import type { Data, Selection } from "./model";
import {
	alleyArea,
	alleyZoom,
	clippedLengthMeters,
	crossingRoads,
	formatMeters,
	groupRoutes,
	initialRoads,
	nearbyPoints,
	nearbyRadii,
	onewayLabel,
	type RoadFilters,
	requiredZoom,
	roadKindCounts,
	roadKindLabel,
	roadProperties,
	roadWardCounts,
	routeOf,
	surfaceLabel,
	wardNames,
} from "./roads";

/** Routes listed at once; more than this means the filter needs narrowing. */
const listLimit = 20;

const vi = {
	title: "Đường phố, kiệt và ngõ",
	hint: "Lọc theo loại OpenStreetMap, tên và phường, xã. Loại OSM không phải phân cấp pháp lý.",
	hidden: "Lớp đường đang tắt. Bật lớp này để dùng bộ lọc.",
	nameLabel: "Tên đường, kiệt",
	namePlaceholder: "Ví dụ: Lê Lợi, Kiệt 27",
	kindLabel: "Loại đường",
	allKinds: "Mọi loại đường",
	wardLabel: "Phường, xã",
	allWards: "Mọi phường, xã",
	reset: "Xóa bộ lọc đường",
	matched: (segments: string, routes: string) =>
		`${segments} đoạn · ${routes} tuyến liên thông`,
	zoomHint: (zoom: string, alley: string) =>
		`Xem đường ở mức zoom ${zoom}. Nét đứt cho kiệt và ngõ từ zoom ${alley}.`,
	alleyAreaButton: (name: string, segments: string) =>
		`Đến vùng nhiều kiệt: ${name} (${segments} đoạn)`,
	resultsLabel: "Tuyến đường khớp bộ lọc",
	segmentsWord: "đoạn",
	empty: "Không đoạn nào khớp bộ lọc. Thử bỏ bớt điều kiện.",
	truncated: (rest: string) =>
		`Còn ${rest} tuyến nữa. Thu hẹp bộ lọc để xem hết.`,
	multiWard: (count: string) => `${count} phường, xã`,
	unnamed: "Đoạn chưa có tên",
	yes: "Có, theo tên",
	no: "Không",
	notRecorded: "Chưa ghi nhận",
	facts: {
		name: "Tên",
		kind: "Loại OSM",
		alley: "Kiệt, ngõ, ngách",
		oneway: "Chiều đi",
		lanes: "Số làn",
		surface: "Mặt đường",
		length: "Chiều dài đã cắt",
		wards: "Chia theo phường, xã",
		route: "Tuyến liên thông",
		crossings: "Đường giao cắt",
		nearby: "Điểm trong phạm vi",
		radius: "Bán kính đo tới tim đường",
	},
	noRoute: "Đoạn chưa có tên nên không gom thành tuyến.",
	noCrossings: "Không có đường cắt ngang trong lớp đang tải.",
	nearbyCount: (pois: string, companies: string) =>
		`${pois} địa điểm · ${companies} cơ sở kinh doanh`,
	noNearby: "Không có điểm nào trong bán kính này.",
};

const en: typeof vi = {
	title: "Streets, lanes and alleys",
	hint: "Filter by OpenStreetMap class, name and ward. An OSM class is not a legal road hierarchy.",
	hidden: "The roads layer is off. Turn it on to use these filters.",
	nameLabel: "Street or lane name",
	namePlaceholder: "For example: Lê Lợi, Kiệt 27",
	kindLabel: "Road class",
	allKinds: "All road classes",
	wardLabel: "Ward",
	allWards: "All wards",
	reset: "Clear road filters",
	matched: (segments: string, routes: string) =>
		`${segments} segments · ${routes} connected routes`,
	zoomHint: (zoom: string, alley: string) =>
		`View streets at zoom ${zoom}. Dashed alley lines appear at zoom ${alley}.`,
	alleyAreaButton: (name: string, segments: string) =>
		`Go to the alley area: ${name} (${segments} segments)`,
	resultsLabel: "Routes matching the filters",
	segmentsWord: "segments",
	empty: "No segment matches these filters. Try removing a condition.",
	truncated: (rest: string) =>
		`${rest} more routes. Narrow the filters to see them all.`,
	multiWard: (count: string) => `${count} wards`,
	unnamed: "Unnamed segment",
	yes: "Yes, by name",
	no: "No",
	notRecorded: "Not recorded",
	facts: {
		name: "Name",
		kind: "OSM class",
		alley: "Alley, lane, passage",
		oneway: "Direction",
		lanes: "Lanes",
		surface: "Surface",
		length: "Clipped length",
		wards: "Split by ward",
		route: "Connected route",
		crossings: "Crossing roads",
		nearby: "Points in range",
		radius: "Radius measured to the centre line",
	},
	noRoute: "This segment has no name, so it forms no route.",
	noCrossings: "No crossing road in the loaded layer.",
	nearbyCount: (pois: string, companies: string) =>
		`${pois} places · ${companies} business sites`,
	noNearby: "No point inside this radius.",
};

const copy: Record<Locale, typeof vi> = { vi, en };

export type RoadControlsProps = {
	data: Data;
	filters: RoadFilters;
	onChange: (next: RoadFilters) => void;
	onSelect: (next: Selection) => void;
	visible: boolean;
};

/**
 * Road filters and the route list. The parent owns the named-alley checkbox and
 * passes roads already narrowed by it, so every count here describes what the
 * map is showing.
 */
export function RoadControls({
	data,
	filters,
	onChange,
	onSelect,
	visible,
}: RoadControlsProps) {
	const locale = useLocale();
	const t = copy[locale];
	const fieldId = useId();
	const number = new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US");

	// Narrow, stable dependencies: the parent may rebuild its data object often.
	const roads = data.roads;
	const wards = data.wards;
	const routes = useMemo(() => groupRoutes({ roads }), [roads]);
	const kinds = useMemo(() => roadKindCounts({ roads }), [roads]);
	const wardCounts = useMemo(() => roadWardCounts({ roads }), [roads]);
	const names = useMemo(() => wardNames({ wards }), [wards]);
	const area = useMemo(() => alleyArea({ roads, wards }), [roads, wards]);

	const segments = roads?.features.length ?? 0;
	const listed = routes.slice(0, listLimit);
	const kindOptions = [
		{ value: "", label: t.allKinds },
		...kinds.map((entry) => ({
			value: entry.kind,
			label: `${roadKindLabel(entry.kind, locale)} (${number.format(entry.segments)})`,
		})),
	];
	const wardOptions = [
		{ value: "", label: t.allWards },
		...wardCounts.map((entry) => ({
			value: entry.code,
			label: `${names.get(entry.code) ?? entry.code} (${number.format(entry.segments)})`,
		})),
	];

	function wardLabel(route: (typeof routes)[number]): string {
		if (route.wards.length === 1)
			return names.get(route.wards[0]) ?? route.wards[0];
		return t.multiWard(number.format(route.wards.length));
	}

	return (
		<section className="hue-panel" aria-labelledby={`${fieldId}-heading`}>
			<h2 id={`${fieldId}-heading`}>{t.title}</h2>
			<p className="hue-hint">{t.hint}</p>
			{visible ? null : (
				<p className="hue-hint" role="status">
					{t.hidden}
				</p>
			)}

			<label className="hue-field" htmlFor={`${fieldId}-name`}>
				<span>{t.nameLabel}</span>
				<input
					id={`${fieldId}-name`}
					type="search"
					autoComplete="off"
					disabled={!visible}
					placeholder={t.namePlaceholder}
					value={filters.query}
					onChange={(event) =>
						onChange({ ...filters, query: event.target.value })
					}
				/>
			</label>

			<SearchableSelect
				label={t.kindLabel}
				options={kindOptions}
				value={filters.kind}
				disabled={!visible}
				onChange={(kind) => onChange({ ...filters, kind })}
				onClear={() => onChange({ ...filters, kind: "" })}
			/>
			<SearchableSelect
				label={t.wardLabel}
				options={wardOptions}
				value={filters.ward}
				disabled={!visible}
				onChange={(ward) => onChange({ ...filters, ward })}
				onClear={() => onChange({ ...filters, ward: "" })}
			/>

			{filters.kind || filters.query || filters.ward ? (
				<button
					type="button"
					className="hue-clear"
					disabled={!visible}
					onClick={() => onChange(initialRoads)}
				>
					{t.reset}
				</button>
			) : null}

			<p className="hue-hint" role="status">
				{t.matched(number.format(segments), number.format(routes.length))}
			</p>
			<p className="hue-hint">
				{t.zoomHint(String(requiredZoom({ roads })), String(alleyZoom))}
			</p>

			{area ? (
				<button
					type="button"
					className="hue-clear"
					disabled={!visible || !area.sample}
					onClick={() =>
						area.sample && onSelect({ dataset: "roads", feature: area.sample })
					}
				>
					{t.alleyAreaButton(area.name, number.format(area.segments))}
				</button>
			) : null}

			{listed.length ? (
				<ul className="hue-results" aria-label={t.resultsLabel}>
					{listed.map((route) => (
						<li key={route.key}>
							<button
								type="button"
								disabled={!visible}
								onClick={() =>
									onSelect({ dataset: "roads", feature: route.representative })
								}
							>
								<span className="hue-result-name">{route.name}</span>
								<span className="hue-result-detail">
									{[
										roadKindLabel(route.kind, locale),
										`${number.format(route.segments.length)} ${t.segmentsWord}`,
										formatMeters(route.lengthMeters, locale),
										wardLabel(route),
									].join(" · ")}
								</span>
							</button>
						</li>
					))}
				</ul>
			) : (
				<p className="hue-hint">{t.empty}</p>
			)}
			{routes.length > listed.length ? (
				<p className="hue-hint">
					{t.truncated(number.format(routes.length - listed.length))}
				</p>
			) : null}
		</section>
	);
}

/**
 * One road segment: its OSM tags, clipped length per ward, the connected route
 * it belongs to, crossing roads and the POIs/companies within 100/250/500 m.
 */
export function RoadDetail({
	onSelect,
	selection,
	data,
}: {
	selection: Selection | null;
	onSelect?: (selection: Selection) => void;
	data: Data;
}) {
	const locale = useLocale();
	const t = copy[locale];
	const [radius, setRadius] = useState(nearbyRadii[0]);
	const roads = data.roads;
	const routes = useMemo(() => groupRoutes({ roads }), [roads]);
	const names = useMemo(() => wardNames({ wards: data.wards }), [data.wards]);
	const feature = selection?.dataset === "roads" ? selection.feature : null;
	const crossings = useMemo(
		() => (feature ? crossingRoads({ roads }, feature, 8) : []),
		[roads, feature],
	);
	const nearby = useMemo(
		() =>
			feature
				? nearbyPoints(
						{ pois: data.pois, companies: data.companies },
						feature,
						radius,
					)
				: [],
		[data.pois, data.companies, feature, radius],
	);

	if (!feature) return null;
	const props = roadProperties(feature);
	const route = routeOf(routes, feature);
	const wardRows = Object.entries(props.wardMeters).sort(
		([codeA, a], [codeB, b]) => b - a || codeA.localeCompare(codeB),
	);
	const places = nearby.filter((item) => item.dataset === "pois");
	const companies = nearby.filter((item) => item.dataset === "companies");
	const number = new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US");

	return (
		<dl className="hue-facts">
			<div>
				<dt>{t.facts.name}</dt>
				<dd>{props.name || t.unnamed}</dd>
			</div>
			<div>
				<dt>{t.facts.kind}</dt>
				<dd>
					{roadKindLabel(props.kind, locale)}
					{props.kind ? ` (${props.kind})` : ""}
				</dd>
			</div>
			<div>
				<dt>{t.facts.alley}</dt>
				<dd>{props.alley ? t.yes : t.no}</dd>
			</div>
			{props.oneway ? (
				<div>
					<dt>{t.facts.oneway}</dt>
					<dd>{onewayLabel(props.oneway, locale)}</dd>
				</div>
			) : null}
			{props.lanes ? (
				<div>
					<dt>{t.facts.lanes}</dt>
					<dd>{props.lanes}</dd>
				</div>
			) : null}
			{props.surface ? (
				<div>
					<dt>{t.facts.surface}</dt>
					<dd>{surfaceLabel(props.surface, locale)}</dd>
				</div>
			) : null}
			<div>
				<dt>{t.facts.length}</dt>
				<dd>{formatMeters(clippedLengthMeters(feature), locale)}</dd>
			</div>
			{wardRows.length ? (
				<div>
					<dt>{t.facts.wards}</dt>
					<dd>
						{wardRows
							.map(
								([code, meters]) =>
									`${names.get(code) ?? code}: ${formatMeters(meters, locale)}`,
							)
							.join(" · ")}
					</dd>
				</div>
			) : null}
			<div>
				<dt>{t.facts.route}</dt>
				<dd>
					{route
						? [
								`${number.format(route.segments.length)} ${t.segmentsWord}`,
								formatMeters(route.lengthMeters, locale),
							].join(" · ")
						: t.noRoute}
					{route && route.segments.length > 1 && onSelect && (
						<details>
							<summary>
								{locale === "vi" ? "Xem từng đoạn" : "Inspect segments"}
							</summary>
							{route.segments.map((segment) => {
								const id = roadProperties(segment).id;
								return (
									<button
										key={id}
										className="hue-clear"
										type="button"
										aria-pressed={props.id === id}
										onClick={() =>
											onSelect({ dataset: "roads", feature: segment })
										}
									>
										{id} · {formatMeters(clippedLengthMeters(segment), locale)}
									</button>
								);
							})}
						</details>
					)}
				</dd>
			</div>
			<div>
				<dt>{t.facts.crossings}</dt>
				<dd>
					{crossings.length
						? crossings
								.map(
									(item) =>
										roadProperties(item).name ||
										roadKindLabel(roadProperties(item).kind, locale),
								)
								.join(" · ")
						: t.noCrossings}
				</dd>
			</div>
			<div>
				<dt>{t.facts.radius}</dt>
				<dd>
					<span
						className="hue-road-radii"
						role="group"
						aria-label={t.facts.radius}
					>
						{nearbyRadii.map((value) => (
							<button
								key={value}
								type="button"
								aria-pressed={value === radius}
								onClick={() => setRadius(value)}
							>
								{value} m
							</button>
						))}
					</span>
				</dd>
			</div>
			<div>
				<dt>{t.facts.nearby}</dt>
				<dd>
					{nearby.length
						? [
								t.nearbyCount(
									number.format(places.length),
									number.format(companies.length),
								),
								nearby
									.slice(0, 5)
									.map(
										(item) =>
											`${item.name || item.kind || item.ward} (${formatMeters(item.meters, locale)})`,
									)
									.join(", "),
							].join(" · ")
						: t.noNearby}
				</dd>
			</div>
		</dl>
	);
}
