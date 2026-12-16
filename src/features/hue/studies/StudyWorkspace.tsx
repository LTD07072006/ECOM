"use client";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useState, useCallback, useEffect } from "react";
import { useLocale } from "@/lib/i18n/provider";
import { datasetPaths, datasetUrl, subscribeDataset } from "../dataset-loading";
import type { Data, Dataset } from "../model";
import { studyKey, studyMapHref, studyScope, type StudyScope } from "./study";
import { StudyAI } from "./StudyAI";
import "./study.css";
const screens = {
	atlas: dynamic(() => import("./Atlas").then((m) => m.Atlas)),
	customers: dynamic(() => import("./Customers").then((m) => m.Customers)),
	compare: dynamic(() => import("./Compare").then((m) => m.Compare)),
	fieldwork: dynamic(() => import("./Fieldwork").then((m) => m.Fieldwork)),
	heritage: dynamic(() => import("./Heritage").then((m) => m.Heritage)),
};
const titles = {
	atlas: ["Chọn địa bàn", "Choose an area"],
	customers: ["Khách hàng và cạnh tranh", "Customers and competition"],
	compare: ["So sánh mặt bằng", "Compare sites"],
	fieldwork: ["Đường tiếp cận và thực địa", "Access and fieldwork"],
	heritage: [
		"Bản sắc Huế, mùa vụ và thủ tục",
		"Huế heritage, seasons and permits",
	],
};
const stages = [
	"atlas",
	"customers",
	"compare",
	"fieldwork",
	"heritage",
] as const;
type Page = (typeof stages)[number];
export function Study({
	page,
	version,
	onlineBasemap,
}: {
	page: Page;
	version: string;
	onlineBasemap: boolean;
}) {
	const locale = useLocale(),
		vi = locale === "vi";
	const [data, setData] = useState<Data>({ version });
	const [errors, setErrors] = useState<Dataset[]>([]);
	const [scope, setScope] = useState<StudyScope>();
	const [roads, setRoads] = useState(false);
	const [attempt, retry] = useState(0);
	const [include, includeCenters] = useState(false);
	const loadRoads = useCallback(() => setRoads(true), []);
	const update = useCallback((patch: Partial<StudyScope>) => {
		if (patch.centers) includeCenters(false);
		setScope((prev) => (prev ? { ...prev, ...patch } : prev));
	}, []);
	useEffect(() => {
		let active = true;
		const keys: Dataset[] = ["city", "wards", "pois", "companies"];
		const files = keys.map((key) =>
			subscribeDataset(key, datasetUrl(datasetPaths[key], version, attempt)),
		);
		void Promise.allSettled(files.map((f) => f.result)).then((results) => {
			if (!active) return;
			const loaded: Data = { version };
			const missing: Dataset[] = [];
			results.forEach((r, i) => {
				if (r.status === "fulfilled") loaded[keys[i]] = r.value;
				else missing.push(keys[i]);
			});
			setData((prev) => ({ ...prev, ...loaded }));
			setErrors((prev) => [...prev.filter((k) => k === "roads"), ...missing]);
			let stored: unknown;
			try {
				stored = JSON.parse(sessionStorage.getItem(studyKey) ?? "null");
			} catch {
				/* Storage may be disabled. */
			}
			setScope((prev) => prev ?? studyScope(location.search, stored, loaded));
		});
		return () => {
			active = false;
			for (const file of files) file.release();
		};
	}, [version, attempt]);
	useEffect(() => {
		if (!roads) return;
		let active = true;
		const file = subscribeDataset(
			"roads",
			datasetUrl(datasetPaths.roads, version, attempt),
		);
		void file.result.then(
			(collection) => {
				if (active) {
					setData((prev) => ({ ...prev, roads: collection }));
					setErrors((prev) => prev.filter((k) => k !== "roads"));
				}
			},
			() => {
				if (active)
					setErrors((prev) => [...prev.filter((k) => k !== "roads"), "roads"]);
			},
		);
		return () => {
			active = false;
			file.release();
		};
	}, [roads, version, attempt]);
	useEffect(() => {
		if (scope)
			try {
				sessionStorage.setItem(
					studyKey,
					JSON.stringify({ ...scope, finance: undefined }),
				);
			} catch {
				/* Optional per-tab handoff. */
			}
	}, [scope]);
	const Screen = screens[page],
		next = stages[(stages.indexOf(page) + 1) % stages.length];
	const props = scope
		? { scope, data, locale, loadRoads, onlineBasemap, update }
		: null;
	return (
		<main className="hue-page hue-study" id="main-content">
			<header className="study-heading">
				<h1>{titles[page][vi ? 0 : 1]}</h1>
				<div className="study-actions">
					<a href="#study-ai">{vi ? "Hỏi AI" : "Ask AI"}</a>
					<a href="#study-sources">{vi ? "Nguồn" : "Sources"}</a>
					<Link prefetch={false} href={`/hue/${next}`}>
						{titles[next][vi ? 0 : 1]} →
					</Link>
				</div>
			</header>
			{errors.length > 0 && (
				<p role="alert">
					{vi
						? "Thiếu lớp dữ liệu, không đọc số thiếu là 0"
						: "Missing layers; missing counts are not zeros"}
					: {errors.join(", ")}{" "}
					<button type="button" onClick={() => retry((n) => n + 1)}>
						{vi ? "Thử lại" : "Retry"}
					</button>
				</p>
			)}
			{props && scope ? (
				<>
					<Screen {...props} />
					<section className="study-section" id="study-ai">
						<StudyAI
							key={JSON.stringify([locale, scope])}
							page={page}
							{...props}
						/>
					</section>
					<div className="study-section study-actions">
						{scope.centers.length > 0 && (
							<label>
								<input
									type="checkbox"
									checked={include}
									onChange={(e) => includeCenters(e.target.checked)}
								/>
								{vi
									? "Đưa tối đa hai tâm vào URL bản đồ"
									: "Include up to two centers in the map URL"}
							</label>
						)}
						<a href={studyMapHref(scope, include)}>
							{vi ? "Mở trong Bản đồ Huế" : "Open in Huế map"}
						</a>
						<button
							type="button"
							onClick={() => update({ ...studyScope(""), finance: undefined })}
						>
							{vi ? "Đặt lại phạm vi trong thẻ này" : "Reset scope in this tab"}
						</button>
					</div>
				</>
			) : (
				<p role="status">
					{vi ? "Đang tải dữ liệu Huế…" : "Loading Huế layers…"}
				</p>
			)}
			<footer className="study-section" id="study-sources">
				<h2>{vi ? "Nguồn và giới hạn" : "Sources and limitations"}</h2>
				<p>
					<a href="https://data.humdata.org/dataset/cod-ab-vnm">
						OCHA/HDX · CC BY 3.0 IGO
					</a>{" "}
					· {vi ? "Hồ sơ dân số 2025" : "2025 population profiles"} ·{" "}
					<a href="https://www.openstreetmap.org/copyright">
						© OpenStreetMap · ODbL (2026-12-03)
					</a>{" "}
					·{" "}
					<a href="/hue/CDLA-Permissive-2.0.txt">
						Overture Places · CDLA-Permissive 2.0 (2026-11-18)
					</a>{" "}
					· {version}
				</p>
				<p>
					{vi
						? "2.935 POI dùng để phân tích, 1.750 có tên. Mẫu gồm 968 điểm kinh doanh, 2 bản ghi khác chỉ để rà soát. Không cộng hai nguồn. Chưa có dữ liệu xác nhận ngập, giao thông trực tiếp, đỗ xe, chỗ trống cho thuê, vùng thời gian đi lại hay ranh pháp lý. Không sử dụng lớp GIS 191."
						: "2,935 POIs for analysis, 1,750 named. 968 sample business sites, 2 further records for review only. Do not add the two sources. Flood, live traffic, parking, vacancies, travel-time areas and legal boundaries are unverified. GIS layer 191 is excluded."}
				</p>
				<Link href="/inquiries/status" prefetch={false}>
					{vi ? "Tra cứu yêu cầu hỗ trợ" : "Track a support request"}
				</Link>
			</footer>
		</main>
	);
}
