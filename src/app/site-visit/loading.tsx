"use client";

import "../styles/site-visit.css";
import { useI18n } from "../../lib/i18n/provider";

export default function SiteVisitLoading() {
	const { t } = useI18n();
	return (
		<main id="main-content" className="site-visit-page" tabIndex={-1}>
			<header className="site-visit-hero">
				<div>
					<h1>{t("siteVisit.title")}</h1>
					<p>{t("siteVisit.lede")}</p>
				</div>
			</header>
			<section className="site-visit-layout" aria-busy="true">
				<div className="site-visit-map-wrap">
					<p role="status" className="route-loading">
						{t("common.loading")}
					</p>
				</div>
			</section>
		</main>
	);
}
