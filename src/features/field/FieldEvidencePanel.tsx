"use client";

import { useEffect, useState } from "react";
import type { ProjectSurvey } from "../projects/types";
import {
	type ChecklistItems,
	checklistProgress,
	FIELD_CHECKLIST,
} from "./checklist";
import type { PhotoMeta } from "./repository";

type Evidence = {
	survey: ProjectSurvey;
	items: ChecklistItems;
	photos: PhotoMeta[];
};

/** Field results synced from /field into the project workspace. */
export function FieldEvidencePanel({ projectId }: { projectId: string }) {
	const [rows, setRows] = useState<Evidence[]>([]);

	useEffect(() => {
		let live = true;
		(async () => {
			const r = await fetch(`/api/projects/${projectId}/surveys`, {
				cache: "no-store",
			});
			if (!r.ok) return;
			const surveys: ProjectSurvey[] = (await r.json()).data ?? [];
			const out = await Promise.all(
				surveys.map(async (survey) => {
					const base = `/api/projects/${projectId}/surveys/${survey.id}`;
					const [c, p] = await Promise.all([
						fetch(`${base}/checklist`),
						fetch(`${base}/photos`),
					]);
					return {
						survey,
						items: c.ok ? ((await c.json()).data?.items ?? {}) : {},
						photos: p.ok ? ((await p.json()).data ?? []) : [],
					};
				}),
			);
			if (live) setRows(out);
		})();
		return () => {
			live = false;
		};
	}, [projectId]);

	return (
		<section aria-labelledby="field-evidence-title">
			<h3 id="field-evidence-title">Kết quả khảo sát thực địa</h3>
			<p>
				<a className="btn btn-sm" href={`/field/${projectId}`}>
					Mở chế độ khảo sát trên điện thoại
				</a>{" "}
				(dùng được khi mất sóng, tự đồng bộ khi có mạng).
			</p>
			{rows
				.filter((r) => r.photos.length || Object.keys(r.items).length)
				.map(({ survey, items, photos }) => {
					const progress = checklistProgress(items);
					const issues = FIELD_CHECKLIST.filter(
						(i) => items[i.id]?.status === "issue",
					);
					return (
						<article key={survey.id}>
							<h4>
								{survey.candidateName ?? "Khảo sát"} ·{" "}
								{new Date(survey.scheduledFor).toLocaleDateString("vi-VN")} ·{" "}
								{progress.done}/{progress.total} mục
							</h4>
							{issues.length > 0 && (
								<ul>
									{issues.map((i) => (
										<li key={i.id}>
											<strong>{i.label}</strong>
											{items[i.id]?.note ? `: ${items[i.id]?.note}` : ""}
										</li>
									))}
								</ul>
							)}
							<div style={{ display: "flex", flexWrap: "wrap", gap: ".5rem" }}>
								{photos.map((p) => (
									<figure key={p.id} style={{ margin: 0, width: "10rem" }}>
										<a
											href={`/api/projects/${projectId}/survey-photos/${p.id}`}
											target="_blank"
											rel="noreferrer"
										>
											{/* biome-ignore lint/performance/noImgElement: authenticated binary from our own API */}
											<img
												src={`/api/projects/${projectId}/survey-photos/${p.id}`}
												alt={p.caption ?? "Ảnh khảo sát"}
												loading="lazy"
												style={{
													width: "100%",
													height: "7rem",
													objectFit: "cover",
												}}
											/>
										</a>
										<figcaption>
											<small>
												{new Date(p.takenAt).toLocaleString("vi-VN")}
												{p.lat !== null && p.lng !== null
													? ` · ${p.lat.toFixed(5)}, ${p.lng.toFixed(5)} (±${p.accuracyM ?? "?"} m)`
													: " · không có GPS"}
												{p.caption ? ` · ${p.caption}` : ""}
											</small>
										</figcaption>
									</figure>
								))}
							</div>
						</article>
					);
				})}
		</section>
	);
}
