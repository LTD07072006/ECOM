"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import "../../app/styles/hue-point-table.css";
import { formatNumber } from "../../lib/i18n";
import type { Locale } from "../../lib/i18n/locale";
import type { Data, Selection } from "./model";
import { type Coordinates, kindLabel } from "./points";
import {
	type PointDataset,
	type PointRow,
	pointCoordinatesCsv,
	pointRowLabel,
	pointRows,
} from "./points-export";

const pageSize = 25;

const copy = {
	vi: {
		heading: "Danh sách điểm & tọa độ",
		lede: "Đọc đúng những điểm đang vẽ trên bản đồ. Tọa độ giữ nguyên số chữ số của file dữ liệu gốc; điểm lấy từ OpenStreetMap và Overture Places, không phải danh bạ doanh nghiệp.",
		scopeLabel: "Phạm vi bảng",
		scopeAll: "Toàn bộ",
		scopeRadius: (km: string) => `Trong bán kính ${km}`,
		datasetLabel: "Lọc theo lớp",
		datasetAll: "Cả hai lớp",
		pois: "POI",
		companies: "Doanh nghiệp",
		caption: (count: string) => `${count} điểm có tọa độ`,
		radiusCaption: (count: string, km: string) =>
			`${count} điểm trong bán kính ${km}`,
		colName: "Điểm",
		colDataset: "Lớp",
		colKind: "Ngành",
		colWard: "Phường, xã",
		colAddress: "Địa chỉ",
		colCoordinates: "Tọa độ (Lat, Lng)",
		colDistance: "Cách tâm",
		datasetPoi: "POI",
		datasetCompany: "DN",
		copy: "Chép",
		copyLabel: (name: string) => `Sao chép tọa độ ${name}`,
		copied: (name: string) => `Đã sao chép tọa độ ${name}`,
		copyFailed: "Trình duyệt chặn sao chép — chọn tay dòng tọa độ.",
		exportCsv: "Xuất CSV kèm tọa độ",
		more: (count: string) => `Xem thêm ${count} điểm`,
		locateLabel: (name: string) => `Định vị ${name} trên bản đồ`,
		empty: "Không có điểm nào khớp phạm vi này.",
		missing: "—",
	},
	en: {
		heading: "Points & coordinates",
		lede: "Reads the points drawn on the map right now. Coordinates keep every digit of the source file; the points come from OpenStreetMap and Overture Places, not a business registry.",
		scopeLabel: "Table scope",
		scopeAll: "All points",
		scopeRadius: (km: string) => `Within ${km}`,
		datasetLabel: "Filter by layer",
		datasetAll: "Both layers",
		pois: "POI",
		companies: "Companies",
		caption: (count: string) => `${count} points with coordinates`,
		radiusCaption: (count: string, km: string) =>
			`${count} points within ${km}`,
		colName: "Point",
		colDataset: "Layer",
		colKind: "Category",
		colWard: "Ward, commune",
		colAddress: "Address",
		colCoordinates: "Coordinates (Lat, Lng)",
		colDistance: "From centre",
		datasetPoi: "POI",
		datasetCompany: "Co.",
		copy: "Copy",
		copyLabel: (name: string) => `Copy coordinates of ${name}`,
		copied: (name: string) => `Copied coordinates of ${name}`,
		copyFailed: "The browser blocked the copy — select the pair by hand.",
		exportCsv: "Export CSV with coordinates",
		more: (count: string) => `Show ${count} more points`,
		locateLabel: (name: string) => `Locate ${name} on the map`,
		empty: "No point matches this scope.",
		missing: "—",
	},
} as const;

function distanceLabel(km: number | null, locale: Locale): string {
	if (km === null || !Number.isFinite(km)) return copy[locale].missing;
	return km < 1
		? `${formatNumber(locale, Math.round(km * 1000))} m`
		: `${formatNumber(locale, km)} km`;
}

type TableCopy = (typeof copy)[Locale];

/** One table row: the label, the facts, the coordinate pair and its copy button. */
function PointTableRow({
	row,
	locale,
	text,
	withDistance,
	onSelect,
	onCopy,
}: {
	row: PointRow;
	locale: Locale;
	text: TableCopy;
	withDistance: boolean;
	onSelect?: (selection: Selection) => void;
	onCopy: (row: PointRow) => void;
}) {
	const label = pointRowLabel(row);
	return (
		<tr>
			<th scope="row">
				{onSelect ? (
					<button
						type="button"
						className="hue-point-table-name"
						aria-label={text.locateLabel(label)}
						onClick={() =>
							onSelect({ dataset: row.dataset, feature: row.feature })
						}
					>
						{label}
					</button>
				) : (
					label
				)}
			</th>
			<td data-col="dataset">
				{row.dataset === "pois" ? text.datasetPoi : text.datasetCompany}
			</td>
			<td data-col="kind">{kindLabel(row.category, locale)}</td>
			<td data-col="ward">{row.wardName || row.wardCode || text.missing}</td>
			<td data-col="address">{row.address || text.missing}</td>
			<td className="hue-point-table-coord">
				<code>{row.coordinates}</code>{" "}
				<button
					type="button"
					className="hue-point-table-copy"
					aria-label={text.copyLabel(label)}
					onClick={() => onCopy(row)}
				>
					{text.copy}
				</button>
			</td>
			{withDistance ? (
				<td data-col="distance" className="hue-point-table-distance">
					{distanceLabel(row.distanceKm, locale)}
				</td>
			) : null}
		</tr>
	);
}

/**
 * The point table below the analytics deck (spec §4.3): the points inside a
 * drawn radius or every point on screen, each row carrying its coordinates, a
 * one-tap copy and — when the page offers it — a jump back to the map. The CSV
 * button writes the fields `points-export` documents, in that order.
 */
export function HuePointTable({
	data,
	centers = [],
	radiusKm = null,
	locale,
	onSelect,
}: {
	data: Data;
	/** Scan circles in force; the radius scope only appears when they exist. */
	centers?: readonly Coordinates[];
	radiusKm?: number | null;
	locale: Locale;
	onSelect?: (selection: Selection) => void;
}) {
	const text = copy[locale];
	const [dataset, setDataset] = useState<PointDataset | "all">("all");
	const hasRadius = Boolean(radiusKm) && centers.length > 0;
	const [scope, setScope] = useState<"radius" | "all">(
		hasRadius ? "radius" : "all",
	);
	const [limit, setLimit] = useState(pageSize);
	const [status, setStatus] = useState<{
		kind: "copied" | "failed";
		name: string;
	} | null>(null);

	const center = centers[0] ?? null;
	const allRows = useMemo(() => pointRows(data, { dataset }), [data, dataset]);
	const radiusRows = useMemo(
		() =>
			hasRadius && center && radiusKm
				? pointRows(data, { dataset, center, radiusKm })
				: [],
		[data, dataset, hasRadius, center, radiusKm],
	);
	const view = scope === "radius" && hasRadius ? "radius" : "all";
	const rows = view === "radius" ? radiusRows : allRows;
	const page = rows.slice(0, limit);

	// A new scope or layer starts the list again, so no page hides a filter change.
	// biome-ignore lint/correctness/useExhaustiveDependencies: the reset is the point.
	useEffect(() => setLimit(pageSize), [view, dataset]);
	// A circle just drawn is why the reader is here: follow it on the first frame.
	useEffect(() => {
		if (hasRadius) setScope("radius");
	}, [hasRadius]);
	useEffect(() => {
		if (!status) return;
		const timer = window.setTimeout(() => setStatus(null), 4000);
		return () => window.clearTimeout(timer);
	}, [status]);

	const copyRow = useCallback(async (row: PointRow) => {
		const clipboard = navigator.clipboard;
		if (!clipboard?.writeText) {
			setStatus({ kind: "failed", name: pointRowLabel(row) });
			return;
		}
		try {
			await clipboard.writeText(row.coordinates);
			setStatus({ kind: "copied", name: pointRowLabel(row) });
		} catch {
			setStatus({ kind: "failed", name: pointRowLabel(row) });
		}
	}, []);

	const exportCsv = useCallback(() => {
		const url = URL.createObjectURL(
			new Blob([pointCoordinatesCsv(rows)], { type: "text/csv;charset=utf-8" }),
		);
		const link = document.createElement("a");
		link.href = url;
		link.download = `hue-points-${view}-${dataset}.csv`;
		link.click();
		URL.revokeObjectURL(url);
	}, [rows, view, dataset]);

	const km = radiusKm === null ? "" : `${formatNumber(locale, radiusKm)} km`;
	const statusText = status
		? status.kind === "copied"
			? text.copied(status.name)
			: text.copyFailed
		: "";

	return (
		<section
			className="hue-point-table"
			aria-labelledby="hue-point-table-heading"
		>
			<div className="hue-point-table-head">
				<h2 id="hue-point-table-heading">{text.heading}</h2>
				<p className="hue-hint">{text.lede}</p>
			</div>
			<div className="hue-point-table-controls">
				<div
					className="hue-point-table-scope"
					role="group"
					aria-label={text.scopeLabel}
				>
					{hasRadius ? (
						<button
							type="button"
							aria-pressed={view === "radius"}
							onClick={() => setScope("radius")}
						>
							{text.scopeRadius(km)} · {radiusRows.length}
						</button>
					) : null}
					<button
						type="button"
						aria-pressed={view === "all"}
						onClick={() => setScope("all")}
					>
						{text.scopeAll} · {allRows.length}
					</button>
				</div>
				<div
					className="hue-point-table-datasets"
					role="group"
					aria-label={text.datasetLabel}
				>
					{(
						[
							["all", text.datasetAll],
							["pois", text.pois],
							["companies", text.companies],
						] as const
					).map(([value, label]) => (
						<button
							type="button"
							key={value}
							aria-pressed={dataset === value}
							onClick={() => setDataset(value)}
						>
							{label}
						</button>
					))}
				</div>
				<button
					type="button"
					className="hue-point-table-csv"
					onClick={exportCsv}
					disabled={rows.length === 0}
				>
					{text.exportCsv} · {rows.length}
				</button>
				<span className="hue-point-table-status" role="status">
					{statusText}
				</span>
			</div>
			<div className="hue-point-table-scroll">
				<table>
					<caption>
						{view === "radius"
							? text.radiusCaption(formatNumber(locale, rows.length), km)
							: text.caption(formatNumber(locale, rows.length))}
					</caption>
					<thead>
						<tr>
							<th scope="col">{text.colName}</th>
							<th scope="col" data-col="dataset">
								{text.colDataset}
							</th>
							<th scope="col" data-col="kind">
								{text.colKind}
							</th>
							<th scope="col" data-col="ward">
								{text.colWard}
							</th>
							<th scope="col" data-col="address">
								{text.colAddress}
							</th>
							<th scope="col">{text.colCoordinates}</th>
							{view === "radius" ? (
								<th scope="col" data-col="distance">
									{text.colDistance}
								</th>
							) : null}
						</tr>
					</thead>
					<tbody>
						{page.map((row) => (
							<PointTableRow
								key={`${row.dataset}|${row.id}`}
								row={row}
								locale={locale}
								text={text}
								withDistance={view === "radius"}
								onSelect={onSelect}
								onCopy={copyRow}
							/>
						))}
					</tbody>
				</table>
				{rows.length === 0 ? <p className="hue-hint">{text.empty}</p> : null}
			</div>
			{rows.length > page.length ? (
				<button
					type="button"
					className="hue-point-table-more"
					onClick={() => setLimit((current) => current + pageSize)}
				>
					{text.more(
						formatNumber(locale, Math.min(pageSize, rows.length - page.length)),
					)}
				</button>
			) : null}
		</section>
	);
}
