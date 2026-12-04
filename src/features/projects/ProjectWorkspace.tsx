"use client";
import dynamic from "next/dynamic";
import { type FormEvent, useEffect, useState } from "react";
import { useLocale } from "../../lib/i18n/provider";
import styles from "./projects.module.css";

const CandidateImport = dynamic(() =>
	import("../candidate-import/CandidateImport").then(
		(mod) => mod.CandidateImport,
	),
);
const FloodScreeningPanel = dynamic(() =>
	import("../flood/FloodScreeningPanel").then((mod) => mod.FloodScreeningPanel),
);
const FreightTimesPanel = dynamic(() =>
	import("../isochrone/FreightTimesPanel").then((mod) => mod.FreightTimesPanel),
);
const IsochronePanel = dynamic(() =>
	import("../isochrone/IsochronePanel").then((mod) => mod.IsochronePanel),
);
const MemoSharesPanel = dynamic(() =>
	import("../memo/MemoSharesPanel").then((mod) => mod.MemoSharesPanel),
);
const NotificationsPanel = dynamic(() =>
	import("../monitoring/NotificationsPanel").then(
		(mod) => mod.NotificationsPanel,
	),
);
const OverlapPanel = dynamic(() =>
	import("../overlap/OverlapPanel").then((mod) => mod.OverlapPanel),
);
const TcoModelPanel = dynamic(() =>
	import("../decision/TcoModelPanel").then((mod) => mod.TcoModelPanel),
);
const ParcelCatalog = dynamic(() =>
	import("../parcels/ParcelCatalog").then((mod) => mod.ParcelCatalog),
);
const RfiPanel = dynamic(() =>
	import("../rfi/RfiPanel").then((mod) => mod.RfiPanel),
);
const RfiSummaryPanel = dynamic(() =>
	import("../ai/RfiSummaryPanel").then((mod) => mod.RfiSummaryPanel),
);
const FieldEvidencePanel = dynamic(() =>
	import("../field/FieldEvidencePanel").then((mod) => mod.FieldEvidencePanel),
);
const ProjectInquiryPanel = dynamic(() =>
	import("./ProjectInquiryPanel").then((mod) => mod.ProjectInquiryPanel),
);
const ProjectMembers = dynamic(() =>
	import("./ProjectMembers").then((mod) => mod.ProjectMembers),
);
const ReferencePoints = dynamic(() =>
	import("./ReferencePoints").then((mod) => mod.ReferencePoints),
);
const ProjectSnapshots = dynamic(() =>
	import("./ProjectSnapshots").then((mod) => mod.ProjectSnapshots),
);
const ProjectSurveys = dynamic(() =>
	import("./ProjectSurveys").then((mod) => mod.ProjectSurveys),
);
import type { Project, ProjectCandidate, ProjectSector } from "./types";
import {
	type CriteriaFormValues,
	canEdit,
	canManageMembers,
	canSendRfi,
	criteriaFormValues,
	criteriaFromForm,
} from "./ui-helpers";

const copy = {
	vi: {
		overview: "Tổng quan",
		candidates: "Ứng viên",
		candidatesRegion: "Ứng viên dự án",
		members: "Thành viên",
		snapshot: "Snapshot",
		surveys: "Lịch khảo sát",
		analysis: "Phân tích",
		rfi: "RFI",
		notifications: "Thông báo",
		name: "Tên dự án",
		sector: "Ngành",
		minArea: "Diện tích tối thiểu (m²)",
		budget: "Ngân sách tối đa",
		provinces: "Tỉnh mục tiêu",
		save: "Lưu thay đổi",
		add: "Thêm ứng viên",
		candidate: "Tên ứng viên",
		address: "Địa chỉ",
		lat: "Vĩ độ",
		lng: "Kinh độ",
		note: "Ghi chú",
		remove: "Xóa",
		empty: "Chưa có ứng viên.",
		analysisCandidate: "Ứng viên phân tích",
		error: "Không thể tải dự án.",
		loading: "Đang tải…",
		viewer: "Xem",
		editor: "Chỉnh sửa",
		owner: "Chủ dự án",
		signIn: "Đăng nhập để xem dự án",
		token: "Mã operator",
		open: "Đăng nhập",
		service: "Dịch vụ tạm thời không khả dụng.",
		sectors: {
			retail: "Bán lẻ",
			manufacturing: "Sản xuất",
			logistics: "Logistics",
			enterprise: "Doanh nghiệp",
			data_center: "Trung tâm dữ liệu & AI",
			semiconductor: "Bán dẫn & CNC",
			agritech_coldchain: "Nông nghiệp CNC & Chuỗi lạnh",
		},
	},
	en: {
		overview: "Overview",
		candidates: "Candidates",
		candidatesRegion: "Project candidates",
		members: "Members",
		snapshot: "Snapshot",
		surveys: "Survey schedule",
		analysis: "Analysis",
		rfi: "RFI",
		notifications: "Notifications",
		name: "Project name",
		sector: "Sector",
		minArea: "Minimum area (m²)",
		budget: "Maximum budget",
		provinces: "Target provinces",
		save: "Save changes",
		add: "Add candidate",
		candidate: "Candidate name",
		address: "Address",
		lat: "Latitude",
		lng: "Longitude",
		note: "Note",
		remove: "Remove",
		empty: "No candidates yet.",
		analysisCandidate: "Candidate to analyse",
		error: "Unable to load project.",
		loading: "Loading…",
		viewer: "Viewer",
		editor: "Editor",
		owner: "Owner",
		signIn: "Sign in to view this project",
		token: "Operator token",
		open: "Sign in",
		service: "The service is temporarily unavailable.",
		sectors: {
			retail: "Retail",
			manufacturing: "Manufacturing",
			logistics: "Logistics",
			enterprise: "Enterprise",
			data_center: "Data Center & AI",
			semiconductor: "Semiconductor & High-Tech",
			agritech_coldchain: "Agritech & Cold Chain",
		},
	},
} as const;
const sectors: ProjectSector[] = [
	"retail",
	"manufacturing",
	"logistics",
	"enterprise",
	"data_center",
	"semiconductor",
	"agritech_coldchain",
];
type Labels = {
	[K in keyof (typeof copy)["vi"]]:
		| (typeof copy)["vi"][K]
		| (typeof copy)["en"][K];
};
function message(body: unknown, fallback: string) {
	return typeof body === "object" &&
		body !== null &&
		"error" in body &&
		typeof body.error === "string"
		? body.error
		: fallback;
}
type Tab =
	| "overview"
	| "candidates"
	| "members"
	| "snapshot"
	| "surveys"
	| "analysis"
	| "rfi"
	| "notifications";
function SignIn({ labels }: { labels: Labels }) {
	const [token, setToken] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	async function submit(e: FormEvent) {
		e.preventDefault();
		setBusy(true);
		try {
			const r = await fetch("/api/internal/session", {
				method: "POST",
				credentials: "same-origin",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ token }),
			});
			const b = await r.json().catch(() => null);
			if (!r.ok) throw new Error(message(b, labels.service));
			window.location.reload();
		} catch (x) {
			setError(x instanceof Error ? x.message : labels.service);
		} finally {
			setBusy(false);
		}
	}
	return (
		<form className={`${styles.card} ${styles.form}`} onSubmit={submit}>
			<h2>{labels.signIn}</h2>
			<label className={styles.field} htmlFor="workspace-token">
				{labels.token}
				<input
					id="workspace-token"
					className="control-input"
					type="password"
					value={token}
					onChange={(e) => setToken(e.target.value)}
					required
					minLength={43}
					disabled={busy}
				/>
			</label>
			{error && (
				<p className={styles.error} role="alert">
					{error}
				</p>
			)}
			<button type="submit" className="btn btn-primary" disabled={busy}>
				{labels.open}
			</button>
		</form>
	);
}

export function ProjectWorkspace({ projectId }: { projectId: string }) {
	const labels = copy[useLocale()];
	type LoadedProject = Project & {
		operatorRole?: "reviewer" | "steward" | "investor" | "partner";
	};
	const [project, setProject] = useState<LoadedProject | null>(null);
	const [candidates, setCandidates] = useState<ProjectCandidate[]>([]);
	const [tab, setTab] = useState<Tab>("overview");
	const [analysisId, setAnalysisId] = useState("");
	const [busy, setBusy] = useState(false);
	const [unauthorized, setUnauthorized] = useState(false);
	const [error, setError] = useState("");
	const [name, setName] = useState("");
	const [sector, setSector] = useState<ProjectSector>("retail");
	const [criteria, setCriteria] = useState<CriteriaFormValues>({
		minAreaM2: "",
		maxBudget: "",
		targetProvinces: "",
	});
	const [candidate, setCandidate] = useState({
		name: "",
		address: "",
		lat: "",
		lng: "",
		note: "",
	});
	async function request(path: string, init?: RequestInit) {
		const r = await fetch(path, {
			credentials: "same-origin",
			cache: "no-store",
			...init,
		});
		const b = await r.json().catch(() => null);
		if (r.status === 401) {
			setUnauthorized(true);
			throw new Error("unauthorized");
		}
		if (!r.ok) throw new Error(message(b, labels.error));
		return b;
	}
	async function load(signal?: AbortSignal) {
		setError("");
		try {
			const [p, c] = await Promise.all([
				request(`/api/projects/${encodeURIComponent(projectId)}`, { signal }),
				request(`/api/projects/${encodeURIComponent(projectId)}/candidates`, {
					signal,
				}),
			]);
			const next = p?.data as LoadedProject;
			if (signal?.aborted) return;
			setProject(next);
			setName(next.name);
			setSector(next.sector);
			setCriteria(criteriaFormValues(next.criteria ?? {}));
			setCandidates(Array.isArray(c?.data) ? c.data : []);
		} catch (x) {
			if (
				x instanceof Error &&
				(x.message === "unauthorized" || x.name === "AbortError")
			)
				return;
			if (!signal?.aborted) {
				setError(x instanceof Error ? x.message : labels.error);
			}
		}
	}
	// biome-ignore lint/correctness/useExhaustiveDependencies: request helpers intentionally capture current labels and project id.
	useEffect(() => {
		const controller = new AbortController();
		setProject(null);
		setCandidates([]);
		setError("");
		setUnauthorized(false);
		void load(controller.signal);
		return () => controller.abort();
	}, [projectId]);
	async function save(e: FormEvent) {
		e.preventDefault();
		setBusy(true);
		setError("");
		try {
			const b = await request(
				`/api/projects/${encodeURIComponent(projectId)}`,
				{
					method: "PATCH",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({
						name: name.trim(),
						sector,
						criteria: criteriaFromForm(criteria),
					}),
				},
			);
			setProject(b?.data ?? project);
		} catch (x) {
			if (!(x instanceof Error && x.message === "unauthorized"))
				setError(x instanceof Error ? x.message : labels.error);
		} finally {
			setBusy(false);
		}
	}
	async function add(e: FormEvent) {
		e.preventDefault();
		setBusy(true);
		setError("");
		try {
			await request(
				`/api/projects/${encodeURIComponent(projectId)}/candidates`,
				{
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({
						name: candidate.name.trim(),
						address: candidate.address.trim() || null,
						lat: Number(candidate.lat),
						lng: Number(candidate.lng),
						note: candidate.note.trim() || null,
					}),
				},
			);
			setCandidate({ name: "", address: "", lat: "", lng: "", note: "" });
			await load();
		} catch (x) {
			if (!(x instanceof Error && x.message === "unauthorized"))
				setError(x instanceof Error ? x.message : labels.error);
		} finally {
			setBusy(false);
		}
	}
	async function remove(id: string) {
		setBusy(true);
		setError("");
		try {
			await request(
				`/api/projects/${encodeURIComponent(projectId)}/candidates?candidateId=${encodeURIComponent(id)}`,
				{ method: "DELETE" },
			);
			setCandidates((current) => current.filter((c) => c.id !== id));
		} catch (x) {
			setError(x instanceof Error ? x.message : labels.error);
		} finally {
			setBusy(false);
		}
	}
	if (unauthorized)
		return (
			<div className={styles.shell}>
				<SignIn labels={labels} />
			</div>
		);
	if (!project)
		return (
			<div className={styles.shell}>
				{error ? (
					<p className={styles.error} role="alert">
						{error}
					</p>
				) : (
					<p className={styles.muted}>{labels.loading}</p>
				)}
			</div>
		);
	const editable = canEdit(project.role);
	const analysisCandidate =
		candidates.find((c) => c.id === analysisId) ?? candidates[0];
	const roleLabel =
		project.role === "owner"
			? labels.owner
			: project.role === "editor"
				? labels.editor
				: labels.viewer;
	return (
		<div className={styles.shell}>
			<header className={styles.header}>
				<div>
					<h1>{project.name}</h1>
					<p className={styles.meta}>
						{labels.sectors[project.sector]} ·{" "}
						<span className={styles.badge}>{roleLabel}</span>
					</p>
				</div>
			</header>
			{error && (
				<p className={styles.error} role="alert">
					{error}
				</p>
			)}
			<nav className={styles.tabs} aria-label="Project sections">
				{(
					[
						["overview", labels.overview],
						["candidates", labels.candidates],
						["members", labels.members],
						["snapshot", labels.snapshot],
						["surveys", labels.surveys],
						["analysis", labels.analysis],
						["rfi", labels.rfi],
						["notifications", labels.notifications],
					] as [Tab, string][]
				).map(([id, text]) => (
					<button
						key={id}
						className={`${styles.tab} ${tab === id ? styles.tabActive : ""}`}
						type="button"
						aria-current={tab === id ? "page" : undefined}
						onClick={() => setTab(id)}
					>
						{text}
					</button>
				))}
			</nav>
			{tab === "overview" && (
				<section className={styles.card}>
					<h2>{labels.overview}</h2>
					{editable ? (
						<form className={styles.form} onSubmit={save}>
							<label className={styles.field} htmlFor="workspace-name">
								{labels.name}
								<input
									id="workspace-name"
									className="control-input"
									value={name}
									onChange={(e) => setName(e.target.value)}
									disabled={busy}
								/>
							</label>
							<label className={styles.field} htmlFor="workspace-sector">
								{labels.sector}
								<select
									id="workspace-sector"
									className="control-input"
									value={sector}
									onChange={(e) => setSector(e.target.value as ProjectSector)}
									disabled={busy}
								>
									{sectors.map((s) => (
										<option key={s} value={s}>
											{labels.sectors[s]}
										</option>
									))}
								</select>
							</label>
							<label className={styles.field} htmlFor="workspace-min-area">
								{labels.minArea}
								<input
									id="workspace-min-area"
									className="control-input"
									type="number"
									min="0"
									value={criteria.minAreaM2}
									onChange={(e) =>
										setCriteria({ ...criteria, minAreaM2: e.target.value })
									}
									disabled={busy}
								/>
							</label>
							<label className={styles.field} htmlFor="workspace-budget">
								{labels.budget}
								<input
									id="workspace-budget"
									className="control-input"
									type="number"
									min="0"
									value={criteria.maxBudget}
									onChange={(e) =>
										setCriteria({ ...criteria, maxBudget: e.target.value })
									}
									disabled={busy}
								/>
							</label>
							<label className={styles.field} htmlFor="workspace-provinces">
								{labels.provinces}
								<input
									id="workspace-provinces"
									className="control-input"
									value={criteria.targetProvinces}
									onChange={(e) =>
										setCriteria({
											...criteria,
											targetProvinces: e.target.value,
										})
									}
									disabled={busy}
								/>
							</label>
							<button className="btn btn-primary" type="submit" disabled={busy}>
								{labels.save}
							</button>
						</form>
					) : (
						<p className={styles.muted}>{JSON.stringify(project.criteria)}</p>
					)}
				</section>
			)}
			{tab === "candidates" && (
				<section className={styles.card} aria-label={labels.candidatesRegion}>
					<h2>{labels.candidates}</h2>
					{editable && (
						<form className={styles.form} onSubmit={add}>
							<label className={styles.field} htmlFor="candidate-name">
								{labels.candidate}
								<input
									id="candidate-name"
									className="control-input"
									value={candidate.name}
									onChange={(e) =>
										setCandidate({ ...candidate, name: e.target.value })
									}
									required
									disabled={busy}
								/>
							</label>
							<label className={styles.field} htmlFor="candidate-address">
								{labels.address}
								<input
									id="candidate-address"
									className="control-input"
									value={candidate.address}
									onChange={(e) =>
										setCandidate({ ...candidate, address: e.target.value })
									}
									disabled={busy}
								/>
							</label>
							<div className={styles.actions}>
								<label className={styles.field} htmlFor="candidate-lat">
									{labels.lat}
									<input
										id="candidate-lat"
										className="control-input"
										type="number"
										step="any"
										value={candidate.lat}
										onChange={(e) =>
											setCandidate({ ...candidate, lat: e.target.value })
										}
										required
										disabled={busy}
									/>
								</label>
								<label className={styles.field} htmlFor="candidate-lng">
									{labels.lng}
									<input
										id="candidate-lng"
										className="control-input"
										type="number"
										step="any"
										value={candidate.lng}
										onChange={(e) =>
											setCandidate({ ...candidate, lng: e.target.value })
										}
										required
										disabled={busy}
									/>
								</label>
							</div>
							<label className={styles.field} htmlFor="candidate-note">
								{labels.note}
								<textarea
									id="candidate-note"
									className="control-textarea"
									value={candidate.note}
									onChange={(e) =>
										setCandidate({ ...candidate, note: e.target.value })
									}
									disabled={busy}
								/>
							</label>
							<button className="btn btn-primary" type="submit" disabled={busy}>
								{labels.add}
							</button>
						</form>
					)}
					{candidates.length ? (
						<div className={styles.tableWrap}>
							<table className={styles.table}>
								<thead>
									<tr>
										<th>{labels.candidate}</th>
										<th>{labels.address}</th>
										<th>WGS84</th>
										<th>{labels.note}</th>
										{editable && <th />}
									</tr>
								</thead>
								<tbody>
									{candidates.map((c) => (
										<tr key={c.id}>
											<td>{c.name}</td>
											<td>{c.address ?? "—"}</td>
											<td>
												{c.lat}, {c.lng}
											</td>
											<td>{c.note ?? "—"}</td>
											{editable && (
												<td>
													<button
														className="btn btn-quiet btn-sm"
														type="button"
														disabled={busy}
														onClick={() => void remove(c.id)}
													>
														{labels.remove}
													</button>
												</td>
											)}
										</tr>
									))}
								</tbody>
							</table>
						</div>
					) : (
						<p className={styles.muted}>{labels.empty}</p>
					)}
					{editable && (
						<CandidateImport
							projectId={projectId}
							onImported={() => void load()}
						/>
					)}
					{editable && <ParcelCatalog projectId={projectId} />}
				</section>
			)}
			{tab === "members" && (
				<ProjectMembers
					projectId={projectId}
					canManage={canManageMembers(project.role)}
				/>
			)}
			{tab === "snapshot" && (
				<>
					<ProjectSnapshots projectId={projectId} canEdit={editable} />
					<MemoSharesPanel projectId={projectId} canEdit={editable} />
					<ProjectInquiryPanel
						projectId={projectId}
						canEdit={editable}
						needsEmail={project.operatorRole !== "investor"}
					/>
				</>
			)}
			{tab === "surveys" && (
				<>
					<ProjectSurveys
						projectId={projectId}
						candidates={candidates}
						canEdit={editable}
					/>
					<FieldEvidencePanel projectId={projectId} />
				</>
			)}
			{tab === "analysis" && (
				<section>
					<label>
						{labels.analysisCandidate}{" "}
						<select
							value={analysisCandidate?.id ?? ""}
							onChange={(e) => setAnalysisId(e.target.value)}
						>
							{candidates.map((c) => (
								<option key={c.id} value={c.id}>
									{c.name}
								</option>
							))}
						</select>
					</label>
					{analysisCandidate && (
						<>
							<IsochronePanel
								key={analysisCandidate.id}
								origin={{
									lat: analysisCandidate.lat,
									lng: analysisCandidate.lng,
								}}
								projectId={projectId}
								label={analysisCandidate.name}
							/>
							<FreightTimesPanel
								origin={{
									lat: analysisCandidate.lat,
									lng: analysisCandidate.lng,
								}}
							/>
							<TcoModelPanel
								key={`tco-${analysisCandidate.id}`}
								origin={{
									lat: analysisCandidate.lat,
									lng: analysisCandidate.lng,
								}}
							/>
							<FloodScreeningPanel
								key={`flood-${analysisCandidate.id}`}
								parcelId={analysisCandidate.parcelId ?? undefined}
								point={
									analysisCandidate.parcelId
										? undefined
										: { lat: analysisCandidate.lat, lng: analysisCandidate.lng }
								}
							/>
						</>
					)}
					<ReferencePoints projectId={projectId} canEdit={editable} />
					<OverlapPanel projectId={projectId} candidates={candidates} />
				</section>
			)}
			{tab === "rfi" && (
				<>
					<RfiPanel
						projectId={projectId}
						candidates={candidates}
						canEdit={editable}
						isSteward={canSendRfi(project.role, project.operatorRole)}
					/>
					<RfiSummaryPanel projectId={projectId} canEdit={editable} />
				</>
			)}
			{tab === "notifications" && (
				<section>
					<NotificationsPanel projectId={projectId} canEdit={editable} />
				</section>
			)}
		</div>
	);
}
