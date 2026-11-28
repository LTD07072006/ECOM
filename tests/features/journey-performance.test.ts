import { expect, test } from "bun:test";
import {
	completeJourney,
	createJourneyEvent,
	createJourneyMetric,
	startJourney,
} from "../../src/lib/journey-performance";
import { journeyMetricToTelemetryEvents } from "../../src/lib/observability";

test("measures map to comparison to report as one trace with stage timings", () => {
	const started = startJourney("map-compare-report", 1_000);
	const afterMap = completeJourney(started, "map", 1_180);
	const afterCompare = completeJourney(afterMap, "compare", 1_420);
	const metric = createJourneyMetric(
		completeJourney(afterCompare, "report", 1_900),
	);

	expect(metric.journey).toBe("map-compare-report");
	expect(metric.totalMs).toBe(900);
	expect(metric.stages).toEqual({ map: 180, compare: 240, report: 480 });
	expect(metric.completed).toBe(true);
});

test("marks an incomplete journey instead of inventing a report duration", () => {
	const metric = createJourneyMetric(
		completeJourney(startJourney("journey", 500), "map", 650),
	);
	expect(metric.completed).toBe(false);
	expect(metric.totalMs).toBe(150);
	expect(metric.stages.report).toBeNull();
});

test("projects completed journey stages into existing observability events", () => {
	const trace = completeJourney(
		completeJourney(
			completeJourney(startJourney("map-compare-report", 1_000), "map", 1_100),
			"compare",
			1_350,
		),
		"report",
		1_900,
	);
	const event = createJourneyEvent(trace, 2_000);
	expect(journeyMetricToTelemetryEvents(event)).toEqual([
		expect.objectContaining({ route: "journey_map", durationMs: 100 }),
		expect.objectContaining({ route: "journey_compare", durationMs: 250 }),
		expect.objectContaining({ route: "journey_report", durationMs: 550 }),
		expect.objectContaining({ route: "journey_total", durationMs: 900 }),
	]);
});
