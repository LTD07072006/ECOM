"use client";

import { useI18n } from "../../lib/i18n/provider";
import { safeSourceUrl } from "../../lib/source-url";
import {
	CHANNEL_PRESENCE_LABELS,
	CHANNEL_PRESENCE_VALUES,
	MARKET_ACTOR_KIND_LABELS,
	MARKET_ACTOR_KINDS,
	type PublicMarketActor,
	summarizeMarketActors,
} from "./market-actors";
import type { SectorId } from "./model";

export function MarketActorsPanel({
	sector,
	sectorLabel,
	selectedProvinces,
	actors,
}: {
	sector: SectorId;
	sectorLabel: string;
	selectedProvinces: ReadonlyArray<{
		id: string;
		code: string;
		displayName: string;
	}>;
	actors: readonly PublicMarketActor[];
}) {
	const { locale } = useI18n();
	const isVi = locale === "vi";
	const pick = (pair: { vi: string; en: string }) => (isVi ? pair.vi : pair.en);
	const selectedGeoIds = selectedProvinces.map((p) => p.id);
	const summary = summarizeMarketActors(actors, {
		sector,
		selectedGeoIds,
	});
	const visibleActors = actors.filter(
		(actor) =>
			actor.verificationStatus === "verified" &&
			!actor.isDemo &&
			actor.licenseVerified &&
			actor.sector === sector &&
			(selectedGeoIds.length === 0 || selectedGeoIds.includes(actor.geoId)),
	);

	return (
		<section
			aria-labelledby="market-actors-title"
			className="legal-readiness market-actors-panel"
		>
			<div className="legal-readiness-header">
				<div>
					<h2 id="market-actors-title">
						{isVi
							? `Môi trường Cạnh tranh & Nguồn cung (${sectorLabel})`
							: `Competitive & Supply Landscape (${sectorLabel})`}
					</h2>
					<p className="muted">{pick(summary.disclosure)}</p>
				</div>
			</div>

			{summary.status === "unavailable" ? (
				<p className="banner banner--warning" role="status">
					{isVi
						? "Chưa có dữ liệu đối thủ, nhà phân phối hoặc nhà cung cấp đã được kiểm chứng 4 mắt & bản quyền nguồn (M03/R4) cho phạm vi đã chọn."
						: "No four-eyes verified, license-cleared competitors, distributors, or suppliers are available for the selected scope (M03/R4)."}
				</p>
			) : (
				<>
					<div className="legal-summary">
						<span>
							{isVi
								? `${summary.totalVerified} bản ghi đã kiểm chứng 4 mắt`
								: `${summary.totalVerified} verified records`}
						</span>
						{MARKET_ACTOR_KINDS.filter((k) => summary.byKind[k] > 0).map(
							(kind) => (
								<span key={kind}>
									{pick(MARKET_ACTOR_KIND_LABELS[kind])}: {summary.byKind[kind]}
								</span>
							),
						)}
						{CHANNEL_PRESENCE_VALUES.filter(
							(ch) => summary.byChannel[ch] > 0,
						).map((channel) => (
							<span key={channel}>
								{pick(CHANNEL_PRESENCE_LABELS[channel])}:{" "}
								{summary.byChannel[channel]}
							</span>
						))}
					</div>
					<ul className="legal-checklist">
						{visibleActors.map((actor) => {
							const safeHref = safeSourceUrl(actor.sourceUrl);
							return (
								<li key={actor.actorId} className="legal-checklist-item">
									<div className="legal-item-head">
										<strong>{actor.name}</strong>
										<span className="status-badge status-badge--success">
											{pick(MARKET_ACTOR_KIND_LABELS[actor.actorKind])}
										</span>
									</div>
									<p className="muted">
										{actor.provinceName} ({actor.provinceCode}) ·{" "}
										{pick(CHANNEL_PRESENCE_LABELS[actor.channelPresence])}
										{actor.address ? ` · ${actor.address}` : ""}
									</p>
									<p className="legal-item-meta">
										<span>
											{isVi ? "Nguồn:" : "Source:"} {actor.sourceName} (
											{actor.sourceLicense})
										</span>
										{actor.verifiedAt && (
											<span>
												{isVi ? "Xác minh:" : "Verified:"}{" "}
												{actor.verifiedAt.slice(0, 10)}
											</span>
										)}
										{safeHref && (
											<a href={safeHref} target="_blank" rel="noreferrer">
												{isVi ? "Liên kết nguồn" : "Source URL"}
											</a>
										)}
									</p>
								</li>
							);
						})}
					</ul>
				</>
			)}
		</section>
	);
}
