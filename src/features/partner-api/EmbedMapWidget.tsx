"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useI18n } from "../../lib/i18n/provider";
import type { Geography, Profile } from "../geography/types";
import { ProvinceMap } from "../map/ProvinceMap";

export function EmbedMapWidget({
	provinces,
	initialGeoId,
}: {
	provinces: Geography[];
	initialGeoId: string | null;
}) {
	const { t, formatNumber } = useI18n();
	const [selectedId, setSelectedId] = useState<string | null>(initialGeoId);
	const [profile, setProfile] = useState<Profile | null>(null);
	const [loading, setLoading] = useState(false);

	useEffect(() => {
		if (!selectedId) {
			setProfile(null);
			return;
		}
		const controller = new AbortController();
		setLoading(true);
		fetch(`/api/geographies/${encodeURIComponent(selectedId)}`, {
			signal: controller.signal,
		})
			.then(async (res) => {
				if (!res.ok) return null;
				const body = (await res.json().catch(() => null)) as {
					data?: Profile;
				} | null;
				return body?.data ?? null;
			})
			.then((data) => {
				if (!controller.signal.aborted) {
					setProfile(data);
					setLoading(false);
				}
			})
			.catch(() => {
				if (!controller.signal.aborted) setLoading(false);
			});
		return () => controller.abort();
	}, [selectedId]);

	return (
		<div
			className="embed-widget"
			style={{
				display: "grid",
				gap: "0.75rem",
				padding: "0.75rem",
				minHeight: "520px",
			}}
		>
			<div
				style={{
					display: "flex",
					flexWrap: "wrap",
					alignItems: "center",
					justifyContent: "space-between",
					gap: "0.5rem",
				}}
			>
				<div>
					<h1 style={{ fontSize: "1.1rem", margin: 0 }}>{t("embed.title")}</h1>
					<p className="muted" style={{ fontSize: "0.85rem", margin: 0 }}>
						{t("embed.subtitle")}
					</p>
				</div>
				<div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
					<label style={{ fontSize: "0.85rem" }}>
						<span className="sr-only">{t("embed.selectProvince")}</span>
						<select
							className="control-select"
							value={selectedId ?? ""}
							onChange={(e) => setSelectedId(e.target.value || null)}
						>
							<option value="">{t("embed.allProvinces")}</option>
							{provinces.map((geo) => (
								<option key={geo.id} value={geo.id}>
									{geo.displayName} ({geo.code})
								</option>
							))}
						</select>
					</label>
					<Link
						href={selectedId ? `/?geo=${encodeURIComponent(selectedId)}` : "/"}
						target="_blank"
						rel="noopener noreferrer"
						className="btn btn-quiet btn-sm"
					>
						{t("embed.openFullPlatform")}
					</Link>
				</div>
			</div>

			<div
				style={{
					display: "grid",
					gridTemplateColumns: "minmax(0, 1.5fr) minmax(260px, 1fr)",
					gap: "0.75rem",
					alignItems: "start",
				}}
			>
				<div style={{ minHeight: "420px", height: "420px" }}>
					<ProvinceMap
						selectedId={selectedId}
						onSelect={setSelectedId}
						onResetProvince={() => setSelectedId(null)}
						layer={null}
						matchIds={null}
						infrastructure={null}
					/>
				</div>

				<aside className="panel" aria-live="polite" style={{ margin: 0 }}>
					{!selectedId && <p className="muted">{t("embed.pickHint")}</p>}
					{selectedId && loading && (
						<p className="muted">{t("embed.loadingProfile")}</p>
					)}
					{selectedId && !loading && profile && (
						<div>
							<h2 style={{ fontSize: "1.05rem", marginTop: 0 }}>
								{profile.displayName} ({profile.code})
							</h2>
							{profile.observations.length === 0 ? (
								<p className="muted">{t("embed.noPublishedStats")}</p>
							) : (
								<ul style={{ paddingLeft: "1.1rem", margin: "0.5rem 0" }}>
									{profile.observations.slice(0, 6).map((obs) => (
										<li key={obs.id} style={{ marginBottom: "0.35rem" }}>
											<strong>{obs.label}:</strong>{" "}
											{obs.value !== null
												? `${formatNumber(obs.value)} ${obs.unit}`
												: "—"}{" "}
											<small className="muted">({obs.period})</small>
										</li>
									))}
								</ul>
							)}
						</div>
					)}
				</aside>
			</div>
		</div>
	);
}
