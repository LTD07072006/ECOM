import "../styles/decision.css";
import { getI18n } from "../../lib/i18n/server";

const COPY = {
	vi: {
		title: "Nghiên cứu khách hàng & MIS",
		status: "Đang đọc nghiên cứu đã công bố từ PostGIS…",
	},
	en: {
		title: "Customer Research & MIS",
		status: "Reading published research from PostGIS…",
	},
} as const;

export default async function CustomerResearchLoading() {
	const { uiLocale } = await getI18n();
	const copy = COPY[uiLocale === "vi" ? "vi" : "en"];
	return (
		<main id="main-content" className="decision-page" tabIndex={-1}>
			<header className="decision-page-header">
				<div className="decision-page-intro">
					<h1>{copy.title}</h1>
					<p role="status">{copy.status}</p>
				</div>
			</header>
			<div aria-busy="true">
				<div className="skeleton-cards">
					<div className="skeleton" />
					<div className="skeleton" />
					<div className="skeleton" />
					<div className="skeleton" />
				</div>
			</div>
		</main>
	);
}
