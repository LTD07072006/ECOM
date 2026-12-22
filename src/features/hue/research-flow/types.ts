import type { VerificationChecks } from "./evaluation";

export type Locale = "vi" | "en";

export type ResearchScope = {
	industry: string;
	radiusKm: number;
	wardCodes: string[];
	centerIds: string[];
	datasetVersion: string;
};

export type ResearchBrief = {
	researchId: string;
	decision: "prioritize_survey" | "defer_both";
	targetCustomer: {
		description: string;
		isHypothesis: true;
	};
	productSpec: {
		itemName: string;
		servingSize: string;
		channel: string;
		expectedPriceVnd: number | null;
		observedPriceVnd: number | null;
		scenarioPriceSource?: "expected" | "observed";
	};
	constraints: {
		fixedCostVnd: number | null;
		rentVndMonth?: number | null;
		otherFixedCostVndMonth?: number | null;
		variableCostPerOrderVnd: number | null;
		openDaysPerMonth: number | null;
		maxOrdersPerDay: number | null;
	};
	siteScenarios?: Record<string, import("./scenario").SiteScenarioDraft>;
	siteChecks?: Record<string, Partial<VerificationChecks>>;
	switchCondition: string;
	scopeKey: string;
	updatedAt: string;
};
