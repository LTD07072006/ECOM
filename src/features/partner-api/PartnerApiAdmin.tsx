"use client";

import { type FormEvent, useCallback, useEffect, useState } from "react";
import { useI18n } from "../../lib/i18n/provider";
import { PARTNER_API_SCOPES, type PartnerApiScope } from "./origins";
import type { PartnerApiClientSummary } from "./repository";

export function PartnerApiAdmin() {
	const { t } = useI18n();
	const [clients, setClients] = useState<PartnerApiClientSummary[]>([]);
	const [unauth, setUnauth] = useState(false);
	const [statusMsg, setStatusMsg] = useState("");
	const [issuedSecret, setIssuedSecret] = useState<{
		apiKey: string | null;
		embedToken: string | null;
		clientName: string;
	} | null>(null);

	const [name, setName] = useState("");
	const [originsText, setOriginsText] = useState("https://");
	const [rateLimit, setRateLimit] = useState("120");
	const [scopes, setScopes] = useState<PartnerApiScope[]>([
		"map:read",
		"geographies:read",
		"widget:embed",
	]);

	const load = useCallback(async () => {
		const res = await fetch("/api/internal/partner-clients");
		if (res.status === 401 || res.status === 403) {
			setUnauth(true);
			return;
		}
		const body = await res.json().catch(() => null);
		if (res.ok && Array.isArray(body?.data)) {
			setClients(body.data);
		}
	}, []);

	useEffect(() => {
		void load();
	}, [load]);

	function toggleScope(scope: PartnerApiScope) {
		setScopes((current) =>
			current.includes(scope)
				? current.filter((item) => item !== scope)
				: [...current, scope],
		);
	}

	async function handleCreate(event: FormEvent) {
		event.preventDefault();
		setStatusMsg("");
		setIssuedSecret(null);
		const allowedOrigins = originsText
			.split(/[\n,\s]+/)
			.map((item) => item.trim())
			.filter((item) => item && item !== "https://");
		const res = await fetch("/api/internal/partner-clients", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				name: name.trim(),
				scopes,
				allowedOrigins,
				rateLimitPerMin: Number(rateLimit) || 120,
			}),
		});
		const body = await res.json().catch(() => null);
		if (!res.ok) {
			setStatusMsg(body?.error ?? t("partnerApi.error"));
			return;
		}
		setName("");
		setIssuedSecret({
			apiKey: body?.apiKey ?? null,
			embedToken: body?.embedToken ?? null,
			clientName: body?.data?.name ?? "",
		});
		setStatusMsg(t("partnerApi.created"));
		await load();
	}

	async function handleRevoke(clientId: string) {
		setStatusMsg("");
		const res = await fetch(
			`/api/internal/partner-clients/${encodeURIComponent(clientId)}`,
			{ method: "DELETE" },
		);
		const body = await res.json().catch(() => null);
		if (!res.ok) {
			setStatusMsg(body?.error ?? t("partnerApi.error"));
			return;
		}
		setStatusMsg(t("partnerApi.revokedSuccess"));
		await load();
	}

	async function handleRotateKey(clientId: string) {
		setStatusMsg("");
		setIssuedSecret(null);
		const res = await fetch(
			`/api/internal/partner-clients/${encodeURIComponent(clientId)}`,
			{
				method: "PATCH",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ rotateKey: true }),
			},
		);
		const body = await res.json().catch(() => null);
		if (!res.ok) {
			setStatusMsg(body?.error ?? t("partnerApi.error"));
			return;
		}
		setIssuedSecret({
			apiKey: body?.apiKey ?? null,
			embedToken: body?.embedToken ?? null,
			clientName: body?.data?.name ?? "",
		});
		setStatusMsg(t("partnerApi.rotatedSuccess"));
		await load();
	}

	if (unauth) {
		return <p className="muted">{t("partnerApi.stewardRequired")}</p>;
	}

	return (
		<section className="panel" aria-labelledby="partner-api-admin-title">
			<h2 id="partner-api-admin-title">{t("partnerApi.title")}</h2>
			<p className="muted">{t("partnerApi.lede")}</p>

			<form
				onSubmit={handleCreate}
				style={{ display: "grid", gap: "0.65rem", marginBottom: "1rem" }}
			>
				<label>
					{t("partnerApi.clientName")}
					<input
						className="control-input"
						required
						minLength={2}
						maxLength={160}
						value={name}
						onChange={(e) => setName(e.target.value)}
					/>
				</label>

				<fieldset
					style={{ border: "1px solid var(--border)", padding: "0.5rem" }}
				>
					<legend>{t("partnerApi.scopes")}</legend>
					<div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem" }}>
						{PARTNER_API_SCOPES.map((scope) => (
							<label
								key={scope}
								style={{
									display: "flex",
									gap: "0.35rem",
									alignItems: "center",
								}}
							>
								<input
									type="checkbox"
									checked={scopes.includes(scope)}
									onChange={() => toggleScope(scope)}
								/>
								<code>{scope}</code>
							</label>
						))}
					</div>
				</fieldset>

				<label>
					{t("partnerApi.allowedOrigins")}
					<textarea
						className="control-input"
						rows={2}
						value={originsText}
						onChange={(e) => setOriginsText(e.target.value)}
						placeholder="https://ipa.danang.gov.vn"
					/>
				</label>

				<label>
					{t("partnerApi.rateLimit")}
					<input
						className="control-input"
						type="number"
						min={10}
						max={2000}
						value={rateLimit}
						onChange={(e) => setRateLimit(e.target.value)}
					/>
				</label>

				<button type="submit" className="btn btn-primary btn-sm">
					{t("partnerApi.createAction")}
				</button>
			</form>

			{statusMsg && <p role="status">{statusMsg}</p>}

			{issuedSecret && (
				<div
					className="panel"
					role="region"
					aria-live="polite"
					style={{ marginBottom: "1rem" }}
				>
					<strong>
						{t("partnerApi.oneTimeSecretNotice")} ({issuedSecret.clientName})
					</strong>
					{issuedSecret.apiKey && (
						<p>
							API key: <code>{issuedSecret.apiKey}</code>
						</p>
					)}
					{issuedSecret.embedToken && (
						<p>
							Embed iframe snippet:{" "}
							<code>
								{`<iframe src="/embed/map?embedToken=${issuedSecret.embedToken}" width="100%" height="560" loading="lazy"></iframe>`}
							</code>
						</p>
					)}
				</div>
			)}

			<div className="data-table-wrap">
				<table className="data-table">
					<caption className="sr-only">{t("partnerApi.title")}</caption>
					<thead>
						<tr>
							<th scope="col">{t("partnerApi.clientName")}</th>
							<th scope="col">Prefix</th>
							<th scope="col">{t("partnerApi.scopes")}</th>
							<th scope="col">{t("partnerApi.allowedOrigins")}</th>
							<th scope="col">{t("partnerApi.rateLimit")}</th>
							<th scope="col">{t("partnerApi.status")}</th>
							<th scope="col">{t("partnerApi.actions")}</th>
						</tr>
					</thead>
					<tbody>
						{clients.map((client) => (
							<tr key={client.clientId}>
								<th scope="row">{client.name}</th>
								<td>
									<code>{client.keyPrefix}…</code>
								</td>
								<td>{client.scopes.join(", ")}</td>
								<td>{client.allowedOrigins.join(", ") || "—"}</td>
								<td>{client.rateLimitPerMin}/min</td>
								<td>{client.status}</td>
								<td>
									{client.status === "active" ? (
										<div style={{ display: "flex", gap: "0.4rem" }}>
											<button
												type="button"
												className="btn btn-quiet btn-sm"
												onClick={() => void handleRotateKey(client.clientId)}
											>
												{t("partnerApi.rotateKey")}
											</button>
											<button
												type="button"
												className="btn btn-destructive btn-sm"
												onClick={() => void handleRevoke(client.clientId)}
											>
												{t("partnerApi.revoke")}
											</button>
										</div>
									) : (
										<span>—</span>
									)}
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
		</section>
	);
}
