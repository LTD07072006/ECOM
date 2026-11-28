export type JourneyStage = "map" | "compare" | "report";

export type JourneyTrace = {
	journey: string;
	startedAt: number;
	stages: Partial<Record<JourneyStage, number>>;
	lastAt: number;
};

export type JourneyMetric = {
	journey: string;
	totalMs: number;
	stages: Record<JourneyStage, number | null>;
	completed: boolean;
};

export type JourneyEvent = JourneyMetric & {
	type: "journey_performance";
	occurredAt: number;
};

export function startJourney(
	journey: string,
	startedAt = Date.now(),
): JourneyTrace {
	return { journey, startedAt, stages: {}, lastAt: startedAt };
}

export function completeJourney(
	trace: JourneyTrace,
	stage: JourneyStage,
	now = Date.now(),
): JourneyTrace {
	return {
		...trace,
		stages: { ...trace.stages, [stage]: Math.max(0, now - trace.lastAt) },
		lastAt: now,
	};
}

export function createJourneyMetric(trace: JourneyTrace): JourneyMetric {
	const stages = {
		map: trace.stages.map ?? null,
		compare: trace.stages.compare ?? null,
		report: trace.stages.report ?? null,
	};
	return {
		journey: trace.journey,
		totalMs: Math.max(0, trace.lastAt - trace.startedAt),
		stages,
		completed: Object.values(stages).every((value) => value !== null),
	};
}

export function createJourneyEvent(
	trace: JourneyTrace,
	now = Date.now(),
): JourneyEvent {
	return {
		type: "journey_performance",
		occurredAt: now,
		...createJourneyMetric(trace),
	};
}
