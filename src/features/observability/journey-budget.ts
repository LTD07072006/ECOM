export const JOURNEY_STAGE_ORDER = [
	"map",
	"profile",
	"compare",
	"decision",
	"export",
] as const;

export type JourneyStage = (typeof JOURNEY_STAGE_ORDER)[number];

export type JourneyStageSample = {
	durationMs: number;
	bytes: number;
};

export type JourneyRoundSample = Record<JourneyStage, JourneyStageSample>;

export type JourneyBudgetConfig = {
	stages: Record<JourneyStage, { p95Ms: number; maxBytes: number }>;
	totalJourneyP95Ms: number;
};

export const JOURNEY_BUDGETS: JourneyBudgetConfig = {
	stages: {
		map: { p95Ms: 4500, maxBytes: 2_500_000 },
		profile: { p95Ms: 2000, maxBytes: 128 * 1024 },
		compare: { p95Ms: 2500, maxBytes: 192 * 1024 },
		decision: { p95Ms: 3000, maxBytes: 768 * 1024 },
		export: { p95Ms: 3000, maxBytes: 512 * 1024 },
	},
	totalJourneyP95Ms: 12_000,
};

export type JourneyStageEvaluation = {
	p50Ms: number;
	p95Ms: number;
	budgetMs: number;
	maxBytes: number;
	byteBudget: number;
	passed: boolean;
};

export type JourneyBudgetEvaluation = {
	passed: boolean;
	rounds: number;
	totalJourneyMs: {
		p50: number;
		p95: number;
		budgetMs: number;
	};
	stages: Record<JourneyStage, JourneyStageEvaluation>;
	violations: string[];
};

export function computePercentile(
	values: readonly number[],
	p: number,
): number {
	if (!values.length) return 0;
	const sorted = [...values].sort((left, right) => left - right);
	const clampedP = Math.min(1, Math.max(0, p));
	const index = Math.min(
		sorted.length - 1,
		Math.max(0, Math.ceil(clampedP * sorted.length) - 1),
	);
	return Math.round(sorted[index] ?? 0);
}

export function evaluateJourneyBudget(
	rounds: readonly JourneyRoundSample[],
	budgets: JourneyBudgetConfig = JOURNEY_BUDGETS,
): JourneyBudgetEvaluation {
	if (rounds.length === 0) {
		throw new Error("At least one journey measurement round is required.");
	}

	const violations: string[] = [];
	const stages = {} as Record<JourneyStage, JourneyStageEvaluation>;

	for (const stage of JOURNEY_STAGE_ORDER) {
		const durations = rounds.map((round) => round[stage].durationMs);
		const byteCounts = rounds.map((round) => round[stage].bytes);
		const p50Ms = computePercentile(durations, 0.5);
		const p95Ms = computePercentile(durations, 0.95);
		const maxBytes = Math.max(...byteCounts);
		const stageBudget = budgets.stages[stage];
		const latencyOk = p95Ms <= stageBudget.p95Ms;
		const bytesOk = maxBytes <= stageBudget.maxBytes;

		if (!latencyOk) {
			violations.push(
				`Stage '${stage}' p95 ${p95Ms}ms exceeds budget ${stageBudget.p95Ms}ms.`,
			);
		}
		if (!bytesOk) {
			violations.push(
				`Stage '${stage}' payload ${maxBytes} bytes exceeds budget ${stageBudget.maxBytes} bytes.`,
			);
		}

		stages[stage] = {
			p50Ms,
			p95Ms,
			budgetMs: stageBudget.p95Ms,
			maxBytes,
			byteBudget: stageBudget.maxBytes,
			passed: latencyOk && bytesOk,
		};
	}

	const totalDurations = rounds.map((round) =>
		JOURNEY_STAGE_ORDER.reduce(
			(sum, stage) => sum + round[stage].durationMs,
			0,
		),
	);
	const totalP50 = computePercentile(totalDurations, 0.5);
	const totalP95 = computePercentile(totalDurations, 0.95);

	if (totalP95 > budgets.totalJourneyP95Ms) {
		violations.push(
			`Total journey p95 ${totalP95}ms exceeds budget ${budgets.totalJourneyP95Ms}ms.`,
		);
	}

	return {
		passed: violations.length === 0,
		rounds: rounds.length,
		totalJourneyMs: {
			p50: totalP50,
			p95: totalP95,
			budgetMs: budgets.totalJourneyP95Ms,
		},
		stages,
		violations,
	};
}

export function formatJourneyReportMarkdown(
	report: JourneyBudgetEvaluation,
	metadata: { origin: string; environment: string; recordedAt: string },
): string {
	const lines = [
		`### Journey Performance Benchmark (${metadata.environment})`,
		"",
		`- **Origin:** ${metadata.origin}`,
		`- **Recorded at:** ${metadata.recordedAt}`,
		`- **Rounds:** ${report.rounds}`,
		`- **Status:** ${report.passed ? "PASS" : "FAIL"}`,
		`- **Total Journey Latency:** p50 = ${report.totalJourneyMs.p50} ms, p95 = ${report.totalJourneyMs.p95} ms (budget <= ${report.totalJourneyMs.budgetMs} ms)`,
		"",
		"| Stage | p50 (ms) | p95 (ms) | Latency Budget (ms) | Max Bytes | Byte Budget | Result |",
		"| --- | ---: | ---: | ---: | ---: | ---: | --- |",
		...JOURNEY_STAGE_ORDER.map((stage) => {
			const entry = report.stages[stage];
			return `| ${stage} | ${entry.p50Ms} | ${entry.p95Ms} | ${entry.budgetMs} | ${entry.maxBytes} | ${entry.byteBudget} | ${entry.passed ? "PASS" : "FAIL"} |`;
		}),
	];
	if (report.violations.length > 0) {
		lines.push(
			"",
			"**Violations:**",
			...report.violations.map((v) => `- ${v}`),
		);
	}
	return lines.join("\n");
}
