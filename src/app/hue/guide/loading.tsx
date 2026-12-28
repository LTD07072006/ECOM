import "../../styles/read.css";
import styles from "@/features/hue/guide/HueGuide.module.css";
import { getI18n } from "@/lib/i18n/server";

export default async function Loading() {
	const { t } = await getI18n();
	return (
		<main
			id="main-content"
			tabIndex={-1}
			className={`read-page ${styles.page}`}
		>
			<span role="status" className="sr-only">
				{t("common.loading")}
			</span>
			<div className={`${styles.sheet} skeleton-stack`} aria-hidden="true">
				<div className="skeleton skeleton-title" />
				<div className="skeleton skeleton-line" />
				<div className="skeleton skeleton-line skeleton-line--short" />
				<div className="skeleton skeleton-panel" />
			</div>
		</main>
	);
}
