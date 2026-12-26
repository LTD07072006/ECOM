"use client";

import { useEffect, useMemo, useState } from "react";
import "../../app/styles/hue-stats.css";
import { formatNumber } from "../../lib/i18n";
import type { Locale } from "../../lib/i18n/locale";
import { useLocale } from "../../lib/i18n/provider";
import { fill } from "./hue-workspace-copy";
import type { Data, Selection } from "./model";
import {
	type Bounds,
	boundsFromMap,
	fileFigures,
	isNarrowed,
	type StatFigure,
	type StatKey,
	scopeFigures,
	viewportEvent,
	viewportFigures,
	wardFigures,
} from "./scope-stats";
import type { WemapMap } from "./wemap-map";

type Copy = {
	heading: string;
	scopeFile: string;
	scopeFilter: string;
	scopeWard: string;
	scopeFileHint: string;
	scopeFilterHint: string;
	scopeWardHint: string;
	reset: string;
	inView: string;
	viewWaiting: string;
	note: string;
	missing: string;
	excluded: string;
	labels: Record<StatKey, string>;
	units: Record<StatKey, string>;
	short: Record<StatKey, string>;
	empty: Record<"units" | "pois" | "companies", string>;
	unavailable: string;
};

const copy: Record<Locale, Copy> = {
	vi: {
		heading: "Thống kê theo phạm vi",
		scopeFile: "Toàn bộ tệp công bố",
		scopeFilter: "Sau lọc",
		scopeWard: "Đơn vị đang chọn",
		scopeFileHint: "Không lọc",
		scopeFilterHint: "Bộ lọc đang thu hẹp phạm vi; số toàn tệp đứng sau dấu /",
		scopeWardHint: "Dân số và diện tích theo hồ sơ. Số sau lọc / số công bố.",
		reset: "Về toàn thành phố",
		inView: "Trong khung nhìn",
		viewWaiting: "Trong khung nhìn: chưa có bản đồ để đọc phạm vi.",
		note: "Dân số và diện tích theo hồ sơ sắp xếp 2025; đường và POI theo ảnh chụp OSM 03/12/2026; mẫu gồm 10 điểm công ty OSM và 762 cơ sở Overture Places 18/11/2026 (trong đó 38 DN đã xác minh MST qua VietQR/GDT; không tính 179 điểm chờ duyệt: 9 OSM và 170 Overture). Mỗi điểm không xác minh là vị trí nguồn ghi nhận, không mặc định là pháp nhân hay quy mô. Dân số và diện tích chỉ có theo đơn vị hành chính: khung nhìn đếm đối tượng, không quy đổi dân số. Đoạn đường tính một lần, kể cả khi đi qua hai đơn vị.",
		missing: "{count} đơn vị thiếu số liệu",
		excluded: "Không tính {count} điểm đang rà soát",
		labels: {
			population: "Dân số (tổng hồ sơ theo kỳ dữ liệu)",
			units: "Đơn vị hành chính",
			area: "Diện tích hồ sơ",
			density: "Mật độ dân số",
			roads: "Đoạn đường",
			pois: "POI (có tên / tổng)",
			companies: "Cơ sở kinh doanh mẫu (chưa xác minh)",
		},
		units: {
			population: "người",
			units: "đơn vị",
			area: "km²",
			density: "người/km²",
			roads: "đoạn",
			pois: "điểm",
			companies: "điểm",
		},
		short: {
			population: "dân số",
			units: "đơn vị",
			area: "diện tích",
			density: "mật độ",
			roads: "đoạn",
			pois: "POI",
			companies: "công ty, cơ sở",
		},
		empty: {
			units: "Không có đơn vị trong phạm vi",
			pois: "Chưa ghi nhận địa điểm",
			companies: "Chưa ghi nhận công ty hay cơ sở",
		},
		unavailable: "Chưa tải dữ liệu",
	},
	en: {
		heading: "Scope statistics",
		scopeFile: "Whole published file",
		scopeFilter: "After filters",
		scopeWard: "Selected unit",
		scopeFileHint: "Nothing filtered",
		scopeFilterHint:
			"Filters narrow the scope; the whole-file figure follows the /",
		scopeWardHint:
			"Profile population and area. Filtered counts / published counts.",
		reset: "Back to the whole city",
		inView: "In view",
		viewWaiting: "In view: no map yet to read the camera from.",
		note: "Population and area follow the 2025 reorganisation profile; roads and POI follow the OSM snapshot of 03/12/2026; the sample includes 10 OSM company points and 762 Overture establishments of 18/11/2026 (including 38 VietQR/GDT-verified active businesses; excluding 179 sites under review: 9 OSM and 170 Overture). Each unverified point is a recorded source position, not a registered business or scale indicator. Population and area exist only per administrative unit: the viewport counts features and never scales population. A road segment is counted once, even when it crosses two units.",
		missing: "{count} units lack the figure",
		excluded: "{count} review points left out",
		labels: {
			population: "Population (record total by period)",
			units: "Administrative units",
			area: "Profile area",
			density: "Population density",
			roads: "Road segments",
			pois: "POIs (named / total)",
			companies: "Sample establishments (unverified)",
		},
		units: {
			population: "people",
			units: "units",
			area: "km²",
			density: "people/km²",
			roads: "segments",
			pois: "places",
			companies: "points",
		},
		short: {
			population: "population",
			units: "units",
			area: "area",
			density: "density",
			roads: "segments",
			pois: "POI",
			companies: "businesses",
		},
		empty: {
			units: "No units in scope",
			pois: "No places recorded",
			companies: "No businesses or sites recorded",
		},
		unavailable: "Not loaded yet",
	},
};

export type ScopeStatsProps = {
	/** Published layers, before filters: the whole-file reference. */
	raw: Data;
	mapData: Data;
	/** Analytical counts retain unnamed POIs. */
	data: Data;
	selection: Selection | null;
	/** The live map; its camera rectangle feeds the viewport figures. */
	map: WemapMap | null;
	/** Clears the selection and the filters, back to the whole city. */
	onReset: () => void;
};

function figureText(
	figure: StatFigure,
	text: Copy,
	number: (value: number, decimals: number) => string,
): { value: string; unit: string | null } {
	if (figure.status === "unavailable")
		return { value: text.unavailable, unit: null };
	if (figure.status === "empty")
		return {
			value:
				figure.key === "pois" ||
				figure.key === "companies" ||
				figure.key === "units"
					? text.empty[figure.key]
					: text.unavailable,
			unit: null,
		};
	return {
		value: number(figure.value ?? 0, figure.decimals),
		unit: text.units[figure.key],
	};
}

/**
 * HUE-16 scope statistics: one compact row under the hero. The primary figures
 * describe the selected ward, else the filtered scope, else the whole published
 * file, and each of those says which one it is; the viewport row is separate and
 * never contributes to the primary figures. Viewport counts refresh on
 * `moveend` only, so dragging the pointer costs nothing.
 */
export function ScopeStats({
	raw,
	data,
	mapData,
	selection,
	map,
	onReset,
}: ScopeStatsProps) {
	const locale = useLocale();
	const text = copy[locale];
	const number = (value: number, decimals: number) =>
		formatNumber(locale, value, {
			minimumFractionDigits: decimals,
			maximumFractionDigits: decimals,
		});

	const ward = selection?.dataset === "wards" ? selection.feature : null;
	const narrowed = useMemo(() => isNarrowed(raw, data), [raw, data]);

	const published = useMemo(
		() => (ward ? wardFigures(raw, ward) : null),
		[raw, ward],
	);
	const primary = useMemo(
		() =>
			ward
				? wardFigures(data, ward).map((figure, i) => {
						const total = published?.[i].value;
						return total != null && total !== figure.value
							? { ...figure, total }
							: figure;
					})
				: narrowed
					? scopeFigures(raw, data)
					: fileFigures(raw),
		[ward, narrowed, raw, data, published],
	);

	const [bounds, setBounds] = useState<Bounds | null>(null);
	useEffect(() => {
		if (!map) {
			setBounds(null);
			return;
		}
		const read = () => setBounds(boundsFromMap(map));
		read();
		// moveend only: a pointer move must never re-count the viewport.
		map.on(viewportEvent, read);
		return () => {
			map.off(viewportEvent, read);
		};
	}, [map]);
	const viewport = useMemo(
		() => viewportFigures(mapData, bounds),
		[mapData, bounds],
	);

	const scopeName = ward
		? (ward.properties?.name as string | undefined) || text.scopeWard
		: narrowed
			? text.scopeFilter
			: text.scopeFile;
	const scopeHint = ward
		? text.scopeWardHint
		: narrowed
			? text.scopeFilterHint
			: text.scopeFileHint;
	const scopeCode = ward
		? String(ward.properties?.code ?? ward.properties?.id ?? "")
		: "";
	const poiDenominator = useMemo(() => {
		const source = ward ? raw.pois : narrowed ? data.pois : raw.pois;
		if (!source) return null;
		let total = 0;
		let named = 0;
		for (const feature of source.features) {
			const props = feature.properties ?? {};
			if (scopeCode && props.ward !== scopeCode) continue;
			total += 1;
			if (typeof props.name === "string" && props.name.trim() !== "") {
				named += 1;
			}
		}
		return { total, named };
	}, [ward, narrowed, raw.pois, data.pois, scopeCode]);

	const viewportLine = bounds
		? `${text.inView}: ${viewport
				.map((figure) => {
					const shown = figureText(figure, text, number);
					return `${text.short[figure.key]} ${shown.value}`;
				})
				.join(" · ")}`
		: text.viewWaiting;

	return (
		<section
			className="hue-scope-stats"
			aria-labelledby="hue-scope-stats-heading"
			lang={locale}
		>
			<div className="hue-stats-head">
				<h2 id="hue-scope-stats-heading">{text.heading}</h2>
				<p className="hue-stats-scope" aria-live="polite">
					<span className="hue-stats-scope-name">{scopeName}</span>
					{scopeCode ? (
						<span className="hue-stats-scope-code">{scopeCode}</span>
					) : null}
					<span className="hue-stats-scope-hint">{scopeHint}</span>
				</p>
				{ward || narrowed ? (
					<button type="button" className="hue-stats-reset" onClick={onReset}>
						{text.reset}
					</button>
				) : null}
			</div>
			<dl className="hue-stats-row">
				{primary.map((figure) => {
					const shown = figureText(figure, text, number);
					const notes: string[] = [];
					if (figure.missing > 0)
						notes.push(
							fill(text.missing, { count: number(figure.missing, 0) }),
						);
					if (
						figure.key === "pois" &&
						poiDenominator &&
						poiDenominator.total > 0
					)
						notes.push(
							locale === "vi"
								? `${number(poiDenominator.named, 0)} có tên / ${number(poiDenominator.total, 0)} tổng`
								: `${number(poiDenominator.named, 0)} named / ${number(poiDenominator.total, 0)} total`,
						);
					if (figure.excluded > 0)
						notes.push(
							figure.key === "companies"
								? fill(text.excluded, { count: number(figure.excluded, 0) })
								: "",
						);
					return (
						<div
							key={figure.key}
							className="hue-stat"
							data-state={figure.status}
						>
							<dt>{text.labels[figure.key]}</dt>
							<dd>
								<span className="hue-stat-value">{shown.value}</span>
								{shown.unit ? (
									<span className="hue-stat-unit"> {shown.unit}</span>
								) : null}
								{figure.total !== null ? (
									<span className="hue-stat-total">
										{" / "}
										{number(figure.total, figure.decimals)}
									</span>
								) : null}
							</dd>
							{notes.length ? (
								<dd className="hue-stat-note">
									{notes.filter(Boolean).join(" · ")}
								</dd>
							) : null}
						</div>
					);
				})}
			</dl>
			<p className="hue-stats-viewport">{viewportLine}</p>
			<details className="hue-stats-note">
				<summary>
					{locale === "vi" ? "Nguồn và cách đếm" : "Sources and counting rules"}
				</summary>
				{text.note}{" "}
				{locale === "vi"
					? "Số đoạn trong khung nhìn là ước tính theo hộp bao của đoạn."
					: "Visible segment counts use approximate bounding-box intersections."}
			</details>
		</section>
	);
}
