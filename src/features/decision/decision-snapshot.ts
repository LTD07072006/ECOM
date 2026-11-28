import { z } from "zod";
import type { SectorId } from "./model";

const snapshotSchema = z.object({
	snapshotId: z.string().min(1),
	createdAt: z.string().datetime(),
	formulaVersion: z.string().min(1),
	datasetRelease: z.string().min(1),
	geographyRelease: z.string().min(1),
	surveyRelease: z.string().min(1),
	sector: z.enum(["retail", "manufacturing", "logistics", "enterprise"]),
	filters: z.record(z.string(), z.unknown()),
	weights: z.record(z.string(), z.number().finite()),
	result: z.object({
		status: z.enum(["official", "macro_screening", "insufficient_evidence"]),
		scores: z.array(z.object({ id: z.string(), score: z.number().finite() })),
	}),
});

export type DecisionScenarioSnapshot = z.infer<typeof snapshotSchema>;

export function buildDecisionScenarioSnapshot(input: {
	snapshotId: string;
	createdAt?: Date;
	formulaVersion: string;
	datasetRelease: string;
	geographyRelease: string;
	surveyRelease: string;
	sector: SectorId;
	filters: Record<string, unknown>;
	weights: Record<string, number>;
	result: DecisionScenarioSnapshot["result"];
}): DecisionScenarioSnapshot {
	const snapshot = snapshotSchema.parse({
		...input,
		createdAt: (input.createdAt ?? new Date()).toISOString(),
	});
	return Object.freeze(snapshot);
}

export function parseDecisionScenarioSnapshot(
	value: string,
): DecisionScenarioSnapshot | null {
	try {
		const parsed: unknown = JSON.parse(value);
		const result = snapshotSchema.safeParse(parsed);
		return result.success ? result.data : null;
	} catch {
		return null;
	}
}
