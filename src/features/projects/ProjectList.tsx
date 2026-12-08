"use client";
import Link from "next/link";
import { type FormEvent, useEffect, useState } from "react";
import { useLocale } from "../../lib/i18n/provider";
import styles from "./projects.module.css";
import type { Project, ProjectSector } from "./types";
import { type CriteriaFormValues, criteriaFromForm } from "./ui-helpers";

const copy = {
	vi: {
		title: "Dự án chọn địa điểm",
		lede: "Tạo và chia sẻ workspace với nhóm của bạn.",
		create: "Tạo dự án",
		listHeading: "Dự án của bạn",
		name: "Tên dự án",
		sector: "Ngành",
		minArea: "Diện tích tối thiểu (m²)",
		budget: "Ngân sách tối đa",
		provinces: "Tỉnh mục tiêu (ngăn cách bằng dấu phẩy)",
		submit: "Tạo dự án",
		loading: "Đang tải…",
		empty: "Chưa có dự án nào.",
		updated: "Cập nhật",
		role: "Vai trò",
		error: "Không thể tải dữ liệu.",
		signIn: "Đăng nhập để xem dự án",
		portalLink:
			"Nhà đầu tư, đơn vị tư vấn hoặc đối tác KCN: đăng nhập bằng email công việc",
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
		title: "Site selection projects",
		lede: "Create and share site-selection workspaces with your team.",
		create: "Create project",
		listHeading: "Your projects",
		name: "Project name",
		sector: "Sector",
		minArea: "Minimum area (m²)",
		budget: "Maximum budget",
		provinces: "Target provinces (comma separated)",
		submit: "Create project",
		loading: "Loading…",
		empty: "No projects yet.",
		updated: "Updated",
		role: "Role",
		error: "Unable to load data.",
		signIn: "Sign in to view projects",
		portalLink:
			"Investors, advisors or park partners: sign in with your work email",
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
function errorMessage(body: unknown, fallback: string) {
	return typeof body === "object" &&
		body !== null &&
		"error" in body &&
		typeof body.error === "string"
		? body.error
		: fallback;
}

function SignIn({ labels }: { labels: Labels }) {
	const [token, setToken] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setBusy(true);
		setError("");
		try {
			const response = await fetch("/api/internal/session", {
				method: "POST",
				credentials: "same-origin",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ token }),
			});
			const body = await response.json().catch(() => null);
			if (!response.ok) throw new Error(errorMessage(body, labels.service));
			window.location.reload();
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : labels.service);
		} finally {
			setBusy(false);
		}
	}
	return (
		<form className={`${styles.card} ${styles.form}`} onSubmit={submit}>
			<h2 id="project-sign-in-title">{labels.signIn}</h2>
			<label className={styles.field} htmlFor="project-operator-token">
				{labels.token}
				<input
					id="project-operator-token"
					className="control-input"
					type="password"
					value={token}
					onChange={(event) => setToken(event.target.value)}
					required
					minLength={43}
					autoComplete="off"
					disabled={busy}
				/>
			</label>
			{error && (
				<p className={styles.error} role="alert">
					{error}
				</p>
			)}
			<button className="btn btn-primary" type="submit" disabled={busy}>
				{labels.open}
			</button>
			<p>
				<a href="/portal">{labels.portalLink}</a>
			</p>
		</form>
	);
}

export function ProjectList() {
	const locale = useLocale();
	const labels = copy[locale];
	const [projects, setProjects] = useState<Project[]>([]);
	const [loading, setLoading] = useState(true);
	const [busy, setBusy] = useState(false);
	const [unauthorized, setUnauthorized] = useState(false);
	const [error, setError] = useState("");
	const [form, setForm] = useState<CriteriaFormValues>({
		minAreaM2: "",
		maxBudget: "",
		targetProvinces: "",
	});
	const [name, setName] = useState("");
	const [sector, setSector] = useState<ProjectSector>("retail");
	async function load() {
		setLoading(true);
		setError("");
		try {
			const response = await fetch("/api/projects", {
				cache: "no-store",
				credentials: "same-origin",
			});
			const body = await response.json().catch(() => null);
			if (response.status === 401) {
				setUnauthorized(true);
				return;
			}
			if (!response.ok) throw new Error(errorMessage(body, labels.error));
			setProjects(Array.isArray(body?.data) ? body.data : []);
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : labels.error);
		} finally {
			setLoading(false);
		}
	}
	// biome-ignore lint/correctness/useExhaustiveDependencies: request helpers intentionally capture current labels and project id.
	useEffect(() => {
		void load();
	}, []);
	async function create(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (busy) return;
		setBusy(true);
		setError("");
		try {
			const response = await fetch("/api/projects", {
				method: "POST",
				credentials: "same-origin",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({
					name: name.trim(),
					sector,
					criteria: criteriaFromForm(form),
				}),
			});
			const body = await response.json().catch(() => null);
			if (response.status === 401) {
				setUnauthorized(true);
				return;
			}
			if (!response.ok) throw new Error(errorMessage(body, labels.error));
			const project = body?.data as Project | undefined;
			if (project?.id)
				window.location.href = `/projects/${encodeURIComponent(project.id)}`;
			else await load();
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : labels.error);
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
	return (
		<div className={styles.shell}>
			<header className={styles.header}>
				<div>
					<h1>{labels.title}</h1>
					<p className={styles.muted}>{labels.lede}</p>
				</div>
			</header>
			{error && (
				<p className={styles.error} role="alert">
					{error}
				</p>
			)}
			<div className={styles.grid}>
				<section aria-labelledby="projects-list-title">
					<h2 id="projects-list-title">{labels.listHeading}</h2>
					{loading ? (
						<p className={styles.muted}>{labels.loading}</p>
					) : projects.length === 0 ? (
						<p className={styles.muted}>{labels.empty}</p>
					) : (
						<div className={styles.projectList}>
							{projects.map((project) => (
								<Link
									className={styles.projectLink}
									href={`/projects/${encodeURIComponent(project.id)}`}
									key={project.id}
								>
									<h2>{project.name}</h2>
									<div className={styles.meta}>
										<span>{labels.sectors[project.sector]}</span>
										<span>
											{labels.role}: {project.role}
										</span>
										<span>
											{labels.updated}:{" "}
											<time dateTime={project.updatedAt}>
												{new Date(project.updatedAt).toLocaleDateString(locale)}
											</time>
										</span>
									</div>
								</Link>
							))}
						</div>
					)}
				</section>
				<form className={`${styles.card} ${styles.form}`} onSubmit={create}>
					<h2>{labels.create}</h2>
					<label className={styles.field} htmlFor="project-name">
						{labels.name}
						<input
							id="project-name"
							className="control-input"
							value={name}
							onChange={(event) => setName(event.target.value)}
							required
							maxLength={200}
							disabled={busy}
						/>
					</label>
					<label className={styles.field} htmlFor="project-sector">
						{labels.sector}
						<select
							id="project-sector"
							className="control-input"
							value={sector}
							onChange={(event) =>
								setSector(event.target.value as ProjectSector)
							}
							disabled={busy}
						>
							{sectors.map((item) => (
								<option key={item} value={item}>
									{labels.sectors[item]}
								</option>
							))}
						</select>
					</label>
					<label className={styles.field} htmlFor="project-min-area">
						{labels.minArea}
						<input
							id="project-min-area"
							className="control-input"
							type="number"
							min="0"
							step="any"
							value={form.minAreaM2}
							onChange={(event) =>
								setForm({ ...form, minAreaM2: event.target.value })
							}
							disabled={busy}
						/>
					</label>
					<label className={styles.field} htmlFor="project-budget">
						{labels.budget}
						<input
							id="project-budget"
							className="control-input"
							type="number"
							min="0"
							step="any"
							value={form.maxBudget}
							onChange={(event) =>
								setForm({ ...form, maxBudget: event.target.value })
							}
							disabled={busy}
						/>
					</label>
					<label className={styles.field} htmlFor="project-provinces">
						{labels.provinces}
						<input
							id="project-provinces"
							className="control-input"
							value={form.targetProvinces}
							onChange={(event) =>
								setForm({ ...form, targetProvinces: event.target.value })
							}
							disabled={busy}
						/>
					</label>
					<button className="btn btn-primary" type="submit" disabled={busy}>
						{labels.submit}
					</button>
				</form>
			</div>
		</div>
	);
}
