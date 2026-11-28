"use client";

import { useState } from "react";
import {
	indicatorLabel,
	qualityLabel,
	unitLabel,
} from "../../lib/i18n/data-labels";
import { useI18n } from "../../lib/i18n/provider";
import type { StatisticalLayer } from "./layers";
import { buildProvinceTrend } from "./map-research";

export function ProvinceTrend({
	layers,
	activeLayer,
	province,
}: {
	layers: StatisticalLayer[];
	activeLayer: StatisticalLayer | null;
	province: { id: string; name: string };
}) {
	const { t, locale, formatNumber } = useI18n();
	const [open, setOpen] = useState(false);
	const [layerId, setLayerId] = useState("");
	const anchor =
		layers.find((item) => item.id === layerId) ?? activeLayer ?? layers[0];
	if (!anchor) return null;
	const trend = open ? buildProvinceTrend(layers, anchor, province.id) : null;
	return (
		<details
			className="layer-filter"
			onToggle={(event) => setOpen(event.currentTarget.open)}
		>
			<summary>{t("mapResearch.trend")}</summary>
			{trend && (
				<div className="form-stack">
					<label className="form-field">
						{t("mapResearch.trendSeries")}
						<select
							className="control-select"
							value={layerId}
							onChange={(event) => setLayerId(event.target.value)}
						>
							<option value="">{t("mapResearch.currentLayer")}</option>
							{layers.map((layer) => (
								<option value={layer.id} key={layer.id}>
									{indicatorLabel(locale, layer.indicator, layer.label)} ·{" "}
									{layer.period} · {layer.dataset.version}
								</option>
							))}
						</select>
					</label>
					<p>
						{province.name} ·{" "}
						{indicatorLabel(locale, anchor.indicator, anchor.label)} ·{" "}
						{unitLabel(locale, anchor.unit)}
					</p>
					{trend.change ? (
						<p className="tabular-nums">
							{t("mapResearch.trendChange", {
								...trend.change,
								difference: formatNumber(trend.change.difference, {
									signDisplay: "exceptZero",
								}),
								unit:
									anchor.unit === "%"
										? t("common.percentagePoints")
										: unitLabel(locale, anchor.unit),
							})}
						</p>
					) : (
						<p className="muted">{t("mapResearch.trendUnavailable")}</p>
					)}
					{trend.excluded > 0 && (
						<p className="muted">
							{t("mapResearch.trendExcluded", { count: trend.excluded })}
						</p>
					)}
					<div className="data-table-wrap">
						<table
							className="data-table"
							aria-label={t("mapResearch.trendTable")}
						>
							<thead>
								<tr>
									<th scope="col">{t("layers.period")}</th>
									<th scope="col">{t("mapResearch.value")}</th>
									<th scope="col">{t("mapResearch.source")}</th>
								</tr>
							</thead>
							<tbody>
								{trend.points.map(({ layer, value, quality }) => (
									<tr key={layer.id}>
										<th scope="row">{layer.period}</th>
										<td>
											{value === null
												? t("layers.unavailable")
												: formatNumber(value)}
											<br />
											{qualityLabel(locale, quality)}
										</td>
										<td>
											{layer.dataset.source.url ? (
												<a href={layer.dataset.source.url}>
													{layer.dataset.source.publisher}
												</a>
											) : (
												layer.dataset.source.publisher
											)}
											<br />
											{layer.dataset.version}
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				</div>
			)}
		</details>
	);
}
