"use client";

import "../styles/decision.css";
import { useI18n } from "../../lib/i18n/provider";

export default function DecisionLoading() {
	const { t } = useI18n();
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
		</main>
	);
}
