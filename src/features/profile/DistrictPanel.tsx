"use client";

import { useState } from "react";
import { useI18n } from "../../lib/i18n/provider";
import { normalizeSearch } from "../geography/domain";
import type { Profile } from "../geography/types";
import type { ProvinceMicroLocation } from "../map/province-detail-locations";
import {
	classifyDistrict,
	communeAtPoint,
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
	const [kind, setKind] = useState("ward_cluster");
	const [sector, setSector] = useState("");
	const [query, setQuery] = useState("");
	const [compare, setCompare] = useState<string[]>([]);
	const select = (item: ProvinceDistrictProfile | null) => {
		onSelect?.(item);
	};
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
			<section className="district-panel">
				<button type="button" onClick={() => select(null)}>
					{t("district.back")}
				</button>
				<h3>{selected.name[locale]}</h3>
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
		<section className="district-panel">
			<div className="district-filters">
				<label>
					{t("district.search")}
					<input
						value={query}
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
								<option value="">{t("district.all")}</option>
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
						<li className="district-card" key={item.id}>
							<div>
								<button type="button" onClick={() => select(item)}>
									{item.name[locale]}
								</button>
								<p className="muted">
									{scope(item)}
									{item.reference && (
										<>
											{" "}
											· {item.code} · {t("district.population")}{" "}
											{number(item.demographics.population)} ·{" "}
											{number(item.demographics.density)}/km²
										</>
									)}
									{item.economicRole ? ` · ${role(item)}` : ""}
								</p>
							</div>
							<label>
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
								/>{" "}
								{t("district.compare")}
							</label>
						</li>
					))}
				</ul>
			)}
		</section>
	);
}
