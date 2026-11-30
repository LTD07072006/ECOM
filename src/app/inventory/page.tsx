import type { Metadata } from "next";
import { InventoryCatalog } from "../../features/inventory/InventoryCatalog";
import {
	inventoryProvinces,
	inventoryReviewedOn,
} from "../../features/inventory/catalog";
import styles from "../../features/inventory/inventory.module.css";
import { getI18n } from "../../lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
	const { t } = await getI18n();
	return { title: t("inventory.title"), description: t("inventory.lede") };
}

export default async function InventoryPage({
	searchParams,
}: {
	searchParams: Promise<{ province?: string | string[] }>;
}) {
	const [{ t, formatDate }, query] = await Promise.all([
		getI18n(),
		searchParams,
	]);
	const province =
		typeof query.province === "string" &&
		Object.hasOwn(inventoryProvinces, query.province)
			? query.province
			: "";
	return (
		<main id="main-content" tabIndex={-1} className={styles.page}>
			<header className={styles.hero}>
				<h1>{t("inventory.title")}</h1>
				<p>{t("inventory.lede")}</p>
				<p className={styles.review}>
					{t("inventory.reviewed", { date: formatDate(inventoryReviewedOn) })}
				</p>
			</header>
			<InventoryCatalog key={province} initialProvince={province} />
		</main>
	);
}
