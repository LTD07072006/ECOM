import "../styles/site-visit.css";
import { getI18n } from "../../lib/i18n/server";

export default async function SiteVisitLoading() {
	const { t } = await getI18n();
	return (
		<main id="site-visit-main" className="site-visit-page" tabIndex={-1}>
			<header className="site-visit-hero">
				<div>
					<h1>{t("siteVisit.title")}</h1>
					<p>{t("siteVisit.lede")}</p>
					<p role="status" className="route-loading">
						{t("common.loading")}
					</p>
				</div>
			</header>
			<section className="site-visit-layout" aria-busy="true">
				<div className="site-visit-map-wrap">
					<div className="skeleton skeleton-block" />
				</div>
				<div className="site-visit-panel">
					<div className="skeleton-stack">
						<div className="skeleton skeleton-title" />
						<div className="skeleton skeleton-field" />
						<div className="skeleton skeleton-field" />
						<div className="skeleton skeleton-line skeleton-line--short" />
					</div>
				</div>
			</section>
		</main>
	);
}
