"use client";

import { useCallback, useEffect, useState } from "react";
import {
	type DecisionSnapshot,
	freezeSnapshot,
	type OutcomeRecord,
	type ShortlistAction,
	type WeightVersionRecord,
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
	shortlistActions?: Record<string, ShortlistAction>;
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
		Array.isArray(value.observations) &&
		(value.snapshots === undefined ||
			(Array.isArray(value.snapshots) &&
				value.snapshots.every(
					(snapshot) =>
						isRecord(snapshot) &&
						typeof snapshot.snapshotId === "string" &&
						Array.isArray(snapshot.candidates) &&
						snapshot.candidates.every(
							(site: unknown) =>
								isRecord(site) &&
								typeof site.siteId === "string" &&
								Array.isArray(site.reasonCodes),
						),
				))) &&
		(value.outcomes === undefined || Array.isArray(value.outcomes)) &&
		(value.weightVersions === undefined || Array.isArray(value.weightVersions))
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
	return readSession(storage, consent, scopeKey, researchId).state;
}

function readSession(
	storage: StateStorage | null | undefined,
	consent: boolean,
	scopeKey?: string,
	researchId?: string,
) {
	if (!consent || !storage) return { state: null, storageError: consent };
	try {
		const archive = readArchive(storage);
		const state = archive && findSession(archive, scopeKey, researchId);
		if (state?.snapshots)
			state.snapshots = Object.freeze(state.snapshots.map(freezeSnapshot));
		return { state, storageError: !archive };
	} catch {
		return { state: null, storageError: true };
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
	unsaved: ResearchFlowState[] = [],
) {
	// A fresh default brief carries a random ID on every mount. Only an
	// explicit input.researchId requests a particular run within this scope.
	const { state: stored, storageError } = readSession(
		input.storage,
		input.consent,
		input.scopeKey,
		input.researchId,
	);
	// A quota failure must not turn a radius round trip into loss of edits.
	// Keep the local draft until a later write succeeds in this tab.
	const draft = findSession(unsaved, input.scopeKey, input.researchId);
	const current =
		draft ?? stored ?? findSession(memory, input.scopeKey, input.researchId);
	return {
		consent: input.consent,
		storage: input.storage,
		requestedId: input.researchId,
		memory,
		unsaved,
		state: current ?? buildDefaultState(input),
		dirty: !!draft && input.consent,
		storageError: storageError || (!!draft && input.consent),
	};
}

export function useResearchFlowState(input: UseResearchFlowStateInput) {
	const [session, setSession] = useState(() => openSession(input, []));
	const { state, storage, consent, dirty, storageError } = session;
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
		const next = openSession(
			input,
			memory,
			storage === input.storage ? session.unsaved : [],
		);
		// Enabling storage also saves the current in-memory draft if no
		// matching entry already exists. Never overwrite a restored session.
		if (input.consent && !consent && next.state === state) next.dirty = true;
		setSession(next);
	}

	useEffect(() => {
		if (!dirty || !consent) return;
		const saved = saveResearchFlowState(storage, state, true);
		setSession((current) =>
			current.state === state && current.consent === consent
				? {
						...current,
						dirty: false,
						storageError: !saved,
						unsaved: saved
							? current.unsaved.filter(
									(item) =>
										item.scopeKey !== state.scopeKey ||
										item.researchId !== state.researchId,
								)
							: withSession(current.unsaved, state),
					}
				: current,
		);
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
		dirty,
		storageError,
		consent,
		researchId:
			state.researchId ?? state.brief?.researchId ?? defaultResearchId(input),
		scopeKey: state.scopeKey,
	};
}
