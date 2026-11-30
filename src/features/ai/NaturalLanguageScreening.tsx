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
		label: "Yêu cầu",
		run: "Sàng lọc",
		running: "Đang sàng lọc…",
		understood: "Hệ thống hiểu yêu cầu là",
		parser: "Bộ phân tích",
		rules: "quy tắc (không dùng AI)",
		unsupported: "Chưa đánh giá được",
		results: "Lô phù hợp",
		none: "Không có lô nào không vi phạm tiêu chí.",
		excluded: "lô bị loại vì vi phạm ít nhất một tiêu chí",
		sources: "Nguồn",
		status: { pass: "Đạt", fail: "Không đạt", unknown: "Thiếu dữ liệu" },
		fields: {
			area: "Diện tích tối thiểu",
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
		label: "Requirement",
		run: "Screen",
		running: "Screening…",
		understood: "Interpreted as",
		parser: "Parser",
		rules: "rules (no AI)",
		unsupported: "Not evaluated",
		results: "Matching lots",
		none: "No lot passes without violating a criterion.",
		excluded: "lots excluded for failing at least one criterion",
		sources: "Sources",
		status: { pass: "Pass", fail: "Fail", unknown: "No data" },
		fields: {
			area: "Minimum area",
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
	const [query, setQuery] = useState(initialQuery);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [data, setData] = useState<ScreeningResponse | null>(null);

	async function submit(e: FormEvent) {
		e.preventDefault();
		setBusy(true);
		setError("");
		const r = await fetch("/api/ai/screen", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ query: query || t.example }),
		});
		const b = await r.json().catch(() => null);
		setBusy(false);
		if (!r.ok) return setError(b?.error ?? "Error");
		setData(b.data);
	}

	const req = data?.request;
	const understood = req
		? [
				req.minAreaM2 &&
					`${t.fields.area}: ${req.minAreaM2.toLocaleString(locale === "vi" ? "vi-VN" : "en-US")} m²`,
				req.kinds.length && `${t.fields.kinds}: ${req.kinds.join(", ")}`,
				req.provinces.length &&
					`${t.fields.provinces}: ${req.provinces.join(", ")}`,
				req.gateway &&
					`${t.fields.gateway}: ${req.gateway.kind}${req.gateway.name ? ` ${req.gateway.name}` : ""}${req.gateway.maxMinutes ? ` ≤ ${req.gateway.maxMinutes}′` : ""}`,
				req.maxFloodClass && `${t.fields.flood}: ${req.maxFloodClass}`,
				req.minPowerMva !== null && `${t.fields.power}: ${req.minPowerMva} MVA`,
				req.handoverBefore && `${t.fields.handover}: ${req.handoverBefore}`,
			].filter(Boolean)
		: [];

	return (
		<section className="panel" aria-labelledby="nl-screen-title">
			<h2 id="nl-screen-title">{t.title}</h2>
			<p>{t.lede}</p>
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
					<h3>
						{t.results} ({data.results.length})
					</h3>
					{data.results.length === 0 ? (
						<p>{t.none}</p>
					) : (
						<table>
							<caption className="sr-only">{t.results}</caption>
							<thead>
								<tr>
									<th scope="col">Lô</th>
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
											{r.parcel.isDemo ? " (thí điểm)" : ""}
										</th>
										<td>{r.parcel.areaM2.toLocaleString("vi-VN")} m²</td>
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
