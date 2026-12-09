"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { FeatureCollection, MultiPolygon } from "geojson";
import type { Map as MapLibreMap, StyleSpecification } from "maplibre-gl";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocale } from "../../lib/i18n/provider";
import {
	loadBasemap,
	osmAttribution,
	recoverWemapBasemap,
} from "../map/wemap-basemap";
import type { LeaseStatus, Parcel, ParcelKind } from "./types";
import { buildParcelQuery, formatArea, leaseStatusLabel } from "./ui-helpers";

type Properties = Omit<Parcel, "boundary">;
type Collection = FeatureCollection<MultiPolygon, Properties>;
type Filters = {
	province: string;
	kind: "" | ParcelKind;
	minArea: string;
	maxArea: string;
	status: "" | LeaseStatus;
	handoverBefore: string;
};
type Copy = Record<string, string>;

function rasterStyle(): StyleSpecification {
	return {
		version: 8,
		sources: {
			base: {
				type: "raster",
				tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
				tileSize: 256,
				attribution: osmAttribution,
			},
		},
		layers: [{ id: "base", type: "raster", source: "base" }],
	};
}

const copy: Record<"vi" | "en", Copy> = {
	vi: {
		all: "Tất cả",
		land: "Đất",
		factory: "Nhà xưởng",
		warehouse: "Kho",
		available: "Còn trống",
		reserved: "Đã giữ chỗ",
		leased: "Đã cho thuê",
		unknown: "Chưa rõ",
		province: "Tỉnh",
		kind: "Loại",
		minArea: "Diện tích từ (m²)",
		maxArea: "Diện tích đến (m²)",
		status: "Tình trạng",
		handover: "Bàn giao trước ngày",
		apply: "Lọc dữ liệu",
		reset: "Xóa bộ lọc",
		map: "Bản đồ lô đất và cơ sở",
		legend: "Tình trạng cho thuê",
		loading: "Đang tải dữ liệu…",
		error: "Không thể tải dữ liệu lô đất. Vui lòng thử lại.",
		empty: "Không có lô nào phù hợp với bộ lọc.",
		pilot: "Dữ liệu thí điểm",
		park: "KCN",
		code: "Mã lô",
		area: "Diện tích",
		lease: "Tình trạng cho thuê",
		expected: "Ngày bàn giao dự kiến",
		confirmed: "Xác nhận",
		action: "Thao tác",
		save: "Lưu vào shortlist",
		saved: "Đã lưu vào shortlist",
		duplicate: "Lô đã có trong shortlist",
		login: "Đăng nhập vận hành để lưu",
		chooseProject: "Chọn dự án để lưu",
		choose: "Chọn dự án",
		cancel: "Hủy",
		noHandover: "Chưa cập nhật",
	},
	en: {
		all: "All",
		land: "Land",
		factory: "Factory",
		warehouse: "Warehouse",
		available: "Available",
		reserved: "Reserved",
		leased: "Leased",
		unknown: "Unknown",
		province: "Province",
		kind: "Type",
		minArea: "Minimum area (m²)",
		maxArea: "Maximum area (m²)",
		status: "Lease status",
		handover: "Handover before",
		apply: "Apply filters",
		reset: "Clear filters",
		map: "Parcel and facility map",
		legend: "Lease status",
		loading: "Loading data…",
		error: "Could not load parcel data. Please try again.",
		empty: "No parcels match these filters.",
		pilot: "Pilot data",
		park: "Industrial park",
		code: "Parcel code",
		area: "Area",
		lease: "Lease status",
		expected: "Expected handover",
		confirmed: "Confirmed",
		action: "Action",
		save: "Save to shortlist",
		saved: "Saved to shortlist",
		duplicate: "Parcel is already in the shortlist",
		login: "Log in as an operator to save",
		chooseProject: "Choose a project to save",
		choose: "Choose project",
		cancel: "Cancel",
		noHandover: "Not updated",
	},
};
const emptyFilters: Filters = {
	province: "",
	kind: "",
	minArea: "",
	maxArea: "",
	status: "",
	handoverBefore: "",
};
function dateText(value: string | null, locale: "vi" | "en") {
	if (!value) return null;
	const [year, month, day] = value.slice(0, 10).split("-");
	return locale === "vi"
		? `${day}/${month}/${year}`
		: `${month}/${day}/${year}`;
}
function toParcel(feature: {
	properties: Properties;
	geometry: MultiPolygon;
}): Parcel {
	return { ...feature.properties, boundary: feature.geometry };
}

export function ParcelCatalog({ projectId }: { projectId?: string }) {
	const locale = useLocale();
	const t = copy[locale];
	const [filters, setFilters] = useState(emptyFilters);
	const [parcels, setParcels] = useState<Parcel[]>([]);
	const [selected, setSelected] = useState<string | null>(null);
	const [isDemo, setIsDemo] = useState(false);
	const [loading, setLoading] = useState(true);
	const [failed, setFailed] = useState(false);
	const [notice, setNotice] = useState<{ kind: string; value: string } | null>(
		null,
	);
	const [pending, setPending] = useState<string | null>(null);
	const [projects, setProjects] = useState<{ id: string; name: string }[]>([]);
	const [chooseParcel, setChooseParcel] = useState<string | null>(null);
	const [chooseProject, setChooseProject] = useState("");
	const mapNode = useRef<HTMLDivElement>(null);
	const map = useRef<MapLibreMap | null>(null);
	const data = useRef<Collection>({ type: "FeatureCollection", features: [] });
	const dialogRef = useRef<HTMLDivElement>(null);
	const lastTriggerRef = useRef<HTMLButtonElement | null>(null);
	const query = useMemo(
		() =>
			buildParcelQuery({
				province: filters.province,
				kind: filters.kind,
				minArea: filters.minArea,
				maxArea: filters.maxArea,
				status: filters.status,
				handoverBefore: filters.handoverBefore,
			}),
		[filters],
	);
	const load = useCallback(async (queryString: string) => {
		setLoading(true);
		setFailed(false);
		try {
			const response = await fetch(
				`/api/parcels${queryString ? `?${queryString}` : ""}`,
			);
			if (!response.ok) throw new Error("request failed");
			const result: { data: Collection; meta?: { isDemo?: boolean } } =
				await response.json();
			data.current = result.data;
			setParcels(result.data.features.map(toParcel));
			setIsDemo(result.meta?.isDemo === true);
			setSelected(null);
			const source = map.current?.getSource("parcels");
			if (source && "setData" in source && typeof source.setData === "function")
				source.setData(result.data);
		} catch {
			setFailed(true);
			setParcels([]);
		} finally {
			setLoading(false);
		}
	}, []);
	useEffect(() => {
		void load(query);
	}, [load, query]);
	useEffect(() => {
		let disposed = false;
		let instance: MapLibreMap | null = null;
		const request = new AbortController();
		void Promise.all([
			import("maplibre-gl"),
			loadBasemap(request.signal, rasterStyle, 5_000),
		]).then(([{ Map: MapView, NavigationControl, setWorkerUrl }, basemap]) => {
			if (disposed || !mapNode.current) return;
			setWorkerUrl(
				new URL(
					"maplibre-gl/dist/maplibre-gl-worker.mjs",
					import.meta.url,
				).toString(),
			);
			instance = new MapView({
				container: mapNode.current,
				style: basemap.style,
				center: [106.3, 11.1],
				zoom: 7,
				attributionControl: { compact: true },
				dragRotate: false,
			});
			recoverWemapBasemap(instance, basemap, rasterStyle);
			map.current = instance;
			instance.addControl(
				new NavigationControl({ showCompass: false }),
				"top-right",
			);
			const layers = () => {
				if (!instance || instance.getSource("parcels")) return;
				instance.addSource("parcels", {
					type: "geojson",
					data: data.current,
					promoteId: "id",
				});
				instance.addLayer({
					id: "parcel-fill",
					type: "fill",
					source: "parcels",
					paint: {
						"fill-color": [
							"match",
							["get", "leaseStatus"],
							"available",
							"#3e7c67",
							"reserved",
							"#d6a629",
							"leased",
							"#b5432f",
							"#76766f",
						],
						"fill-opacity": 0.55,
					},
				});
				instance.addLayer({
					id: "parcel-line",
					type: "line",
					source: "parcels",
					paint: { "line-color": "#26406b", "line-width": 1.5 },
				});
				instance.on("click", "parcel-fill", (event) => {
					const id = event.features?.[0]?.properties?.id;
					if (typeof id === "string") setSelected(id);
				});
				instance.on("mouseenter", "parcel-fill", () =>
					instance?.getCanvas().style.setProperty("cursor", "pointer"),
				);
				instance.on("mouseleave", "parcel-fill", () =>
					instance?.getCanvas().style.removeProperty("cursor"),
				);
			};
			instance.on("load", layers);
			if (instance.isStyleLoaded()) layers();
		});
		return () => {
			disposed = true;
			request.abort();
			instance?.remove();
			map.current = null;
		};
	}, []);
	const save = useCallback(
		async (parcelId: string, destination: string) => {
			setPending(parcelId);
			setNotice(null);
			try {
				const response = await fetch(
					`/api/projects/${encodeURIComponent(destination)}/parcels`,
					{
						method: "POST",
						headers: { "content-type": "application/json" },
						body: JSON.stringify({ parcelId }),
					},
				);
				if (response.status === 201)
					setNotice({ kind: "success", value: t.saved });
				else if (response.status === 409)
					setNotice({ kind: "info", value: t.duplicate });
				else if (response.status === 401)
					setNotice({ kind: "error", value: t.login });
				else setNotice({ kind: "error", value: t.error });
			} catch {
				setNotice({ kind: "error", value: t.error });
			} finally {
				setPending(null);
				setChooseParcel(null);
				setChooseProject("");
			}
		},
		[t],
	);
	const beginSave = useCallback(
		async (parcelId: string) => {
			if (projectId) {
				await save(parcelId, projectId);
				return;
			}
			setPending(parcelId);
			setNotice(null);
			try {
				const response = await fetch("/api/projects");
				if (response.status === 401) {
					setNotice({ kind: "error", value: t.login });
					return;
				}
				if (!response.ok) throw new Error("projects request failed");
				const result: { data?: { id: string; name: string }[] } =
					await response.json();
				if (!result.data?.length) {
					setProjects([]);
					setChooseParcel(parcelId);
					return;
				}
				setProjects(result.data);
				setChooseParcel(parcelId);
			} catch {
				setNotice({ kind: "error", value: t.login });
			} finally {
				setPending(null);
			}
		},
		[projectId, save, t],
	);
	const update = <K extends keyof Filters>(key: K, value: Filters[K]) =>
		setFilters((current) => ({ ...current, [key]: value }));
	const closeDialog = useCallback(() => {
		setChooseParcel(null);
		setChooseProject("");
	}, []);
	useEffect(() => {
		if (!chooseParcel) return;
		const dialog = dialogRef.current;
		if (!dialog) return;
		const focusable = () =>
			Array.from(
				dialog.querySelectorAll<HTMLElement>(
					'button:not([disabled]), select:not([disabled]), input:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
				),
			);
		const firstFocusable = focusable()[0];
		firstFocusable?.focus();
		const previousOverflow = document.body.style.overflow;
		document.body.style.overflow = "hidden";
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				event.preventDefault();
				closeDialog();
				return;
			}
			if (event.key !== "Tab") return;
			const elements = focusable();
			if (!elements.length) return;
			const first = elements[0];
			const last = elements[elements.length - 1];
			if (event.shiftKey && document.activeElement === first) {
				event.preventDefault();
				last.focus();
			} else if (!event.shiftKey && document.activeElement === last) {
				event.preventDefault();
				first.focus();
			}
		};
		document.addEventListener("keydown", onKeyDown);
		return () => {
			document.removeEventListener("keydown", onKeyDown);
			document.body.style.overflow = previousOverflow;
			lastTriggerRef.current?.focus();
		};
	}, [chooseParcel, closeDialog]);
	return (
		<section className="panel" aria-label="Danh mục lô công nghiệp">
			<form
				className="parcel-filter-grid"
				onSubmit={(event) => {
					event.preventDefault();
					void load(query);
				}}
			>
				<label>
					{t.province}
					<select
						value={filters.province}
						onChange={(event) => update("province", event.target.value)}
					>
						<option value="">{t.all}</option>
						<option value="79">79 TP. Hồ Chí Minh (Bình Dương cũ)</option>
						<option value="24">24 Bắc Ninh</option>
					</select>
				</label>
				<label>
					{t.kind}
					<select
						value={filters.kind}
						onChange={(event) =>
							update("kind", event.target.value as Filters["kind"])
						}
					>
						<option value="">{t.all}</option>
						<option value="land">{t.land}</option>
						<option value="factory">{t.factory}</option>
						<option value="warehouse">{t.warehouse}</option>
					</select>
				</label>
				<label>
					{t.minArea}
					<input
						type="number"
						min="0"
						value={filters.minArea}
						onChange={(event) => update("minArea", event.target.value)}
					/>
				</label>
				<label>
					{t.maxArea}
					<input
						type="number"
						min="0"
						value={filters.maxArea}
						onChange={(event) => update("maxArea", event.target.value)}
					/>
				</label>
				<label>
					{t.status}
					<select
						value={filters.status}
						onChange={(event) =>
							update("status", event.target.value as Filters["status"])
						}
					>
						<option value="">{t.all}</option>
						<option value="available">{t.available}</option>
						<option value="reserved">{t.reserved}</option>
						<option value="leased">{t.leased}</option>
						<option value="unknown">{t.unknown}</option>
					</select>
				</label>
				<label>
					{t.handover}
					<input
						type="date"
						value={filters.handoverBefore}
						onChange={(event) => update("handoverBefore", event.target.value)}
					/>
				</label>
				<div>
					<button className="btn btn-primary" type="submit">
						{t.apply}
					</button>{" "}
					<button
						className="btn btn-quiet"
						type="button"
						onClick={() => setFilters(emptyFilters)}
					>
						{t.reset}
					</button>
				</div>
			</form>
			{isDemo && (
				<p className="status-badge status-badge--warning" role="status">
					{t.pilot}
				</p>
			)}
			{notice && (
				<p className={`banner banner--${notice.kind}`} role="status">
					{notice.value}
				</p>
			)}
			<div className="parcel-map-wrap">
				<h2>{t.map}</h2>
				<div
					ref={mapNode}
					className="parcel-map"
					role="img"
					aria-label={t.map}
				/>
				<div className="parcel-map-legend" role="group" aria-label={t.legend}>
					<strong>{t.legend}</strong>
					{(
						["available", "reserved", "leased", "unknown"] as LeaseStatus[]
					).map((status) => (
						<span key={status}>
							<i
								className={`parcel-legend-swatch parcel-legend-${status}`}
								aria-hidden="true"
							/>
							{leaseStatusLabel(status, locale)}
						</span>
					))}
				</div>
			</div>
			{loading && <p role="status">{t.loading}</p>}
			{failed && (
				<p className="banner banner--error" role="alert">
					{t.error}
				</p>
			)}
			{!loading && !failed && parcels.length === 0 && (
				<p className="muted">{t.empty}</p>
			)}
			{!loading && parcels.length > 0 && (
				<div className="table-scroll">
					<table>
						<caption className="sr-only">{t.map}</caption>
						<thead>
							<tr>
								<th scope="col">{t.park}</th>
								<th scope="col">{t.code}</th>
								<th scope="col">{t.kind}</th>
								<th scope="col">{t.area}</th>
								<th scope="col">{t.lease}</th>
								<th scope="col">{t.expected}</th>
								<th scope="col">{t.confirmed}</th>
								<th scope="col">{t.action}</th>
							</tr>
						</thead>
						<tbody>
							{parcels.map((parcel) => (
								<tr
									key={parcel.id}
									className={parcel.id === selected ? "is-selected" : undefined}
									onClick={(event) => {
										if (
											(event.target as HTMLElement).closest(
												"button, a, input, select",
											)
										)
											return;
										setSelected(parcel.id);
									}}
								>
									<td>
										<button
											type="button"
											aria-pressed={parcel.id === selected}
											onClick={() => setSelected(parcel.id)}
											style={{
												background: "none",
												border: 0,
												padding: 0,
												font: "inherit",
												color: "inherit",
												textAlign: "left",
												cursor: "pointer",
												fontWeight: 600,
											}}
										>
											{parcel.parkName}
										</button>
									</td>
									<td>{parcel.code}</td>
									<td>{t[parcel.kind]}</td>
									<td>{formatArea(parcel.areaM2, locale)}</td>
									<td>
										<span
											className={`status-badge status-${parcel.leaseStatus}`}
										>
											{leaseStatusLabel(parcel.leaseStatus, locale)}
										</span>
									</td>
									<td>
										{dateText(parcel.expectedHandover, locale) ?? t.noHandover}
									</td>
									<td>{dateText(parcel.confirmedAt, locale)}</td>
									<td>
										<button
											className="btn btn-secondary btn-sm"
											type="button"
											disabled={pending === parcel.id}
											onClick={(event) => {
												event.stopPropagation();
												lastTriggerRef.current = event.currentTarget;
												void beginSave(parcel.id);
											}}
										>
											{pending === parcel.id ? "…" : t.save}
										</button>
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}
			{chooseParcel && (
				// biome-ignore lint/a11y/noStaticElementInteractions: the backdrop only dismisses the dialog; Escape and the Close button provide keyboard equivalents
				<div
					className="dialog-backdrop"
					role="presentation"
					onClick={(event) => {
						if (event.target === event.currentTarget) closeDialog();
					}}
				>
					<div
						ref={dialogRef}
						className="dialog-surface"
						role="dialog"
						aria-modal="true"
						aria-labelledby="parcel-project-title"
					>
						<div className="dialog-header">
							<h2 id="parcel-project-title">{t.chooseProject}</h2>
							<button
								className="btn btn-quiet"
								type="button"
								onClick={closeDialog}
							>
								{t.cancel}
							</button>
						</div>
						{projects.length === 0 ? (
							<div>
								<p>
									{locale === "vi"
										? "Bạn chưa có dự án. Hãy tạo hoặc mở một dự án trước để lưu lô đất."
										: "You do not have any projects yet. Create or open a project first to save this parcel."}
								</p>
								<Link href="/projects" className="btn btn-primary btn-sm">
									{locale === "vi"
										? "Tạo hoặc mở dự án"
										: "Create or open a project"}
								</Link>
							</div>
						) : (
							<>
								<label>
									{t.choose}
									<select
										value={chooseProject}
										onChange={(event) => setChooseProject(event.target.value)}
									>
										<option value="">{t.choose}</option>
										{projects.map((project) => (
											<option key={project.id} value={project.id}>
												{project.name}
											</option>
										))}
									</select>
								</label>
								<div>
									<button
										className="btn btn-primary"
										type="button"
										disabled={!chooseProject}
										onClick={() => {
											if (chooseParcel && chooseProject)
												void save(chooseParcel, chooseProject);
										}}
									>
										{t.save}
									</button>
								</div>
							</>
						)}
					</div>
				</div>
			)}
		</section>
	);
}
