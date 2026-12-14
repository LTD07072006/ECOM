"use client";

import { type ReactNode, useState } from "react";
import { SearchableSelect } from "../../components/SearchableSelect";
import type { MessageKey } from "../../lib/i18n";
import {
	indicatorLabel,
	qualityLabel,
	scopeLabel,
	unitLabel,
} from "../../lib/i18n/data-labels";
import { useI18n } from "../../lib/i18n/provider";
import type { LayerFilterSummary } from "./filters";
import {
	colorScale,
	type InfrastructureKind,
	indicatorGroups,
	infrastructureKindColors,
	infrastructureKindOrder,
	type MapLayers,
	type StatisticalLayer,
	sourcesAreComparable,
} from "./layers";
import {
	type CatchmentCenter,
	catchmentFacilities,
	catchmentRadii,
	type ProvinceProximityMatch,
} from "./proximity";
import { BOUNDARIES_LAYER } from "./url-state";

function groupMessageKey(code: string): MessageKey {
	const group = indicatorGroups[code] ?? "other";
	return `layers.group.${group}` as MessageKey;
}

function SourceDetails({ layer }: { layer: StatisticalLayer }) {
	const { t, locale, formatDate } = useI18n();
	const covered = Object.values(layer.values).filter(
		(value) => value !== null,
	).length;
	return (
		<article className="layer-source">
			<strong>{indicatorLabel(locale, layer.indicator, layer.label)}</strong>
			<a href={layer.dataset.source.url ?? undefined}>
				{layer.dataset.source.title}
			</a>
			<dl className="dataset-details">
				<div>
					<dt>{t("layers.publisher")}</dt>
					<dd>{layer.dataset.source.publisher}</dd>
				</div>
				<div>
					<dt>{t("layers.version")}</dt>
					<dd>{layer.dataset.version}</dd>
				</div>
				<div>
					<dt>{t("layers.period")}</dt>
					<dd>{layer.period}</dd>
				</div>
				<div>
					<dt>{t("layers.geography")}</dt>
					<dd>{layer.geographyVersion}</dd>
				</div>
				<div>
					<dt>{t("layers.unit")}</dt>
					<dd>{unitLabel(locale, layer.unit)}</dd>
				</div>
				<div>
					<dt>{t("layers.scope")}</dt>
					<dd>{scopeLabel(locale, layer.scope)}</dd>
				</div>
				<div>
					<dt>{t("layers.coverage")}</dt>
					<dd>{t("layers.covered", { count: covered })}</dd>
				</div>
				<div>
					<dt>{t("layers.license")}</dt>
					<dd>{layer.dataset.source.license}</dd>
				</div>
				<div>
					<dt>
						{layer.periodKind
							? locale === "vi"
								? "Ngày công bố"
								: "Publication date"
							: t("layers.review")}
					</dt>
					<dd>
						{layer.periodKind ? (
							formatDate(layer.dataset.source.updatedAt)
						) : (
							<>
								{layer.dataset.freshness === "review_due"
									? t("layers.due")
									: t("layers.current")}{" "}
								· {formatDate(layer.dataset.reviewDueAt)}
							</>
						)}
					</dd>
				</div>
			</dl>
			<p>{layer.definition}</p>
			<p>{layer.method}</p>
			<p>{layer.limitations}</p>
		</article>
	);
}

function SourceComparison({
	layers,
	active,
	province,
}: {
	layers: StatisticalLayer[];
	active: StatisticalLayer | null;
	province: { id: string; name: string } | null;
}) {
	const { t, locale, formatNumber } = useI18n();
	const [firstId, setFirstId] = useState("");
	const [secondId, setSecondId] = useState("");
	const first =
		layers.find((item) => item.id === firstId) ?? active ?? layers[0];
	const others = layers.filter((item) => item.id !== first?.id);
	const second =
		others.find((item) => item.id === secondId) ??
		others.find((item) => item.indicator === first?.indicator) ??
		others[0];
	if (!first || !second) return null;
	const comparable = sourcesAreComparable(first, second);
	const firstValue = province ? first.values[province.id] : null;
	const secondValue = province ? second.values[province.id] : null;
	const option = (layer: StatisticalLayer) =>
		`${indicatorLabel(locale, layer.indicator, layer.label)} · ${layer.period} · ${layer.dataset.version}`;

	return (
		<details className="layer-comparison">
			<summary>{t("layers.compareSources")}</summary>
			<div className="form-stack">
				<div className="layer-filter-row">
					<SearchableSelect
						label={t("layers.firstSource")}
						value={first.id}
						onChange={setFirstId}
						options={layers.map((item) => ({
							value: item.id,
							label: option(item),
						}))}
					/>
					<SearchableSelect
						label={t("layers.secondSource")}
						value={second.id}
						onChange={setSecondId}
						options={others.map((item) => ({
							value: item.id,
							label: option(item),
						}))}
					/>
				</div>
				<div className="layer-comparison-result" aria-live="polite">
					{!comparable ? (
						<p>{t("layers.compareIncompatible")}</p>
					) : !province ? (
						<p>{t("layers.compareSelectProvince")}</p>
					) : firstValue == null || secondValue == null ? (
						<p>{t("layers.compareNeedsBoth", { name: province.name })}</p>
					) : (
						<p className="tabular-nums">
							{t("layers.compareResult", {
								name: province.name,
								first: formatNumber(firstValue),
								firstUnit: unitLabel(locale, first.unit),
								second: formatNumber(secondValue),
								secondUnit: unitLabel(locale, second.unit),
								delta: formatNumber(secondValue - firstValue),
								unit:
									first.unit === "%"
										? t("common.percentagePoints")
										: unitLabel(locale, first.unit),
							})}
						</p>
					)}
				</div>
				<SourceDetails layer={first} />
				<SourceDetails layer={second} />
			</div>
		</details>
	);
}

export function LayerLegend({
	layer,
	province,
	provinceCount,
}: {
	layer: StatisticalLayer | null;
	province: { id: string; name: string } | null;
	provinceCount: number;
}) {
	const { t, locale, formatNumber, formatDate } = useI18n();
	if (!layer) {
		return (
			<div
				className="layer-legend overprint-transition"
				role="group"
				aria-label={t("layers.legendAria")}
			>
				<h3 className="layer-legend-title">{t("layers.boundaries")}</h3>
				<p className="layer-legend-summary tabular-nums">
					{t("layers.boundariesLegendSummary", { count: provinceCount })}
				</p>
				<ul className="layer-legend-list">
					<li>
						<span className="legend-chip boundary-chip" aria-hidden="true" />
						<span>{t("map.simplified")}</span>
					</li>
				</ul>
			</div>
		);
	}

	const numericValues = Object.values(layer.values).filter(
		(value): value is number => value != null,
	);
	const covered = numericValues.length;
	const allIntegers =
		numericValues.length > 0 &&
		numericValues.every((value) => Number.isInteger(value));
	const formatBound = (value: number) =>
		formatNumber(value, { maximumFractionDigits: allIntegers ? 0 : 1 });
	const details = province ? layer.valueDetails?.[province.id] : undefined;
	const provinceValue = province ? layer.values[province.id] : undefined;

	return (
		<div
			className="layer-legend overprint-transition"
			role="group"
			aria-label={t("layers.legendAria")}
		>
			<h3 className="layer-legend-title">
				{indicatorLabel(locale, layer.indicator, layer.label)}
			</h3>
			<p className="layer-legend-summary tabular-nums">
				{t("layers.legendSummary", {
					unit: unitLabel(locale, layer.unit),
					period: layer.period,
					covered,
					total: provinceCount,
				})}
			</p>
			<ul className="layer-legend-list">
				{colorScale(layer).map((bin, index) => (
					<li key={`${bin.color}-${index}`}>
						<span
							className="legend-chip"
							style={{ backgroundColor: bin.color }}
							aria-hidden="true"
						/>
						<span>
							{bin.min === bin.max
								? formatBound(bin.min)
								: `${formatBound(bin.min)} – ${formatBound(bin.max)}`}
						</span>
					</li>
				))}
				<li>
					<span className="legend-chip hatch-chip" aria-hidden="true" />
					<span>{t("layers.unavailable")}</span>
				</li>
			</ul>
			<div className="layer-legend-source">
				<span>
					{layer.dataset.source.publisher} · {layer.dataset.version}
				</span>
				{layer.dataset.source.url ? (
					<a href={layer.dataset.source.url}>{layer.dataset.source.title}</a>
				) : (
					<span>{layer.dataset.source.title}</span>
				)}
				<details className="layer-legend-details">
					<summary>{t("layers.sourceDetails")}</summary>
					<dl className="dataset-details">
						<div>
							<dt>{t("layers.geography")}</dt>
							<dd>{layer.geographyVersion}</dd>
						</div>
						<div>
							<dt>{t("layers.license")}</dt>
							<dd>{layer.dataset.source.license}</dd>
						</div>
						<div>
							<dt>
								{layer.periodKind
									? locale === "vi"
										? "Ngày công bố"
										: "Publication date"
									: t("layers.review")}
							</dt>
							<dd>
								{layer.periodKind ? (
									formatDate(layer.dataset.source.updatedAt)
								) : (
									<>
										{layer.dataset.freshness === "review_due"
											? t("layers.due")
											: t("layers.current")}{" "}
										· {formatDate(layer.dataset.reviewDueAt)}
									</>
								)}
							</dd>
						</div>
					</dl>
				</details>
			</div>
			{province && (
				<div className="layer-comparison-result" aria-live="polite">
					<strong>{province.name}</strong>
					<p className="tabular-nums">
						{provinceValue == null
							? t("layers.unavailable")
							: `${formatNumber(provinceValue)} ${unitLabel(locale, layer.unit)}`}{" "}
						· {layer.period}
					</p>
					<p>
						{t("layers.quality", {
							quality: qualityLabel(locale, details?.quality ?? "unavailable"),
						})}
					</p>
					<details className="layer-legend-details">
						<summary>{t("layers.sourceDetails")}</summary>
						<p className="muted">
							{details?.quality === "verified"
								? t("layers.qualityVerifiedNote")
								: details?.quality === "supported"
									? t("layers.qualitySupportedNote")
									: t("layers.qualityUnavailableNote")}
						</p>
						{details?.missingReason && <p>{details.missingReason}</p>}
						<p>
							{t("layers.source", {
								publisher: layer.dataset.source.publisher,
								title: layer.dataset.source.title,
								license: layer.dataset.source.license,
							})}
						</p>
						{details?.method && <p>{details.method}</p>}
						{details?.limitations && <p>{details.limitations}</p>}
					</details>
				</div>
			)}
		</div>
	);
}

export function LayerControls({
	data,
	selectValue,
	layer,
	setLayer,
	airports,
	setAirports,
	enabledKinds = [],
	onToggleKind,
	province,
	filterMin,
	filterMax,
	onFilterChange,
	onClearFilter,
	filterSummary,
	filterInvalid,
	filterInverted,
	researchControls,
	proximityKind = "",
	proximityKm = "100",
	proximityResult = null,
	onProximityChange,
	catchmentCenter,
	catchmentRadius = 0,
	onCatchmentRadius,
}: {
	catchmentCenter?: CatchmentCenter | null;
	catchmentRadius?: number;
	onCatchmentRadius?: (radius: number) => void;
	data: MapLayers;
	selectValue: string;
	layer: StatisticalLayer | null;
	setLayer: (id: string) => void;
	airports: boolean;
	setAirports: (enabled: boolean) => void;
	enabledKinds?: InfrastructureKind[];
	onToggleKind?: (kind: InfrastructureKind) => void;
	province: { id: string; name: string } | null;
	filterMin: string;
	filterMax: string;
	onFilterChange: (min: string, max: string) => void;
	onClearFilter: () => void;
	filterSummary: LayerFilterSummary | null;
	filterInvalid: boolean;
	filterInverted: boolean;
	researchControls?: ReactNode;
	proximityKind?: "" | InfrastructureKind;
	proximityKm?: string;
	proximityResult?: {
		matchedCount: number;
		totalProvinces: number;
		provinces: ProvinceProximityMatch[];
	} | null;
	onProximityChange?: (kind: "" | InfrastructureKind, maxKm: string) => void;
}) {
	const { t, locale, formatNumber } = useI18n();
	const [shareStatus, setShareStatus] = useState<
		"share.copied" | "share.failed" | null
	>(null);

	async function copyLink() {
		try {
			await navigator.clipboard.writeText(window.location.href);
			setShareStatus("share.copied");
		} catch {
			setShareStatus("share.failed");
		}
	}

	const groups = new Map<string, StatisticalLayer[]>();
	for (const item of data.indicators) {
		const name = groupMessageKey(item.indicator);
		const group = groups.get(name);
		if (group) group.push(item);
		else groups.set(name, [item]);
	}

	return (
		<section className="layer-controls" aria-label={t("layers.aria")}>
			<div className="tool-lead">
				<div className="tool-field tool-field--wide">
					<SearchableSelect
						label={t("layers.colourBy")}
						value={selectValue}
						onChange={setLayer}
						onClear={() => setLayer(BOUNDARIES_LAYER)}
						options={[
							{ value: BOUNDARIES_LAYER, label: t("layers.boundaries") },
							...[...groups].flatMap(([name, items]) =>
								items.map((item) => ({
									value: item.id,
									group: t(name as MessageKey),
									label:
										item.id === selectValue && layer?.periodKind
											? `${indicatorLabel(locale, layer.indicator, layer.label)} · ${layer.period}`
											: `${indicatorLabel(locale, item.indicator, item.label)} · ${item.period} · ${item.dataset.version}`,
								})),
							),
						]}
					/>
				</div>
				<div className="action-row tool-lead-actions">
					<button
						type="button"
						className="btn btn-secondary btn-sm"
						onClick={() => void copyLink()}
					>
						{t("share.copy")} · {locale === "vi" ? "Bản đồ" : "Map"}
					</button>
					{shareStatus && (
						<span className="muted" role="status">
							{t(shareStatus)}
						</span>
					)}
				</div>
			</div>
			{onCatchmentRadius && (
				<div className="tool-group">
					<div className="tool-group-body">
						<label className="form-field">
							{t("site.catchment")}
							<select
								className="control-select"
								disabled={!catchmentCenter}
								value={catchmentCenter ? catchmentRadius : 0}
								onChange={(event) =>
									onCatchmentRadius(Number(event.target.value))
								}
							>
								<option value={0}>{t("proximity.none")}</option>
								{catchmentRadii.map((km) => (
									<option key={km} value={km}>
										{km} km
									</option>
								))}
							</select>
						</label>
						{catchmentCenter && catchmentRadius > 0 && (
							<div className="site-coverage">
								<small>{t("site.referenceOnly")}</small>
								{catchmentRadii
									.filter((km) => km <= catchmentRadius)
									.map((km) => (
										<details key={km}>
											<summary>{km} km</summary>
											<p>
												{catchmentFacilities(catchmentCenter)
													.filter((poi) => poi.distanceKm <= km)
													.map((poi) => poi.name)
													.join(" · ") || t("district.missing")}
											</p>
										</details>
									))}
							</div>
						)}
					</div>
				</div>
			)}
			{layer && (
				<div
					className="tool-group"
					role="group"
					aria-label={t("layers.filterTitle")}
				>
					<h3 className="tool-group-title">{t("layers.filterTitle")}</h3>
					<div className="tool-group-body">
						<div className="layer-filter-row">
							<label className="form-field tool-field">
								{t("layers.filterMin")}
								<input
									className="control-input tool-input"
									type="number"
									inputMode="decimal"
									value={filterMin}
									onChange={(event) =>
										onFilterChange(event.target.value, filterMax)
									}
								/>
							</label>
							<label className="form-field tool-field">
								{t("layers.filterMax")}
								<input
									className="control-input tool-input"
									type="number"
									inputMode="decimal"
									value={filterMax}
									onChange={(event) =>
										onFilterChange(filterMin, event.target.value)
									}
								/>
							</label>
							{(filterMin !== "" || filterMax !== "") && (
								<button
									type="button"
									className="btn btn-quiet btn-sm"
									onClick={onClearFilter}
								>
									{t("layers.filterClear")}
								</button>
							)}
						</div>
						{filterInvalid ? (
							<p className="field-error" role="alert">
								{t("layers.filterInvalid")}
							</p>
						) : filterInverted ? (
							<p className="field-error" role="alert">
								{t("layers.filterRange")}
							</p>
						) : filterSummary?.active ? (
							<p className="muted" role="status">
								{t("layers.filterSummary", {
									matched: filterSummary.matched,
									total: filterSummary.total,
									missing: filterSummary.missing,
								})}
							</p>
						) : null}
					</div>
				</div>
			)}
			{data.infrastructure &&
				(() => {
					const counts = data.infrastructure.kinds ?? {
						airport: data.infrastructure.points.features.length,
					};
					const otherKinds = infrastructureKindOrder.filter(
						(kind) => kind !== "airport" && (counts[kind] ?? 0) > 0,
					);
					const activeTotal = data.infrastructure.points.features.filter(
						(feature) =>
							(feature.properties.kind === "airport" && airports) ||
							enabledKinds.includes(feature.properties.kind),
					).length;
					return (
						<div className="tool-group">
							<h3 className="tool-group-title">{t("layers.pointsTitle")}</h3>
							<div className="tool-group-body">
								<div className="infra-kind-list">
									<label className="checkbox-field">
										<input
											type="checkbox"
											checked={airports}
											onChange={(event) => setAirports(event.target.checked)}
										/>
										<span
											className="infra-kind-dot"
											style={{
												backgroundColor: infrastructureKindColors.airport,
											}}
											aria-hidden="true"
										/>
										<span>{t("layers.airports")}</span>
									</label>
									{otherKinds.map((kind) => (
										<label key={kind} className="checkbox-field">
											<input
												type="checkbox"
												checked={enabledKinds.includes(kind)}
												onChange={() => onToggleKind?.(kind)}
											/>
											<span
												className="infra-kind-dot"
												style={{
													backgroundColor: infrastructureKindColors[kind],
												}}
												aria-hidden="true"
											/>
											<span>
												{t(`infra.${kind}` as MessageKey)} ({counts[kind]})
											</span>
										</label>
									))}
								</div>
								{activeTotal > 0 && (
									<p className="muted">
										<a
											href={data.infrastructure.dataset.source.url ?? undefined}
										>
											{data.infrastructure.dataset.source.publisher}
										</a>{" "}
										· {t("layers.referencePoints", { count: activeTotal })}
									</p>
								)}
							</div>
						</div>
					);
				})()}
			{onProximityChange && (
				<div
					className="tool-group"
					role="group"
					aria-label={t("proximity.title")}
				>
					<h3 className="tool-group-title">{t("proximity.title")}</h3>
					<div className="tool-group-body">
						<div className="layer-filter-row">
							<label className="form-field">
								{t("proximity.kindLabel")}
								<select
									className="control-select"
									value={proximityKind}
									onChange={(event) =>
										onProximityChange(
											event.target.value as "" | InfrastructureKind,
											proximityKm,
										)
									}
								>
									<option value="">{t("proximity.anyKind")}</option>
									{infrastructureKindOrder.map((kind) => (
										<option key={kind} value={kind}>
											{t(`infra.${kind}` as MessageKey)}
										</option>
									))}
								</select>
							</label>
							{proximityKind && (
								<label className="form-field tool-field">
									{t("proximity.radiusKm")}
									<input
										className="control-input tool-input"
										type="number"
										min="1"
										max="1500"
										inputMode="numeric"
										value={proximityKm}
										onChange={(event) =>
											onProximityChange(proximityKind, event.target.value)
										}
									/>
								</label>
							)}
							{proximityKind && (
								<button
									type="button"
									className="btn btn-quiet btn-sm"
									onClick={() => onProximityChange("", "100")}
								>
									{t("layers.filterClear")}
								</button>
							)}
						</div>
						{proximityKind && proximityResult && (
							<div aria-live="polite">
								<p role="status">
									{t("proximity.summary", {
										matched: proximityResult.matchedCount,
										total: proximityResult.totalProvinces,
										km: proximityKm,
										kind: t(`infra.${proximityKind}` as MessageKey),
									})}
								</p>
								{province &&
									(() => {
										const match = proximityResult.provinces.find(
											(item) => item.geoId === province.id,
										);
										if (!match) return null;
										return (
											<p className="muted">
												{t("proximity.nearestFacility", {
													province: match.name,
													facility: match.nearestPoiName,
													code: match.nearestPoiCode,
													km: formatNumber(match.distanceKm),
												})}
											</p>
										);
									})()}
							</div>
						)}
					</div>
				</div>
			)}
			<div className="tool-group tool-group--wide">
				<h3 className="tool-group-title">{t("mapResearch.filters")}</h3>
				<div className="tool-group-body">{researchControls}</div>
			</div>
			<div className="tool-group tool-group--wide tool-group--sources">
				<SourceComparison
					layers={data.indicators}
					active={layer}
					province={province}
				/>
			</div>
		</section>
	);
}
