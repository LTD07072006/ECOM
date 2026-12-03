import { expect, test } from "bun:test";
import {
	computePercentile,
	evaluateJourneyBudget,
	formatJourneyReportMarkdown,
	type JourneyRoundSample,
} from "../../src/features/observability/journey-budget";

function healthyRound(scale = 1): JourneyRoundSample {
	return {
		map: { durationMs: 600 * scale, bytes: 420_000 },
		profile: { durationMs: 180 * scale, bytes: 18_000 },
		compare: { durationMs: 240 * scale, bytes: 32_000 },
		decision: { durationMs: 390 * scale, bytes: 95_000 },
		export: { durationMs: 260 * scale, bytes: 28_000 },
	};
}

test("computes nearest-rank rounded percentiles accurately", () => {
	expect(computePercentile([], 0.95)).toBe(0);
	expect(computePercentile([100, 200, 300, 400, 1000], 0.5)).toBe(300);
	expect(computePercentile([100, 200, 300, 400, 1000], 0.95)).toBe(1000);
});

test("passes healthy journey rounds and formats markdown summary", () => {
	const rounds = [healthyRound(1), healthyRound(1.2), healthyRound(1.4)];
	const report = evaluateJourneyBudget(rounds);

	expect(report.passed).toBe(true);
	expect(report.violations).toEqual([]);
	expect(report.rounds).toBe(3);
	expect(report.totalJourneyMs.p50).toBeGreaterThan(0);
	expect(report.stages.map.passed).toBe(true);

	const md = formatJourneyReportMarkdown(report, {
		origin: "https://staging.ecom.vn",
		environment: "staging",
		recordedAt: "2026-12-02T02:00:00.000Z",
	});
	expect(md).toContain("### Journey Performance Benchmark (staging)");
	expect(md).toContain("| map |");
	expect(md).toContain("| export |");
	expect(md).toContain("PASS");
});

test("detects p95 latency, payload byte budget, and total journey p95 violations", () => {
	const slowStageRound = healthyRound();
	slowStageRound.profile = { durationMs: 2500, bytes: 200 * 1024 };

	const stageViolation = evaluateJourneyBudget([
		healthyRound(),
		slowStageRound,
	]);
	expect(stageViolation.passed).toBe(false);
	expect(stageViolation.stages.profile.passed).toBe(false);
	expect(
		stageViolation.violations.some(
			(msg) => msg.includes("profile") && msg.includes("exceeds budget"),
		),
	).toBe(true);
	expect(
		stageViolation.violations.some(
			(msg) => msg.includes("payload") && msg.includes("204800"),
		),
	).toBe(true);

	const totalSlowRound: JourneyRoundSample = {
		map: { durationMs: 4000, bytes: 100_000 },
		profile: { durationMs: 1800, bytes: 10_000 },
		compare: { durationMs: 2200, bytes: 20_000 },
		decision: { durationMs: 2800, bytes: 40_000 },
		export: { durationMs: 2800, bytes: 20_000 },
	};
	const totalViolation = evaluateJourneyBudget([totalSlowRound]);
	expect(totalViolation.passed).toBe(false);
	expect(totalViolation.totalJourneyMs.p95).toBe(13_600);
	expect(
		totalViolation.violations.some((msg) => msg.includes("Total journey p95")),
	).toBe(true);
});
