"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ProjectSurvey } from "../projects/types";
import {
	type ChecklistEntry,
	type ChecklistItemId,
	type ChecklistItems,
	checklistProgress,
	FIELD_CHECKLIST,
} from "./checklist";
import { type ChecklistSyncState, createChecklistSync } from "./checklist-sync";
import {
	compressPhoto,
	createChecklistStorage,
	createChecklistTransport,
	currentPosition,
	enqueue,
	flush,
	pending,
} from "./offline-queue";

const STATUS_LABEL = {
	ok: "Đạt",
	issue: "Có vấn đề",
	na: "Không áp dụng",
} as const;
const cacheKey = (surveyId: string) => `ecom-field-checklist-${surveyId}`;

function draftState(
	draft: {
		revision: string;
		state: "pending" | "rejected";
		reason?: string;
	} | null,
): ChecklistSyncState {
	if (!draft) return { kind: "saved" };
	return draft.state === "rejected"
		? { kind: "rejected", revision: draft.revision, reason: draft.reason ?? "" }
		: { kind: "pending", revision: draft.revision };
}

export function FieldCompanion({ projectId }: { projectId: string }) {
	const [surveys, setSurveys] = useState<ProjectSurvey[]>([]);
	const [surveyId, setSurveyId] = useState("");
	const [items, setItems] = useState<ChecklistItems>({});
	const [syncState, setSyncState] = useState<ChecklistSyncState | null>(null);
	const [queued, setQueued] = useState(0);
	const [online, setOnline] = useState(true);
	const [status, setStatus] = useState("");
	const [caption, setCaption] = useState("");

	// Latest selection + visible items for async fences: a save, load or sync that
	// started before a survey switch must never paint the previous survey.
	const selectionRef = useRef({ projectId, surveyId });
	selectionRef.current = { projectId, surveyId };
	const itemsRef = useRef<ChecklistItems>({});
	const isActive = useCallback(
		(key: { projectId: string; surveyId: string }) =>
			selectionRef.current.projectId === key.projectId &&
			selectionRef.current.surveyId === key.surveyId,
		[],
	);

	const checklist = useMemo(
		() =>
			createChecklistSync(createChecklistStorage(), createChecklistTransport()),
		[],
	);

	const refreshQueue = useCallback(async () => {
		const photos = (await pending()).filter(
			(item) => item.kind === "photo",
		).length;
		const drafts = (await checklist.pendingKeys()).length;
		setQueued(photos + drafts);
	}, [checklist]);

	const runSync = useCallback(async () => {
		if (!navigator.onLine) return;
		const photos = await flush();
		let synced = photos.sent;
		let rejected = photos.rejected;
		// Every key drains on its own sender; a slow key never blocks another.
		await Promise.all(
			(await checklist.pendingKeys()).map(async (key) => {
				const state = await checklist.flush(key);
				if (state.kind === "saved") synced += 1;
				if (state.kind === "rejected") rejected += 1;
				// Read the live selection: a stale run must not label the active survey.
				if (isActive(key)) setSyncState(state);
			}),
		);
		if (synced || rejected)
			setStatus(
				`Đã đồng bộ ${synced} mục${rejected ? `, ${rejected} mục bị từ chối` : ""}.`,
			);
		await refreshQueue();
	}, [checklist, isActive, refreshQueue]);

	useEffect(() => {
		if ("serviceWorker" in navigator)
			void navigator.serviceWorker.register("/sw.js", { scope: "/field/" });
		setOnline(navigator.onLine);
		const on = () => {
			setOnline(true);
			void runSync();
		};
		const off = () => setOnline(false);
		window.addEventListener("online", on);
		window.addEventListener("offline", off);
		void refreshQueue();
		void runSync();
		const cached = localStorage.getItem(`ecom-field-surveys-${projectId}`);
		if (cached) setSurveys(JSON.parse(cached));
		fetch(`/api/projects/${projectId}/surveys`, { cache: "no-store" })
			.then((r) => (r.ok ? r.json() : null))
			.then((b) => {
				if (!b?.data) return;
				setSurveys(b.data);
				localStorage.setItem(
					`ecom-field-surveys-${projectId}`,
					JSON.stringify(b.data),
				);
			})
			.catch(() => {});
		return () => {
			window.removeEventListener("online", on);
			window.removeEventListener("offline", off);
		};
	}, [projectId, refreshQueue, runSync]);

	useEffect(() => {
		if (!surveyId) return;
		const controller = new AbortController();
		const key = { projectId, surveyId };
		let current = true;
		itemsRef.current = {};
		setItems({});
		setSyncState(null);
		const cached = localStorage.getItem(cacheKey(surveyId));
		checklist
			.load(key, controller.signal)
			.then((result) => {
				if (!current) return;
				const next = result.items ?? (cached ? JSON.parse(cached) : {});
				itemsRef.current = next;
				setItems(next);
				setSyncState(draftState(result.draft));
			})
			.catch(() => {});
		return () => {
			current = false;
			controller.abort();
		};
	}, [checklist, projectId, surveyId]);

	async function update(id: ChecklistItemId, patch: Partial<ChecklistEntry>) {
		if (!surveyId) return;
		const key = { projectId, surveyId };
		// Chain rapid edits synchronously so consecutive patches are never dropped.
		const base = itemsRef.current;
		const next: ChecklistItems = {
			...base,
			[id]: { status: null, ...base[id], ...patch },
		};
		itemsRef.current = next;
		setItems(next);
		localStorage.setItem(cacheKey(key.surveyId), JSON.stringify(next));
		const draft = await checklist.edit(key, base, id, patch);
		if (!isActive(key)) return; // the edit stays with its own project/survey
		itemsRef.current = draft.items;
		setItems(draft.items);
		setSyncState({ kind: "pending", revision: draft.revision });
		await refreshQueue();
		const state = await checklist.flush(key);
		if (isActive(key)) setSyncState(state);
		await refreshQueue();
	}

	async function discardDraft() {
		if (!surveyId || syncState?.kind !== "rejected") return;
		const key = { projectId, surveyId };
		const result = await checklist.discard(key, syncState.revision);
		if (result.discarded && isActive(key)) {
			itemsRef.current = result.items;
			setItems(result.items);
			localStorage.setItem(
				cacheKey(key.surveyId),
				JSON.stringify(result.items),
			);
			setSyncState({ kind: "saved" });
		}
		await refreshQueue();
	}

	async function takePhoto(file: File | undefined) {
		if (!file || !surveyId) return;
		setStatus("Đang xử lý ảnh và lấy vị trí GPS…");
		const [blob, pos] = await Promise.all([
			compressPhoto(file),
			currentPosition(),
		]);
		await enqueue({
			kind: "photo",
			id: crypto.randomUUID(),
			projectId,
			surveyId,
			takenAt: new Date().toISOString(),
			lat: pos ? Number(pos.coords.latitude.toFixed(6)) : null,
			lng: pos ? Number(pos.coords.longitude.toFixed(6)) : null,
			accuracyM: pos ? Math.round(pos.coords.accuracy) : null,
			caption: caption || null,
			blob,
		});
		setCaption("");
		setStatus(
			pos
				? `Đã lưu ảnh (GPS ±${Math.round(pos.coords.accuracy)} m).`
				: "Đã lưu ảnh (không lấy được GPS).",
		);
		await refreshQueue();
		void runSync();
	}

	const progress = checklistProgress(items);
	const survey = surveys.find((s) => s.id === surveyId);
	let lastGroup = "";

	return (
		<div className="field-app">
			<p className={online ? "field-online" : "field-offline"} role="status">
				{online ? "Đang trực tuyến" : "Ngoại tuyến — dữ liệu được lưu trên máy"}{" "}
				· Chờ đồng bộ: {queued}
				{online && queued > 0 && (
					<button
						type="button"
						className="btn btn-sm"
						onClick={() => void runSync()}
					>
						Đồng bộ
					</button>
				)}
			</p>
			{syncState?.kind === "rejected" && (
				<div className="field-offline" role="status">
					<p>Chưa đồng bộ: {syncState.reason}</p>
					<button
						type="button"
						className="btn btn-sm"
						onClick={() => void discardDraft()}
					>
						Bỏ bản chỉnh sửa
					</button>
				</div>
			)}
			{syncState?.kind === "error" && (
				<p className="field-offline" role="status">
					Không lưu được bản nháp trên máy.
				</p>
			)}
			<label>
				Lịch khảo sát
				<select value={surveyId} onChange={(e) => setSurveyId(e.target.value)}>
					<option value="">— Chọn —</option>
					{surveys.map((s) => (
						<option key={s.id} value={s.id}>
							{new Date(s.scheduledFor).toLocaleString("vi-VN")} ·{" "}
							{s.candidateName ?? "Chưa gắn ứng viên"}
						</option>
					))}
				</select>
			</label>
			{survey && (
				<>
					<h2>
						{survey.candidateName ?? "Khảo sát"} · {progress.done}/
						{progress.total} mục
						{progress.issues ? ` · ${progress.issues} vấn đề` : ""}
					</h2>
					<section aria-label="Chụp ảnh hiện trường" className="field-photo">
						<label>
							Mô tả ảnh{" "}
							<input
								value={caption}
								maxLength={500}
								onChange={(e) => setCaption(e.target.value)}
								placeholder="VD: cổng phía Đông, đường 12 m"
							/>
						</label>
						<label className="btn">
							Chụp ảnh (kèm GPS và thời gian)
							<input
								type="file"
								accept="image/*"
								capture="environment"
								hidden
								onChange={(e) => {
									void takePhoto(e.target.files?.[0]);
									e.target.value = "";
								}}
							/>
						</label>
					</section>
					{FIELD_CHECKLIST.map((item) => {
						const header =
							item.group !== lastGroup ? (
								<h3 key={`g-${item.group}`}>{item.group}</h3>
							) : null;
						lastGroup = item.group;
						const state = items[item.id];
						return (
							<div key={item.id}>
								{header}
								<fieldset className="field-item">
									<legend>{item.label}</legend>
									{(
										Object.keys(STATUS_LABEL) as (keyof typeof STATUS_LABEL)[]
									).map((s) => (
										<label key={s} className="field-choice">
											<input
												type="radio"
												name={item.id}
												checked={state?.status === s}
												onChange={() => void update(item.id, { status: s })}
											/>{" "}
											{STATUS_LABEL[s]}
										</label>
									))}
									{"measure" in item && (
										<label>
											Giá trị ({item.measure}){" "}
											<input
												type="number"
												step="any"
												inputMode="decimal"
												value={state?.value ?? ""}
												onChange={(e) =>
													void update(item.id, {
														value:
															e.target.value === ""
																? null
																: Number(e.target.value),
													})
												}
											/>
										</label>
									)}
									<label>
										Ghi chú{" "}
										<input
											maxLength={1000}
											value={state?.note ?? ""}
											onChange={(e) =>
												void update(item.id, { note: e.target.value })
											}
										/>
									</label>
								</fieldset>
							</div>
						);
					})}
				</>
			)}
			{status && <p aria-live="polite">{status}</p>}
		</div>
	);
}
