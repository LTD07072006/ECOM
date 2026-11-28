"use client";

import {
	completeJourney,
	createJourneyEvent,
	type JourneyStage,
	type JourneyTrace,
	startJourney,
} from "./journey-performance";
import { recordJourneyEvent } from "./observability";

let trace: JourneyTrace | null = null;

export function markClientJourneyStage(stage: JourneyStage): void {
	trace = completeJourney(trace ?? startJourney("map-compare-report"), stage);
	const event = createJourneyEvent(trace);
	recordJourneyEvent(event);
	void fetch("/api/observability/journey", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(event),
		keepalive: true,
	}).catch(() => undefined);
}

export function resetClientJourney(): void {
	trace = null;
}
