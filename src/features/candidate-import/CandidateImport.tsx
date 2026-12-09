"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale } from "../../lib/i18n/provider";
import {
	loadBasemap,
	osmAttribution,
	recoverWemapBasemap,
} from "../map/wemap-basemap";
import type { ImportRowResult } from "./parse";
import { previewBounds } from "./preview";

function rasterStyle() {
	return {
		version: 8 as const,
		sources: {
			osm: {
				type: "raster" as const,
				tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
				tileSize: 256,
				attribution: osmAttribution,
			},
		},
		layers: [
			{
				id: "background",
				type: "background" as const,
				paint: { "background-color": "#e8eee9" },
			},
			{
				id: "osm",
				type: "raster" as const,
				source: "osm",
				paint: { "raster-opacity": 0.9 },
			},
		],
	};
}

const copy = {
	vi: {
		title: "Nhập ứng viên từ CSV",
		choose: "Chọn tệp CSV",
		preview: "Xem trước",
		template: "Tải mẫu CSV",
		noFile: "Chưa chọn tệp.",
		tooLarge: "Tệp CSV phải nhỏ hơn hoặc bằng 1 MB.",
		readError: "Không thể đọc tệp CSV.",
		previewError: "Không thể xem trước tệp CSV.",
		importError: "Không thể nhập tệp CSV.",
		valid: "Hợp lệ",
		invalid: "Lỗi",
		duplicates: "Trùng",
		line: "Dòng",
		name: "Tên",
		coordinates: "Tọa độ",
		status: "Trạng thái",
		validStatus: "Hợp lệ",
		fileDuplicate: (line: number) => `Trùng trong tệp dòng ${line}`,
		projectDuplicate: "Trùng với dự án",
		errorPrefix: "Lỗi: ",
		importRows: (count: number) => `Nhập ${count} dòng hợp lệ`,
		importing: "Đang nhập…",
		noPreview: "Chọn tệp rồi bấm Xem trước để kiểm tra.",
		mapLabel: "Bản đồ xem trước các ứng viên hợp lệ",
		templateFile:
			"ten,dia_chi,vi_do,kinh_do\nCửa hàng mẫu,12 Nguyễn Huệ,10.7769,106.7009\n",
	},
	en: {
		title: "Import candidates from CSV",
		choose: "Choose CSV file",
		preview: "Preview",
		template: "Download CSV template",
		noFile: "No file selected.",
		tooLarge: "The CSV file must be no larger than 1 MB.",
		readError: "Could not read the CSV file.",
		previewError: "Could not preview the CSV file.",
		importError: "Could not import the CSV file.",
		valid: "Valid",
		invalid: "Errors",
		duplicates: "Duplicates",
		line: "Line",
		name: "Name",
		coordinates: "Coordinates",
		status: "Status",
		validStatus: "Valid",
		fileDuplicate: (line: number) => `Duplicate in file, line ${line}`,
		projectDuplicate: "Duplicate in project",
		errorPrefix: "Error: ",
		importRows: (count: number) => `Import ${count} valid rows`,
		importing: "Importing…",
		noPreview: "Choose a file and select Preview to check it.",
		mapLabel: "Preview map of valid candidates",
		templateFile:
			"ten,dia_chi,vi_do,kinh_do\nSample store,12 Nguyen Hue,10.7769,106.7009\n",
	},
} as const;

type Copy = (typeof copy)[keyof typeof copy];
type PreviewResponse = {
	rows: ImportRowResult[];
	summary: { valid: number; invalid: number; duplicates: number };
};

function formatCoordinates(row: Extract<ImportRowResult, { ok: true }>) {
	return `${row.lat.toFixed(5)}, ${row.lng.toFixed(5)}`;
}
function statusText(row: ImportRowResult, text: Copy) {
	if (!row.ok) return `${text.errorPrefix}${row.errors.join("; ")}`;
	if (row.duplicateOf === "file")
		return text.fileDuplicate(row.duplicateLine ?? 0);
	if (row.duplicateOf === "project") return text.projectDuplicate;
	return text.validStatus;
}
function downloadTemplate(csv: string) {
	const url = URL.createObjectURL(
		new Blob(["﻿", csv], { type: "text/csv;charset=utf-8" }),
	);
	const link = document.createElement("a");
	link.href = url;
	link.download = "mau-ung-vien.csv";
	link.click();
	URL.revokeObjectURL(url);
}

export function CandidateImport({
	projectId,
	onImported,
}: {
	projectId: string;
	onImported?: () => void;
}) {
	const locale = useLocale();
	const text = copy[locale];
	const inputRef = useRef<HTMLInputElement>(null);
	const mapContainer = useRef<HTMLDivElement>(null);
	const [file, setFile] = useState<File | null>(null);
	const [csv, setCsv] = useState("");
	const [result, setResult] = useState<PreviewResponse | null>(null);
	const [message, setMessage] = useState("");
	const [loading, setLoading] = useState(false);
	const validRows = useMemo(
		() =>
			result?.rows.filter(
				(row): row is Extract<ImportRowResult, { ok: true }> =>
					row.ok && row.duplicateOf === null,
			) ?? [],
		[result],
	);
	const validCount = result?.summary.valid ?? 0;

	useEffect(() => {
		if (!mapContainer.current || validRows.length === 0) return;
		let disposed = false;
		let map: import("maplibre-gl").Map | null = null;
		const request = new AbortController();
		const bounds = previewBounds(validRows);
		async function mount() {
			const maplibre = await import("maplibre-gl");
			const basemap = await loadBasemap(request.signal, rasterStyle, 5_000);
			if (disposed || !mapContainer.current || !bounds) return;
			maplibre.setWorkerUrl(
				new URL(
					"maplibre-gl/dist/maplibre-gl-worker.mjs",
					import.meta.url,
				).toString(),
			);
			map = new maplibre.Map({
				container: mapContainer.current,
				// SAFETY: the loader returns a spec-valid style; the fallback above is the same spec with narrower literals.
				style: basemap.style as never,
				bounds,
				fitBoundsOptions: { padding: 32, duration: 0, maxZoom: 14 },
				maxZoom: 18,
				dragRotate: false,
				renderWorldCopies: false,
				attributionControl: { compact: true },
			});
			recoverWemapBasemap(map, basemap, rasterStyle);
			map.on("load", () => {
				if (!map || disposed) return;
				map.addSource("import-candidates", {
					type: "geojson",
					data: {
						type: "FeatureCollection",
						features: validRows.map((row) => ({
							type: "Feature" as const,
							geometry: {
								type: "Point" as const,
								coordinates: [row.lng, row.lat],
							},
							properties: { name: row.name },
						})),
					},
				});
				map.addLayer({
					id: "import-candidate-points",
					type: "circle",
					source: "import-candidates",
					paint: {
						"circle-radius": 6,
						"circle-color": "#b45309",
						"circle-stroke-color": "#fffaf0",
						"circle-stroke-width": 2,
					},
				});
			});
		}
		void mount();
		return () => {
			disposed = true;
			request.abort();
			map?.remove();
			map = null;
		};
	}, [validRows]);

	async function preview(commit: boolean) {
		if (!csv) {
			setMessage(text.noFile);
			return;
		}
		setLoading(true);
		setMessage("");
		try {
			const response = await fetch(
				`/api/projects/${encodeURIComponent(projectId)}/candidates/import`,
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ csv, commit }),
				},
			);
			const payload = (await response.json()) as {
				data?: PreviewResponse & { inserted?: number };
				error?: string;
			};
			if (!response.ok || !payload.data) throw new Error(payload.error);
			setResult(payload.data);
			if (commit) onImported?.();
		} catch (error) {
			setMessage(
				error instanceof Error && error.message
					? error.message
					: commit
						? text.importError
						: text.previewError,
			);
		} finally {
			setLoading(false);
		}
	}

	async function chooseFile(selected: File | undefined) {
		setResult(null);
		setMessage("");
		if (!selected) {
			setFile(null);
			setCsv("");
			return;
		}
		if (selected.size > 1_000_000) {
			setFile(null);
			setCsv("");
			setMessage(text.tooLarge);
			return;
		}
		try {
			const content = await selected.text();
			if (content.length > 1_000_000) throw new Error(text.tooLarge);
			setFile(selected);
			setCsv(content);
		} catch (error) {
			setFile(null);
			setCsv("");
			setMessage(error instanceof Error ? error.message : text.readError);
		}
	}

	return (
		<section
			className="panel candidate-import"
			aria-labelledby="candidate-import-title"
		>
			<h2 id="candidate-import-title">{text.title}</h2>
			<div className="candidate-import-actions">
				<label htmlFor="candidate-csv-file">{text.choose}</label>
				<input
					ref={inputRef}
					id="candidate-csv-file"
					type="file"
					accept=".csv,text/csv"
					onChange={(event) => void chooseFile(event.target.files?.[0])}
				/>
				<span aria-live="polite">{file?.name ?? text.noFile}</span>
				<button
					type="button"
					onClick={() => void preview(false)}
					disabled={loading || !csv}
				>
					{loading ? text.importing : text.preview}
				</button>
				<button
					type="button"
					onClick={() => downloadTemplate(text.templateFile)}
				>
					{text.template}
				</button>
			</div>
			{message && <p role="alert">{message}</p>}
			{result ? (
				<>
					<div
						className="candidate-import-summary"
						role="group"
						aria-label={text.status}
					>
						<span>
							{text.valid}: {result.summary.valid}
						</span>
						<span>
							{text.invalid}: {result.summary.invalid}
						</span>
						<span>
							{text.duplicates}: {result.summary.duplicates}
						</span>
					</div>
					<div
						ref={mapContainer}
						className="candidate-import-map"
						role="img"
						aria-label={text.mapLabel}
						style={{ minHeight: 220 }}
					/>
					<div className="table-scroll">
						<table>
							<thead>
								<tr>
									<th scope="col">{text.line}</th>
									<th scope="col">{text.name}</th>
									<th scope="col">{text.coordinates}</th>
									<th scope="col">{text.status}</th>
								</tr>
							</thead>
							<tbody>
								{result.rows.map((row) => (
									<tr key={row.line}>
										<td>{row.line}</td>
										<td>{row.ok ? row.name : "—"}</td>
										<td>{row.ok ? formatCoordinates(row) : "—"}</td>
										<td>{statusText(row, text)}</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
					<button
						type="button"
						onClick={() => void preview(true)}
						disabled={loading || validCount === 0}
					>
						{loading ? text.importing : text.importRows(validCount)}
					</button>
				</>
			) : (
				<p>{text.noPreview}</p>
			)}
		</section>
	);
}
