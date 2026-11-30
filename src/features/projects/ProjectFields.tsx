"use client";

import { useI18n } from "../../lib/i18n/provider";
import { projectSector, type ProjectDetails } from "./contract";

export function ProjectFields({ project }: { project?: ProjectDetails }) {
	const { t } = useI18n();
	return (
		<>
			<label>
				{t("projects.name")}
				<input
					name="name"
					required
					maxLength={120}
					defaultValue={project?.name}
				/>
			</label>
			<label>
				{t("projects.sector")}
				<select name="sector" defaultValue={project?.sector ?? "retail"}>
					{projectSector.options.map((sector) => (
						<option key={sector} value={sector}>
							{t(`retail.${sector}`)}
						</option>
					))}
				</select>
			</label>
			<label>
				{t("projects.criteria")}
				<textarea
					name="criteria"
					rows={4}
					maxLength={2000}
					defaultValue={project?.criteria}
					placeholder={t("projects.criteriaPlaceholder")}
				/>
			</label>
		</>
	);
}
