"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { DecisionSnapshot } from "./decision-log";
import type { PrimaryObservation } from "./surveys";
import type { ResearchBrief } from "./types";

export const researchFlowStateStorageKey = "hue.research.flow.state";
const researchFlowStateVersion = 1;

export type ResearchFlowState = {
	scopeKey: string;
	brief: ResearchBrief | null;
	observations: readonly PrimaryObservation[];
	snapshots?: readonly DecisionSnapshot[];
};

type StateStorage = Pick<Storage, "getItem" | "setItem">;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isState(value: unknown): value is ResearchFlowState {
	return (
		isRecord(value) &&
		typeof value.scopeKey === "string" &&
		Array.isArray(value.observations)
	);
}

export function loadResearchFlowState(
	storage: StateStorage | null | undefined,
	consent: boolean,
): ResearchFlowState | null {
	if (!consent || !storage) return null;
	try {
		const raw = storage.getItem(researchFlowStateStorageKey);
		if (!raw) return null;
		const parsed: unknown = JSON.parse(raw);
		if (
			!isRecord(parsed) ||
			parsed.version !== researchFlowStateVersion ||
			!isState(parsed.state)
		)
			return null;
		return parsed.state;
	} catch {
		return null;
	}
}

export function saveResearchFlowState(
	storage: StateStorage | null | undefined,
	state: ResearchFlowState,
	consent: boolean,
): boolean {
	if (!consent || !storage || !isState(state)) return false;
	try {
		const existing = storage.getItem(researchFlowStateStorageKey);
		if (existing) {
			const parsed: unknown = JSON.parse(existing);
			if (isRecord(parsed) && parsed.version !== researchFlowStateVersion)
				return false;
		}
		storage.setItem(
			researchFlowStateStorageKey,
			JSON.stringify({ version: researchFlowStateVersion, state }),
		);
		return true;
	} catch {
		return false;
	}
}

export type UseResearchFlowStateInput = {
	scopeKey: string;
	brief: ResearchBrief | null;
	observations?: readonly PrimaryObservation[];
	snapshots?: readonly DecisionSnapshot[];
	consent: boolean;
	storage?: StateStorage | null;
};

export function useResearchFlowState(input: UseResearchFlowStateInput) {
	const initial = useMemo(
		() => loadResearchFlowState(input.storage, input.consent),
		[input.storage, input.consent],
	);
	const [state, setState] = useState<ResearchFlowState>(
		() =>
			initial ?? {
				scopeKey: input.scopeKey,
				brief: input.brief,
				observations: input.observations ?? [],
				snapshots: input.snapshots ?? [],
			},
	);

	useEffect(() => {
		if (state.scopeKey === input.scopeKey) return;
		setState((current) => ({
			...current,
			scopeKey: input.scopeKey,
			brief: input.brief,
			observations: [],
			snapshots: [],
		}));
	}, [input.brief, input.scopeKey, state.scopeKey]);

	useEffect(() => {
		if (input.consent) saveResearchFlowState(input.storage, state, true);
	}, [input.consent, input.storage, state]);

	const update = useCallback(
		(patch: Partial<ResearchFlowState>) =>
			setState((current) => ({ ...current, ...patch })),
		[],
	);
	return { state, update, consent: input.consent };
}
