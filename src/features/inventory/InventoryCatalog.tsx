"use client";

import Link from "next/link";
import { useState } from "react";
import { useI18n } from "../../lib/i18n/provider";
import {
	type InventoryListing,
	inventoryKinds,
	inventoryListings,
	inventoryProvinces,
	matchInventory,
} from "./catalog";
import styles from "./inventory.module.css";

export function InventoryCatalog({
	initialProvince,
}: {
	initialProvince: string;
}) {
	const { locale, t, formatNumber } = useI18n();
	const [kind, setKind] = useState("");
	const [province, setProvince] = useState(initialProvince);
	const [area, setArea] = useState("");
	const [scope, setScope] = useState("");
	const [selected, setSelected] = useState<string[]>([]);
	const show = inventoryListings.filter((listing) =>
		matchInventory(listing, {
			kind,
			province,
			scope,
			minArea: area === "" ? null : Number(area),
		}),
	);
	const compare = inventoryListings.filter(({ id }) => selected.includes(id));
	const provinces = Object.entries(inventoryProvinces).sort((a, b) =>
		a[1][locale].localeCompare(b[1][locale], locale),
	);

	function areaLabel(listing: InventoryListing) {
		return listing.areaM2 === null
			? t("inventory.unknownArea")
			: `${formatNumber(listing.areaM2)} m² · ${t(`inventory.area.${listing.areaBasis}`)}`;
	}

	return (
		<>
			<section
				className={styles.filters}
				aria-labelledby="inventory-filter-title"
			>
				<h2 id="inventory-filter-title">{t("inventory.filters")}</h2>
				<div className={styles.filterGrid}>
					<label className="form-field">
						{t("inventory.kind")}
						<select
							value={kind}
							onChange={(event) => setKind(event.target.value)}
						>
							<option value="">{t("inventory.allKinds")}</option>
							{inventoryKinds.map((item) => (
								<option key={item} value={item}>
									{t(`inventory.${item}`)}
								</option>
							))}
						</select>
					</label>
					<label className="form-field">
						{t("inventory.province")}
						<select
							value={province}
							onChange={(event) => setProvince(event.target.value)}
						>
							<option value="">{t("inventory.allProvinces")}</option>
							{provinces.map(([code, name]) => (
								<option key={code} value={code}>
									{name[locale]}
								</option>
							))}
						</select>
					</label>
					<label className="form-field">
						{t("inventory.minArea")}
						<input
							type="number"
							min="0"
							step="any"
							value={area}
							onChange={(event) => setArea(event.target.value)}
						/>
					</label>
					<label className="form-field">
						{t("inventory.scope")}
						<select
							value={scope}
							onChange={(event) => setScope(event.target.value)}
						>
							<option value="">{t("inventory.allScopes")}</option>
							<option value="unit">{t("inventory.scope.unit")}</option>
							<option value="park">{t("inventory.scope.park")}</option>
						</select>
					</label>
				</div>
				<div className={styles.filterFooter}>
					<p className="muted" role="status">
						{t("inventory.results", { count: formatNumber(show.length) })}
					</p>
					{area && <p className="muted">{t("inventory.areaExclusion")}</p>}
					{(kind || province || area || scope) && (
						<button
							type="button"
							className="btn btn-quiet btn-sm"
							onClick={() => {
								setKind("");
								setProvince("");
								setArea("");
								setScope("");
							}}
						>
							{t("inventory.reset")}
						</button>
					)}
				</div>
			</section>
			{show.length ? (
				<ul className={styles.results}>
					{show.map((listing) => {
						const checked = selected.includes(listing.id);
						return (
							<li className={styles.listing} key={listing.id}>
								<div className={styles.listingTitle}>
									<span className={styles.kind}>
										{t(`inventory.${listing.kind}`)}
									</span>
									<h2>
										<Link href={`/inventory/${listing.id}`}>
											{listing.name[locale]}
										</Link>
									</h2>
									<p>
										{inventoryProvinces[listing.provinceCode][locale]} ·{" "}
										{listing.operator}
									</p>
								</div>
								<div className={styles.listingFacts}>
									<strong>{areaLabel(listing)}</strong>
									<span>
										{t(`inventory.availability.${listing.availability}`)}
									</span>
								</div>
								<label className={styles.compareCheckbox}>
									<input
										type="checkbox"
										checked={checked}
										disabled={!checked && selected.length >= 3}
										onChange={(event) => {
											const active = event.target.checked;
											setSelected((current) =>
												active
													? [...current, listing.id]
													: current.filter((id) => id !== listing.id),
											);
										}}
										aria-label={t("inventory.compareListing", {
											name: listing.name[locale],
										})}
									/>
									{t("inventory.compare")}
								</label>
							</li>
						);
					})}
				</ul>
			) : (
				<p className={styles.empty}>{t("inventory.empty")}</p>
			)}
			{compare.length > 0 && (
				<section
					className={styles.panel}
					aria-labelledby="inventory-compare-title"
				>
					<div className={styles.panelHeading}>
						<h2 id="inventory-compare-title">{t("inventory.compareTitle")}</h2>
						<button
							type="button"
							className="btn btn-quiet btn-sm"
							onClick={() => setSelected([])}
						>
							{t("inventory.clearCompare")}
						</button>
					</div>
					<p className="muted">{t("inventory.compareNote")}</p>
					{compare.length < 2 ? (
						<p>{t("inventory.pickMore")}</p>
					) : (
						<div className={styles.tableWrap}>
							<table className="data-table">
								<thead>
									<tr>
										<th scope="col">{t("inventory.spec")}</th>
										{compare.map((listing) => (
											<th key={listing.id} scope="col">
												<Link href={`/inventory/${listing.id}`}>
													{listing.name[locale]}
												</Link>
											</th>
										))}
									</tr>
								</thead>
								<tbody>
									<tr>
										<th scope="row">{t("inventory.area")}</th>
										{compare.map((listing) => (
											<td key={listing.id}>{areaLabel(listing)}</td>
										))}
									</tr>
									<tr>
										<th scope="row">{t("inventory.load")}</th>
										{compare.map((listing) => (
											<td key={listing.id}>
												{listing.floorLoad == null
													? "—"
													: t("inventory.loadValue", {
															value: formatNumber(listing.floorLoad),
														})}
											</td>
										))}
									</tr>
									<tr>
										<th scope="row">{t("inventory.height")}</th>
										{compare.map((listing) => (
											<td key={listing.id}>
												{listing.clearHeight == null
													? "—"
													: `${formatNumber(listing.clearHeight)} m`}
											</td>
										))}
									</tr>
									<tr>
										<th scope="row">{t("inventory.availability")}</th>
										{compare.map((listing) => (
											<td key={listing.id}>
												{t(`inventory.availability.${listing.availability}`)}
											</td>
										))}
									</tr>
									<tr>
										<th scope="row">{t("inventory.source")}</th>
										{compare.map((listing) => (
											<td key={listing.id}>
												<a href={listing.sourceUrl}>{listing.operator}</a>
											</td>
										))}
									</tr>
								</tbody>
							</table>
						</div>
					)}
				</section>
			)}
		</>
	);
}
