"use client";

import { useCallback, useEffect, useState } from "react";
import type { ProjectSurvey } from "../projects/types";
import {
	type ChecklistEntry,
	type ChecklistItemId,
	type ChecklistItems,
	checklistProgress,
	FIELD_CHECKLIST,
} from "./checklist";
import {
	compressPhoto,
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

export function FieldCompanion({ projectId }: { projectId: string }) {
	const [surveys, setSurveys] = useState<ProjectSurvey[]>([]);
	const [surveyId, setSurveyId] = useState("");
	const [items, setItems] = useState<ChecklistItems>({});
	const [queued, setQueued] = useState(0);
	const [online, setOnline] = useState(true);
	const [status, setStatus] = useState("");
	const [caption, setCaption] = useState("");

	const refreshQueue = useCallback(
		async () => setQueued((await pending()).length),
		[],
	);

	const sync = useCallback(async () => {
		if (!navigator.onLine) return;
		const r = await flush();
		if (r.sent || r.rejected)
			setStatus(
				`Đã đồng bộ ${r.sent} mục${r.rejected ? `, ${r.rejected} mục bị từ chối` : ""}.`,
			);
		await refreshQueue();
	}, [refreshQueue]);

	useEffect(() => {
		if ("serviceWorker" in navigator)
			void navigator.serviceWorker.register("/sw.js", { scope: "/field/" });
		setOnline(navigator.onLine);
		const on = () => {
			setOnline(true);
			void sync();
		};
		const off = () => setOnline(false);
		window.addEventListener("online", on);
		window.addEventListener("offline", off);
		void refreshQueue();
		void sync();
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
	}, [projectId, refreshQueue, sync]);

	useEffect(() => {
		if (!surveyId) return;
		const local = localStorage.getItem(cacheKey(surveyId));
		if (local) setItems(JSON.parse(local));
		fetch(`/api/projects/${projectId}/surveys/${surveyId}/checklist`, {
			cache: "no-store",
		})
			.then((r) => (r.ok ? r.json() : null))
			.then((b) => {
				if (b?.data?.items && !local) setItems(b.data.items);
			})
			.catch(() => {});
	}, [projectId, surveyId]);

	async function update(id: ChecklistItemId, patch: Partial<ChecklistEntry>) {
		const next: ChecklistItems = {
			...items,
			[id]: { status: null, ...items[id], ...patch },
		};
		setItems(next);
		localStorage.setItem(cacheKey(surveyId), JSON.stringify(next));
		await enqueue({
			kind: "checklist",
			id: `checklist-${surveyId}`,
			projectId,
			surveyId,
			items: next,
		});
		await refreshQueue();
		void sync();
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
		void sync();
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
						onClick={() => void sync()}
					>
						Đồng bộ
					</button>
				)}
			</p>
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
