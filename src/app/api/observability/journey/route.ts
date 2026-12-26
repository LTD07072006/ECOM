import { z } from "zod";
import { persistObservabilityEvent } from "../../../../features/observability/repository";
import { observeApi } from "../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../lib/http";
import {
	journeyMetricToTelemetryEvents,
	recordJourneyEvent,
} from "../../../../lib/observability";

export const dynamic = "force-dynamic";

const DAY_MS = 86_400_000;
const durationMs = z.number().finite().nonnegative().max(DAY_MS);

const journeyEventSchema = z.object({
	type: z.literal("journey_performance"),
	journey: z.string().min(1).max(80),
	totalMs: durationMs,
	stages: z.object({
		map: durationMs.nullable(),
		compare: durationMs.nullable(),
		report: durationMs.nullable(),
	}),
	completed: z.boolean(),
	// Buckets are keyed by this time, so a far-off clock would create rows that retention never reaches.
	occurredAt: z
		.number()
		.int()
		.refine((value) => Math.abs(Date.now() - value) <= DAY_MS),
});

export async function POST(request: Request) {
	return observeApi("journey", request, async () => {
		const body = await readBoundedJson(request, 8_192);
		if (!body.ok) return error(body.message, body.status);
		const parsed = journeyEventSchema.safeParse(body.value);
		if (!parsed.success) return error("Invalid journey metric.", 400);
		const event = parsed.data;
		recordJourneyEvent(event);
		if (process.env.NODE_ENV === "production") {
			await Promise.all(
				journeyMetricToTelemetryEvents(event).map((telemetryEvent) =>
					persistObservabilityEvent(telemetryEvent, new Date(event.occurredAt)),
				),
			);
		}
		return json({ data: { accepted: true } }, { status: 202 });
	});
}
