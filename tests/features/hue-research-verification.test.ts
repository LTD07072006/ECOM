import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { buildExecutiveSummary } from "../../src/features/hue/research-flow/ExecutiveSummaryCard";
import { evaluateCandidate } from "../../src/features/hue/research-flow/evaluation";
import { scenarioPrice } from "../../src/features/hue/research-flow/scenario";
import { VerificationPanel } from "../../src/features/hue/research-flow/VerificationPanel";

const spec = {
	itemName: "Cà phê",
	channel: "Tại quán",
	servingSize: "250 ml",
	expectedPriceVnd: 35000,
	observedPriceVnd: 25000,
};
const base = {
	siteId: "a",
	gisScoreRaw: 76.879567,
	surveyed: true,
	maxOrdersPerDay: 60,
	openDaysPerMonth: 30,
	fixedCostVnd: 30000000,
	variableCostPerOrderVnd: 15000,
	productPriceVnd: scenarioPrice(spec),
};

test("customer responses and assumed costs do not verify premises or prices", () => {
	expect(evaluateCandidate(base).verificationChecks).toEqual({
		presence: "not_checked",
		price: "not_checked",
		rent: "not_checked",
		access: "not_checked",
		legal: "not_checked",
	});
	const result = evaluateCandidate({
		...base,
		verificationChecks: { access: "conflict", price: "verified" },
	});
	expect(result.verificationChecks.presence).toBe("not_checked");
	expect(result.reasonCodes).toContain("access_constraint");
});

test("verification quality reports all five independent checklist items", () => {
	const result = evaluateCandidate({
		...base,
		verificationChecks: {
			presence: "verified",
			price: "verified",
			rent: "verified",
			access: "verified",
			legal: "verified",
		},
	});
	expect(result.evidenceQuality.criteria.at(-1)?.detail).toBe(
		"5/5 hạng mục đã xác minh",
	);
});

test("capacity and contribution appear outside the observations column", () => {
	const html = renderToStaticMarkup(
		createElement(VerificationPanel, {
			evaluation: evaluateCandidate(base),
			observedFacts: ["90 người trong 15 phút"],
		}),
	);
	const observed = html.split("Đã quan sát</h3>")[1]?.split("</div>")[0];
	expect(observed).toContain("90 người trong 15 phút");
	expect(observed).not.toContain("Công suất");
	expect(observed).not.toContain("Biên đóng góp");
	expect(html).toContain("Công suất (giả định)");
	expect(html).toContain("Biên đóng góp (tính toán)");
	expect(html).not.toContain("76.879567");
});

test("only an explicit observed price selection changes break-even", () => {
	expect(evaluateCandidate(base).breakEvenOrdersPerDay).toBe(50);
	expect(
		evaluateCandidate({
			...base,
			productPriceVnd: scenarioPrice({
				...spec,
				scenarioPriceSource: "observed",
			}),
		}).breakEvenOrdersPerDay,
	).toBe(100);
	expect(scenarioPrice({ ...spec, expectedPriceVnd: null })).toBeNull();
});

test("opaque data versions and export timestamps cannot pass for source dates", () => {
	const version = "486b49f895ada229";
	const result = buildExecutiveSummary({
		locale: "vi",
		dataDate: version,
		datasetVersion: version,
		exportedAt: "2026-12-22T12:00:00Z",
	});
	expect(result.dataDate).toBeNull();
	expect(result.datasetVersion).toBe(version);
	expect(result.dataDateLabel).not.toContain(version);
});
