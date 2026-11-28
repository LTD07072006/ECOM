import { z } from "zod";
import { persistObservabilityEvent } from "../../../../features/observability/repository";
import { observeApi } from "../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../lib/http";
import {
	journeyMetricToTelemetryEvents,
	recordJourneyEvent,
} from "../../../../lib/observability";

export const dynamic = "force-dynamic";

const journeyEventSchema = z.object({
	type: z.literal("journey_performance"),
	journey: z.string().min(1).max(80),
	totalMs: z.number().finite().nonnegative().max(86_400_000),
	stages: z.object({
		map: z.number().finite().nonnegative().nullable(),
		compare: z.number().finite().nonnegative().nullable(),
		report: z.number().finite().nonnegative().nullable(),
	}),
	completed: z.boolean(),
	occurredAt: z.number().int().positive(),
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
