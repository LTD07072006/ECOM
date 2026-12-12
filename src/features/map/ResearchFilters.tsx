"use client";

import { SearchableSelect } from "../../components/SearchableSelect";
import { indicatorLabel, unitLabel } from "../../lib/i18n/data-labels";
import { useI18n } from "../../lib/i18n/provider";
import { readFilterInputs } from "./filters";
import type { StatisticalLayer } from "./layers";
import {
	MAX_ADDITIONAL_CRITERIA,
	type ResearchCriterion,
} from "./map-research";

export function ResearchFilters({
	layers,
	criteria,
	matched,
	missing,
	onChange,
}: {
	layers: StatisticalLayer[];
	criteria: ResearchCriterion[];
	matched: number | null;
	missing: number;
	onChange: (criteria: ResearchCriterion[]) => void;
}) {
	const { t, locale } = useI18n();
	function update(index: number, next: ResearchCriterion) {
		onChange(
			criteria.map((item, position) => (position === index ? next : item)),
		);
	}
	return (
		<div
			className="layer-filter"
			role="group"
			aria-label={t("mapResearch.filters")}
		>
			{criteria.map((criterion, index) => {
				const layer = layers.find((item) => item.id === criterion.layerId);
				const inputs = readFilterInputs(criterion.min, criterion.max);
				const number = index + 2;
				return (
					<fieldset className="form-stack research-criterion" key={number}>
						<legend>{t("mapResearch.criterion", { number })}</legend>
						<SearchableSelect
							label={t("mapResearch.indicator")}
							value={layer?.id ?? ""}
							onChange={(layerId) =>
								update(index, { layerId, min: "", max: "" })
							}
							options={[
								{ value: "", label: t("mapResearch.chooseIndicator") },
								...layers.map((item) => ({
									value: item.id,
									label: `${indicatorLabel(locale, item.indicator, item.label)} · ${item.period} · ${item.dataset.version}`,
								})),
							]}
						/>
						{criterion.layerId && !layer && (
							<p className="field-error">{t("mapResearch.missingLayer")}</p>
						)}
						<div className="layer-filter-row">
							<label className="form-field">
								{t("mapResearch.minimum", { number })}
								<input
									className="control-input"
									inputMode="decimal"
									value={criterion.min}
									disabled={!layer}
									onChange={(event) =>
										update(index, { ...criterion, min: event.target.value })
									}
								/>
							</label>
							<label className="form-field">
								{t("mapResearch.maximum", { number })}
								<input
									className="control-input"
									inputMode="decimal"
									value={criterion.max}
									disabled={!layer}
									onChange={(event) =>
										update(index, { ...criterion, max: event.target.value })
									}
								/>
							</label>
						</div>
						{layer && <small>{unitLabel(locale, layer.unit)}</small>}
						{(inputs.invalid || inputs.inverted) && (
							<p className="field-error" role="status">
								{t("mapResearch.invalidBounds")}
							</p>
						)}
						<div className="action-row">
							<button
								type="button"
								className="btn btn-quiet btn-sm"
								onClick={() =>
									onChange(criteria.filter((_, position) => position !== index))
								}
							>
								{t("mapResearch.remove", { number })}
							</button>
						</div>
					</fieldset>
				);
			})}
			{criteria.length < MAX_ADDITIONAL_CRITERIA && layers.length > 0 && (
				<button
					type="button"
					className="btn btn-secondary btn-sm"
					onClick={() =>
						onChange([...criteria, { layerId: "", min: "", max: "" }])
					}
				>
					{t("mapResearch.add")}
				</button>
			)}
			{matched !== null && (
				<p className="muted" role="status">
					{t("mapResearch.summary", { matched, missing })}
				</p>
			)}
		</div>
	);
}
