import "./styles/map.css";
import { getI18n } from "../lib/i18n/server";

export default async function HomeLoading() {
	const { t } = await getI18n();
	return (
		<main className="app-shell" id="map-workspace" tabIndex={-1}>
			<div className="workspace database-map-workspace" aria-busy="true">
				<div className="stage-head">
					<div className="skeleton skeleton-title" />
					<p role="status" className="route-loading">
						{t("common.loading")}
					</p>
				</div>
				<div className="map-stage-body">
					<div className="skeleton-map-stage">
						<div className="skeleton skeleton-line skeleton-line--short" />
					</div>
				</div>
			</div>
		</main>
	);
}
