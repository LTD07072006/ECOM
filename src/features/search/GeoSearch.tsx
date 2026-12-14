"use client";

import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { SearchableSelect } from "../../components/SearchableSelect";
import {
	formalPlaceName,
	indicatorLabel,
	levelLabel,
	qualityLabel,
	unitLabel,
} from "../../lib/i18n/data-labels";
import { useI18n } from "../../lib/i18n/provider";
import type { SearchNumericFilterSummary } from "../geography/database-repository";
import type { Geography, Profile } from "../geography/types";
import { indicatorGroups, type StatisticalLayer } from "../map/layers";

const searchableIndicators = Object.keys(indicatorGroups);

export function GeoSearch({
	onSelect,
	layers,
	action,
	resetVersion = 0,
}: {
	onSelect: (profile: Profile) => void;
	layers?: readonly StatisticalLayer[];
	action: ReactNode;
	resetVersion?: number;
}) {
	const { t, locale } = useI18n();
	const listboxId = useId();
	const [hydrated, setHydrated] = useState(false);
	useEffect(() => setHydrated(true), []);
	const [query, setQuery] = useState("");
	const [level, setLevel] = useState<"" | Geography["level"]>("");
	const [indicator, setIndicator] = useState("");
	const [period, setPeriod] = useState("");
	const [quality, setQuality] = useState<"" | "verified" | "supported">("");
	const [minVal, setMinVal] = useState("");
	const [maxVal, setMaxVal] = useState("");
	const [results, setResults] = useState<Geography[]>([]);
	const [activeIndex, setActiveIndex] = useState(-1);
	const [filterMeta, setFilterMeta] =
		useState<SearchNumericFilterSummary | null>(null);
	const [selected, setSelected] = useState<string | null>(null);
	const [status, setStatus] = useState("");
	const filtersRef = useRef<HTMLDetailsElement>(null);
	const selection = useRef<AbortController | null>(null);
	useEffect(() => () => selection.current?.abort(), []);
	useEffect(() => {
		if (!resetVersion) return;
		selection.current?.abort();
		setQuery("");
		// Treat the cleared query as dismissed until the user changes a search
		// control. Preserved numeric bounds must not immediately reopen results.
		setSelected("");
		setResults([]);
		setActiveIndex(-1);
		setFilterMeta(null);
		setStatus("");
		if (filtersRef.current) filtersRef.current.open = false;
		document.getElementById("geo-search-input")?.focus({ preventScroll: true });
	}, [resetVersion]);

	const hasNumericBounds = Boolean(
		indicator &&
			(minVal.trim() !== "" ||
				maxVal.trim() !== "" ||
				period.trim() !== "" ||
				quality !== ""),
	);
	const rangeInvalid = Boolean(
		indicator &&
			minVal.trim() !== "" &&
			maxVal.trim() !== "" &&
			(!Number.isFinite(Number(minVal)) ||
				!Number.isFinite(Number(maxVal)) ||
				Number(minVal) > Number(maxVal)),
	);

	useEffect(() => {
		if (rangeInvalid) {
			setResults([]);
			setActiveIndex(-1);
			setFilterMeta(null);
			setStatus(t("search.invalidRange"));
			return;
		}
		const trimmed = query.trim();
		const canQueryByText = trimmed.length >= 2 && query !== selected;
		const canQueryByFilter =
			hasNumericBounds &&
			(trimmed.length === 0 || trimmed.length >= 2) &&
			query !== selected;
		if (!canQueryByText && !canQueryByFilter) {
			if (query !== selected) {
				setResults([]);
				setActiveIndex(-1);
				setFilterMeta(null);
				setStatus("");
			}
			return;
		}

		setResults([]);
		setActiveIndex(-1);
		setFilterMeta(null);
		setStatus("");
		const controller = new AbortController();
		selection.current = controller;
		const timer = window.setTimeout(async () => {
			if (controller.signal.aborted) return;
			setStatus(t("search.searching"));
			try {
				const params = new URLSearchParams();
				if (trimmed.length >= 2) params.set("q", trimmed);
				if (level) params.set("level", level);
				if (hasNumericBounds && indicator) {
					params.set("indicator", indicator);
					if (minVal.trim() !== "") params.set("min", minVal.trim());
					if (maxVal.trim() !== "") params.set("max", maxVal.trim());
					if (period.trim() !== "") params.set("period", period.trim());
					if (quality) params.set("quality", quality);
				}
				const response = await fetch(`/api/geographies?${params}`, {
					signal: controller.signal,
				});
				if (!response.ok) throw new Error();
				const body: {
					data: Geography[];
					meta?: { numericFilter?: SearchNumericFilterSummary | null };
				} = await response.json();
				if (controller.signal.aborted) return;
				setResults(body.data);
				setActiveIndex(-1);
				const numericFilter = body.meta?.numericFilter ?? null;
				setFilterMeta(numericFilter);
				if (numericFilter?.periodDataStatus === "no_usable_data") {
					setStatus(
						t("cohort.noUsablePeriod", { period: numericFilter.period }),
					);
				} else if (body.data.length === 0) {
					setStatus(`${t("search.none")} ${t("search.noneHint")}`);
				} else if (body.data.length === 1) {
					setStatus(t("search.foundOne"));
				} else {
					setStatus(t("search.found", { count: body.data.length }));
				}
			} catch {
				if (!controller.signal.aborted) setStatus(t("search.unavailable"));
			}
		}, 250);
		return () => {
			window.clearTimeout(timer);
			controller.abort();
		};
	}, [
		query,
		selected,
		level,
		indicator,
		period,
		quality,
		minVal,
		maxVal,
		hasNumericBounds,
		rangeInvalid,
		t,
	]);

	async function select(place: Geography) {
		selection.current?.abort();
		const controller = new AbortController();
		selection.current = controller;
		setStatus(t("search.loadingProfile"));
		try {
			const response = await fetch(
				`/api/geographies/${encodeURIComponent(place.id)}`,
				{
					signal: controller.signal,
				},
			);
			if (!response.ok) throw new Error();
			const body: { data: Profile } = await response.json();
			if (controller.signal.aborted) return;
			onSelect(body.data);
			if (filtersRef.current) filtersRef.current.open = false;
			document.getElementById("geo-search-input")?.focus();
			setSelected(place.displayName);
			setQuery(place.displayName);
			setResults([]);
			setActiveIndex(-1);
			setStatus(t("search.profileLoaded", { name: place.displayName }));
		} catch {
			if (!controller.signal.aborted) setStatus(t("search.profileUnavailable"));
		}
	}

	function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
		if (event.defaultPrevented) return;
		if (
			event.key === "Escape" &&
			(results.length > 0 ||
				filtersRef.current?.open ||
				(query !== selected && query.length >= 2))
		) {
			if (filtersRef.current) filtersRef.current.open = false;
			selection.current?.abort();
			setStatus("");
			event.preventDefault();
			setResults([]);
			setActiveIndex(-1);
			document.getElementById("geo-search-input")?.focus();
			return;
		}
		if (
			results.length === 0 ||
			document.activeElement?.id !== "geo-search-input"
		)
			return;
		if (event.key === "ArrowDown") {
			event.preventDefault();
			setActiveIndex((current) =>
				current < results.length - 1 ? current + 1 : 0,
			);
		} else if (event.key === "ArrowUp") {
			event.preventDefault();
			setActiveIndex((current) =>
				current > 0 ? current - 1 : results.length - 1,
			);
		} else if (event.key === "Enter") {
			const target = results[activeIndex >= 0 ? activeIndex : 0];
			if (target) {
				event.preventDefault();
				void select(target);
			}
		}
	}

	function clearFilters() {
		setLevel("");
		setIndicator("");
		setPeriod("");
		setQuality("");
		setMinVal("");
		setMaxVal("");
		setFilterMeta(null);
		setSelected(null);
		if (query.trim().length < 2) {
			setResults([]);
			setActiveIndex(-1);
			setStatus("");
		}
	}

	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: keyboard navigation wrapper for search input and result list
		<div className="geo-search" onKeyDown={handleKeyDown}>
			<div className="geo-search-field">
				<div className="form-field">
					<label htmlFor="geo-search-input">{t("search.label")}</label>
					<input
						id="geo-search-input"
						disabled={!hydrated}
						className="control-input"
						value={query}
						onChange={(event) => {
							selection.current?.abort();
							setQuery(event.target.value);
							setSelected(null);
							setResults([]);
							setActiveIndex(-1);
							setStatus("");
						}}
						maxLength={120}
						placeholder={t("search.placeholder")}
						autoComplete="off"
					/>
				</div>
				<p className="search-status" role="status">
					{status}
				</p>
			</div>
			<div className="geo-search-actions">
				<details ref={filtersRef} className="geo-search-filters">
					<summary aria-label={t("search.filtersToggle")}>
						<svg
							aria-hidden="true"
							width="16"
							height="16"
							viewBox="0 0 16 16"
							fill="none"
							stroke="currentColor"
							strokeWidth="1.4"
							strokeLinecap="round"
						>
							<path d="M2 4h12M2 8h12M2 12h12M5 2.5v3M11 6.5v3M6 10.5v3" />
						</svg>
						<span aria-hidden="true">{t("search.filtersShort")}</span>
					</summary>
					<div className="form-stack">
						<div className="layer-filter-row">
							<label className="form-field">
								{t("search.level")}
								<select
									className="control-select"
									value={level}
									onChange={(event) => {
										setLevel(event.target.value as "" | Geography["level"]);
										setSelected(null);
									}}
								>
									<option value="">{t("search.allLevels")}</option>
									<option value="province">
										{levelLabel(locale, "province")}
									</option>
									<option value="commune">
										{levelLabel(locale, "commune")}
									</option>
								</select>
							</label>
							<SearchableSelect
								label={t("search.indicator")}
								value={indicator}
								onChange={(nextIndicator) => {
									setIndicator(nextIndicator);
									if (!nextIndicator) {
										setMinVal("");
										setMaxVal("");
										setPeriod("");
										setQuality("");
										setFilterMeta(null);
									}
									setSelected(null);
								}}
								options={[
									{ value: "", label: t("search.noIndicator") },
									...searchableIndicators.map((code) => ({
										value: code,
										label: indicatorLabel(
											locale,
											code,
											layers?.find((layer) => layer.indicator === code)
												?.label ?? code,
										),
									})),
								]}
							/>
						</div>
						{indicator && (
							<>
								<div className="layer-filter-row">
									<label className="form-field">
										{t("search.min")}
										<input
											className="control-input"
											type="number"
											inputMode="decimal"
											value={minVal}
											onChange={(event) => {
												setMinVal(event.target.value);
												setSelected(null);
											}}
										/>
									</label>
									<label className="form-field">
										{t("search.max")}
										<input
											className="control-input"
											type="number"
											inputMode="decimal"
											value={maxVal}
											onChange={(event) => {
												setMaxVal(event.target.value);
												setSelected(null);
											}}
										/>
									</label>
								</div>
								<div className="layer-filter-row">
									<label className="form-field">
										{t("search.period")}
										<input
											className="control-input"
											type="text"
											maxLength={32}
											placeholder="2025"
											value={period}
											onChange={(event) => {
												setPeriod(event.target.value);
												setSelected(null);
											}}
										/>
									</label>
									<label className="form-field">
										{t("search.quality")}
										<select
											className="control-select"
											value={quality}
											onChange={(event) => {
												setQuality(
													event.target.value as "" | "verified" | "supported",
												);
												setSelected(null);
											}}
										>
											<option value="">{t("search.allQuality")}</option>
											<option value="verified">
												{qualityLabel(locale, "verified")}
											</option>
											<option value="supported">
												{qualityLabel(locale, "supported")}
											</option>
										</select>
									</label>
								</div>
							</>
						)}
						{filterMeta && (
							<div className="search-filter-meta" role="status">
								<p className="muted">
									<strong>
										{indicatorLabel(
											locale,
											filterMeta.indicator,
											filterMeta.label,
										)}
									</strong>
									{` (${unitLabel(locale, filterMeta.unit)}${filterMeta.period ? ` · ${filterMeta.period}` : ""})`}
									{filterMeta.definition ? ` — ${filterMeta.definition}` : ""}
								</p>
								<p className="muted">
									{t("search.exclusionSummary", {
										matched: filterMeta.matchedCount,
										missing: filterMeta.excludedMissingCount,
										outOfRange: filterMeta.excludedOutOfRangeCount,
									})}
								</p>
							</div>
						)}
						{(level || indicator || period || quality || minVal || maxVal) && (
							<div>
								<button
									type="button"
									className="btn btn-quiet btn-sm"
									onClick={clearFilters}
								>
									{t("search.clearFilters")}
								</button>
							</div>
						)}
					</div>
				</details>
				{action}
			</div>
			{results.length > 0 ? (
				<ul id={listboxId} className="search-results">
					{results.map((place, index) => (
						<li key={place.id}>
							<button
								type="button"
								data-active={index === activeIndex ? "true" : undefined}
								onClick={() => select(place)}
							>
								<strong>{formalPlaceName(locale, place)}</strong>
								<span>
									{t("search.resultMeta", {
										level: levelLabel(locale, place.level, place),
										parent: place.parentName ?? t("common.vietnam"),
									})}
								</span>
							</button>
						</li>
					))}
				</ul>
			) : null}
		</div>
	);
}
