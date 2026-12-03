"use client";

import { type FormEvent, useState } from "react";
import { useLocale } from "../../lib/i18n/provider";
import type { ScreeningResponse } from "./screening";

const copy = {
	vi: {
		title: "Sàng lọc địa điểm bằng ngôn ngữ tự nhiên",
		lede: "Mô tả yêu cầu bằng lời. AI chỉ diễn giải yêu cầu thành tiêu chí; mọi con số trong kết quả lấy từ dữ liệu đã công bố, kèm nguồn. Tiêu chí thiếu dữ liệu được ghi rõ, không suy đoán.",
		example:
			"Cần 8 ha đất công nghiệp gần cảng Hải Phòng < 45 phút, không ngập sâu, điện ≥ 20 MVA, bàn giao trước Q4/2027",
		presetsLabel: "Mẫu yêu cầu nhanh",
		presets: [
			{
				label: "Đất KCN · Cảng Hải Phòng",
				query:
					"Cần 5 - 10 ha đất công nghiệp gần cảng Hải Phòng < 45 phút, không ngập sâu, điện ≥ 20 MVA, bàn giao trước Q4/2027",
			},
			{
				label: "Kho vận · Bình Dương / TP.HCM",
				query:
					"Kho 10.000 m² tại TP.HCM trong 60 phút tới ICD, không ngập, bàn giao trong Q4/2027",
			},
			{
				label: "Nhà xưởng / DC · Điện lớn",
				query:
					"Cần 2 - 5 ha nhà xưởng gần sân bay < 1 giờ, điện ≥ 25 MVA, không ngập",
			},
		],
		label: "Yêu cầu",
		run: "Sàng lọc",
		running: "Đang sàng lọc…",
		understood: "Hệ thống hiểu yêu cầu là",
		parser: "Bộ phân tích",
		rules: "quy tắc (không dùng AI)",
		unsupported: "Chưa đánh giá được",
		results: "Lô phù hợp",
		lotColumn: "Lô",
		pilotSuffix: " (thí điểm)",
		unknownsSuffix: "chưa đủ dữ liệu",
		copyMarkdown: "Sao chép Markdown",
		copied: "Đã sao chép",
		none: "Không có lô nào không vi phạm tiêu chí.",
		excluded: "lô bị loại vì vi phạm ít nhất một tiêu chí",
		sources: "Nguồn",
		status: { pass: "Đạt", fail: "Không đạt", unknown: "Thiếu dữ liệu" },
		fields: {
			area: "Diện tích tối thiểu",
			maxArea: "Diện tích tối đa",
			areaRange: "Diện tích",
			kinds: "Loại",
			provinces: "Tỉnh",
			gateway: "Gần",
			flood: "Ngập tối đa",
			power: "Điện tối thiểu",
			handover: "Bàn giao trước",
		},
	},
	en: {
		title: "Natural-language site screening",
		lede: "Describe what you need. AI only translates your words into criteria; every figure in the results comes from published data with its source. Criteria without data are flagged, never guessed.",
		example:
			"Need 8 ha of industrial land near Hai Phong port < 45 minutes, not deeply flooded, power ≥ 20 MVA, handover before Q4/2027",
		presetsLabel: "Quick presets",
		presets: [
			{
				label: "Industrial land · Hai Phong port",
				query:
					"Need 5 to 10 ha of industrial land near Hai Phong port < 45 minutes, low flood, power >= 20 MVA, before Q4/2027",
			},
			{
				label: "Warehouse · HCMC / ICD",
				query:
					"Warehouse 10,000 m2 in HCMC within 60 minutes of an ICD, flood free, in Q4/2027",
			},
			{
				label: "Factory / DC · High MVA",
				query: "Factory 2 - 5 ha near airport within 1 hour, 25 MVA, no flood",
			},
		],
		label: "Requirement",
		run: "Screen",
		running: "Screening…",
		understood: "Interpreted as",
		parser: "Parser",
		rules: "rules (no AI)",
		unsupported: "Not evaluated",
		results: "Matching lots",
		lotColumn: "Lot",
		pilotSuffix: " (pilot)",
		unknownsSuffix: "unknown",
		copyMarkdown: "Copy Markdown",
		copied: "Copied",
		none: "No lot passes without violating a criterion.",
		excluded: "lots excluded for failing at least one criterion",
		sources: "Sources",
		status: { pass: "Pass", fail: "Fail", unknown: "No data" },
		fields: {
			area: "Minimum area",
			maxArea: "Maximum area",
			areaRange: "Area range",
			kinds: "Type",
			provinces: "Province",
			gateway: "Near",
			flood: "Max flooding",
			power: "Minimum power",
			handover: "Handover before",
		},
	},
} as const;

const CHIP: Record<string, string> = {
	pass: "#2f6b3a",
	fail: "#8b2e16",
	unknown: "#7a6a2c",
};

export function NaturalLanguageScreening({
	initialQuery = "",
}: {
	initialQuery?: string;
}) {
	const locale = useLocale();
	const t = copy[locale];
	const numLocale = locale === "vi" ? "vi-VN" : "en-US";
	const [query, setQuery] = useState(initialQuery);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [copied, setCopied] = useState(false);
	const [data, setData] = useState<ScreeningResponse | null>(null);

	async function submit(e: FormEvent) {
		e.preventDefault();
		setBusy(true);
		setError("");
		setCopied(false);
		try {
			const r = await fetch("/api/ai/screen", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ query: query || t.example }),
			});
			const b = await r.json().catch(() => null);
			if (!r.ok) {
				setError(b?.error ?? "Error");
				return;
			}
			setData(b.data);
		} catch {
			setError(
				locale === "vi"
					? "Không kết nối được dịch vụ lọc KCN. Vui lòng thử lại."
					: "Unable to reach the screening service. Please try again.",
			);
		} finally {
			setBusy(false);
		}
	}

	const req = data?.request;
	const understood = req
		? [
				req.minAreaM2 !== null && req.maxAreaM2 !== null
					? `${t.fields.areaRange}: ${req.minAreaM2.toLocaleString(numLocale)}–${req.maxAreaM2.toLocaleString(numLocale)} m²`
					: req.minAreaM2 !== null
						? `${t.fields.area}: ${req.minAreaM2.toLocaleString(numLocale)} m²`
						: req.maxAreaM2 !== null
							? `${t.fields.maxArea}: ${req.maxAreaM2.toLocaleString(numLocale)} m²`
							: null,
				req.kinds.length && `${t.fields.kinds}: ${req.kinds.join(", ")}`,
				req.provinces.length &&
					`${t.fields.provinces}: ${req.provinces.join(", ")}`,
				req.gateway &&
					`${t.fields.gateway}: ${req.gateway.kind}${req.gateway.name ? ` ${req.gateway.name}` : ""}${req.gateway.maxMinutes ? ` ≤ ${req.gateway.maxMinutes}′` : ""}`,
				req.maxFloodClass && `${t.fields.flood}: ${req.maxFloodClass}`,
				req.minPowerMva !== null && `${t.fields.power}: ${req.minPowerMva} MVA`,
				req.handoverBefore && `${t.fields.handover}: ${req.handoverBefore}`,
			].filter((item): item is string => Boolean(item))
		: [];

	async function copyMarkdown() {
		if (!data) return;
		const lines = [
			`## ${t.title}`,
			`- **${t.label}:** ${data.query}`,
			`- **${t.understood}:** ${understood.join(" · ") || "—"} (${data.parser === "rules" ? t.rules : data.parser})`,
			`- **${t.results}:** ${data.results.length} (${data.excluded} ${t.excluded})`,
			"",
			...data.results.map(
				(r) =>
					`- **${r.parcel.parkName} · ${r.parcel.code}** (${r.parcel.areaM2.toLocaleString(numLocale)} m²): ${r.checks.map((c) => `${c.label}=${c.status} (${c.detail})`).join("; ")}`,
			),
			"",
			`**${t.sources}:**`,
			...data.sources.map((s) => `- ${s}`),
		];
		await navigator.clipboard?.writeText(lines.join("\n"));
		setCopied(true);
	}

	return (
		<section className="panel" aria-labelledby="nl-screen-title">
			<h2 id="nl-screen-title">{t.title}</h2>
			<p>{t.lede}</p>
			<div
				style={{
					display: "flex",
					flexWrap: "wrap",
					gap: ".4rem",
					marginBottom: ".5rem",
					alignItems: "center",
				}}
			>
				<small>{t.presetsLabel}:</small>
				{t.presets.map((preset) => (
					<button
						key={preset.label}
						type="button"
						className="btn btn-quiet btn-sm"
						onClick={() => setQuery(preset.query)}
					>
						{preset.label}
					</button>
				))}
			</div>
			<form onSubmit={submit} style={{ display: "grid", gap: ".5rem" }}>
				<label>
					{t.label}
					<textarea
						rows={3}
						maxLength={1000}
						placeholder={t.example}
						value={query}
						onChange={(e) => setQuery(e.target.value)}
						style={{ width: "100%" }}
					/>
				</label>
				<button type="submit" className="btn" disabled={busy}>
					{busy ? t.running : t.run}
				</button>
			</form>
			{error && <p role="alert">{error}</p>}
			{data && (
				<div aria-live="polite">
					<p>
						<strong>{t.understood}:</strong> {understood.join(" · ") || "—"}{" "}
						<small>
							({t.parser}: {data.parser === "rules" ? t.rules : data.parser})
						</small>
					</p>
					{data.request.unsupported.length > 0 && (
						<p>
							<strong>{t.unsupported}:</strong>{" "}
							{data.request.unsupported.join("; ")}
						</p>
					)}
					{data.warnings.length > 0 && (
						<ul>
							{data.warnings.map((w) => (
								<li key={w}>{w}</li>
							))}
						</ul>
					)}
					<div
						style={{
							display: "flex",
							justifyContent: "space-between",
							alignItems: "center",
							gap: ".5rem",
						}}
					>
						<h3>
							{t.results} ({data.results.length})
						</h3>
						<button
							type="button"
							className="btn btn-quiet btn-sm"
							onClick={() => void copyMarkdown()}
						>
							{copied ? t.copied : t.copyMarkdown}
						</button>
					</div>
					{data.results.length === 0 ? (
						<p>{t.none}</p>
					) : (
						<table>
							<caption className="sr-only">{t.results}</caption>
							<thead>
								<tr>
									<th scope="col">{t.lotColumn}</th>
									<th scope="col">{t.fields.area}</th>
									{data.results[0].checks
										.filter((c) => !["area", "kind", "province"].includes(c.id))
										.map((c) => (
											<th key={c.id} scope="col">
												{c.label}
											</th>
										))}
								</tr>
							</thead>
							<tbody>
								{data.results.map((r) => (
									<tr key={r.parcel.id}>
										<th scope="row">
											{r.parcel.parkName} · {r.parcel.code}
											{r.parcel.isDemo ? t.pilotSuffix : ""}
											{r.unknowns > 0 && (
												<small>
													{" "}
													· {r.unknowns} {t.unknownsSuffix}
												</small>
											)}
										</th>
										<td>{r.parcel.areaM2.toLocaleString(numLocale)} m²</td>
										{r.checks
											.filter(
												(c) => !["area", "kind", "province"].includes(c.id),
											)
											.map((c) => (
												<td key={c.id} title={c.source ?? undefined}>
													<span
														style={{ color: CHIP[c.status], fontWeight: 600 }}
													>
														{t.status[c.status]}
													</span>
													<br />
													<small>{c.detail}</small>
												</td>
											))}
									</tr>
								))}
							</tbody>
						</table>
					)}
					{data.excluded > 0 && (
						<details>
							<summary>
								{data.excluded} {t.excluded}
							</summary>
							<ul>
								{data.excludedDetails.map((x) => (
									<li key={x.name}>
										<strong>{x.name}</strong>: {x.reasons.join("; ")}
									</li>
								))}
							</ul>
						</details>
					)}
					<details>
						<summary>{t.sources}</summary>
						<ul>
							{data.sources.map((s) => (
								<li key={s}>{s}</li>
							))}
						</ul>
					</details>
				</div>
			)}
		</section>
	);
}
