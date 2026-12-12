"use client";

import "../styles/read.css";
import { useI18n } from "../../lib/i18n/provider";

export default function InvestorGuideLoading() {
	const { t } = useI18n();
	return (
		<main id="main-content" className="read-page" tabIndex={-1}>
			<div className="read-sheet">
				<div className="read-column">
					<h1>{t("guide.title")}</h1>
					<p role="status" className="route-loading">
						{t("common.loading")}
					</p>
				</div>
			</div>
		</main>
	);
}
