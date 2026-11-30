"use client";

import { type FormEvent, useCallback, useEffect, useState } from "react";
import { useLocale } from "../../lib/i18n/provider";
import styles from "./projects.module.css";
import type { ReferencePoint } from "./types";

const copy = {
	vi: {
		title: "Cửa hàng hiện hữu và đối thủ",
		lede: "Dùng cho đếm trong vùng tiếp cận và phân tích chồng lấn.",
		kind: "Loại",
		name: "Tên",
		lat: "Vĩ độ",
		lng: "Kinh độ",
		add: "Thêm điểm",
		remove: "Xóa",
		empty: "Chưa có điểm tham chiếu.",
		error: "Không thể lưu điểm.",
		kinds: {
			own_store: "Cửa hàng hiện hữu",
			competitor: "Đối thủ",
			point_of_sale: "Điểm bán",
		},
	},
	en: {
		title: "Existing stores and competitors",
		lede: "Used for catchment counts and overlap analysis.",
		kind: "Kind",
		name: "Name",
		lat: "Latitude",
		lng: "Longitude",
		add: "Add point",
		remove: "Remove",
		empty: "No reference points yet.",
		error: "Could not save the point.",
		kinds: {
			own_store: "Own store",
			competitor: "Competitor",
			point_of_sale: "Point of sale",
		},
	},
} as const;

type Kind = ReferencePoint["kind"];

export function ReferencePoints({
	projectId,
	canEdit,
}: {
	projectId: string;
	canEdit: boolean;
}) {
	const t = copy[useLocale()];
	const base = `/api/projects/${encodeURIComponent(projectId)}/reference-points`;
	const [points, setPoints] = useState<ReferencePoint[]>([]);
	const [form, setForm] = useState({
		kind: "competitor" as Kind,
		name: "",
		lat: "",
		lng: "",
	});
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);

	const load = useCallback(async () => {
		const r = await fetch(base, { cache: "no-store" });
		const b = await r.json().catch(() => null);
		if (r.ok && Array.isArray(b?.data)) setPoints(b.data);
	}, [base]);

	useEffect(() => {
		void load();
	}, [load]);

	async function add(e: FormEvent) {
		e.preventDefault();
		setBusy(true);
		setError("");
		const r = await fetch(base, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				kind: form.kind,
				name: form.name.trim(),
				lat: Number(form.lat),
				lng: Number(form.lng),
			}),
		});
		setBusy(false);
		if (!r.ok) {
			const b = await r.json().catch(() => null);
			setError(typeof b?.error === "string" ? b.error : t.error);
			return;
		}
		setForm({ ...form, name: "", lat: "", lng: "" });
		void load();
	}

	async function remove(id: string) {
		await fetch(`${base}?pointId=${encodeURIComponent(id)}`, {
			method: "DELETE",
		});
		void load();
	}

	return (
		<section>
			<h3>{t.title}</h3>
			<p className={styles.muted}>{t.lede}</p>
			{points.length === 0 ? (
				<p className={styles.muted}>{t.empty}</p>
			) : (
				<ul>
					{points.map((p) => (
						<li key={p.id}>
							{t.kinds[p.kind]} · {p.name} ({p.lat.toFixed(5)},{" "}
							{p.lng.toFixed(5)})
							{canEdit && (
								<button type="button" onClick={() => void remove(p.id)}>
									{t.remove}
								</button>
							)}
						</li>
					))}
				</ul>
			)}
			{canEdit && (
				<form onSubmit={add}>
					<label>
						{t.kind}{" "}
						<select
							value={form.kind}
							onChange={(e) =>
								setForm({ ...form, kind: e.target.value as Kind })
							}
						>
							{(Object.keys(t.kinds) as Kind[]).map((k) => (
								<option key={k} value={k}>
									{t.kinds[k]}
								</option>
							))}
						</select>
					</label>
					<label>
						{t.name}{" "}
						<input
							required
							maxLength={200}
							value={form.name}
							onChange={(e) => setForm({ ...form, name: e.target.value })}
						/>
					</label>
					<label>
						{t.lat}{" "}
						<input
							required
							type="number"
							step="any"
							min={8}
							max={24}
							value={form.lat}
							onChange={(e) => setForm({ ...form, lat: e.target.value })}
						/>
					</label>
					<label>
						{t.lng}{" "}
						<input
							required
							type="number"
							step="any"
							min={102}
							max={110}
							value={form.lng}
							onChange={(e) => setForm({ ...form, lng: e.target.value })}
						/>
					</label>
					<button type="submit" disabled={busy}>
						{t.add}
					</button>
					{error && (
						<p className={styles.error} role="alert">
							{error}
						</p>
					)}
				</form>
			)}
		</section>
	);
}
