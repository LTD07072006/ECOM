"use client";

import { useMemo, useState } from "react";
import { useLocale } from "../../lib/i18n/provider";
import type { Data, Selection } from "./model";
import {
	clampBinCount,
	formatWardNumber,
	formatWardValue,
	initialWards,
	isWardOpacityManual,
	type WardAdminType,
	type WardBinMode,
	type WardBucket,
	type WardFilters,
	type WardMetric,
	wardMetric,
	wardMetrics,
	wardMissingColor,
	wardNeighbours,
	wardRank,
	wardScopeCsv,
	wardValue,
	wardView,
} from "./wards";
import { featureProperties } from "./workspace-data";
import { normalizeText } from "./workspace-search";

const COPY = {
	vi: {
		scope: "Phạm vi phường, xã",
		adminLegend: "Loại đơn vị hành chính",
		admin: { all: "Tất cả", ward: "Phường", commune: "Xã" },
		filterLabel: "Lọc danh sách theo mã hoặc tên",
		filterPlaceholder: "Ví dụ: 19753, Phú Xuân",
		selectVisible: "Chọn tất cả đang hiện",
		clearSelection: "Bỏ chọn",
		isolate: "Chỉ hiển thị vùng đã chọn",
		isolateHint:
			"Bỏ trống lựa chọn thì phạm vi trở lại toàn thành phố. Chọn một phường, xã cũng mở chi tiết của phường, xã đó.",
		opacity: "Độ đục màu tô phường, xã",
		opacityAuto: "Tự động",
		opacityResetAria: "Khôi phục độ đục tự động theo mức zoom",
		reset: "Về toàn thành phố",
		noRows: "Không có phường, xã khớp bộ lọc.",
		metricLabel: "Chỉ tiêu tô màu",
		classesLabel: "Số khoảng",
		classCount: (count: number) => `${count} khoảng`,
		modeLegend: "Cách chia khoảng",
		modeEqual: "Chia đều",
		modeQuantile: "Phân vị",
		legend: (label: string) => `Chú giải: ${label}`,
		legendHint:
			"Bấm một khoảng để chỉ giữ các địa bàn trong khoảng đó. Màu riêng đánh dấu địa bàn chưa có số liệu.",
		bucket: (from: string, to: string) =>
			from === to ? from : `${from}–${to}`,
		emptyBucket: "Không có địa bàn trong khoảng này",
		bucketWards: (count: number) => `${count} địa bàn`,
		missing: (count: number) => `Chưa có dữ liệu · ${count} địa bàn`,
		clearBins: "Bỏ lọc khoảng",
		exportCsv: "Xuất bảng CSV",
		scopeStatus: (
			included: number,
			total: number,
			selected: number,
			pois: number,
			companies: number,
		) =>
			`${included}/${total} phường, xã · ${selected} đang chọn · ${pois} POI · ${companies} cơ sở kinh doanh trong phạm vi`,
		focused: (name: string) => `Đang xem: ${name}`,
		detailHeading: "Chi tiết địa bàn",
		detailCode: "Mã phường, xã",
		detailPeriod: "Kỳ dữ liệu",
		detailClass: "Khoảng chú giải",
		detailRank: "Hạng theo chỉ tiêu",
		detailRankValue: (rank: number, total: number) => `${rank}/${total}`,
		detailNoRank: "Chưa đủ dữ liệu để xếp hạng",
		detailPopulation: "Dân số hồ sơ",
		detailArea: "Diện tích hồ sơ",
		detailDensity: "Mật độ dân số",
		detailPois: "Điểm dịch vụ trong phạm vi",
		detailCompanies: "Cơ sở kinh doanh trong mẫu",
		detailRoads: "Chiều dài đường đã cắt",
		detailNeighbours: "Phường, xã giáp ranh",
		detailNeighboursValue: (count: number, names: string) =>
			`${count} đơn vị: ${names}`,
		detailNoNeighbours: "Không xác định được vùng giáp ranh",
		detailMissing: "Chưa có số liệu cho chỉ tiêu này, không phải giá trị 0.",
		detailNoPoints: "Chưa có điểm trong mẫu",
		detailLimit:
			"Các cơ sở lấy từ OpenStreetMap và Overture Places, không phải danh bạ đăng ký kinh doanh.",
	},
	en: {
		scope: "Ward and commune scope",
		adminLegend: "Administrative unit type",
		admin: { all: "All", ward: "Ward", commune: "Commune" },
		filterLabel: "Filter the list by code or name",
		filterPlaceholder: "For example: 19753, Phu Xuan",
		selectVisible: "Select all shown",
		clearSelection: "Clear selection",
		isolate: "Show only selected units",
		isolateHint:
			"With nothing selected the scope returns to the whole city. Selecting a unit also opens its detail.",
		opacity: "Ward fill opacity",
		opacityAuto: "Auto",
		opacityResetAria: "Reset opacity to zoom-auto",
		reset: "Back to the whole city",
		noRows: "No ward matches these filters.",
		metricLabel: "Fill metric",
		classesLabel: "Number of classes",
		classCount: (count: number) => `${count} classes`,
		modeLegend: "Class breaks",
		modeEqual: "Equal interval",
		modeQuantile: "Quantile",
		legend: (label: string) => `Legend: ${label}`,
		legendHint:
			"Click a class to keep only the units inside it. A separate colour marks units with no figure.",
		bucket: (from: string, to: string) =>
			from === to ? from : `${from}–${to}`,
		emptyBucket: "No unit in this class",
		bucketWards: (count: number) =>
			`${count} ${count === 1 ? "unit" : "units"}`,
		missing: (count: number) =>
			`No data · ${count} ${count === 1 ? "unit" : "units"}`,
		clearBins: "Clear class filter",
		exportCsv: "Export CSV table",
		scopeStatus: (
			included: number,
			total: number,
			selected: number,
			pois: number,
			companies: number,
		) =>
			`${included}/${total} wards · ${selected} selected · ${pois} POI · ${companies} business sites in scope`,
		focused: (name: string) => `Current: ${name}`,
		detailHeading: "Unit detail",
		detailCode: "Ward code",
		detailPeriod: "Data period",
		detailClass: "Legend class",
		detailRank: "Rank on this metric",
		detailRankValue: (rank: number, total: number) => `${rank}/${total}`,
		detailNoRank: "Not enough data to rank",
		detailPopulation: "Profile population",
		detailArea: "Profile area",
		detailDensity: "Population density",
		detailPois: "Service places in scope",
		detailCompanies: "Business sites in the sample",
		detailRoads: "Clipped road length",
		detailNeighbours: "Neighbouring units",
		detailNeighboursValue: (count: number, names: string) =>
			`${count} units: ${names}`,
		detailNoNeighbours: "Neighbouring units could not be determined",
		detailMissing: "No figure for this metric — not a measured zero.",
		detailNoPoints: "No published point in this unit",
		detailLimit:
			"Sites come from OpenStreetMap and Overture Places, not a business register.",
	},
} as const;

function bucketLabel(
	bucket: WardBucket,
	metric: WardMetric,
	locale: "vi" | "en",
	copy: (typeof COPY)["vi"] | (typeof COPY)["en"],
): string {
	if (bucket.count === 0) return copy.emptyBucket;
	const from = formatWardNumber(bucket.from, metric.decimals, locale);
	const to = formatWardNumber(bucket.to, metric.decimals, locale);
	return copy.bucket(from, to);
}

function wardSelection(data: Data, code: string): Selection | null {
	const feature = data.wards?.features.find((entry) => {
		const props = featureProperties(entry);
		return (props.code || props.id) === code;
	});
	return feature ? { dataset: "wards", feature } : null;
}

export type WardControlsProps = {
	showLegend?: boolean;
	filterLabel?: string;
	data: Data;
	filters: WardFilters;
	onChange: (next: WardFilters) => void;
	selection: Selection | null;
	onSelect: (next: Selection | null) => void;
	/** True when VIETMAP auto-interpolated opacity is active (unless manually overridden). */
	vietmapAutoOpacity?: boolean;
	/** Effective resolved opacity from display policy (used when `vietmapAutoOpacity` is active). */
	effectiveOpacity?: number;
	/** Optional handler to restore zoom-auto opacity mode. */
	onResetOpacityAuto?: () => void;
};

function clampSliderOpacity(value: number): number {
	if (!Number.isFinite(value)) return initialWards.opacity;
	return Math.min(1, Math.max(0, value));
}

export function WardControls({
	data,
	filters,
	onChange,
	selection,
	onSelect,
	showLegend = true,
	filterLabel,
	vietmapAutoOpacity = false,
	effectiveOpacity,
	onResetOpacityAuto,
}: WardControlsProps) {
	const locale = useLocale();
	const copy = COPY[locale];
	const view = useMemo(() => wardView(data, filters), [data, filters]);
	const [query, setQuery] = useState("");

	const needle = normalizeText(query);
	const rows = view.records
		.filter(
			(record) => filters.admin === "all" || record.admin === filters.admin,
		)
		.filter(
			(record) =>
				!needle ||
				record.code.includes(query.trim()) ||
				normalizeText(record.name).includes(needle),
		)
		.sort((a, b) => a.name.localeCompare(b.name, "vi"));

	const focusedCode =
		selection?.dataset === "wards"
			? featureProperties(selection.feature).code
			: null;
	const focusedName = focusedCode
		? (view.records.find((record) => record.code === focusedCode)?.name ?? null)
		: null;

	const opacityManual = isWardOpacityManual(filters);
	const autoOpacityActive = Boolean(vietmapAutoOpacity) && !opacityManual;
	const sliderOpacity =
		autoOpacityActive &&
		typeof effectiveOpacity === "number" &&
		Number.isFinite(effectiveOpacity)
			? clampSliderOpacity(effectiveOpacity)
			: clampSliderOpacity(filters.opacity);

	const bins = filters.bins;
	const toggleCode = (code: string) => {
		const active = filters.codes.includes(code);
		onChange({
			...filters,
			codes: active
				? filters.codes.filter((entry) => entry !== code)
				: [...filters.codes, code],
		});
		// Selecting a unit is also the focus action for the map and the detail card.
		if (!active) {
			const next = wardSelection(data, code);
			if (next) onSelect(next);
		} else if (focusedCode === code) onSelect(null);
	};
	const toggleBin = (index: number) => {
		onChange({
			...filters,
			bins: bins.includes(index)
				? bins.filter((entry) => entry !== index)
				: [...bins, index],
		});
	};
	const exportCsv = () => {
		const csv = wardScopeCsv(view, locale, filterLabel);
		const url = URL.createObjectURL(
			new Blob([csv], { type: "text/csv;charset=utf-8" }),
		);
		const link = document.createElement("a");
		link.href = url;
		link.download = `hue-wards-${view.metric.key}.csv`;
		link.click();
		URL.revokeObjectURL(url);
	};

	return (
		<>
			<section className="hue-panel" aria-labelledby="hue-ward-scope-heading">
				<h2 id="hue-ward-scope-heading">{copy.scope}</h2>
				<fieldset className="hue-toggles">
					<legend className="hue-hint">{copy.adminLegend}</legend>
					{(["all", "ward", "commune"] as WardAdminType[]).map((admin) => (
						<label key={admin} className="hue-toggle">
							<input
								type="radio"
								name="hue-ward-admin"
								checked={filters.admin === admin}
								onChange={() => onChange({ ...filters, admin })}
							/>
							<span>{copy.admin[admin]}</span>
						</label>
					))}
				</fieldset>
				<label className="hue-field" htmlFor="hue-ward-filter">
					<span>{copy.filterLabel}</span>
					<input
						id="hue-ward-filter"
						type="search"
						autoComplete="off"
						placeholder={copy.filterPlaceholder}
						value={query}
						onChange={(event) => setQuery(event.target.value)}
					/>
				</label>
				<fieldset
					className="hue-toggles"
					style={{ maxHeight: "17rem", overflowY: "auto" }}
				>
					<legend className="hue-hint">
						{rows.length ? copy.bucketWards(rows.length) : copy.noRows}
					</legend>
					{rows.map((record) => (
						<label key={record.code} className="hue-toggle">
							<input
								type="checkbox"
								checked={filters.codes.includes(record.code)}
								onChange={() => toggleCode(record.code)}
							/>
							<span
								aria-hidden="true"
								className="hue-swatch"
								style={{
									background:
										view.classification.index.get(record.code) === undefined
											? wardMissingColor
											: view.classification.buckets[
													view.classification.index.get(record.code) ?? 0
												].color,
								}}
							/>
							<span>{record.name}</span>
							<span className="hue-result-detail">
								{formatWardValue(
									wardValue(record, view.metric.key),
									view.metric,
									locale,
								)}
							</span>
						</label>
					))}
				</fieldset>
				<p className="hue-hint">
					<button
						type="button"
						className="hue-retry"
						onClick={() =>
							onChange({
								...filters,
								codes: rows.map((record) => record.code),
							})
						}
					>
						{copy.selectVisible}
					</button>{" "}
					<button
						type="button"
						className="hue-clear"
						onClick={() => {
							onChange({ ...filters, codes: [], isolate: false });
							onSelect(null);
						}}
					>
						{copy.clearSelection}
					</button>
				</p>
				<label className="hue-toggle">
					<input
						type="checkbox"
						checked={filters.isolate}
						disabled={!filters.codes.length}
						onChange={() => onChange({ ...filters, isolate: !filters.isolate })}
					/>
					<span>{copy.isolate}</span>
				</label>
				<p className="hue-hint">{copy.isolateHint}</p>
				<label className="hue-field" htmlFor="hue-ward-opacity">
					<span>{copy.opacity}</span>
					<input
						id="hue-ward-opacity"
						type="range"
						min={0}
						max={1}
						step={0.05}
						value={sliderOpacity}
						onChange={(event) =>
							onChange({
								...filters,
								opacity: clampSliderOpacity(Number(event.target.value)),
								opacityManual: true,
							})
						}
					/>
				</label>
				<p className="hue-hint hue-ward-opacity-row">
					<output htmlFor="hue-ward-opacity">
						{Math.round(sliderOpacity * 100)}%
					</output>
					{autoOpacityActive ? (
						<span className="hue-ward-opacity-badge">{copy.opacityAuto}</span>
					) : null}
					{opacityManual ? (
						<button
							type="button"
							className="hue-ward-opacity-reset"
							aria-label={copy.opacityResetAria}
							onClick={() =>
								onResetOpacityAuto
									? onResetOpacityAuto()
									: onChange({
											...filters,
											opacity: initialWards.opacity,
											opacityManual: false,
										})
							}
						>
							{copy.opacityAuto}
						</button>
					) : null}
					{focusedName ? ` · ${copy.focused(focusedName)}` : null}
				</p>
				<p className="hue-hint" role="status">
					{copy.scopeStatus(
						view.codes.length,
						view.records.length,
						view.selected.length,
						view.data.pois?.features.length ?? 0,
						view.data.companies?.features.length ?? 0,
					)}
				</p>
				<p className="hue-hint">
					<button
						type="button"
						className="hue-clear"
						onClick={() => {
							onChange(initialWards);
							onSelect(null);
						}}
					>
						{copy.reset}
					</button>{" "}
					<button type="button" className="hue-retry" onClick={exportCsv}>
						{copy.exportCsv}
					</button>{" "}
					<button
						className="hue-retry"
						type="button"
						disabled={!view.codes.length}
						onClick={() => {
							const link = document.createElement("a");
							const blob = new Blob([JSON.stringify(view.data.wards)], {
								type: "application/geo+json",
							});
							link.href = URL.createObjectURL(blob);
							link.download = "hue-wards.geojson";
							link.click();
							URL.revokeObjectURL(link.href);
						}}
					>
						{locale === "vi" ? "Xuất ranh giới" : "Export boundaries"} · GeoJSON
					</button>
				</p>
			</section>

			<section className="hue-panel" aria-label={copy.metricLabel}>
				<h2 hidden={!showLegend} id="hue-ward-legend-heading">
					{copy.metricLabel}
				</h2>
				<label className="hue-field" htmlFor="hue-ward-metric">
					<span>{copy.metricLabel}</span>
					<select
						id="hue-ward-metric"
						value={view.metric.key}
						onChange={(event) =>
							onChange({ ...filters, metric: event.target.value, bins: [] })
						}
					>
						{wardMetrics.map((metric) => (
							<option key={metric.key} value={metric.key}>
								{metric.label[locale]}
							</option>
						))}
					</select>
				</label>
				<p className="hue-hint">
					{locale === "vi"
						? "Chỉ tiêu điểm tính sau lọc."
						: "Point metrics reflect active filters."}
				</p>
				<div hidden={!showLegend}>
					<label className="hue-field" htmlFor="hue-ward-bins">
						<span>{copy.classesLabel}</span>
						<select
							id="hue-ward-bins"
							value={clampBinCount(filters.binCount)}
							onChange={(event) =>
								onChange({
									...filters,
									binCount: clampBinCount(Number(event.target.value)),
									bins: [],
								})
							}
						>
							{[5, 6, 7].map((count) => (
								<option key={count} value={count}>
									{copy.classCount(count)}
								</option>
							))}
						</select>
					</label>
					<fieldset className="hue-toggles">
						<legend className="hue-hint">{copy.modeLegend}</legend>
						{(["equal", "quantile"] as WardBinMode[]).map((mode) => (
							<label key={mode} className="hue-toggle">
								<input
									type="radio"
									name="hue-ward-mode"
									checked={filters.binMode === mode}
									onChange={() => onChange({ ...filters, binMode: mode })}
								/>
								<span>
									{mode === "equal" ? copy.modeEqual : copy.modeQuantile}
								</span>
							</label>
						))}
					</fieldset>
					<fieldset
						className="hue-toggles"
						aria-describedby="hue-ward-legend-hint"
					>
						<legend>{copy.legend(view.metric.label[locale])}</legend>
						{view.classification.buckets.map((bucket) => (
							<label key={bucket.index} className="hue-toggle">
								<input
									type="checkbox"
									checked={bins.includes(bucket.index)}
									onChange={() => toggleBin(bucket.index)}
								/>
								<span
									aria-hidden="true"
									className="hue-swatch"
									style={{ background: bucket.color }}
								/>
								<span>{bucketLabel(bucket, view.metric, locale, copy)}</span>
								<span className="hue-result-detail">
									{copy.bucketWards(bucket.count)}
								</span>
							</label>
						))}
					</fieldset>
					<ul className="hue-legend">
						<li>
							<span
								aria-hidden="true"
								className="hue-swatch"
								style={{ background: wardMissingColor }}
							/>
							<span>{copy.missing(view.classification.missing.length)}</span>
						</li>
					</ul>
					<p className="hue-hint" id="hue-ward-legend-hint">
						{view.metric.unit[locale]} · {view.metric.period[locale]} ·{" "}
						{copy.legendHint}
						{locale === "vi"
							? " Diện tích theo hồ sơ, chênh với đa giác ở A Lưới 4 (67%) và A Lưới 5 (5%)."
							: " Profile areas differ from mapped polygons in A Lưới 4 (67%) and A Lưới 5 (5%)."}
					</p>
					{bins.length ? (
						<p className="hue-hint">
							<button
								type="button"
								className="hue-clear"
								onClick={() => onChange({ ...filters, bins: [] })}
							>
								{copy.clearBins}
							</button>
						</p>
					) : null}
				</div>
			</section>
		</>
	);
}

export type WardDetailMetricProps = {
	data: Data;
	filters: WardFilters;
	selection: Selection;
};

/** The selected ward's figure, legend class, rank and neighbours. */
export function WardDetailMetric({
	data,
	filters,
	selection,
}: WardDetailMetricProps) {
	const locale = useLocale();
	const copy = COPY[locale];
	const view = useMemo(() => wardView(data, filters), [data, filters]);
	const records = view.records;
	if (selection.dataset !== "wards") return null;

	const props = featureProperties(selection.feature);
	const code = props.code || props.id;
	const record = records.find((entry) => entry.code === code);
	const metric = view.metric;
	const value = record ? wardValue(record, metric.key) : null;
	const rank = record ? wardRank(records, metric.key, record.code) : null;
	const bin = view.classification.index.get(code);
	const bucket = bin === undefined ? null : view.classification.buckets[bin];
	const neighbours = wardNeighbours(data, code).map(
		(entry) =>
			records.find((candidate) => candidate.code === entry)?.name ?? entry,
	);

	return (
		<section className="hue-panel" aria-labelledby="hue-ward-detail-heading">
			<h2 id="hue-ward-detail-heading">{copy.detailHeading}</h2>
			<dl className="hue-facts">
				<div>
					<dt>{copy.detailCode}</dt>
					<dd>{code || "—"}</dd>
				</div>
				<div>
					<dt>{metric.label[locale]}</dt>
					<dd>{formatWardValue(value, metric, locale)}</dd>
				</div>
				<div>
					<dt>{copy.detailPeriod}</dt>
					<dd>{metric.period[locale]}</dd>
				</div>
				<div>
					<dt>{copy.detailClass}</dt>
					<dd>
						{bucket === null ? (
							copy.detailMissing
						) : (
							<>
								<span
									aria-hidden="true"
									className="hue-swatch"
									style={{ background: bucket.color }}
								/>{" "}
								{bucketLabel(bucket, metric, locale, copy)}
							</>
						)}
					</dd>
				</div>
				<div>
					<dt>{copy.detailRank}</dt>
					<dd>
						{rank?.rank
							? copy.detailRankValue(rank.rank, rank.total)
							: copy.detailNoRank}
					</dd>
				</div>
				<div>
					<dt>{copy.detailPopulation}</dt>
					<dd>
						{formatWardValue(
							record?.population ?? null,
							wardMetric("population"),
							locale,
						)}
					</dd>
				</div>
				<div>
					<dt>{copy.detailArea}</dt>
					<dd>
						{formatWardValue(
							record?.areaKm2 ?? null,
							wardMetric("areaKm2"),
							locale,
						)}
					</dd>
				</div>
				<div>
					<dt>{copy.detailDensity}</dt>
					<dd>
						{formatWardValue(
							record ? wardValue(record, "density") : null,
							wardMetric("density"),
							locale,
						)}
					</dd>
				</div>
				<div>
					<dt>{copy.detailPois}</dt>
					<dd>
						{record?.pois == null
							? "—"
							: record.pois === 0
								? copy.detailNoPoints
								: formatWardNumber(record.pois, 0, locale)}
					</dd>
				</div>
				<div>
					<dt>{copy.detailCompanies}</dt>
					<dd>
						{record?.companies == null
							? "—"
							: record.companies === 0
								? copy.detailNoPoints
								: formatWardNumber(record.companies, 0, locale)}
					</dd>
				</div>
				<div>
					<dt>{copy.detailRoads}</dt>
					<dd>
						{formatWardValue(
							record?.roadsKm ?? null,
							wardMetric("roadsKm"),
							locale,
						)}
					</dd>
				</div>
				<div>
					<dt>{copy.detailNeighbours}</dt>
					<dd>
						{neighbours.length
							? copy.detailNeighboursValue(
									neighbours.length,
									neighbours.join(", "),
								)
							: copy.detailNoNeighbours}
					</dd>
				</div>
			</dl>
			<p className="hue-hint">{copy.detailLimit}</p>
		</section>
	);
}
