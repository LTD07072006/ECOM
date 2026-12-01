"use client";

import Link from "next/link";
import { useI18n } from "../../lib/i18n/provider";
import type { SectorId } from "./model";
import { getVerticalPack } from "./vertical-packs";

export function VerticalPackPanel({ sector }: { sector: SectorId }) {
	const { locale, t } = useI18n();
	const pack = getVerticalPack(sector);
	if (!pack) return null;

	const query = pack.parcelPreset.suggestedQuery[locale];
	const parcelHref = `/parcels?q=${encodeURIComponent(query)}`;

	return (
		<section
			className="panel"
			aria-labelledby="vertical-pack-title"
			style={{ marginTop: "1rem" }}
		>
			<div className="panel-header">
				<div>
					<h2 id="vertical-pack-title">{pack.headline[locale]}</h2>
					<p className="muted">{pack.summary[locale]}</p>
				</div>
				<span className="pill">{t("vertical.packBadge")}</span>
			</div>

			<div className="table-wrap" style={{ marginTop: "0.75rem" }}>
				<table>
					<caption className="sr-only">{pack.headline[locale]}</caption>
					<thead>
						<tr>
							<th scope="col">{t("vertical.criterion")}</th>
							<th scope="col">{t("vertical.threshold")}</th>
							<th scope="col">{t("vertical.priority")}</th>
							<th scope="col">{t("vertical.source")}</th>
						</tr>
					</thead>
					<tbody>
						{pack.criteria.map((criterion) => (
							<tr key={criterion.code}>
								<th scope="row">{criterion.label[locale]}</th>
								<td>{criterion.threshold[locale]}</td>
								<td>
									{criterion.critical
										? t("vertical.mandatoryGate")
										: t("vertical.advisoryTarget")}
								</td>
								<td>{criterion.sourceHint}</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>

			<div style={{ marginTop: "0.75rem" }}>
				<h3>{t("vertical.legalHighlights")}</h3>
				<ul>
					{pack.legalHighlights.map((highlight) => (
						<li key={highlight.en}>{highlight[locale]}</li>
					))}
				</ul>
			</div>

			<div className="action-row" style={{ marginTop: "0.75rem" }}>
				<Link href={parcelHref} className="btn btn-primary btn-sm">
					{t("vertical.screenParcelsAction")}
				</Link>
				<span className="muted" style={{ fontSize: "0.9rem" }}>
					{t("vertical.presetQueryLabel")}: <code>{query}</code>
				</span>
			</div>
		</section>
	);
}
