import type { ResearchBrief } from "./types";

export function scenarioPrice(spec: ResearchBrief["productSpec"]) {
	return spec.scenarioPriceSource === "observed"
		? spec.observedPriceVnd
		: spec.expectedPriceVnd;
}
