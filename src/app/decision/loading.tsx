import "../styles/decision.css";
import { getI18n } from "../../lib/i18n/server";

export default async function DecisionLoading() {
	const { t } = await getI18n();
	return (
		<main id="main-content" className="decision-page" tabIndex={-1}>
			<header className="decision-page-header">
				<div className="decision-page-intro">
					<h1>{t("decision.title")}</h1>
					<p>{t("decision.lede")}</p>
					<p role="status" className="route-loading">
						{t("region.loading")}
					</p>
				</div>
			</header>
			<div className="decision-flow" aria-busy="true">
				<section className="panel skeleton skeleton-panel" />
				<section className="panel skeleton skeleton-panel" />
			</div>
		</main>
	);
}
