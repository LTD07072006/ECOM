import "../styles/read.css";
import { getI18n } from "../../lib/i18n/server";

export default async function InvestorGuideLoading() {
	const { t } = await getI18n();
	return (
		<main id="main-content" className="read-page" tabIndex={-1}>
			<article className="read-sheet">
				<div className="read-column" aria-busy="true">
					<h1>{t("guide.title")}</h1>
					<p role="status" className="route-loading">
						{t("common.loading")}
					</p>
					<div className="skeleton-stack">
						<div className="skeleton skeleton-line" />
						<div className="skeleton skeleton-line" />
						<div className="skeleton skeleton-line skeleton-line--short" />
					</div>
					<div className="skeleton skeleton-panel" />
				</div>
			</article>
		</main>
	);
}
