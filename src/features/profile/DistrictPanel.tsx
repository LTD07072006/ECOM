"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { useI18n } from "../../lib/i18n/provider";
import { normalizeSearch } from "../geography/domain";
import type { Profile } from "../geography/types";
import type { ProvinceMicroLocation } from "../map/province-detail-locations";
import {
	classifyDistrict,
	communeAtPoint,
	communeBadge,
	getInvestmentAreas,
	type ProvinceDistrictProfile,
} from "../map/province-districts";
import { CommuneFacts } from "./CommuneFacts";
import { UtilitySpecs } from "./UtilitySpecs";

const sectors = [
	"retail",
	"manufacturing",
	"logistics",
	"enterprise",
	"data_center",
	"semiconductor",
	"agritech_coldchain",
] as const;

const PANEL_COPY = {
	vi: {
		advisoryBadge: "Cụm trọng điểm",
		allClusters: "Tất cả cụm trọng điểm",
		selected: "Đã chọn",
		remove: "Bỏ chọn",
		clearSelection: "Bỏ chọn hết",
		viewDetails: "Xem thông tin",
		showingCount: (count: number) => `Đang hiển thị ${count} khu vực`,
		clearFilters: "Xóa bộ lọc",
		searchPlaceholder: "Tên hoặc mã xã, phường, đặc khu, cụm…",
	},
	en: {
		advisoryBadge: "Key cluster",
		allClusters: "All key clusters",
		selected: "Selected",
		remove: "Remove",
		clearSelection: "Clear selection",
		viewDetails: "View details",
		showingCount: (count: number) => `Showing ${count} sub-areas`,
		clearFilters: "Clear filters",
		searchPlaceholder: "Ward, commune, special zone or cluster name or code…",
	},
} as const;

export function DistrictPanel({
	items,
	selected,
	error,
	loading,
	retry,
	province,
	locations,
	onSelect,
	onLocate,
}: {
	items: ProvinceDistrictProfile[];
	selected: ProvinceDistrictProfile | null;
	error: boolean;
	loading: boolean;
	retry: () => void;
	province: Profile;
	locations: ProvinceMicroLocation[];
	onSelect?: (district: ProvinceDistrictProfile | null) => void;
	onLocate: (location: ProvinceMicroLocation) => void;
}) {
	const { locale, t, formatNumber } = useI18n();
	const copy = PANEL_COPY[locale];
	const [kind, setKind] = useState("ward_cluster");
	const [sector, setSector] = useState("");
	const [query, setQuery] = useState("");
	const [compare, setCompare] = useState<string[]>([]);
	const panel = useRef<HTMLElement>(null);
	const origin = useRef<{ id: string; top: number } | null>(null);
	const openDetails = (
		item: ProvinceDistrictProfile,
		button: HTMLButtonElement,
	) => {
		origin.current = {
			id: item.id,
			top: button.getBoundingClientRect().top,
		};
		onSelect?.(item);
	};
	useLayoutEffect(() => {
		const root = panel.current;
		const saved = origin.current;
		if (!root || loading || error || !saved) return;
		if (selected?.id === saved.id) {
			root.querySelector<HTMLElement>("h3")?.focus({ preventScroll: true });
			root
				.querySelector(".district-back-btn")
				?.scrollIntoView({ block: "center", behavior: "instant" });
		} else if (!selected?.id) {
			origin.current = null;
			const card = root.querySelector(
				`[data-unit-id="${CSS.escape(saved.id)}"]`,
			);
			const button = card?.querySelector<HTMLButtonElement>(
				".district-card-title",
			);
			if (!button) return;
			button.focus({ preventScroll: true });
			const top =
				saved.top >= 100 &&
				saved.top + button.offsetHeight <= window.innerHeight
					? saved.top
					: window.innerHeight / 2;
			window.scrollBy({
				top: button.getBoundingClientRect().top - top,
				behavior: "instant",
			});
		}
	}, [selected?.id, loading, error]);
	const missing = t("district.missing");
	const number = (value: number | null) =>
		value === null ? missing : formatNumber(value);
	const role = (item: ProvinceDistrictProfile) =>
		item.economicRole?.[locale] ?? missing;
	const linked = (item: ProvinceDistrictProfile) =>
		locations.filter(
			(location) =>
				item.linkedMicroLocationIds.includes(location.id) ||
				communeAtPoint([item], location)?.id === item.id,
		);
	const count = (item: ProvinceDistrictProfile) =>
		linked(item).length
			? formatNumber(
					linked(item).filter(
						(location) => location.category !== "logistics_hub",
					).length,
				)
			: missing;
	const recommendations = (item: ProvinceDistrictProfile) =>
		item.recommendedSectors
			.map(({ sector }) => t(`district.${sector}`))
			.join(", ") || missing;
	const scope = (item: ProvinceDistrictProfile) =>
		t(item.scope === "current" ? "district.current" : "district.advisory");
	if (error)
		return (
			<p role="status">
				{t("district.error")}{" "}
				<button type="button" onClick={retry}>
					{t("district.retry")}
				</button>
			</p>
		);
	if (loading) return <p role="status">{t("district.loading")}</p>;
	if (selected) {
		const context =
			selected.scope === "current" ? selected : communeAtPoint(items, selected);
		return (
			<section ref={panel} className="district-panel">
				<div>
					<button
						type="button"
						className="district-back-btn"
						onClick={() => onSelect?.(null)}
					>
						← {t("district.back")}
					</button>
				</div>
				<h3 tabIndex={-1}>{selected.name[locale]}</h3>
				<p className="muted">{scope(selected)}</p>
				<CommuneFacts item={selected} context={context} />
				<h4>{t("district.sectors")}</h4>
				{selected.recommendedSectors.length ? (
					<ul>
						{selected.recommendedSectors.map(({ sector, reason }) => (
							<li key={sector}>
								{t(`district.${sector}`)}: {reason[locale]}
							</li>
						))}
					</ul>
				) : (
					<p>{missing}</p>
				)}
				<h4>{t("district.locations")}</h4>
				{linked(selected).length ? (
					<ul>
						{linked(selected).map((item) => (
							<li key={item.id}>
								<button type="button" onClick={() => onLocate(item)}>
									{item.name[locale]}
								</button>
								<UtilitySpecs location={item} />
							</li>
						))}
					</ul>
				) : (
					<p>{missing}</p>
				)}
			</section>
		);
	}
	const areas = getInvestmentAreas(province);
	const visible = (kind === "ward_cluster" ? items : areas).filter(
		(item) =>
			(!kind ||
				kind ===
					classifyDistrict(item.scope, item.recommendedSectors[0]?.sector)) &&
			(!sector ||
				item.recommendedSectors.some((entry) => entry.sector === sector)) &&
			(item.code.includes(query.trim()) ||
				normalizeSearch(item.name[locale]).includes(
					normalizeSearch(query.trim()),
				)),
	);
	const compared = compare.flatMap((id) =>
		[...items, ...areas].filter((item) => item.id === id),
	);
	return (
		<section ref={panel} className="district-panel">
			<div className="district-filters">
				<label>
					{t("district.search")}
					<input
						value={query}
						placeholder={copy.searchPlaceholder}
						onChange={(event) => setQuery(event.target.value)}
					/>
				</label>
				<label>
					{t("district.category")}
					<select
						value={kind}
						onChange={(event) => {
							setKind(event.target.value);
							setSector("");
						}}
					>
						<option value="ward_cluster">{t("district.ward_cluster")}</option>
						{areas.length > 0 && (
							<optgroup label={t("district.advisory")}>
								<option value="">{copy.allClusters}</option>
								{(["urban", "industrial", "gateway"] as const).map((key) => (
									<option key={key} value={key}>
										{t(`district.${key}`)}
									</option>
								))}
							</optgroup>
						)}
					</select>
				</label>
				{kind !== "ward_cluster" && (
					<label>
						{t("district.sectors")}
						<select
							value={sector}
							onChange={(event) => setSector(event.target.value)}
						>
							<option value="">{t("district.all")}</option>
							{sectors.map((key) => (
								<option key={key} value={key}>
									{t(`district.${key}`)}
								</option>
							))}
						</select>
					</label>
				)}
			</div>
			<div className="district-meta-bar">
				<p className="muted district-meta-summary">
					{copy.showingCount(visible.length)}
				</p>
				{(query !== "" || sector !== "" || kind !== "ward_cluster") && (
					<div className="district-meta-actions">
						<button
							type="button"
							className="district-reset-btn"
							onClick={() => {
								setQuery("");
								setKind("ward_cluster");
								setSector("");
							}}
						>
							{copy.clearFilters}
						</button>
					</div>
				)}
			</div>
			{compared.length > 0 && (
				<div className="district-selection district-meta-actions">
					<span>
						{copy.selected} {compared.length}/3
					</span>
					{compared.map((item) => (
						<button
							type="button"
							key={item.id}
							className="district-reset-btn"
							aria-label={`${copy.remove} ${item.name[locale]}`}
							onClick={() =>
								setCompare((ids) => ids.filter((id) => id !== item.id))
							}
						>
							{item.name[locale]} ×
						</button>
					))}
					<button
						type="button"
						className="district-reset-btn"
						onClick={() => setCompare([])}
					>
						{copy.clearSelection}
					</button>
				</div>
			)}
			{compared.length >= 2 && (
				<div className="district-comparison">
					<table>
						<caption>{t("district.compare")}</caption>
						<thead>
							<tr>
								<td />
								{compared.map((item) => (
									<th scope="col" key={item.id}>
										{item.name[locale]}
										<br />
										{scope(item)}
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							{(
								[
									[
										"district.population",
										(item: ProvinceDistrictProfile) =>
											number(item.demographics.population),
									],
									[
										"district.density",
										(item: ProvinceDistrictProfile) =>
											number(item.demographics.density),
									],
									["district.role", role],
									[
										"district.connections",
										(item: ProvinceDistrictProfile) =>
											item.realEstateAndUtilities.connections?.[locale] ??
											missing,
									],
									["district.zoneCount", count],
									["district.sectors", recommendations],
								] as const
							).map(([key, value]) => (
								<tr key={key}>
									<th scope="row">{t(key)}</th>
									{compared.map((item) => (
										<td key={item.id}>{value(item)}</td>
									))}
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}
			{!visible.length ? (
				<p role="status">{t("district.empty")}</p>
			) : (
				<ul className="district-list">
					{visible.map((item) => (
						<li
							data-unit-id={item.id}
							className={`district-card ${
								item.scope === "advisory" ? "is-advisory" : "is-current"
							}`}
							key={item.id}
						>
							<div className="district-card-top">
								<span
									className={`district-scope-badge ${
										item.scope === "advisory" ? "is-advisory" : "is-current"
									}`}
								>
									{item.scope === "advisory"
										? copy.advisoryBadge
										: communeBadge(item.name.vi, locale === "vi")}
								</span>
								<label className="district-compare-check">
									<input
										type="checkbox"
										checked={compare.includes(item.id)}
										disabled={compare.length >= 3 && !compare.includes(item.id)}
										onChange={(event) =>
											setCompare(
												event.target.checked
													? [...compare, item.id]
													: compare.filter((id) => id !== item.id),
											)
										}
										aria-label={`${t("district.compare")}: ${item.name[locale]}`}
									/>
									<span>{t("district.compare")}</span>
								</label>
							</div>
							<button
								type="button"
								className="district-card-title"
								aria-label={`${item.name[locale]} · ${copy.viewDetails}`}
								onClick={(event) => openDetails(item, event.currentTarget)}
							>
								{item.name[locale]} <span aria-hidden="true">→</span>
							</button>
							<p className="muted district-card-role">
								{item.reference ? (
									<>
										{t("district.population")}{" "}
										{number(item.demographics.population)} ·{" "}
										{number(item.demographics.density)}/km²
										{item.economicRole ? ` · ${role(item)}` : ""}
									</>
								) : item.economicRole ? (
									role(item)
								) : (
									scope(item)
								)}
							</p>
							{item.recommendedSectors.length > 0 && (
								<div className="district-card-footer">
									<div className="district-card-tags">
										{item.recommendedSectors
											.slice(0, 2)
											.map(({ sector: s }) => (
												<span key={s} className="district-sector-chip">
													{t(`district.${s}`)}
												</span>
											))}
									</div>
								</div>
							)}
						</li>
					))}
				</ul>
			)}
		</section>
	);
}
