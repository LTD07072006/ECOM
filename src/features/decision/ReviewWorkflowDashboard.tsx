"use client";

import { type FormEvent, useState } from "react";
import { safeSourceUrl } from "../../lib/source-url";
import {
	CHANNEL_PRESENCE_VALUES,
	type ChannelPresence,
	MARKET_ACTOR_KINDS,
	type MarketActorKind,
} from "./market-actors";
import { SECTOR_IDS, type SectorId } from "./model";

type Role = "reviewer" | "steward";
type ProvinceOption = {
	id: string;
	code: string;
	displayName: string;
};
type Evidence = {
	evidenceId: string;
	parkId: string;
	field: string;
	status: string;
	sourceUrl: string;
	verifiedOn: string;
	expiresOn: string | null;
};
type LegalRecord = {
	id: string;
	code: string;
	status: string;
	sector?: string;
};
type MarketActorRecord = {
	actorId: string;
	geoId: string;
	provinceCode: string;
	provinceName: string;
	sector: SectorId;
	actorKind: MarketActorKind;
	name: string;
	channelPresence: ChannelPresence;
	sourceName: string;
	sourceUrl: string;
	sourceLicense: string;
	licenseVerified: boolean;
	isDemo: boolean;
	verificationStatus: "draft" | "verified" | "rejected" | "retired";
	createdBy: string;
	verifiedBy: string | null;
	reviewNote: string | null;
};

export function ReviewWorkflowDashboard({
	provinces = [],
}: {
	provinces?: ProvinceOption[];
}) {
	const [token, setToken] = useState("");
	const [role, setRole] = useState<Role | null>(null);
	const [evidence, setEvidence] = useState<Evidence[]>([]);
	const [legal, setLegal] = useState<{
		references: LegalRecord[];
		requirements: LegalRecord[];
	}>({ references: [], requirements: [] });
	const [marketActors, setMarketActors] = useState<MarketActorRecord[]>([]);
	const [actorGeoId, setActorGeoId] = useState(provinces[0]?.id ?? "");
	const [actorSector, setActorSector] = useState<SectorId>("retail");
	const [actorKind, setActorKind] = useState<MarketActorKind>("competitor");
	const [actorName, setActorName] = useState("");
	const [actorChannel, setActorChannel] =
		useState<ChannelPresence>("omnichannel");
	const [actorSourceName, setActorSourceName] = useState("");
	const [actorSourceUrl, setActorSourceUrl] = useState("");
	const [actorSourceLicense, setActorSourceLicense] = useState("");
	const [actorLicenseVerified, setActorLicenseVerified] = useState(true);
	const [actorIsDemo, setActorIsDemo] = useState(false);
	const [status, setStatus] = useState("");
	const [problem, setProblem] = useState("");

	async function load() {
		setProblem("");
		const headers = { Authorization: `Bearer ${token}` };
		const [evidenceResponse, legalResponse, actorsResponse] = await Promise.all(
			[
				fetch("/api/internal/site-verification", {
					headers,
					cache: "no-store",
				}),
				fetch("/api/internal/legal-readiness", { headers, cache: "no-store" }),
				fetch("/api/internal/market-actors", { headers, cache: "no-store" }),
			],
		);
		if (!evidenceResponse.ok || !legalResponse.ok || !actorsResponse.ok) {
			setProblem(
				"Review service is unavailable or the operator is not authorized.",
			);
			return;
		}
		const evidencePayload = (await evidenceResponse.json()) as {
			data: Evidence[];
			role: Role;
		};
		const legalPayload = (await legalResponse.json()) as {
			data: { references: LegalRecord[]; requirements: LegalRecord[] };
		};
		const actorsPayload = (await actorsResponse.json()) as {
			data: MarketActorRecord[];
		};
		setEvidence(evidencePayload.data);
		setLegal(legalPayload.data);
		setMarketActors(actorsPayload.data);
		setRole(evidencePayload.role);
		setStatus("Review records loaded.");
	}

	async function createMarketActor(event: FormEvent) {
		event.preventDefault();
		setProblem("");
		const response = await fetch("/api/internal/market-actors", {
			method: "POST",
			headers: {
				Authorization: `Bearer ${token}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({
				geoId: actorGeoId.trim(),
				sector: actorSector,
				actorKind,
				name: actorName.trim(),
				channelPresence: actorChannel,
				sourceName: actorSourceName.trim(),
				sourceUrl: actorSourceUrl.trim(),
				sourceLicense: actorSourceLicense.trim(),
				licenseVerified: actorLicenseVerified,
				isDemo: actorIsDemo,
			}),
		});
		if (!response.ok) {
			const payload = (await response.json().catch(() => null)) as {
				error?: string;
			} | null;
			setProblem(
				payload?.error ?? "Market actor draft could not be submitted.",
			);
			return;
		}
		setActorName("");
		setActorSourceName("");
		setActorSourceUrl("");
		setActorSourceLicense("");
		setStatus("Market actor draft created for independent review.");
		await load();
	}

	async function reviewActor(
		actorId: string,
		action: "verify" | "reject" | "retire",
	) {
		setProblem("");
		const note = window.prompt(
			"Review note (at least 10 characters)",
			"Verified source registry, license clearance, and sector mapping.",
		);
		if (!note) return;
		const response = await fetch("/api/internal/market-actors", {
			method: "PATCH",
			headers: {
				Authorization: `Bearer ${token}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({ actorId, action, note }),
		});
		if (!response.ok) {
			const payload = (await response.json().catch(() => null)) as {
				error?: string;
			} | null;
			setProblem(
				payload?.error ?? "Market actor review could not be recorded.",
			);
			return;
		}
		setStatus(`Market actor ${action} decision recorded.`);
		await load();
	}

	async function reviewEvidence(
		evidenceId: string,
		action: "approve" | "reject" | "revalidate",
	) {
		const note = window.prompt(
			"Review note (at least 10 characters)",
			"Source reviewed against the submitted evidence.",
		);
		if (!note) return;
		const response = await fetch("/api/internal/site-verification", {
			method: "PATCH",
			headers: {
				Authorization: `Bearer ${token}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({ evidenceId, action, note }),
		});
		if (!response.ok) {
			setProblem("Evidence review could not be recorded.");
			return;
		}
		await load();
	}

	async function reviewLegal(
		entity: "reference" | "requirement",
		id: string,
		currentStatus: string,
	) {
		const note = window.prompt(
			"Review note (at least 10 characters)",
			"Reviewed against the official source.",
		);
		if (!note) return;
		const response = await fetch("/api/internal/legal-readiness", {
			method: "PATCH",
			headers: {
				Authorization: `Bearer ${token}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({ entity, id, status: currentStatus, note }),
		});
		if (!response.ok) {
			setProblem("Legal review could not be recorded.");
			return;
		}
		await load();
	}

	return (
		<main className="internal-page" id="main-content" tabIndex={-1}>
			<header className="internal-page-header">
				<p className="eyebrow">Internal review</p>
				<h1>Evidence & legal review</h1>
				<p className="muted">
					Review records are advisory and do not certify site availability,
					investment eligibility, or legal compliance.
				</p>
			</header>
			<section className="session-bar">
				<label className="form-field" htmlFor="review-token">
					Operator token
					<input
						id="review-token"
						className="control-input"
						type="password"
						value={token}
						onChange={(event) => setToken(event.target.value)}
						autoComplete="off"
					/>
				</label>
				<button
					type="button"
					className="btn btn-primary"
					disabled={!token}
					onClick={() => void load()}
				>
					Open review queue
				</button>
				{role && (
					<span className="status-badge status-badge--info">{role}</span>
				)}
			</section>
			{status && (
				<p className="muted" role="status">
					{status}
				</p>
			)}
			{problem && (
				<p className="banner banner--error" role="alert">
					{problem}
				</p>
			)}
			{role && (
				<>
					<section
						className="review-queue"
						aria-labelledby="evidence-review-title"
					>
						<h2 id="evidence-review-title">Site verification evidence</h2>
						{evidence.length === 0 ? (
							<p className="muted">No evidence records.</p>
						) : (
							<ul>
								{evidence.map((item) => (
									<li key={item.evidenceId} className="review-card">
										<strong>
											{item.parkId} · {item.field}
										</strong>
										<span>
											{item.status} · verified {item.verifiedOn}
											{item.expiresOn ? ` · expires ${item.expiresOn}` : ""}
										</span>
										{safeSourceUrl(item.sourceUrl) ? (
											<a
												href={safeSourceUrl(item.sourceUrl) ?? undefined}
												target="_blank"
												rel="noreferrer"
											>
												Source
											</a>
										) : (
											<span>{item.sourceUrl}</span>
										)}
										{role === "reviewer" && (
											<div className="action-row">
												<button
													type="button"
													className="btn btn-sm"
													onClick={() =>
														void reviewEvidence(
															item.evidenceId,
															item.status === "verified" ||
																item.status === "expired"
																? "revalidate"
																: "approve",
														)
													}
												>
													{item.status === "verified" ||
													item.status === "expired"
														? "Revalidate"
														: "Approve"}
												</button>
												<button
													type="button"
													className="btn btn-secondary btn-sm"
													onClick={() =>
														void reviewEvidence(item.evidenceId, "reject")
													}
												>
													Reject
												</button>
											</div>
										)}
									</li>
								))}
							</ul>
						)}
					</section>
					<section
						className="review-queue"
						aria-labelledby="legal-review-title"
					>
						<h2 id="legal-review-title">Legal checklist records</h2>
						<ul>
							{[
								...legal.references.map((item) => ({
									...item,
									entity: "reference" as const,
								})),
								...legal.requirements.map((item) => ({
									...item,
									entity: "requirement" as const,
								})),
							].map((item) => (
								<li key={`${item.entity}-${item.id}`} className="review-card">
									<strong>{item.code}</strong>
									<span>
										{item.entity} · {item.status}
										{item.sector ? ` · ${item.sector}` : ""}
									</span>
									{role === "reviewer" && (
										<button
											type="button"
											className="btn btn-secondary btn-sm"
											onClick={() =>
												void reviewLegal(item.entity, item.id, item.status)
											}
										>
											Record review
										</button>
									)}
								</li>
							))}
						</ul>
					</section>
					<section
						className="review-queue"
						aria-labelledby="market-actors-review-title"
					>
						<h2 id="market-actors-review-title">
							Market actors &amp; POI verification (Four-Eyes)
						</h2>
						{role === "steward" && (
							<form
								className="review-card"
								onSubmit={(event) => void createMarketActor(event)}
							>
								<strong>Submit market actor draft (Steward)</strong>
								{provinces.length > 0 ? (
									<label className="form-field" htmlFor="actor-geo-select">
										Province
										<select
											id="actor-geo-select"
											className="control-input"
											value={actorGeoId}
											onChange={(event) => setActorGeoId(event.target.value)}
										>
											{provinces.map((province) => (
												<option key={province.id} value={province.id}>
													{province.displayName} ({province.code})
												</option>
											))}
										</select>
									</label>
								) : (
									<label className="form-field" htmlFor="actor-geo-input">
										Province Geo ID (UUID)
										<input
											id="actor-geo-input"
											className="control-input"
											value={actorGeoId}
											onChange={(event) => setActorGeoId(event.target.value)}
											required
										/>
									</label>
								)}
								<label className="form-field" htmlFor="actor-sector-select">
									Sector
									<select
										id="actor-sector-select"
										className="control-input"
										value={actorSector}
										onChange={(event) =>
											setActorSector(event.target.value as SectorId)
										}
									>
										{SECTOR_IDS.map((sectorId) => (
											<option key={sectorId} value={sectorId}>
												{sectorId}
											</option>
										))}
									</select>
								</label>
								<label className="form-field" htmlFor="actor-kind-select">
									Actor kind
									<select
										id="actor-kind-select"
										className="control-input"
										value={actorKind}
										onChange={(event) =>
											setActorKind(event.target.value as MarketActorKind)
										}
									>
										{MARKET_ACTOR_KINDS.map((kind) => (
											<option key={kind} value={kind}>
												{kind}
											</option>
										))}
									</select>
								</label>
								<label className="form-field" htmlFor="actor-name-input">
									Entity name
									<input
										id="actor-name-input"
										className="control-input"
										value={actorName}
										onChange={(event) => setActorName(event.target.value)}
										required
									/>
								</label>
								<label className="form-field" htmlFor="actor-channel-select">
									Channel presence
									<select
										id="actor-channel-select"
										className="control-input"
										value={actorChannel}
										onChange={(event) =>
											setActorChannel(event.target.value as ChannelPresence)
										}
									>
										{CHANNEL_PRESENCE_VALUES.map((channel) => (
											<option key={channel} value={channel}>
												{channel}
											</option>
										))}
									</select>
								</label>
								<label className="form-field" htmlFor="actor-source-name">
									Source name
									<input
										id="actor-source-name"
										className="control-input"
										value={actorSourceName}
										onChange={(event) => setActorSourceName(event.target.value)}
										required
									/>
								</label>
								<label className="form-field" htmlFor="actor-source-url">
									Source URL (HTTPS)
									<input
										id="actor-source-url"
										className="control-input"
										type="url"
										value={actorSourceUrl}
										onChange={(event) => setActorSourceUrl(event.target.value)}
										required
									/>
								</label>
								<label className="form-field" htmlFor="actor-source-license">
									Source license
									<input
										id="actor-source-license"
										className="control-input"
										value={actorSourceLicense}
										onChange={(event) =>
											setActorSourceLicense(event.target.value)
										}
										required
									/>
								</label>
								<label className="form-checkbox" htmlFor="actor-license-ok">
									<input
										id="actor-license-ok"
										type="checkbox"
										checked={actorLicenseVerified}
										onChange={(event) =>
											setActorLicenseVerified(event.target.checked)
										}
									/>
									<span>License cleared (R4)</span>
								</label>
								<label className="form-checkbox" htmlFor="actor-is-demo">
									<input
										id="actor-is-demo"
										type="checkbox"
										checked={actorIsDemo}
										onChange={(event) => setActorIsDemo(event.target.checked)}
									/>
									<span>DEMO fixture (cannot be verified for production)</span>
								</label>
								<button type="submit" className="btn btn-primary btn-sm">
									Submit draft
								</button>
							</form>
						)}
						{marketActors.length === 0 ? (
							<p className="muted">No market actor records.</p>
						) : (
							<ul>
								{marketActors.map((actor) => (
									<li key={actor.actorId} className="review-card">
										<strong>
											{actor.name} · {actor.actorKind} ({actor.sector})
										</strong>
										<span>
											{actor.provinceName} ({actor.provinceCode}) ·{" "}
											{actor.channelPresence} · status:{" "}
											{actor.verificationStatus} ·{" "}
											{actor.licenseVerified
												? "license verified"
												: "license unverified"}
											{actor.isDemo ? " · DEMO" : ""}
										</span>
										<span>
											created by {actor.createdBy}
											{actor.verifiedBy
												? ` · verified by ${actor.verifiedBy}`
												: ""}
										</span>
										{safeSourceUrl(actor.sourceUrl) ? (
											<a
												href={safeSourceUrl(actor.sourceUrl) ?? undefined}
												target="_blank"
												rel="noreferrer"
											>
												{actor.sourceName} ({actor.sourceLicense})
											</a>
										) : (
											<span>
												{actor.sourceName} ({actor.sourceLicense})
											</span>
										)}
										{role === "reviewer" && (
											<div className="action-row">
												{actor.verificationStatus === "draft" && (
													<>
														<button
															type="button"
															className="btn btn-sm"
															onClick={() =>
																void reviewActor(actor.actorId, "verify")
															}
														>
															Verify
														</button>
														<button
															type="button"
															className="btn btn-secondary btn-sm"
															onClick={() =>
																void reviewActor(actor.actorId, "reject")
															}
														>
															Reject
														</button>
													</>
												)}
												{actor.verificationStatus === "verified" && (
													<button
														type="button"
														className="btn btn-secondary btn-sm"
														onClick={() =>
															void reviewActor(actor.actorId, "retire")
														}
													>
														Retire
													</button>
												)}
											</div>
										)}
									</li>
								))}
							</ul>
						)}
					</section>
				</>
			)}
		</main>
	);
}
