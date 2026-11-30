import Link from "next/link";
import { notFound } from "next/navigation";
import { loadPublicCatalog } from "../../../features/geography/catalog";
import {
	inventoryListing,
	inventoryProvinces,
	inventoryReviewedOn,
} from "../../../features/inventory/catalog";
import styles from "../../../features/inventory/inventory.module.css";
import { SaveInventory } from "../../../features/inventory/SaveInventory";
import { canonicalInfrastructurePois } from "../../../features/map/proximity";
import { getI18n } from "../../../lib/i18n/server";

export default async function ListingPage({
	params,
}: {
	params: Promise<{ listingId: string }>;
}) {
	const listing = inventoryListing((await params).listingId);
	if (!listing) notFound();
	const [{ locale, t, formatNumber, formatDate }, catalog] = await Promise.all([
		getI18n(),
		loadPublicCatalog(undefined, false, "province"),
	]);
	const province = catalog.geographies.find(
		({ code }) => code === listing.provinceCode,
	);
	const point = canonicalInfrastructurePois.find(
		({ code }) => code === listing.referencePoint,
	);
	const visitHref = point
		? `/site-visit?${new URLSearchParams({
				label: t("inventory.referenceLabel", {
					name: listing.location[locale],
				}),
				lng: String(point.longitude),
				lat: String(point.latitude),
			})}`
		: null;
	const number = (value: number | undefined, unit: string) =>
		value == null ? "—" : `${formatNumber(value)} ${unit}`;
	const area =
		listing.areaM2 == null
			? t("inventory.unknownArea")
			: `${formatNumber(listing.areaM2)} m² · ${t(`inventory.area.${listing.areaBasis}`)}`;

	return (
		<main id="main-content" tabIndex={-1} className={styles.page}>
			<Link
				className="btn btn-quiet btn-sm"
				href={`/inventory?province=${listing.provinceCode}`}
			>
				{t("inventory.back")}
			</Link>
			<header className={styles.hero}>
				<h1>{listing.name[locale]}</h1>
				<p>
					{listing.location[locale]} ·{" "}
					{inventoryProvinces[listing.provinceCode][locale]}
				</p>
			</header>
			<div className={styles.detailGrid}>
				<section className={styles.panel} aria-labelledby="spec-heading">
					<h2 id="spec-heading">{t("inventory.spec")}</h2>
					<dl className={styles.facts}>
						<div>
							<dt>{t("inventory.kind")}</dt>
							<dd>{t(`inventory.${listing.kind}`)}</dd>
						</div>
						<div>
							<dt>{t("inventory.scope")}</dt>
							<dd>{t(`inventory.scope.${listing.scope}`)}</dd>
						</div>
						<div>
							<dt>{t("inventory.area")}</dt>
							<dd>{area}</dd>
						</div>
						<div>
							<dt>{t("inventory.load")}</dt>
							<dd>
								{listing.floorLoad == null
									? "—"
									: t("inventory.loadValue", {
											value: formatNumber(listing.floorLoad),
										})}
							</dd>
						</div>
						<div>
							<dt>{t("inventory.height")}</dt>
							<dd>{number(listing.clearHeight, "m")}</dd>
						</div>
						{listing.parkWaterM3Day != null && (
							<div>
								<dt>{t("inventory.water")}</dt>
								<dd>
									{t("inventory.dailyCapacity", {
										value: formatNumber(listing.parkWaterM3Day),
									})}
								</dd>
							</div>
						)}
						{listing.parkWastewaterM3Day != null && (
							<div>
								<dt>{t("inventory.wastewater")}</dt>
								<dd>
									{t("inventory.dailyCapacity", {
										value: formatNumber(listing.parkWastewaterM3Day),
									})}
								</dd>
							</div>
						)}
					</dl>
					{listing.scope === "park" && (
						<p className="muted">{t("inventory.parkNote")}</p>
					)}
				</section>
				<section className={styles.panel} aria-labelledby="source-heading">
					<h2 id="source-heading">{t("inventory.availability")}</h2>
					<p>
						<strong>
							{t(`inventory.availability.${listing.availability}`)}
						</strong>
					</p>
					<p className="muted">{t("inventory.confirm")}</p>
					<p className="muted">
						{t("inventory.reviewed", { date: formatDate(inventoryReviewedOn) })}
					</p>
					<div className="action-row">
						<a className="btn btn-secondary" href={listing.sourceUrl}>
							{t("inventory.source")} · {listing.operator}
						</a>
						<a href={listing.contactUrl}>{t("inventory.contact")}</a>
					</div>
					<SaveInventory id={listing.id} />
					{(province || visitHref) && (
						<div className={styles.locationActions}>
							{province && (
								<Link href={`/?province=${province.id}`}>
									{t("inventory.provinceMap")}
								</Link>
							)}
							{visitHref && (
								<Link href={visitHref}>{t("inventory.referenceMap")}</Link>
							)}
						</div>
					)}
				</section>
			</div>
		</main>
	);
}
