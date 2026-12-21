"use client";

import { Fragment, useMemo, useState } from "react";
import "../../app/styles/hue-comparison.css";
import { useLocale } from "../../lib/i18n/provider";
import type { Data, Selection } from "./model";
import { poiGroups } from "./points";
import {
	addCode,
	canAddCode,
	compareCodes,
	compareCsv,
	compareLimit,
	comparePerTable,
	compareWards,
	formatFigure,
	type RankOrder,
	rankWards,
	removeCode,
	swapCode,
	type WardCompare,
	wardSelection,
} from "./ward-analysis";
import { wardMetric, wardMetrics, wardRecords, wardValue } from "./wards";

const COPY = {
	vi: {
		heading: "So sánh và xếp hạng địa bàn",
		lede: "Chọn tối đa năm phường, xã để so sánh bằng bảng và cột ngang. Bảng xếp hạng đọc mọi địa bàn trong phạm vi lọc hiện tại theo đúng chỉ tiêu đang tô màu trên bản đồ.",
		metricLabel: "Chỉ tiêu so sánh",
		orderLabel: "Thứ tự xếp hạng",
		orderDesc: "Giảm dần",
		orderAsc: "Tăng dần",
		scope: (count: number) => `${count} địa bàn trong phạm vi lọc hiện tại`,
		filterHint:
			"Số POI, cơ sở kinh doanh và kiệt đọc theo bộ lọc đang bật, nên so sánh và xếp hạng luôn cùng một phạm vi. Các cơ sở lấy từ OpenStreetMap và Overture Places, không phải danh bạ doanh nghiệp.",
		compareHeading: "So sánh địa bàn",
		compareHint:
			"Bấm tên địa bàn để định vị trên bản đồ. Đạt giới hạn năm địa bàn vẫn bỏ hoặc đổi được từng địa bàn, kể cả khi bộ lọc đã loại địa bàn đó khỏi phạm vi.",
		codes: (count: number) => `${count}/${compareLimit} địa bàn đang so sánh`,
		addLabel: "Thêm địa bàn",
		addPlaceholder: "Chọn một phường, xã",
		quickPick: "So sánh nhanh 3 phường lõi (Thuận Hóa · Phú Xuân · An Cựu)",
		fullHint: "Đã đủ năm địa bàn — đổi ở tiêu đề bảng hoặc bỏ bớt",
		removeLabel: (name: string) => `Bỏ ${name} khỏi so sánh`,
		swapLabel: (name: string) => `Đổi ${name} thành địa bàn khác`,
		locateLabel: (name: string) => `Định vị ${name}`,
		clear: "Xóa so sánh",
		exportCsv: "Xuất bảng so sánh (CSV)",
		empty:
			"Chưa chọn địa bàn nào. Tích ô So sánh ở bảng xếp hạng hoặc thêm địa bàn ở trên.",
		compareColumn: "Chỉ tiêu",
		compareCaption: (count: number) => `So sánh ${count} địa bàn`,
		outOfScope: "Ngoài phạm vi lọc hiện tại",
		groupHeading: "POI theo nhóm",
		groupCaption: "Số điểm theo nhóm POI trong phạm vi đang lọc",
		groupTotal: "Tổng",
		groupsAbsent: "Lớp POI chưa được tải, nên chưa có số theo nhóm.",
		noGroups: "Không có điểm nào trong các nhóm POI ở phạm vi này.",
		rankHeading: "Xếp hạng địa bàn",
		rankCaption: (count: number) => `Xếp hạng ${count} địa bàn`,
		viewingWards: (count: number) => `Đang xem ${count} địa bàn`,
		rankColumn: "Hạng",
		rankColumnCityWide: "Hạng toàn thành phố",
		nameColumn: "Địa bàn",
		valueColumn: "Giá trị",
		compareColumn2: "So sánh",
		compareLabel: (name: string) => `So sánh ${name}`,
		missing: (count: number) =>
			`${count} địa bàn chưa có số liệu cho chỉ tiêu này — không phải giá trị 0.`,
		ties: "Địa bàn cùng giá trị dùng chung hạng; hạng kế tiếp bỏ qua.",
		notRecorded: "Chưa ghi nhận",
		noCompany: "Chưa có điểm trong mẫu",
		rowPopulation: "Dân số hồ sơ",
		rowArea: "Diện tích hồ sơ",
		rowDensity: "Mật độ dân số",
		rowPois: "POI",
		rowPoiPer10k: "POI/10.000 dân",
		rowCompanies: "Cơ sở kinh doanh (mẫu)",
		rowRoads: "Đường đã cắt",
		rowAlleySegments: "Kiệt, ngõ (đoạn)",
		rowAlleyKm: "Kiệt, ngõ (km)",
		rowCoverage: "Độ phủ nhóm POI",
	},
	en: {
		heading: "Ward comparison and ranking",
		lede: "Pick up to five wards or communes and compare them by table and horizontal bars. The ranking reads every unit in the current filter scope on the same metric that colours the map.",
		metricLabel: "Compare metric",
		orderLabel: "Ranking order",
		orderDesc: "Descending",
		orderAsc: "Ascending",
		scope: (count: number) =>
			`${count} ${count === 1 ? "unit" : "units"} in the current filter scope`,
		filterHint:
			"POI, business sites and alleys (kiệt) follow the active filters, so the comparison and the ranking share one scope. Sites come from OpenStreetMap and Overture Places, not a business register.",
		compareHeading: "Compare units",
		compareHint:
			"Click a unit name to locate it on the map. At the five-unit limit each unit can still be removed or swapped, even after a filter dropped it from the scope.",
		codes: (count: number) => `${count}/${compareLimit} units compared`,
		addLabel: "Add a unit",
		addPlaceholder: "Pick a ward or commune",
		quickPick:
			"Quick compare the three core wards (Thuận Hóa · Phú Xuân · An Cựu)",
		fullHint: "Five units already — swap one in a table header or remove one",
		removeLabel: (name: string) => `Remove ${name} from the comparison`,
		swapLabel: (name: string) => `Swap ${name} for another unit`,
		locateLabel: (name: string) => `Locate ${name}`,
		clear: "Clear comparison",
		exportCsv: "Export comparison table (CSV)",
		empty:
			"No unit selected yet. Tick Compare in the ranking table or add a unit above.",
		compareColumn: "Metric",
		compareCaption: (count: number) =>
			`Comparing ${count} ${count === 1 ? "unit" : "units"}`,
		outOfScope: "Outside the current filter scope",
		groupHeading: "POI by group",
		groupCaption: "Points per POI group inside the active filters",
		groupTotal: "Total",
		groupsAbsent: "The POI layer is not loaded, so there are no group counts.",
		noGroups: "No point in any POI group in this scope.",
		rankHeading: "Unit ranking",
		rankCaption: (count: number) =>
			`Ranking ${count} ${count === 1 ? "unit" : "units"}`,
		viewingWards: (count: number) =>
			`Viewing ${count} ${count === 1 ? "ward" : "wards"}`,
		rankColumn: "Rank",
		rankColumnCityWide: "City-wide rank",
		nameColumn: "Unit",
		valueColumn: "Value",
		compareColumn2: "Compare",
		compareLabel: (name: string) => `Compare ${name}`,
		missing: (count: number) =>
			`${count} ${count === 1 ? "unit has" : "units have"} no figure for this metric — not a measured zero.`,
		ties: "Equal values share a rank and the next rank skips.",
		notRecorded: "Not recorded",
		noCompany: "No point in the sample",
		rowPopulation: "Profile population",
		rowArea: "Profile area",
		rowDensity: "Population density",
		rowPois: "POI",
		rowPoiPer10k: "POI per 10,000 people",
		rowCompanies: "Business sites (sample)",
		rowRoads: "Clipped road length",
		rowAlleySegments: "Alley segments",
		rowAlleyKm: "Alleys (km)",
		rowCoverage: "POI group coverage",
	},
} as const;

/**
 * FIX-01 quick pick: Thuận Hóa (19789), Phú Xuân (19753) and An Cựu (19815), the
 * three core wards named in `public/hue/wards.geojson`. Off the real file, so a
 * renamed code drops the shortcut instead of inventing one.
 */
const coreWardCodes = ["19789", "19753", "19815"];

export type WardAnalysisProps = {
	/** Effective, already-filtered map data — the scope every figure reads. */
	data: Data;
	names?: ReadonlyMap<string, string>;
	filterLabel?: string;
	/** Key of the active fill metric. */
	metric: string;
	onMetric: (key: string) => void;
	/** Codes picked for comparison only, kept even when a filter drops them. */
	codes: string[];
	onCodes: (codes: string[]) => void;
	onSelect: (selection: Selection) => void;
};

export function WardAnalysis({
	data,
	names,
	filterLabel,
	metric,
	onMetric,
	codes,
	onCodes,
	onSelect,
}: WardAnalysisProps) {
	const locale = useLocale();
	const copy = COPY[locale];
	const [order, setOrder] = useState<RankOrder>("desc");

	const active = useMemo(() => compareCodes(codes), [codes]);
	const records = useMemo(() => wardRecords(data), [data]);
	const rows = useMemo(
		() => compareWards(data, active, metric, names),
		[data, active, metric, names],
	);
	const ranked = useMemo(
		() => rankWards(records, metric, order),
		[records, metric, order],
	);
	const activeMetric = wardMetric(metric);
	const missing = ranked.filter((entry) => entry.rank === null).length;
	const isFiltered = Boolean(filterLabel?.trim()) || records.length === 1;

	const tables: WardCompare[][] = [];
	for (let index = 0; index < rows.length; index += comparePerTable)
		tables.push(rows.slice(index, index + comparePerTable));

	/** Bars scale to the largest compared figure, never to the whole city. */
	const barMax = rows.reduce(
		(max, row) => (row.value !== null ? Math.max(max, row.value) : max),
		0,
	);

	const locate = (code: string) => {
		const next = wardSelection(data, code);
		if (next) onSelect(next);
	};
	const isCompared = (code: string) => active.includes(code);
	const toggle = (code: string) =>
		onCodes(
			isCompared(code) ? removeCode(active, code) : addCode(active, code),
		);
	const available = records.filter((record) => !isCompared(record.code));

	/** FIX-01: one press fills the empty 0/5 state with the three core wards. */
	const quickCodes = useMemo(() => {
		const present = new Set(records.map((record) => record.code));
		const wanted = coreWardCodes.filter((code) => present.has(code));
		return wanted.length === coreWardCodes.length ? wanted : [];
	}, [records]);

	const exportCsv = () => {
		const csv = compareCsv(rows, activeMetric, locale, {
			filterLabel: [copy.scope(records.length), filterLabel]
				.filter(Boolean)
				.join(" · "),
		});
		const url = URL.createObjectURL(
			new Blob([csv], { type: "text/csv;charset=utf-8" }),
		);
		const link = document.createElement("a");
		link.href = url;
		link.download = `hue-wards-compare-${activeMetric.key}.csv`;
		link.click();
		URL.revokeObjectURL(url);
	};

	const figure = (value: number | null, decimals: number) =>
		formatFigure(value, decimals, locale);

	/** One fixed set of comparison rows; only the metric row carries bars. */
	const metricRows: {
		label: string;
		value: (row: WardCompare) => string;
	}[] = [
		{
			label: copy.rowPopulation,
			value: (row) => figure(row.record?.population ?? null, 0),
		},
		{
			label: copy.rowArea,
			value: (row) => figure(row.record?.areaKm2 ?? null, 2),
		},
		{
			label: copy.rowDensity,
			value: (row) =>
				figure(row.record ? wardValue(row.record, "density") : null, 0),
		},
		{
			label: copy.rowPois,
			value: (row) =>
				row.pois === null
					? "—"
					: row.pois === 0
						? copy.notRecorded
						: figure(row.pois, 0),
		},
		{ label: copy.rowPoiPer10k, value: (row) => figure(row.poiPer10k, 1) },
		{
			label: copy.rowCompanies,
			value: (row) =>
				row.companies === null
					? "—"
					: row.companies === 0
						? copy.noCompany
						: figure(row.companies, 0),
		},
		{ label: copy.rowRoads, value: (row) => figure(row.roadsKm, 2) },
		{
			label: copy.rowAlleySegments,
			value: (row) => figure(row.alleySegments, 0),
		},
		{ label: copy.rowAlleyKm, value: (row) => figure(row.alleyKm, 2) },
		{
			label: copy.rowCoverage,
			value: (row) =>
				row.coverage === null ? "—" : `${figure(row.coverage, 1)} %`,
		},
	];

	return (
		<section className="hue-compare" aria-labelledby="hue-compare-heading">
			<header className="hue-compare-head">
				<h2 id="hue-compare-heading">{copy.heading}</h2>
				<p className="hue-hint">{copy.lede}</p>
				<div className="hue-compare-controls">
					<label className="hue-field" htmlFor="hue-compare-metric">
						<span>{copy.metricLabel}</span>
						<select
							id="hue-compare-metric"
							value={activeMetric.key}
							onChange={(event) => onMetric(event.target.value)}
						>
							{wardMetrics.map((entry) => (
								<option key={entry.key} value={entry.key}>
									{entry.label[locale]}
								</option>
							))}
						</select>
					</label>
					<fieldset className="hue-toggles">
						<legend className="hue-hint">{copy.orderLabel}</legend>
						{(["desc", "asc"] as RankOrder[]).map((direction) => (
							<label key={direction} className="hue-toggle">
								<input
									type="radio"
									name="hue-compare-order"
									checked={order === direction}
									onChange={() => setOrder(direction)}
								/>
								<span>
									{direction === "desc" ? copy.orderDesc : copy.orderAsc}
								</span>
							</label>
						))}
					</fieldset>
				</div>
				<p className="hue-hint" role="status">
					{copy.scope(records.length)} · {activeMetric.unit[locale]} ·{" "}
					{activeMetric.period[locale]}
				</p>
				<p className="hue-hint">{copy.filterHint}</p>
			</header>

			<div className="hue-compare-panes">
				<section
					className="hue-compare-pane"
					aria-labelledby="hue-compare-set-heading"
				>
					<h3 id="hue-compare-set-heading">{copy.compareHeading}</h3>
					<p className="hue-hint">{copy.compareHint}</p>
					<p className="hue-hint" role="status">
						{copy.codes(active.length)}
					</p>

					{rows.length ? (
						<ul
							className="hue-compare-chips"
							aria-label={copy.codes(active.length)}
						>
							{rows.map((row) => (
								<li key={row.code}>
									<button
										type="button"
										className="hue-compare-locate"
										disabled={!row.inScope}
										title={copy.locateLabel(row.name)}
										onClick={() => locate(row.code)}
									>
										{row.name}
									</button>
									{row.inScope ? null : (
										<span className="hue-compare-out">{copy.outOfScope}</span>
									)}
									<button
										type="button"
										className="hue-clear"
										aria-label={copy.removeLabel(row.name)}
										onClick={() => onCodes(removeCode(active, row.code))}
									>
										×
									</button>
								</li>
							))}
						</ul>
					) : (
						<>
							<p className="hue-hint">{copy.empty}</p>
							{quickCodes.length ? (
								<button
									type="button"
									className="hue-retry"
									onClick={() => onCodes(quickCodes.slice(0, compareLimit))}
								>
									{copy.quickPick}
								</button>
							) : null}
						</>
					)}

					<label className="hue-field" htmlFor="hue-compare-add">
						<span>{copy.addLabel}</span>
						<select
							id="hue-compare-add"
							value=""
							disabled={!canAddCode(active) || !available.length}
							onChange={(event) => {
								if (event.target.value)
									onCodes(addCode(active, event.target.value));
							}}
						>
							<option value="">
								{canAddCode(active) ? copy.addPlaceholder : copy.fullHint}
							</option>
							{available.map((record) => (
								<option key={record.code} value={record.code}>
									{record.name}
								</option>
							))}
						</select>
					</label>

					<p className="hue-hint">
						<button
							type="button"
							className="hue-retry"
							disabled={!rows.length}
							onClick={exportCsv}
						>
							{copy.exportCsv}
						</button>{" "}
						<button
							type="button"
							className="hue-clear"
							disabled={!active.length}
							onClick={() => onCodes([])}
						>
							{copy.clear}
						</button>
					</p>

					{tables.map((table) => (
						<Fragment key={table[0]?.code}>
							<div className="hue-compare-scroll">
								<table className="hue-compare-table">
									<caption>
										{copy.compareCaption(table.length)} ·{" "}
										{activeMetric.label[locale]}
									</caption>
									<thead>
										<tr>
											<th scope="col">{copy.compareColumn}</th>
											{table.map((row) => (
												<th scope="col" key={row.code}>
													<button
														type="button"
														className="hue-compare-locate"
														disabled={!row.inScope}
														title={copy.locateLabel(row.name)}
														onClick={() => locate(row.code)}
													>
														{row.name}
													</button>
													<select
														aria-label={copy.swapLabel(row.name)}
														value={row.code}
														onChange={(event) =>
															onCodes(
																swapCode(
																	active,
																	active.indexOf(row.code),
																	event.target.value,
																),
															)
														}
													>
														{row.inScope ? null : (
															<option value={row.code}>{row.code}</option>
														)}
														{records.map((record) => (
															<option key={record.code} value={record.code}>
																{record.name}
															</option>
														))}
													</select>
												</th>
											))}
										</tr>
									</thead>
									<tbody>
										<tr className="is-bar">
											<th scope="row">
												{activeMetric.label[locale]} (
												{activeMetric.unit[locale]})
											</th>
											{table.map((row) => (
												<td key={row.code}>
													{row.value === null || !row.inScope ? (
														"—"
													) : (
														<>
															{figure(row.value, activeMetric.decimals)}
															<span
																className="hue-compare-bar"
																aria-hidden="true"
															>
																<span
																	style={{
																		inlineSize: `${barMax > 0 ? Math.max(2, (row.value / barMax) * 100) : 0}%`,
																	}}
																/>
															</span>
														</>
													)}
												</td>
											))}
										</tr>
										{metricRows.map((entry) => (
											<tr key={entry.label}>
												<th scope="row">{entry.label}</th>
												{table.map((row) => (
													<td key={row.code}>{entry.value(row)}</td>
												))}
											</tr>
										))}
									</tbody>
								</table>
							</div>
							<div className="hue-compare-scroll">
								<table className="hue-compare-table">
									<caption>
										{copy.groupHeading} · {copy.groupCaption}
									</caption>
									<thead>
										<tr>
											<th scope="col">{copy.groupHeading}</th>
											{table.map((row) => (
												<th scope="col" key={row.code}>
													{row.name}
												</th>
											))}
										</tr>
									</thead>
									<tbody>
										{table.some((row) => row.groups) ? (
											poiGroups
												.filter((_group, index) =>
													table.some(
														(row) => (row.groups?.[index]?.count ?? 0) > 0,
													),
												)
												.map((group) => (
													<tr key={group.id}>
														<th scope="row">
															<span aria-hidden="true">{group.icon}</span>{" "}
															{group.label[locale]}
														</th>
														{table.map((row) => (
															<td key={row.code}>
																{row.groups
																	? figure(
																			row.groups.find(
																				(entry) => entry.id === group.id,
																			)?.count ?? 0,
																			0,
																		)
																	: "—"}
															</td>
														))}
													</tr>
												))
										) : (
											<tr>
												<td colSpan={table.length + 1}>{copy.groupsAbsent}</td>
											</tr>
										)}
									</tbody>
								</table>
							</div>
						</Fragment>
					))}
				</section>

				<section
					className="hue-compare-pane"
					aria-labelledby="hue-compare-rank-heading"
				>
					<h3 id="hue-compare-rank-heading">{copy.rankHeading}</h3>
					<div className="hue-compare-scroll">
						<table className="hue-compare-table">
							<caption>
								{copy.rankCaption(ranked.length)}
								{isFiltered ? ` · ${copy.viewingWards(records.length)}` : ""} ·{" "}
								{activeMetric.label[locale]} ({activeMetric.unit[locale]}) ·{" "}
								{activeMetric.period[locale]}
							</caption>
							<thead>
								<tr>
									<th scope="col">
										{isFiltered ? copy.rankColumn : copy.rankColumnCityWide}
									</th>
									<th scope="col">{copy.nameColumn}</th>
									<th scope="col">{copy.valueColumn}</th>
									<th scope="col">{copy.compareColumn2}</th>
								</tr>
							</thead>
							<tbody>
								{ranked.map((row) => (
									<tr
										key={row.code}
										className={isCompared(row.code) ? "is-compared" : undefined}
									>
										<td>{row.rank ?? "—"}</td>
										<th scope="row">
											<button
												type="button"
												className="hue-compare-locate"
												title={copy.locateLabel(row.name)}
												onClick={() => locate(row.code)}
											>
												{row.name}
											</button>
										</th>
										<td>{figure(row.value, activeMetric.decimals)}</td>
										<td>
											<input
												type="checkbox"
												checked={isCompared(row.code)}
												aria-label={copy.compareLabel(row.name)}
												disabled={!isCompared(row.code) && !canAddCode(active)}
												onChange={() => toggle(row.code)}
											/>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
					<p className="hue-hint">{copy.ties}</p>
					{missing ? <p className="hue-hint">{copy.missing(missing)}</p> : null}
					{!canAddCode(active) ? (
						<p className="hue-hint">{copy.fullHint}</p>
					) : null}
				</section>
			</div>
		</section>
	);
}
