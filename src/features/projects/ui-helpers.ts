export type ProjectRole = "owner" | "editor" | "viewer";

export type CriteriaFormValues = {
	minAreaM2: string;
	maxBudget: string;
	targetProvinces: string;
};

/** Convert the compact project form into the stable criteria JSON shape. */
export function criteriaFromForm(
	values: CriteriaFormValues,
): Record<string, unknown> {
	const criteria: Record<string, unknown> = {};
	const minArea = Number(values.minAreaM2);
	const maxBudget = Number(values.maxBudget);
	if (values.minAreaM2.trim() && Number.isFinite(minArea) && minArea >= 0) {
		criteria.minAreaM2 = minArea;
	}
	if (values.maxBudget.trim() && Number.isFinite(maxBudget) && maxBudget >= 0) {
		criteria.maxBudget = maxBudget;
	}
	const provinces = values.targetProvinces
		.split(",")
		.map((province) => province.trim())
		.filter(Boolean);
	if (provinces.length) criteria.targetProvinces = provinces;
	return criteria;
}

export function canEdit(role: ProjectRole | undefined): boolean {
	return role === "editor" || role === "owner";
}

export function canSendRfi(
	role: ProjectRole | undefined,
	operatorRole: "reviewer" | "steward" | "investor" | "partner" | undefined,
): boolean {
	return (
		canEdit(role) && (operatorRole === "steward" || operatorRole === "investor")
	);
}

export function canManageMembers(role: ProjectRole | undefined): boolean {
	return role === "owner";
}

export function criteriaFormValues(
	criteria: Record<string, unknown>,
): CriteriaFormValues {
	const provinces = criteria.targetProvinces;
	return {
		minAreaM2:
			typeof criteria.minAreaM2 === "number" ? String(criteria.minAreaM2) : "",
		maxBudget:
			typeof criteria.maxBudget === "number" ? String(criteria.maxBudget) : "",
		targetProvinces: Array.isArray(provinces)
			? provinces
					.filter((item): item is string => typeof item === "string")
					.join(", ")
			: "",
	};
}
