"use client";

import { useEffect, useState } from "react";
import { useLocale } from "../../lib/i18n/provider";
import type { FloodScreening } from "./repository";
import type { FloodVerdict } from "./summary";
import { depthBars } from "./ui-helpers";

export type FloodScreeningPanelProps = {
	parcelId?: string;
	point?: { lat: number; lng: number };
	accessRoute?: [number, number][];
};

type ScreeningResult = { screening: FloodScreening; verdict: FloodVerdict };
type ResultMap = { site?: ScreeningResult; access?: ScreeningResult };

type Copy = Record<string, string>;
const copy: Record<"vi" | "en", Copy> = {
	vi: {
		title: "Sàng lọc rủi ro ngập",
		site: "Địa điểm",
		access: "Đường tiếp cận",
		loading: "Đang tải dữ liệu ngập…",
		error: "Không thể tải sàng lọc rủi ro ngập.",
		retry: "Thử lại",
		verdict: "Đánh giá",
		coverage: "Độ phủ dữ liệu",
		source: "Nguồn",
		cycle: "Chu kỳ lặp",
		period: "Kỳ dữ liệu",
		resolution: "Độ phân giải",
		demo: "Dữ liệu thí điểm / mô phỏng",
		noDataNotice:
			"Vùng thiếu dữ liệu — chưa thể đánh giá, không có nghĩa là không ngập",
		noSource: "Chưa có nguồn dữ liệu",
		footer: "Sàng lọc sơ bộ, thí điểm; chưa đưa vào chấm điểm.",
		noTarget: "Chọn một địa điểm hoặc thửa đất để sàng lọc.",
	},
	en: {
		title: "Flood-risk screening",
		site: "Site",
		access: "Access road",
		loading: "Loading flood data…",
		error: "Unable to load flood-risk screening.",
		retry: "Try again",
		verdict: "Assessment",
		coverage: "Data coverage",
		source: "Source",
		cycle: "Return period",
		period: "Data period",
		resolution: "Resolution",
		demo: "Pilot / simulated data",
		noDataNotice:
			"Data gap — assessment is not possible; this does not mean there is no flooding",
		noSource: "No data source available",
		footer: "Preliminary pilot screening; not included in scoring.",
		noTarget: "Select a site or parcel to screen.",
	},
};

const verdictLabels = {
	no_data: { vi: "Không có dữ liệu", en: "No data" },
	demo: { vi: "Mô phỏng", en: "Simulation" },
	partial_data: { vi: "Thiếu dữ liệu một phần", en: "Partially missing data" },
	no_hazard_found: {
		vi: "Chưa ghi nhận vùng ngập",
		en: "No flood zone recorded",
	},
	low: { vi: "Thấp", en: "Low" },
	medium: { vi: "Trung bình", en: "Medium" },
	high: { vi: "Cao", en: "High" },
} as const;

function queryForSite(props: FloodScreeningPanelProps): string | null {
	if (props.parcelId) return `?parcelId=${encodeURIComponent(props.parcelId)}`;
	if (!props.point) return null;
	return `?${new URLSearchParams({ lat: String(props.point.lat), lng: String(props.point.lng) })}`;
}

async function readResult(response: Response): Promise<ScreeningResult> {
	if (!response.ok) throw new Error("flood_request_failed");
	const payload = (await response.json()) as { data?: ScreeningResult };
	if (!payload.data?.screening || !payload.data.verdict)
		throw new Error("flood_response_invalid");
	return payload.data;
}

function ScreeningCard({
	result,
	label,
	text,
	locale,
}: {
	result: ScreeningResult;
	label: string;
	text: Copy;
	locale: "vi" | "en";
}) {
	const { screening } = result;
	const bars = depthBars(screening);
	const coveragePercent = Math.round(
		Math.max(0, Math.min(1, screening.coveredShare)) * 100,
	);
	const verdict = verdictLabels[result.verdict.level][locale];
	return (
		<section
			className="flood-screening-card"
			aria-labelledby={`flood-${screening.target}-title`}
		>
			<h3 id={`flood-${screening.target}-title`}>{label}</h3>
			<div className={`flood-verdict flood-verdict--${result.verdict.level}`}>
				<span>{text.verdict}</span> <strong>{verdict}</strong>
			</div>
			<div
				className="flood-coverage"
				role="group"
				aria-label={`${text.coverage}: ${coveragePercent}%`}
			>
				<div className="flood-coverage-heading">
					<span>{text.coverage}:</span>
					<strong>{coveragePercent}%</strong>
				</div>
				<div className="flood-coverage-track" aria-hidden="true">
					<div
						className="flood-coverage-fill"
						style={{ width: `${coveragePercent}%` }}
					/>
				</div>
			</div>
			<div
				className="flood-depth-bars"
				role="group"
				aria-label={locale === "vi" ? "Tỷ lệ theo độ sâu" : "Share by depth"}
			>
				{bars.map((bar) => (
					<div className="flood-depth-row" key={bar.cls}>
						<span className="flood-depth-label">
							{locale === "vi" ? bar.labelVi : bar.labelEn}
						</span>
						<div
							className={`flood-depth-track flood-depth-track--${bar.cls}`}
							role="progressbar"
							aria-label={locale === "vi" ? bar.labelVi : bar.labelEn}
							aria-valuemin={0}
							aria-valuemax={100}
							aria-valuenow={Math.round(bar.share * 100)}
						>
							<div
								className="flood-depth-fill"
								style={{ width: `${bar.share * 100}%` }}
							/>
						</div>
						<span className="flood-depth-percent">{bar.percentText}</span>
					</div>
				))}
			</div>
			{!screening.covered && (
				<p className="flood-no-data" role="note">
					{text.noDataNotice}
				</p>
			)}
			<div className="flood-metadata">
				<strong>{text.source}</strong>
				{screening.source ? (
					<a href={screening.source.url} target="_blank" rel="noreferrer">
						{screening.source.name} ({screening.source.provider})
					</a>
				) : (
					<span>{text.noSource}</span>
				)}
				<dl>
					<dt>{text.cycle}</dt>
					<dd>{screening.source?.returnPeriod ?? "—"}</dd>
					<dt>{text.period}</dt>
					<dd>{screening.source?.periodLabel ?? "—"}</dd>
					<dt>{text.resolution}</dt>
					<dd>
						{screening.source ? `${screening.source.resolutionM} m` : "—"}
					</dd>
				</dl>
				{screening.source?.isDemo && (
					<span className="badge badge--warning">{text.demo}</span>
				)}
				{screening.source?.provenance && (
					<p className="muted">
						{screening.source.provenance.license} ·{" "}
						{screening.source.provenance.reviewedOn}
					</p>
				)}
			</div>
		</section>
	);
}

export function FloodScreeningPanel(props: FloodScreeningPanelProps) {
	const locale = useLocale();
	const text = copy[locale];
	const [results, setResults] = useState<ResultMap>({});
	const [loading, setLoading] = useState(false);
	const [failed, setFailed] = useState(false);
	const [retry, setRetry] = useState(0);
	const siteQuery = queryForSite(props);
	useEffect(() => {
		const controller = new AbortController();
		const requests: Promise<["site" | "access", ScreeningResult]>[] = [];
		if (siteQuery)
			requests.push(
				fetch(`/api/flood/screen${siteQuery}`, {
					headers: { "X-Flood-Retry": String(retry) },
					signal: controller.signal,
				})
					.then(readResult)
					.then((result) => ["site", result]),
			);
		if (props.accessRoute)
			requests.push(
				fetch("/api/flood/screen", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ line: props.accessRoute }),
					signal: controller.signal,
				})
					.then(readResult)
					.then((result) => ["access", result]),
			);
		setResults({});
		setFailed(false);
		if (!requests.length) {
			setLoading(false);
			return () => controller.abort();
		}
		setLoading(true);
		void Promise.all(requests)
			.then((entries) => {
				if (!controller.signal.aborted)
					setResults(Object.fromEntries(entries) as ResultMap);
			})
			.catch(() => {
				if (!controller.signal.aborted) setFailed(true);
			})
			.finally(() => {
				if (!controller.signal.aborted) setLoading(false);
			});
		return () => controller.abort();
	}, [props.accessRoute, siteQuery, retry]);
	return (
		<section
			className="panel flood-screening-panel"
			aria-labelledby="flood-screening-title"
		>
			<h2 id="flood-screening-title">{text.title}</h2>
			{loading && <p role="status">{text.loading}</p>}
			{failed && (
				<div role="alert">
					<span>{text.error}</span>{" "}
					<button
						type="button"
						className="btn btn-secondary btn-sm"
						onClick={() => setRetry((value) => value + 1)}
					>
						{text.retry}
					</button>
				</div>
			)}
			{!loading && !failed && !siteQuery && !props.accessRoute && (
				<p>{text.noTarget}</p>
			)}
			{results.site && (
				<ScreeningCard
					result={results.site}
					label={text.site}
					text={text}
					locale={locale}
				/>
			)}
			{results.access && (
				<ScreeningCard
					result={results.access}
					label={text.access}
					text={text}
					locale={locale}
				/>
			)}
			<p className="flood-screening-footer">{text.footer}</p>
		</section>
	);
}
