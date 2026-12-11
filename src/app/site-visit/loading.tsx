"use client";

import "../styles/site-visit.css";
import { useI18n } from "../../lib/i18n/provider";

export default function SiteVisitLoading() {
	const { t } = useI18n();
	return (
		<main id="main-content" className="site-visit-page" tabIndex={-1}>
			<header className="site-visit-hero">
				<h1>{t("siteVisit.title")}</h1>
				<p role="status" className="route-loading">
					{t("common.loading")}
				</p>
			</header>
		</main>
	);
}
