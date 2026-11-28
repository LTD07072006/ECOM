"use client";

import { useI18n } from "../../lib/i18n/provider";
import { type RetailPoint, retailPilotMetadata } from "./map-research";

export function RetailPilotPanel({
	enabled,
	points,
	selectedProvince,
	activePoint,
	onToggle,
	onLocate,
}: {
	enabled: boolean;
	points: RetailPoint[];
	selectedProvince: string | null;
	activePoint: string | undefined;
	onToggle: (enabled: boolean) => void;
	onLocate: (id: string) => void;
}) {
	const { t, formatDate } = useI18n();
	const visible = selectedProvince
		? points.filter((point) => point.geoId === selectedProvince)
		: points;
	return (
		<section className="layer-filter" aria-label={t("mapResearch.retailTitle")}>
			<label className="checkbox-field">
				<input
					type="checkbox"
					checked={enabled}
					onChange={(event) => onToggle(event.target.checked)}
				/>
				<span>
					<strong>{t("mapResearch.retailShow")}</strong>
				</span>
			</label>
			{enabled && (
				<div className="form-stack">
					<p>
						{t("mapResearch.retailLimit", {
							date: formatDate(retailPilotMetadata.reviewedOn, {
								timeZone: "UTC",
							}),
						})}
					</p>
					{visible.length === 0 ? (
						<p role="status">{t("mapResearch.retailEmpty")}</p>
					) : (
						<ul className="legal-checklist">
							{visible.map((point) => (
								<li key={point.id} className="legal-checklist-item">
									<strong>{point.name}</strong>
									<p className="muted">
										{point.address} · {point.province}
									</p>
									<p>
										<a href={point.sourceUrl}>
											{t("mapResearch.retailOperator")}
										</a>
										{" · "}
										<a href={point.coordinateUrl}>
											{t("mapResearch.retailLocation")}
										</a>
									</p>
									<button
										type="button"
										className="btn btn-quiet btn-sm"
										aria-pressed={activePoint === point.id}
										aria-label={t("mapResearch.locateNamed", {
											name: point.name,
										})}
										onClick={() => onLocate(point.id)}
									>
										{t("mapResearch.locate")}
									</button>
								</li>
							))}
						</ul>
					)}
					<small>
						<a href={retailPilotMetadata.coordinateAttributionUrl}>
							© OpenStreetMap contributors
						</a>{" "}
						· {retailPilotMetadata.coordinateLicense}
					</small>
				</div>
			)}
		</section>
	);
}
