"use client";

import { useState } from "react";
import { formatNumber } from "../../../lib/i18n";
import type { Locale } from "../../../lib/i18n/locale";
import {
	buildPrimarySurveyQuestionnaireText,
	CASE_STUDY_CANDIDATES,
	CASE_STUDY_META,
	type EvidenceSourceLink,
	FLOOD_RISK_NOTES,
	type GroundTruthVerdict,
	LANDLORD_CHECKLIST,
	OSM_COVERAGE_STATS,
	PRICE_SEGMENT_SUMMARY,
	PRIMARY_SURVEY_GAPS,
	PRIMARY_SURVEY_QUESTIONNAIRE,
	REMOTE_GROUND_TRUTH_SAMPLES,
	RENT_SEGMENT_BENCHMARKS,
	SECONDARY_RESEARCH_DISCLOSURE,
	VERIFIED_CAFE_COMPETITORS,
	VERIFIED_RENTAL_PREMISES,
} from "../case-study-data";

export type CaseStudyEvidenceVariant = "compare" | "customers" | "fieldwork";

const verdictLabel: Record<GroundTruthVerdict, { vi: string; en: string }> = {
	Khớp: { vi: "Khớp", en: "Match" },
	"Mâu thuẫn": { vi: "Mâu thuẫn", en: "Mismatch" },
	"Cần xác minh thực địa": {
		vi: "Cần xác minh thực địa",
		en: "Needs field check",
	},
};

function SourceLinks({ sources }: { sources: readonly EvidenceSourceLink[] }) {
	if (sources.length === 0) return <span>—</span>;
	return (
		<>
			{sources.map((source, idx) => (
				<span key={source.url}>
					{idx > 0 ? ", " : ""}
					<a href={source.url} target="_blank" rel="noopener noreferrer">
						{source.label}
					</a>
				</span>
			))}
		</>
	);
}

function DisclosureBox({ locale }: { locale: Locale }) {
	const d = SECONDARY_RESEARCH_DISCLOSURE;
	return (
		<div className="hue-hint" role="note" data-testid="p1-02-disclosure">
			<p>
				<strong>{d.badge[locale]}:</strong> {d.headline[locale]}
			</p>
			<p>{d.detail[locale]}</p>
			<ul>
				{d.layers.map((layer) => (
					<li key={layer.key}>
						<strong>{layer.label[locale]}:</strong> {layer.description[locale]}
					</li>
				))}
			</ul>
		</div>
	);
}

function PrimarySurveyKitBlock({ locale }: { locale: Locale }) {
	const vi = locale === "vi";
	const [copyState, setCopyState] = useState<"idle" | "copied" | "error">(
		"idle",
	);

	async function handleCopyQuestionnaire() {
		const text = buildPrimarySurveyQuestionnaireText(locale);
		try {
			if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
				await navigator.clipboard.writeText(text);
				setCopyState("copied");
				return;
			}
			setCopyState("error");
		} catch {
			setCopyState("error");
		}
	}

	return (
		<details data-testid="primary-survey-kit">
			<summary>
				{vi
					? "Khoảng trống khảo sát sơ cấp (5 hạng mục chưa thu thập) & bộ 8 câu hỏi mẫu"
					: "Primary survey gaps (5 items not collected) & 8-question sample template"}
			</summary>

			<h3>
				{vi
					? "5 khoảng trống khảo sát sơ cấp (Chưa thu thập — 0 phiếu giả)"
					: "5 Primary Survey Gaps (Not collected — 0 fabricated responses)"}
			</h3>
			<div className="study-table">
				<table>
					<thead>
						<tr>
							<th scope="col">{vi ? "Hạng mục" : "Evidence item"}</th>
							<th scope="col">{vi ? "Trạng thái" : "Status"}</th>
							<th scope="col">{vi ? "Hiện trạng" : "Current state"}</th>
							<th scope="col">
								{vi ? "Phương pháp thu thập đề xuất" : "Recommended collection"}
							</th>
						</tr>
					</thead>
					<tbody>
						{PRIMARY_SURVEY_GAPS.map((gap) => (
							<tr key={gap.id}>
								<th scope="row">{gap.item[locale]}</th>
								<td>
									<strong>{vi ? "Chưa thu thập" : "Not collected"}</strong>
								</td>
								<td>{gap.currentEvidence[locale]}</td>
								<td>{gap.recommendedMethod[locale]}</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>

			<h3>
				{vi
					? "Bộ 8 câu hỏi khảo sát sơ cấp mẫu (khớp schema app)"
					: "Sample 8-Question Primary Survey (Matches App Schema)"}
			</h3>
			<p className="hue-hint">
				{vi
					? "Chỉ là công cụ chuẩn bị để thu thập dữ liệu thật (Google Form / phỏng vấn tại chỗ) — hiện giữ nguyên 0 phiếu sơ cấp, không có dữ liệu giả."
					: "Template only to support real data collection (Google Form / on-site interview) — currently 0 primary responses, zero fabricated data."}
			</p>
			<p>
				<button
					type="button"
					className="rf-survey-btn"
					data-testid="copy-questionnaire-btn"
					onClick={handleCopyQuestionnaire}
				>
					{copyState === "copied"
						? vi
							? "Đã sao chép bộ 8 câu hỏi"
							: "Copied 8-question template"
						: vi
							? "Sao chép bộ câu hỏi (Copy questionnaire)"
							: "Copy questionnaire"}
				</button>{" "}
				{copyState === "error" ? (
					<span className="hue-hint" role="status">
						{vi
							? "Trình duyệt chặn clipboard — hãy chọn và sao chép thủ công danh sách bên dưới."
							: "Clipboard unavailable — select and copy the list below manually."}
					</span>
				) : null}
			</p>
			<ol>
				{PRIMARY_SURVEY_QUESTIONNAIRE.map((item) => (
					<li key={item.id}>
						<strong>{item.question[locale]}</strong>{" "}
						<span className="hue-hint">
							({item.answerType[locale]} · <code>{item.fieldMapping}</code>)
						</span>
						<br />
						<span className="hue-hint">
							{item.options.map((opt) => opt[locale]).join(" · ")}
						</span>
					</li>
				))}
			</ol>
		</details>
	);
}

export function CaseStudyEvidenceSection({
	variant,
	locale,
}: {
	variant: CaseStudyEvidenceVariant;
	locale: Locale;
}) {
	const vi = locale === "vi";
	const fmt = (value: number, digits = 0) =>
		formatNumber(locale, value, {
			minimumFractionDigits: digits,
			maximumFractionDigits: digits,
		});

	const heading =
		variant === "compare"
			? vi
				? "Bằng chứng Case study Cà phê Thuận Hóa (P1-01 & P1-02)"
				: "Thuận Hóa Café Case Study Evidence (P1-01 & P1-02)"
			: variant === "customers"
				? vi
					? "Khung giá thị trường thứ cấp & minh bạch dữ liệu (P1-01 & P1-02)"
					: "Secondary Market Price Benchmarks & Transparency (P1-01 & P1-02)"
				: vi
					? "Bằng chứng mặt bằng thuê & cảnh báo ngập lụt TP. Huế (P1-01)"
					: "Verified Rental Listings & Huế Flood Risk Notes (P1-01)";

	const summaryText =
		variant === "compare"
			? vi
				? "Mở hồ sơ 3 điểm ứng viên (A/B/C), 15 đối thủ xác minh & 10 điểm đối chiếu P2"
				: "Expand 3-site summary (A/B/C), 15 verified competitors & 10 P2 remote checks"
			: variant === "customers"
				? vi
					? "Mở khung giá 14 quán theo phân khúc & tuyên bố trung thực P1-02"
					: "Expand 14-café price benchmarks & P1-02 secondary research disclosure"
				: vi
					? "Mở 6 tin rao mặt bằng thật, lũ lịch sử 10/2025 & checklist 5 câu hỏi chủ nhà"
					: "Expand 6 verified rental listings, Oct 2025 flood records & 5-question landlord checklist";

	return (
		<section
			className="study-section study-compare-noprint"
			data-testid={`case-study-evidence-${variant}`}
			aria-label={heading}
		>
			<details>
				<summary>
					<strong>{heading}</strong> — {summaryText}
				</summary>
				<p className="hue-hint">
					{CASE_STUDY_META.title[locale]} ·{" "}
					{vi ? "Ngày kiểm chứng" : "Verified date"}:{" "}
					{CASE_STUDY_META.checkedDate} ·{" "}
					{vi ? "Bộ dữ liệu tham chiếu" : "Reference dataset"}:{" "}
					{CASE_STUDY_META.formulaVersion}
				</p>

				{variant === "compare" && (
					<>
						<p className="hue-hint">{CASE_STUDY_META.subtitle[locale]}</p>
						<p className="hue-hint">
							{CASE_STUDY_META.whyNotGlobalTop5[locale]}
						</p>

						<h3>
							{vi
								? "1. Tóm tắt 3 vị trí Case study (baseline v2 & chuẩn hóa P1.3)"
								: "1. Three Case Study Benchmarks (v2 baseline & P1.3 preview)"}
						</h3>
						<div className="study-table">
							<table>
								<thead>
									<tr>
										<th scope="col">{vi ? "Mã / Quán" : "Code / Venue"}</th>
										<th scope="col">{vi ? "Địa chỉ" : "Address"}</th>
										<th scope="col">{vi ? "Bán kính" : "Radius"}</th>
										<th scope="col">{vi ? "Điểm v2" : "v2 score"}</th>
										<th scope="col">D / C / A (%)</th>
										<th scope="col">{vi ? "Cà phê OSM" : "OSM cafés"}</th>
										<th scope="col">{vi ? "Cơ sở KD" : "Businesses"}</th>
										<th scope="col">{vi ? "P1.3 (50/50)" : "P1.3 (50/50)"}</th>
									</tr>
								</thead>
								<tbody>
									{CASE_STUDY_CANDIDATES.flatMap((candidate) =>
										candidate.snapshots.map((snap) => (
											<tr key={`${candidate.code}-${snap.radiusKm}`}>
												<th scope="row">
													{candidate.code} — {candidate.name} (
													<code>{candidate.osmId}</code>)
												</th>
												<td>
													{candidate.address} ({candidate.formerWard})
												</td>
												<td>{snap.radiusKm === 0.5 ? "0,5 km" : "1,0 km"}</td>
												<td>{fmt(snap.scoreV2, 2)}</td>
												<td>
													{fmt(snap.demandPct, 2)} /{" "}
													{fmt(snap.competitionPct, 2)} /{" "}
													{fmt(snap.accessPct, 2)}
												</td>
												<td>{fmt(snap.cafesOsm)}</td>
												<td>{fmt(snap.companies)}</td>
												<td>{fmt(snap.scoreP13Norm50, 2)}</td>
											</tr>
										)),
									)}
								</tbody>
							</table>
						</div>

						<details>
							<summary>
								{vi
									? `2. Danh sách 15 đối thủ cà phê đã xác minh (${OSM_COVERAGE_STATS.matchedOsmCount}/${OSM_COVERAGE_STATS.mainSampleCount} khớp OSM, ${OSM_COVERAGE_STATS.pricedCount} có giá công khai)`
									: `2. 15 Verified Café Competitors (${OSM_COVERAGE_STATS.matchedOsmCount}/${OSM_COVERAGE_STATS.mainSampleCount} in OSM, ${OSM_COVERAGE_STATS.pricedCount} with public prices)`}
							</summary>
							<div className="study-table">
								<table>
									<thead>
										<tr>
											<th scope="col">#</th>
											<th scope="col">{vi ? "Tên quán" : "Venue"}</th>
											<th scope="col">{vi ? "Địa chỉ" : "Address"}</th>
											<th scope="col">{vi ? "OSM" : "OSM status"}</th>
											<th scope="col">{vi ? "Trạng thái" : "Status"}</th>
											<th scope="col">{vi ? "Phân khúc" : "Segment"}</th>
											<th scope="col">{vi ? "Khung giá" : "Price range"}</th>
											<th scope="col">{vi ? "Nguồn" : "Sources"}</th>
										</tr>
									</thead>
									<tbody>
										{VERIFIED_CAFE_COMPETITORS.map((item) => (
											<tr key={item.index}>
												<td>{item.index}</td>
												<th scope="row">{item.name}</th>
												<td>{item.address}</td>
												<td>
													{item.osmId ? (
														<>
															<code>{item.osmId}</code> · {item.osmNote[locale]}
														</>
													) : (
														<strong>{item.osmNote[locale]}</strong>
													)}
												</td>
												<td>
													{item.operatingStatus[locale]}
													{item.openingHours ? ` (${item.openingHours})` : ""}
												</td>
												<td>{item.segmentLabel[locale]}</td>
												<td>{item.pricePublicNote[locale]}</td>
												<td>
													<SourceLinks sources={item.sources} />
												</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
						</details>

						<details>
							<summary>
								{vi
									? "3. Đối chiếu 10 điểm xếp hạng GIS bằng dấu vết số từ xa (P2)"
									: "3. 10 GIS Sites Remote Ground-Truthing Check (P2)"}
							</summary>
							<div className="study-table">
								<table>
									<thead>
										<tr>
											<th scope="col">{vi ? "Nhóm" : "Group"}</th>
											<th scope="col">{vi ? "Điểm" : "Site"}</th>
											<th scope="col">{vi ? "Xếp hạng GIS" : "GIS summary"}</th>
											<th scope="col">
												{vi ? "Dấu vết số thực tế" : "Digital footprint"}
											</th>
											<th scope="col">{vi ? "Kết luận" : "Verdict"}</th>
											<th scope="col">{vi ? "Nguồn" : "Sources"}</th>
										</tr>
									</thead>
									<tbody>
										{REMOTE_GROUND_TRUTH_SAMPLES.map((row) => (
											<tr key={row.osmId}>
												<td>{row.group}</td>
												<th scope="row">
													{row.name} ({row.area})
												</th>
												<td>{row.gisSummary[locale]}</td>
												<td>{row.digitalTraceSummary[locale]}</td>
												<td>
													<strong>{verdictLabel[row.verdict][locale]}</strong> —{" "}
													{row.verdictNote[locale]}
												</td>
												<td>
													<SourceLinks sources={row.sources} />
												</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
						</details>

						<DisclosureBox locale={locale} />
					</>
				)}

				{variant === "customers" && (
					<>
						<DisclosureBox locale={locale} />
						<h3>
							{vi
								? "Khung giá đồ uống thị trường thứ cấp (n = 14 quán có giá công khai)"
								: "Secondary Market Drink Price Benchmarks (n = 14 public-priced cafés)"}
						</h3>
						<p className="hue-hint">
							{vi
								? "Nguồn: xác minh công khai ngày 24/12/2026 từ menu/nền tảng giao hàng (loại trừ Machine Café do chưa có giá công khai). Không phải kết quả khảo sát khách hàng sơ cấp."
								: "Source: public menus/delivery listings verified 24/12/2026 (excluding Machine Café with no public price). Not primary customer survey data."}
						</p>
						<div className="study-table">
							<table>
								<thead>
									<tr>
										<th scope="col">{vi ? "Phân khúc" : "Segment"}</th>
										<th scope="col">{vi ? "Số quán (n)" : "Count (n)"}</th>
										<th scope="col">
											{vi ? "Đại diện" : "Representative venues"}
										</th>
										<th scope="col">{vi ? "Dải giá" : "Range"}</th>
										<th scope="col">
											{vi ? "Trung vị điểm giữa" : "Midpoint median"}
										</th>
									</tr>
								</thead>
								<tbody>
									{PRICE_SEGMENT_SUMMARY.map((row) => (
										<tr key={row.key}>
											<th scope="row">{row.label[locale]}</th>
											<td>{fmt(row.count)}</td>
											<td>{row.examples}</td>
											<td>{row.rangeLabel}</td>
											<td>
												<strong>{fmt(row.medianMidVnd)} đ</strong>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
						<p className="hue-hint">
							{vi
								? "Tham chiếu nhanh cho mô hình quán học tập: trung vị 31.250 đ (Mọt 24–45k, Hanok 25–45k, Gạo 18–38k, July 10–35k); phân khúc specialty / bánh ngọt: trung vị 40.000 đ (đa:mê 30–50k, TA Café 20–60k, PhinHolic 29–60k)."
								: "Quick positioning note for study cafés: median 31,250 VND (Mọt 24–45k, Hanok 25–45k, Gạo 18–38k, July 10–35k); specialty/bakery median 40,000 VND (đa:mê 30–50k, TA Café 20–60k, PhinHolic 29–60k)."}
						</p>
						<PrimarySurveyKitBlock locale={locale} />
					</>
				)}

				{variant === "fieldwork" && (
					<>
						<DisclosureBox locale={locale} />

						<h3>
							{vi
								? "1. Sáu tin rao mặt bằng thực tế đã xác minh (có mã tin & URL thật)"
								: "1. Six Verified Rental Listings (Listing IDs & Real URLs)"}
						</h3>
						<div className="study-table">
							<table>
								<thead>
									<tr>
										<th scope="col">{vi ? "Mã" : "Code"}</th>
										<th scope="col">
											{vi ? "Tuyến đường & phường" : "Street & ward"}
										</th>
										<th scope="col">
											{vi ? "Diện tích / MT" : "Area / Frontage"}
										</th>
										<th scope="col">{vi ? "Giá rao" : "Asking rent"}</th>
										<th scope="col">{vi ? "Đơn giá" : "Unit price"}</th>
										<th scope="col">{vi ? "Nguồn & mã tin" : "Source & ID"}</th>
									</tr>
								</thead>
								<tbody>
									{VERIFIED_RENTAL_PREMISES.map((item) => (
										<tr key={item.code}>
											<th scope="row">{item.code}</th>
											<td>
												{item.street} — {item.ward}
												<br />
												<span className="hue-hint">
													{item.propertyType[locale]}
												</span>
											</td>
											<td>
												{item.areaNote[locale]} · {item.frontageNote[locale]} ·{" "}
												{item.floorsNote[locale]}
											</td>
											<td>
												<strong>
													{fmt(item.rentMillionVndPerMonth)} tr/th
												</strong>
												{item.rentNote ? ` (${item.rentNote[locale]})` : ""}
											</td>
											<td>{item.unitPriceThousandPerM2[locale]}</td>
											<td>
												<a
													href={item.url}
													target="_blank"
													rel="noopener noreferrer"
												>
													{item.platform} #{item.listingId}
												</a>
												{item.postedDate ? ` (${item.postedDate})` : ""}
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>

						<h3>
							{vi
								? "2. Khung giá thuê tham chiếu theo 3 phân khúc tuyến phố"
								: "2. Asking-Rent Benchmarks by Street Tier"}
						</h3>
						<div className="study-table">
							<table>
								<thead>
									<tr>
										<th scope="col">{vi ? "Phân khúc" : "Tier"}</th>
										<th scope="col">{vi ? "Tuyến phố" : "Streets"}</th>
										<th scope="col">
											{vi ? "Giá tham chiếu" : "Reference rent"}
										</th>
										<th scope="col">{vi ? "Đơn giá" : "Unit price"}</th>
										<th scope="col">{vi ? "Gợi ý P1.1" : "P1.1 input hint"}</th>
									</tr>
								</thead>
								<tbody>
									{RENT_SEGMENT_BENCHMARKS.map((tier) => (
										<tr key={tier.key}>
											<th scope="row">{tier.tierLabel[locale]}</th>
											<td>{tier.streets}</td>
											<td>{tier.rentRangeMillion}</td>
											<td>{tier.unitPriceThousand}</td>
											<td>
												{tier.p11InputHint[locale]}
												{tier.sources && tier.sources.length > 0 ? (
													<>
														{" "}
														(<SourceLinks sources={tier.sources} />)
													</>
												) : null}
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>

						<h3>
							{vi
								? "3. Cảnh báo ngập lụt lịch sử TP. Huế (10/2025 & 11/2023)"
								: "3. Historical Huế Flood Risk Warnings (Oct 2025 & Nov 2023)"}
						</h3>
						<p className="hue-hint">
							<strong>{FLOOD_RISK_NOTES.reserveRecommendation[locale]}</strong>
						</p>
						<ul>
							{FLOOD_RISK_NOTES.events.map((event) => (
								<li key={event.period}>
									<strong>
										{event.period} ({event.station}: {fmt(event.peakMeters, 2)}{" "}
										m):
									</strong>{" "}
									{event.detail[locale]} (
									<SourceLinks sources={event.sources} />)
								</li>
							))}
						</ul>
						<div className="study-table">
							<table>
								<thead>
									<tr>
										<th scope="col">{vi ? "Tuyến phố" : "Corridor"}</th>
										<th scope="col">{vi ? "Mức rủi ro" : "Risk level"}</th>
										<th scope="col">{vi ? "Ghi nhận" : "Observation"}</th>
										<th scope="col">{vi ? "Khuyến nghị" : "Check"}</th>
									</tr>
								</thead>
								<tbody>
									{FLOOD_RISK_NOTES.streets.map((row) => (
										<tr key={row.street}>
											<th scope="row">{row.street}</th>
											<td>
												<strong>{row.riskLevel[locale]}</strong>
											</td>
											<td>
												{row.observation[locale]}{" "}
												{row.sources.length > 0 ? (
													<>
														(<SourceLinks sources={row.sources} />)
													</>
												) : null}
											</td>
											<td>{row.recommendation[locale]}</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>

						<h3>
							{vi
								? "4. Checklist 5 câu hỏi gọi xác nhận chủ nhà trước khi chốt"
								: "4. 5-Question Landlord Confirmation Checklist"}
						</h3>
						<ol>
							{LANDLORD_CHECKLIST.map((question) => (
								<li key={question.en}>{question[locale]}</li>
							))}
						</ol>
						<PrimarySurveyKitBlock locale={locale} />
					</>
				)}
			</details>
		</section>
	);
}
