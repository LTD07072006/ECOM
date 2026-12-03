"use client";

import { useState } from "react";
import { useI18n } from "../../lib/i18n/provider";
import { driveColors, driveMinutes } from "./drive-time";
import type { SiteVisitCandidate } from "./site-visit-state";
import type { useDriveTime } from "./useDriveTime";

export function DriveTimePanel({
	candidate,
	enabled,
	analysis,
}: {
	candidate: SiteVisitCandidate | null;
	enabled: boolean;
	analysis: ReturnType<typeof useDriveTime>;
}) {
	const { t, formatNumber, formatDate } = useI18n();
	const [competitors, setCompetitors] = useState<Set<string>>(() => new Set());
	const { status } = analysis;
	const result = status.kind === "ready" ? status.result : null;

	function toggleCompetitor(id: string, checked: boolean) {
		setCompetitors((current) => {
			const next = new Set(current);
			if (checked) next.add(id);
			else next.delete(id);
			return next;
		});
	}

	return (
		<section className="drive-time-panel" aria-labelledby="drive-time-heading">
			<h3 id="drive-time-heading">{t("driveTime.title")}</h3>
			<p className="muted">
				{t(
					!enabled
						? "driveTime.unconfigured"
						: !candidate
							? "driveTime.pick"
							: "driveTime.method",
				)}
			</p>
			{enabled && candidate && (
				<div className="action-row">
					<button
						type="button"
						className="btn btn-secondary"
						disabled={status.kind === "pending"}
						onClick={() => void analysis.calculate(candidate)}
					>
						{t(status.kind === "pending" ? "driveTime.busy" : "driveTime.run")}
					</button>
					{(status.kind === "pending" || result) && (
						<button
							type="button"
							className="btn btn-quiet"
							onClick={analysis.clear}
						>
							{t(
								status.kind === "pending" ? "common.cancel" : "driveTime.clear",
							)}
						</button>
					)}
				</div>
			)}
			{status.kind === "pending" && (
				<p className="muted" role="status">
					{t("driveTime.busy")}
				</p>
			)}
			{status.kind === "error" && (
				<p className="field-error" role="alert">
					{t(status.message)}
				</p>
			)}
			{result && (
				<>
					<p className="muted">
						{t(
							result.traffic === "enabled"
								? "driveTime.trafficEnabled"
								: result.traffic === "unavailable"
									? "driveTime.trafficUnavailable"
									: "driveTime.trafficModel",
						)}
					</p>
					<a
						className="drive-time-map-link btn btn-quiet btn-sm"
						href="#site-visit-map"
					>
						{t("driveTime.showMap")}
					</a>
					<div className="drive-time-table">
						<table className="data-table">
							<caption>{t("driveTime.counts")}</caption>
							<thead>
								<tr>
									<th scope="col">{t("driveTime.limit")}</th>
									<th scope="col">{t("driveTime.retail")}</th>
									<th scope="col">{t("driveTime.competitor")}</th>
									<th scope="col">{t("siteVisit.infrastructure")}</th>
								</tr>
							</thead>
							<tbody>
								{driveMinutes.map((minutes) => {
									const shops = result.retail.filter(
										(shop) => shop.firstMinutes <= minutes,
									);
									return (
										<tr key={minutes}>
											<th scope="row">
												<i
													style={{ backgroundColor: driveColors[minutes] }}
													aria-hidden="true"
												/>
												{t("driveTime.minutes", { minutes })}
											</th>
											<td>{formatNumber(shops.length)}</td>
											<td>
												{result.retail.some(({ id }) => competitors.has(id))
													? formatNumber(
															shops.filter(({ id }) => competitors.has(id))
																.length,
														)
													: "—"}
											</td>
											<td>{formatNumber(result.infrastructure[minutes])}</td>
										</tr>
									);
								})}
							</tbody>
						</table>
					</div>
					<p className="muted">
						{t("driveTime.coverage", {
							date: formatDate(result.retailReviewedOn),
						})}
					</p>
					{result.referenceInfrastructureKinds.length > 0 && (
						<p className="muted">{t("driveTime.referenceInfra")}</p>
					)}
					{result.retail.length > 0 && (
						<fieldset className="drive-time-retail">
							<legend>{t("driveTime.markCompetitors")}</legend>
							<p className="muted">{t("driveTime.competitorHint")}</p>
							{result.retail.map((shop) => (
								<div key={shop.id} className="drive-time-retail-item">
									<label>
										<input
											type="checkbox"
											checked={competitors.has(shop.id)}
											onChange={(event) =>
												toggleCompetitor(shop.id, event.target.checked)
											}
										/>
										{shop.name}
									</label>
									<a href={shop.url}>{t("siteVisit.source")}</a>
								</div>
							))}
						</fieldset>
					)}
					<p className="muted drive-time-credit">
						<a href="https://valhalla.github.io/valhalla/api/isochrone/">
							Valhalla
						</a>
						{" · "}
						<a href="https://www.openstreetmap.org/copyright">
							© OpenStreetMap contributors
						</a>
					</p>
				</>
			)}
		</section>
	);
}
