"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { MessageKey } from "../../lib/i18n/index";
import { useI18n } from "../../lib/i18n/provider";
import { createWemapSearch } from "../site-visit/wemap-geocoder";
import {
	type AddressLookup,
	parseCandidateCsv,
	previewCandidateRows,
} from "./candidate-csv";
import styles from "./candidate-import.module.css";
import { CANDIDATE_CSV_BYTES, type CandidateLocation } from "./candidates";
import { patchProject, projectErrorKey } from "./client";
import type { ProjectDetails } from "./contract";
import projectStyles from "./projects.module.css";

const CandidatePreviewMap = dynamic(() => import("./CandidatePreviewMap"), {
	ssr: false,
});
const template =
	"data:text/csv;charset=utf-8,name%2Caddress%2Clatitude%2Clongitude%0D%0A";
type CsvRows = Extract<
	ReturnType<typeof parseCandidateCsv>,
	{ rows: unknown }
>["rows"];

function coordinates(point: CandidateLocation) {
	return `${point.latitude.toFixed(6)}, ${point.longitude.toFixed(6)}`;
}

export function ProjectCandidates({
	project,
	wemapToken,
	refresh,
}: {
	project: ProjectDetails;
	wemapToken?: string;
	refresh: () => Promise<void>;
}) {
	const { t } = useI18n();
	const [open, setOpen] = useState(false);
	const [rows, setRows] = useState<CsvRows>([]);
	const [lookups, setLookups] = useState(new Map<number, AddressLookup>());
	const [reading, setReading] = useState(false);
	const [looking, setLooking] = useState(false);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<MessageKey | null>(null);
	const [saved, setSaved] = useState<{ added: number; skipped: number } | null>(
		null,
	);
	const lookupRequest = useRef<AbortController | null>(null);
	const canEdit = project.role !== "viewer";
	const preview = useMemo(
		() => previewCandidateRows(rows, lookups, project.candidates),
		[rows, lookups, project.candidates],
	);
	const ready = useMemo(
		() =>
			preview.flatMap((row) =>
				row.status === "ready" && row.candidate
					? [{ ...row.candidate, line: row.line }]
					: [],
			),
		[preview],
	);
	const queue = preview.filter(
		(row) => row.status === "needsLookup" || row.status === "lookupFailed",
	);
	const busy = reading || looking || saving;

	useEffect(() => () => lookupRequest.current?.abort(), []);

	async function readFile(file: File) {
		setReading(true);
		setRows([]);
		setLookups(new Map());
		setError(null);
		setSaved(null);
		try {
			if (file.size > CANDIDATE_CSV_BYTES) {
				setError("candidateImport.size");
				return;
			}
			const parsed = parseCandidateCsv(
				new TextDecoder("utf-8", { fatal: true }).decode(
					await file.arrayBuffer(),
				),
			);
			if ("error" in parsed) {
				setError(
					parsed.error === "empty"
						? "candidateImport.emptyFile"
						: `candidateImport.${parsed.error}`,
				);
			} else {
				setRows(parsed.rows);
			}
		} catch {
			setError("candidateImport.encoding");
		} finally {
			setReading(false);
		}
	}

	async function locateAddresses() {
		if (!wemapToken || busy) return;
		const request = new AbortController();
		lookupRequest.current = request;
		setLooking(true);
		setError(null);
		const cache = new Map<string, AddressLookup>();
		try {
			const search = await createWemapSearch(wemapToken);
			for (const row of queue) {
				if (request.signal.aborted) break;
				let result = cache.get(row.address);
				if (!result) {
					try {
						const found = await search(
							row.address,
							AbortSignal.any([request.signal, AbortSignal.timeout(8_000)]),
						);
						const options = [
							...new Map(
								found.map((option) => [coordinates(option), option]),
							).values(),
						];
						result = { options, selected: options.length === 1 ? 0 : null };
					} catch {
						result = { failed: true };
					}
					cache.set(row.address, result);
				}
				if (request.signal.aborted) break;
				const lookup = result;
				setLookups((current) => new Map(current).set(row.line, lookup));
			}
		} catch {
			if (!request.signal.aborted) setError("candidateImport.lookupFailed");
		} finally {
			if (lookupRequest.current === request) {
				lookupRequest.current = null;
				setLooking(false);
			}
		}
	}

	function choose(line: number, value: string) {
		setLookups((current) => {
			const entry = current.get(line);
			return entry && "options" in entry
				? new Map(current).set(line, {
						...entry,
						selected: value ? Number(value) : null,
					})
				: current;
		});
	}

	async function save() {
		if (busy || !ready.length) return;
		setSaving(true);
		setError(null);
		try {
			const { importResult } = await patchProject(
				project.id,
				project.revision,
				{
					kind: "candidates",
					sites: ready.map(({ name, address, longitude, latitude }) => ({
						name,
						address,
						longitude,
						latitude,
					})),
				},
			);
			setSaved({
				added: importResult?.added ?? 0,
				skipped: preview.length - ready.length + (importResult?.skipped ?? 0),
			});
			setRows([]);
			setLookups(new Map());
			await refresh();
		} catch (cause) {
			setError(projectErrorKey(cause));
		} finally {
			setSaving(false);
		}
	}

	return (
		<section
			className={projectStyles.section}
			aria-labelledby="project-candidates-heading"
		>
			<h2 id="project-candidates-heading">{t("candidateImport.title")}</h2>
			{project.candidates.length > 0 ? (
				<details>
					<summary>
						{t("candidateImport.stored", { count: project.candidates.length })}
					</summary>
					<ul className={styles.savedList}>
						{project.candidates.map((site) => (
							<li key={site.id}>
								<strong>{site.name}</strong>
								{site.address && <span>{site.address}</span>}
								<span>{coordinates(site)}</span>
								<Link
									href={`/site-visit?projectId=${project.id}&candidateId=${site.id}#drive-time-heading`}
									prefetch={false}
									className="btn btn-secondary btn-sm"
								>
									{t("driveTime.open")}
								</Link>
							</li>
						))}
					</ul>
				</details>
			) : (
				<p>{t("candidateImport.empty")}</p>
			)}
			{canEdit && (
				<>
					<button
						type="button"
						className="btn btn-secondary"
						onClick={() => setOpen(!open)}
						aria-expanded={open}
						aria-controls="candidate-csv-panel"
						disabled={busy}
					>
						{t("candidateImport.start")}
					</button>
					{open && (
						<div id="candidate-csv-panel" className={styles.panel}>
							<p className="muted">{t("candidateImport.help")}</p>
							<a href={template} download="project-candidates.csv">
								{t("candidateImport.template")}
							</a>
							<label className={styles.file}>
								{t("candidateImport.file")}
								<input
									type="file"
									accept=".csv,text/csv"
									disabled={busy}
									onChange={(event) => {
										const file = event.currentTarget.files?.[0];
										event.currentTarget.value = "";
										if (file) void readFile(file);
									}}
								/>
							</label>
							{error && (
								<p role="alert" className="field-error">
									{t(error)}
								</p>
							)}
							{saved && (
								<p role="status">{t("candidateImport.saved", saved)}</p>
							)}
							{rows.length > 0 && (
								<>
									<h3>{t("candidateImport.preview")}</h3>
									<p role="status">
										{t("candidateImport.counts", {
											valid: ready.length,
											other: preview.length - ready.length,
										})}
									</p>
									{queue.length > 0 && (
										<div className={styles.panel}>
											<p className="muted">
												{t(
													wemapToken
														? "candidateImport.lookupHint"
														: "candidateImport.noProvider",
												)}
											</p>
											{wemapToken && (
												<button
													type="button"
													className="btn btn-secondary"
													disabled={busy}
													onClick={locateAddresses}
												>
													{t("candidateImport.lookup")}
												</button>
											)}
										</div>
									)}
									{looking && (
										<div className={styles.panel}>
											<p role="status">{t("candidateImport.pending")}</p>
											<button
												type="button"
												className="btn btn-quiet"
												onClick={() => lookupRequest.current?.abort()}
											>
												{t("candidateImport.cancelLookup")}
											</button>
										</div>
									)}
									{ready.length > 0 && <CandidatePreviewMap points={ready} />}
									<div
										className={styles.tableScroll}
										// biome-ignore lint/a11y/noNoninteractiveTabindex: The preview table must be keyboard-scrollable.
										tabIndex={0}
										role="region"
										aria-label={t("candidateImport.preview")}
									>
										<table className={styles.table}>
											<thead>
												<tr>
													{(
														[
															"line",
															"name",
															"address",
															"coordinates",
															"status",
														] as const
													).map((column) => (
														<th scope="col" key={column}>
															{t(`candidateImport.${column}`)}
														</th>
													))}
												</tr>
											</thead>
											<tbody>
												{preview.map((row) => {
													const entry = lookups.get(row.line);
													return (
														<tr key={row.line}>
															<th scope="row">{row.line}</th>
															<td>{row.name || "—"}</td>
															<td>{row.address || "—"}</td>
															<td>
																{row.candidate
																	? coordinates(row.candidate)
																	: "—"}
															</td>
															<td>
																{t(`candidateImport.${row.status}`)}
																{entry &&
																	"options" in entry &&
																	entry.options.length > 1 && (
																		<label className={styles.match}>
																			{t("candidateImport.choose")}
																			<select
																				value={entry.selected ?? ""}
																				disabled={saving}
																				onChange={(event) =>
																					choose(row.line, event.target.value)
																				}
																			>
																				<option value="">—</option>
																				{entry.options.map((option, index) => (
																					<option
																						key={coordinates(option)}
																						value={index}
																					>
																						{option.label} ·{" "}
																						{coordinates(option)}
																					</option>
																				))}
																			</select>
																		</label>
																	)}
															</td>
														</tr>
													);
												})}
											</tbody>
										</table>
									</div>
									{error === "projects.stale" ? (
										<button
											type="button"
											className="btn btn-secondary"
											onClick={async () => {
												await refresh();
												setError(null);
											}}
										>
											{t("projects.retry")}
										</button>
									) : (
										<button
											type="button"
											className="btn btn-primary"
											disabled={busy || !ready.length}
											onClick={save}
										>
											{t(saving ? "projects.busy" : "candidateImport.save")}
										</button>
									)}
								</>
							)}
						</div>
					)}
				</>
			)}
		</section>
	);
}
