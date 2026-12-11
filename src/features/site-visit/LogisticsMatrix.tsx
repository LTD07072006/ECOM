"use client";

import { useMemo, useState } from "react";
import { useI18n } from "../../lib/i18n/provider";
import {
	filterLogisticsMatrix,
	type LogisticsMatrixLeg,
	type LogisticsMatrixRow,
	toLogisticsMatrixRows,
} from "../map/logistics-matrix";
import type { LogisticsDestination } from "../map/logistics-network";

export function LogisticsMatrix({
	destinations,
	legs,
	onDestinationSelect,
}: {
	destinations: readonly LogisticsDestination[];
	legs: readonly LogisticsMatrixLeg[];
	onDestinationSelect?: (destinationCode: string) => void;
}) {
	const { t } = useI18n();
	const [kind, setKind] = useState<LogisticsDestination["kind"] | "">("");
	const [status, setStatus] = useState<LogisticsMatrixLeg["status"] | "">("");
	const [selected, setSelected] = useState<LogisticsMatrixRow | null>(null);
	const rows = useMemo(
		() =>
			filterLogisticsMatrix(toLogisticsMatrixRows(destinations, legs), {
				kind: kind || undefined,
				status: status || undefined,
			}),
		[destinations, kind, legs, status],
	);

	return (
		<section
			className="site-visit-matrix"
			aria-labelledby="site-visit-matrix-title"
		>
			<div className="site-visit-matrix-heading">
				<div>
					<h2 id="site-visit-matrix-title">{t("siteVisit.matrixTitle")}</h2>
					<details className="site-visit-route-status-help">
						<summary>{t("siteVisit.routeStatus")}</summary>
						<div>
							<p>{t("siteVisit.routeStatus.live")}</p>
							<p>{t("siteVisit.routeStatus.baseline")}</p>
							<p>{t("siteVisit.routeStatus.unavailable")}</p>
							<small>{t("siteVisit.routeStatus.advisory")}</small>
						</div>
					</details>
				</div>
				<div className="site-visit-matrix-filters">
					<label>
						<span>{t("siteVisit.matrixKind")}</span>
						<select
							value={kind}
							onChange={(event) => setKind(event.target.value as typeof kind)}
						>
							<option value="">{t("siteVisit.matrixAllKinds")}</option>
							<option value="airport">{t("siteVisit.kind.airport")}</option>
							<option value="seaport">{t("siteVisit.kind.seaport")}</option>
							<option value="icd">{t("siteVisit.kind.icd")}</option>
							<option value="expressway_node">
								{t("siteVisit.kind.expressway_node")}
							</option>
						</select>
					</label>
					<label>
						<span>{t("siteVisit.matrixStatus")}</span>
						<select
							value={status}
							onChange={(event) =>
								setStatus(event.target.value as typeof status)
							}
						>
							<option value="">{t("siteVisit.matrixAllStatuses")}</option>
							<option value="live">{t("siteVisit.legStatus.live")}</option>
							<option value="baseline">
								{t("siteVisit.legStatus.baseline")}
							</option>
							<option value="unavailable">
								{t("siteVisit.legStatus.unavailable")}
							</option>
						</select>
					</label>
				</div>
			</div>
			<div className="site-visit-matrix-scroll">
				<table>
					<caption className="sr-only">{t("siteVisit.matrixCaption")}</caption>
					<thead>
						<tr>
							<th scope="col">{t("siteVisit.matrixDestination")}</th>
							<th scope="col">{t("siteVisit.matrixKind")}</th>
							<th scope="col">{t("siteVisit.matrixStatus")}</th>
							<th scope="col">{t("siteVisit.matrixDistance")}</th>
							<th scope="col">{t("siteVisit.matrixDuration")}</th>
							<th scope="col">{t("siteVisit.matrixProvider")}</th>
						</tr>
					</thead>
					<tbody>
						{rows.length === 0 ? (
							<tr>
								<td colSpan={6} className="site-visit-table-empty">
									{t("siteVisit.noMatchingRoutes")}
								</td>
							</tr>
						) : (
							rows.map((row) => (
								<tr key={row.destinationCode}>
									<th scope="row">
										<button
											type="button"
											className="site-visit-matrix-link"
											data-destination-code={row.destinationCode}
											aria-current={
												selected?.destinationCode === row.destinationCode
											}
											onClick={() => {
												setSelected(row);
												onDestinationSelect?.(row.destinationCode);
											}}
										>
											{row.name}
										</button>
										<small>{row.provinceName}</small>
									</th>
									<td>{t(`siteVisit.kind.${row.kind}`)}</td>
									<td>
										<span
											className={`site-visit-status-chip site-visit-status-chip--${row.status}`}
										>
											{t(`siteVisit.legStatus.${row.status}`)}
										</span>
									</td>
									<td>
										{row.distanceMeters == null
											? "—"
											: `${Math.round(row.distanceMeters / 100) / 10} km`}
									</td>
									<td>
										{row.durationSeconds == null
											? "—"
											: `${Math.round(row.durationSeconds / 60)} min`}
									</td>
									<td>{row.provider ?? "—"}</td>
								</tr>
							))
						)}
					</tbody>
				</table>
			</div>
			{selected && (
				<LogisticsLegDetail row={selected} onClose={() => setSelected(null)} />
			)}
		</section>
	);
}

function LogisticsLegDetail({
	row,
	onClose,
}: {
	row: LogisticsMatrixRow;
	onClose: () => void;
}) {
	const { t } = useI18n();
	return (
		<aside
			className="site-visit-leg-detail"
			aria-label={t("siteVisit.legDetail")}
		>
			<div>
				<h3>{row.name}</h3>
				<button
					type="button"
					onClick={onClose}
					aria-label={t("siteVisit.closeLegDetail")}
				>
					×
				</button>
			</div>
			<p>
				{t(`siteVisit.legStatus.${row.status}`)} ·{" "}
				{row.provider ?? t("siteVisit.noProvider")}
			</p>
			{row.fallback && (
				<p>
					{t("siteVisit.fallbackDated", {
						date: row.observedOn ?? t("siteVisit.dateUnavailable"),
					})}
				</p>
			)}
			{row.errorCategory && (
				<p>{t("siteVisit.unavailableReason", { reason: row.errorCategory })}</p>
			)}
			{row.sourceUrl && (
				<a href={row.sourceUrl} target="_blank" rel="noreferrer">
					{t("siteVisit.openSource")}
				</a>
			)}
			<small>{t("siteVisit.legAdvisory")}</small>
		</aside>
	);
}
