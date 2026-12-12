import "../../styles/read.css";
import { getI18n } from "../../../lib/i18n/server";

export default async function InquiryStatusLoading() {
	const { t } = await getI18n();
	return (
		<main id="main-content" className="read-page" tabIndex={-1}>
			<article className="read-sheet">
				<div className="read-column" aria-busy="true">
					<h1>{t("status.title")}</h1>
					<p>{t("status.intro")}</p>
					<p role="status" className="route-loading">
						{t("common.loading")}
					</p>
					<div className="skeleton-stack">
						<div className="skeleton skeleton-field" />
						<div className="skeleton skeleton-chip" />
					</div>
				</div>
			</article>
		</main>
	);
}
