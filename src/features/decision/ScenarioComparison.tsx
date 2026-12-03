"use client";

import {
	formalPlaceName,
	qualityLabel,
	unitLabel,
} from "../../lib/i18n/data-labels";
import { useI18n } from "../../lib/i18n/provider";
import { safeSourceUrl } from "../../lib/source-url";
import { compareProfiles } from "../geography/domain";
import type { Profile } from "../geography/types";
import type { CriterionDefinition } from "./model";

export function ScenarioComparison({
	provinces,
	criteria,
	benchmarkId,
	onBenchmarkChange,
}: {
	provinces: Profile[];
	criteria: readonly CriterionDefinition[];
	benchmarkId: string;
	onBenchmarkChange: (id: string) => void;
}) {
	const { t, tc, locale, formatNumber } = useI18n();
	const comparison = provinces.length >= 2 ? compareProfiles(provinces) : null;
	const benchmarkIndex = provinces.findIndex(
		(province) => province.id === benchmarkId,
	);

	return (
		<section aria-labelledby="compare-title">
			<h2 id="compare-title">{t("retail.compareTitle")}</h2>
			{provinces.length >= 2 && (
				<label className="form-field">
					{t("retail.baseline")}
					<select
						className="control-select"
						value={benchmarkIndex >= 0 ? benchmarkId : ""}
						onChange={(event) => onBenchmarkChange(event.target.value)}
					>
						<option value="">{t("retail.baselinePlaceholder")}</option>
						{provinces.map((province) => (
							<option key={province.id} value={province.id}>
								{formalPlaceName(locale, province)}
							</option>
						))}
					</select>
				</label>
			)}
			<p className="muted">{t("retail.differencesNote")}</p>
			<div className="data-table-wrap">
				<table className="data-table">
					<thead>
						<tr>
							<th scope="col">{t("retail.indicatorCol")}</th>
							{provinces.map((province) => (
								<th scope="col" className="num" key={province.id}>
									{formalPlaceName(locale, province)}
								</th>
							))}
						</tr>
					</thead>
					<tbody>
						{criteria.map((criterion) => {
							const row = comparison?.rows.find(
								(item) => item.indicator === criterion.code,
							);
							const baseline = row?.values[benchmarkIndex];
							return (
								<tr key={criterion.code}>
									<th scope="row">
										{t(criterion.labelKey)}
										{row?.reason && (
											<small className="decision-mismatch">
												{tc(row.reasonCode, row.reason)}
											</small>
										)}
									</th>
									{provinces.map((province, index) => {
										const observation = province.observations.find(
											(item) => item.indicator === criterion.code,
										);
										const value = row?.values[index];
										return (
											<td className="num" key={province.id}>
												{row?.metadataMatches === false ? (
													<span>{t("retail.notComparable")}</span>
												) : !observation ||
													observation.value === null ||
													observation.quality === "unavailable" ? (
													<span>
														{t("common.unavailable")}
														{observation?.missingReason &&
															` · ${observation.missingReason}`}
													</span>
												) : (
													<>
														<strong>
															{formatNumber(observation.value)}{" "}
															{unitLabel(locale, observation.unit)}
														</strong>
														<br />
														<span className="muted">
															{observation.period} ·{" "}
															{qualityLabel(locale, observation.quality)}
														</span>
														<br />
														{safeSourceUrl(observation.source.url) ? (
															<a
																href={
																	safeSourceUrl(observation.source.url) ??
																	undefined
																}
															>
																{observation.source.publisher}
															</a>
														) : (
															observation.source.publisher
														)}
														<br />
														<span className="muted">
															{observation.datasetVersion} ·{" "}
															{observation.source.license}
														</span>
														{index !== benchmarkIndex &&
															baseline != null &&
															value != null && (
																<>
																	<br />
																	<small>
																		{t("retail.difference", {
																			name: provinces[benchmarkIndex]
																				.displayName,
																			delta: formatNumber(value - baseline),
																			unit: unitLabel(locale, observation.unit),
																		})}
																		{baseline === 0
																			? t("retail.percentageUnavailable")
																			: t("retail.percentage", {
																					percent: formatNumber(
																						((value - baseline) / baseline) *
																							100,
																					),
																				})}
																	</small>
																</>
															)}
													</>
												)}
											</td>
										);
									})}
								</tr>
							);
						})}
					</tbody>
				</table>
			</div>
		</section>
	);
}
