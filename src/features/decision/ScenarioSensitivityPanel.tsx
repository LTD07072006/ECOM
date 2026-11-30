"use client";

import { useI18n } from "../../lib/i18n/provider";
import { type SensitivityGridResult, summarizeSensitivityGrid } from "./model";

export function ScenarioSensitivityPanel({
	grid,
	criteria,
	provinceNames,
	exploratory,
}: {
	grid: SensitivityGridResult;
	criteria: Array<{ code: string; label: string }>;
	provinceNames: Record<string, string>;
	exploratory: boolean;
}) {
	const { t, formatNumber } = useI18n();
	const summary = summarizeSensitivityGrid(grid);
	const labels = Object.fromEntries(
		criteria.map(({ code, label }) => [code, label]),
	);
	const weightLabel = (weight: number) =>
		`${formatNumber(weight, { maximumFractionDigits: 2 })}%`;
	return (
		<section aria-labelledby="sensitivity-title">
			<h3 id="sensitivity-title">{t("decision.sensitivityTitle")}</h3>
			{grid.steps === 0 ? (
				<p className="muted">{t("decision.sensitivityUnavailable")}</p>
			) : (
				<>
					{exploratory && (
						<p className="muted">{t("decision.sensitivityExploratory")}</p>
					)}
					<p className="muted">
						{t("decision.sensitivityMethod", { count: grid.steps })}
					</p>
					<ul>
						{Object.entries(grid.stability).map(([id, ratio]) => (
							<li key={id}>
								{provinceNames[id]} · {weightLabel(ratio * 100)}
							</li>
						))}
					</ul>
					{summary.reversals.length > 0 && (
						<ul>
							{summary.reversals.map((reversal, index) => (
								<li key={`${reversal.criterion}-${index}`}>
									{t("decision.sensitivityReversal", {
										from: reversal.fromName,
										to: reversal.toName,
										criterion: labels[reversal.criterion],
										weight: weightLabel(reversal.atWeight),
									})}
								</li>
							))}
						</ul>
					)}
					<details>
						<summary>{t("decision.sensitivityScenarios")}</summary>
						<div className="data-table-wrap">
							<table className="data-table">
								<thead>
									<tr>
										{criteria.map(({ code, label }) => (
											<th key={code} scope="col">
												{label}
											</th>
										))}
										<th scope="col">{t("decision.sensitivityWinner")}</th>
									</tr>
								</thead>
								<tbody>
									{summary.scenarios.map((scenario) => (
										<tr
											key={`${scenario.variedCriterion}-${scenario.weights[scenario.variedCriterion]}`}
										>
											{criteria.map(({ code }) => (
												<td key={code}>
													{weightLabel(scenario.weights[code])}
												</td>
											))}
											<td>{scenario.winnerName}</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					</details>
				</>
			)}
		</section>
	);
}
