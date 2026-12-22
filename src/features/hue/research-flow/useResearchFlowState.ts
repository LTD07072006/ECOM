"use client";

import { useCallback, useEffect, useState } from "react";
import type {
	DecisionSnapshot,
	OutcomeRecord,
	WeightVersionRecord,
} from "./decision-log";
import type { PrimaryObservation } from "./surveys";
import type { ResearchBrief } from "./types";

export const researchFlowConsentStorageKey = "hue.research.consent.v1";
export const researchFlowStateStorageKey = "hue.research.flow.state";
const researchFlowStateVersion = 2;

export type ResearchFlowState = {
	researchId?: string;
	scopeKey: string;
	brief: ResearchBrief | null;
	observations: readonly PrimaryObservation[];
	snapshots?: readonly DecisionSnapshot[];
	outcomes?: readonly OutcomeRecord[];
	weightVersions?: readonly WeightVersionRecord[];
	samplePlan?: Record<string, unknown> | null;
};

type StateStorage = Pick<Storage, "getItem" | "setItem"> &
	Partial<Pick<Storage, "removeItem">>;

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

// Oldest first. A v1 store contained just one research session. Read it in
// place and migrate only when an actual edit needs to be saved.
function readArchive(storage: StateStorage): ResearchFlowState[] | null {
	const raw = storage.getItem(researchFlowStateStorageKey);
	if (!raw) return [];
	const parsed: unknown = JSON.parse(raw);
	if (!isRecord(parsed)) return null;
	if (parsed.version === 1 && isState(parsed.state)) return [parsed.state];
	if (
		parsed.version === researchFlowStateVersion &&
		Array.isArray(parsed.states) &&
		parsed.states.every(isState)
	)
		return parsed.states;
	// Refuse to replace corrupted or newer data.
	return null;
}

function findSession(
	states: readonly ResearchFlowState[],
	scopeKey?: string,
	researchId?: string,
) {
	return (
		states.findLast(
			(state) =>
				(scopeKey === undefined || state.scopeKey === scopeKey) &&
				(researchId === undefined ||
					(state.researchId ?? state.brief?.researchId) === researchId),
		) ?? null
	);
}

function withSession(
	states: readonly ResearchFlowState[],
	state: ResearchFlowState,
) {
	const id = state.researchId ?? state.brief?.researchId;
	return [
		...states.filter(
			(entry) =>
				entry.scopeKey !== state.scopeKey ||
				(entry.researchId ?? entry.brief?.researchId) !== id,
		),
		state,
	];
}

export function loadResearchConsent(
	storage: StateStorage | null | undefined,
): boolean {
	if (!storage) return false;
	try {
		const raw = storage.getItem(researchFlowConsentStorageKey);
		return raw === "true" || raw === "1";
	} catch {
		return false;
	}
}

export function saveResearchConsent(
	storage: StateStorage | null | undefined,
	consent: boolean,
): boolean {
	if (!storage) return false;
	try {
		if (consent) {
			storage.setItem(researchFlowConsentStorageKey, "true");
			return true;
		}
		storage.removeItem?.(researchFlowConsentStorageKey);
		return true;
	} catch {
		return false;
	}
}

export function clearResearchFlowState(
	storage: StateStorage | null | undefined,
): boolean {
	if (!storage) return false;
	try {
		storage.removeItem?.(researchFlowStateStorageKey);
		storage.removeItem?.(researchFlowConsentStorageKey);
		return true;
	} catch {
		return false;
	}
}

export function loadResearchFlowState(
	storage: StateStorage | null | undefined,
	consent: boolean,
	scopeKey?: string,
	researchId?: string,
): ResearchFlowState | null {
	if (!consent || !storage) return null;
	try {
		return findSession(readArchive(storage) ?? [], scopeKey, researchId);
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
		const states = readArchive(storage);
		if (!states) return false;
		storage.setItem(
			researchFlowStateStorageKey,
			JSON.stringify({
				version: researchFlowStateVersion,
				states: withSession(states, state),
			}),
		);
		return true;
	} catch {
		return false;
	}
}

export type UseResearchFlowStateInput = {
	researchId?: string;
	scopeKey: string;
	brief: ResearchBrief | null;
	observations?: readonly PrimaryObservation[];
	snapshots?: readonly DecisionSnapshot[];
	outcomes?: readonly OutcomeRecord[];
	weightVersions?: readonly WeightVersionRecord[];
	samplePlan?: Record<string, unknown> | null;
	consent: boolean;
	storage?: StateStorage | null;
};

function defaultResearchId(input: UseResearchFlowStateInput): string {
	return input.researchId ?? input.brief?.researchId ?? `hue-${input.scopeKey}`;
}

function buildDefaultState(
	input: UseResearchFlowStateInput,
): ResearchFlowState {
	return {
		researchId: defaultResearchId(input),
		scopeKey: input.scopeKey,
		brief: input.brief,
		observations: input.observations ?? [],
		snapshots: input.snapshots ?? [],
		outcomes: input.outcomes ?? [],
		weightVersions: input.weightVersions ?? [],
		samplePlan: input.samplePlan ?? null,
	};
}

function openSession(
	input: UseResearchFlowStateInput,
	memory: ResearchFlowState[],
) {
	// A fresh default brief carries a random ID on every mount. Only an
	// explicit input.researchId requests a particular run within this scope.
	const stored = loadResearchFlowState(
		input.storage,
		input.consent,
		input.scopeKey,
		input.researchId,
	);
	const current =
		stored ?? findSession(memory, input.scopeKey, input.researchId);
	return {
		consent: input.consent,
		storage: input.storage,
		requestedId: input.researchId,
		memory,
		state: current ?? buildDefaultState(input),
		dirty: false,
	};
}

export function useResearchFlowState(input: UseResearchFlowStateInput) {
	const [session, setSession] = useState(() => openSession(input, []));
	const { state, storage, consent, dirty } = session;
	// Resolve changes before rendering children: a stale card must never
	// issue a reset callback against the scope we just restored.
	if (
		state.scopeKey !== input.scopeKey ||
		session.requestedId !== input.researchId ||
		storage !== input.storage ||
		consent !== input.consent
	) {
		const memory =
			storage === input.storage ? withSession(session.memory, state) : [];
		const next = openSession(input, memory);
		// Enabling storage also saves the current in-memory draft if no
		// matching entry already exists. Never overwrite a restored session.
		if (input.consent && !consent && next.state === state) next.dirty = true;
		setSession(next);
	}

	useEffect(() => {
		if (dirty && consent) saveResearchFlowState(storage, state, true);
	}, [dirty, consent, storage, state]);

	const update = useCallback((patch: Partial<ResearchFlowState>) => {
		setSession((current) => ({
			...current,
			state: { ...current.state, ...patch },
			dirty: true,
		}));
	}, []);

	return {
		state,
		update,
		consent,
		researchId:
			state.researchId ?? state.brief?.researchId ?? defaultResearchId(input),
		scopeKey: state.scopeKey,
	};
}
