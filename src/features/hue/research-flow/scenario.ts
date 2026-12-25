import { orderThresholds, type CompareFinance } from "../compare-finance";
import {
	computeMarketAndBreakEven,
	type MarketAndBreakEvenInput,
	type TamSamSomInput,
} from "./analysis-extension";
import { resolveEffectiveFixedCostVnd } from "./brief";
import type { ResearchBrief } from "./types";

export function scenarioPrice(spec: ResearchBrief["productSpec"]) {
	return spec.scenarioPriceSource === "observed"
		? spec.observedPriceVnd
		: spec.expectedPriceVnd;
}

/** Absent numeric fields inherit from the brief; an explicit zero overrides it. */
export type SiteScenarioDraft = Partial<ResearchBrief["constraints"]> & {
	priceVnd?: number;
	costMode?: "combined" | "split";
	market?: TamSamSomInput;
	linkedProduct?: string;
};

export function productIdentity(brief: ResearchBrief) {
	const { itemName, servingSize, channel } = brief.productSpec;
	return JSON.stringify([
		brief.scopeKey,
		itemName,
		servingSize,
		channel,
		brief.targetCustomer.description,
	]);
}

export function importFinance(input: CompareFinance): SiteScenarioDraft {
	return {
		priceVnd: input.price,
		variableCostPerOrderVnd: input.variableCost,
		openDaysPerMonth: input.days,
		costMode: "split",
		rentVndMonth: input.rent,
		otherFixedCostVndMonth: input.payroll + input.utilities + input.operations,
	};
}

/** A market basket can drive feasibility only after explicit agreement on unit, month and product. */
export function resolveSiteScenario(brief: ResearchBrief, siteId: string) {
	const draft = brief.siteScenarios?.[siteId] ?? {};
	const c = brief.constraints;
	const priceSource: "override" | "observed" | "expected" =
		draft.priceVnd != null
			? "override"
			: (brief.productSpec.scenarioPriceSource ?? "expected");
	const effectivePriceVnd = draft.priceVnd ?? scenarioPrice(brief.productSpec);
	const variableCostPerOrderVnd =
		draft.variableCostPerOrderVnd ?? c.variableCostPerOrderVnd;
	const maxOrdersPerDay = draft.maxOrdersPerDay ?? c.maxOrdersPerDay;
	const openDaysPerMonth = draft.openDaysPerMonth ?? c.openDaysPerMonth;
	const costMode =
		draft.costMode ??
		(c.rentVndMonth != null || c.otherFixedCostVndMonth != null
			? "split"
			: "combined");
	const rentVndMonth =
		costMode === "split"
			? (draft.rentVndMonth ?? c.rentVndMonth ?? null)
			: null;
	const otherFixedCostVndMonth =
		costMode === "split"
			? (draft.otherFixedCostVndMonth ?? c.otherFixedCostVndMonth ?? null)
			: null;
	const fixedCostVnd =
		costMode === "combined" ? (draft.fixedCostVnd ?? c.fixedCostVnd) : null;
	const effectiveFixedCostVnd =
		costMode === "split" &&
		(rentVndMonth == null || otherFixedCostVndMonth == null)
			? null
			: resolveEffectiveFixedCostVnd({
					...c,
					rentVndMonth,
					otherFixedCostVndMonth,
					fixedCostVnd,
				});
	const invalid =
		[
			effectivePriceVnd,
			variableCostPerOrderVnd,
			maxOrdersPerDay,
			effectiveFixedCostVnd,
			rentVndMonth,
			otherFixedCostVndMonth,
		].some((v) => v != null && (!Number.isFinite(v) || v < 0)) ||
		(openDaysPerMonth != null &&
			(!Number.isInteger(openDaysPerMonth) ||
				openDaysPerMonth < 1 ||
				openDaysPerMonth > 31)) ||
		(maxOrdersPerDay != null && !Number.isInteger(maxOrdersPerDay));
	const contributionPerOrderVnd =
		!invalid && effectivePriceVnd != null && variableCostPerOrderVnd != null
			? effectivePriceVnd - variableCostPerOrderVnd
			: null;
	const thresholds = orderThresholds(
		effectiveFixedCostVnd,
		contributionPerOrderVnd,
		openDaysPerMonth,
	);
	const marketInput: MarketAndBreakEvenInput = {
		...draft.market,
		variableCostPerOrderVnd,
		fixedCostVnd: effectiveFixedCostVnd,
		rentVndMonth,
		otherFixedCostVndMonth,
	};
	const matches =
		effectivePriceVnd != null &&
		draft.market?.avgTicketVnd === effectivePriceVnd &&
		draft.market?.maxOrdersPerDay === maxOrdersPerDay &&
		draft.market?.openDaysPerMonth === openDaysPerMonth;
	const linked =
		matches && !invalid && draft.linkedProduct === productIdentity(brief);
	const market = linked ? computeMarketAndBreakEven(marketInput) : null;
	return {
		priceSource,
		effectivePriceVnd,
		effectiveFixedCostVnd,
		contributionPerOrderVnd,
		breakEvenOrdersPerDay: thresholds?.day ?? null,
		breakEvenOrdersPerMonth: thresholds?.month ?? null,
		variableCostPerOrderVnd,
		maxOrdersPerDay,
		openDaysPerMonth,
		rentVndMonth,
		otherFixedCostVndMonth,
		costMode,
		invalid,
		market,
		marketInput,
		matches,
		linked,
		demandOrdersPerMonth:
			market?.status === "ok" ? market.demandOrdersPerMonth : null,
	};
}

export type SensitivityField =
	| "orders"
	| "rent"
	| "price"
	| "cost"
	| "share"
	| "days";

export type SensitivityRow = {
	field: SensitivityField;
	lowerDeltaVnd: number | null;
	upperDeltaVnd: number | null;
	impact: number;
};

export function scenarioSensitivity(
	input: MarketAndBreakEvenInput,
	change: number,
	options?: { includeOpenDays?: boolean },
): SensitivityRow[] {
	const base = computeMarketAndBreakEven(input);
	if (
		base.status !== "ok" ||
		!Number.isFinite(change) ||
		change <= 0 ||
		change > 1
	)
		return [];
	const fields: SensitivityField[] = ["orders", "price", "cost", "share"];
	if (input.rentVndMonth != null) fields.push("rent");
	if (options?.includeOpenDays && input.openDaysPerMonth != null) {
		fields.push("days");
	}
	function delta(field: SensitivityField, factor: number) {
		const updated = { ...input };
		switch (field) {
			case "orders":
				updated.monthlyFrequency = (input.monthlyFrequency ?? 0) * factor;
				break;
			case "share":
				updated.expectedShareRatio = (input.expectedShareRatio ?? 0) * factor;
				break;
			case "rent": {
				const rent = input.rentVndMonth ?? 0;
				updated.rentVndMonth = rent * factor;
				updated.fixedCostVnd =
					base.status === "ok"
						? base.totalFixedCostVnd - rent + updated.rentVndMonth
						: null;
				updated.fixedCostIncludesRent = true;
				break;
			}
			case "price":
				updated.avgTicketVnd = (input.avgTicketVnd ?? 0) * factor;
				break;
			case "cost":
				updated.variableCostPerOrderVnd =
					(input.variableCostPerOrderVnd ?? 0) * factor;
				break;
			case "days":
				updated.openDaysPerMonth = Math.max(
					1,
					Math.min(31, Math.round((input.openDaysPerMonth ?? 0) * factor)),
				);
				break;
		}
		const adjusted = computeMarketAndBreakEven(updated);
		return adjusted.status === "ok" && base.status === "ok"
			? adjusted.netMonthlySurplusVnd - base.netMonthlySurplusVnd
			: null;
	}
	return fields
		.map((field) => {
			const lowerDeltaVnd = delta(field, 1 - change);
			const upperDeltaVnd = delta(field, 1 + change);
			return {
				field,
				lowerDeltaVnd,
				upperDeltaVnd,
				impact: Math.max(
					Math.abs(lowerDeltaVnd ?? 0),
					Math.abs(upperDeltaVnd ?? 0),
				),
			};
		})
		.sort((a, b) => b.impact - a.impact);
}
