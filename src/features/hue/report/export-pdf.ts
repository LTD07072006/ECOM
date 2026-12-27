/**
 * Direct browser PDF export for the Huế market research report.
 *
 * The heavy dependencies (`pdf-lib`, `@pdf-lib/fontkit`, the D3-free vector
 * map renderer) are imported lazily when the user downloads, so no PDF code
 * reaches the initial page bundle. The snapshot passed in is frozen by the
 * caller; this module only measures, lays out and draws it, never re-runs the
 * scoring engine or reads the DOM.
 */
import type { PDFDocument as PdfDocumentType, RGB } from "pdf-lib";
import type { CompareSiteAnalysis } from "../compare-analysis";

import { computeSiteConfidence, confidenceTierLabel } from "../site-confidence";
import { type TopSite, topSiteCoverage } from "../site-ranking";
import {
	type ReportSnapshot,
	scrubResearchAddonFinance,
} from "./compare-snapshot";
import { REPORT_COPY, type ReportCopy } from "./pdf-copy";
import {
	A4_PAGE,
	PdfLayout,
	type ReportPalette,
	truncateText,
	wrapText,
} from "./pdf-layout";

type Fontkit = Parameters<PdfDocumentType["registerFontkit"]>[0];

export type ReportPdfFonts = {
	regular: Uint8Array;
	bold: Uint8Array;
};

const REPORT_FONT_URLS = {
	regular: "/fonts/BeVietnamPro-Regular.ttf",
	bold: "/fonts/BeVietnamPro-Bold.ttf",
} as const;

const VIETNAM_TIME_ZONE = "Asia/Ho_Chi_Minh";

function fillTemplate(
	template: string,
	values: Record<string, string>,
): string {
	return template.replace(/\{(\w+)\}/g, (match, key: string) =>
		Object.hasOwn(values, key) ? values[key] : match,
	);
}

function intlFor(locale: "vi" | "en"): string {
	return locale === "vi" ? "vi-VN" : "en-US";
}

function fmtNumber(
	locale: "vi" | "en",
	value: number | null | undefined,
	digits = 1,
): string {
	if (typeof value !== "number" || !Number.isFinite(value)) return "—";
	return new Intl.NumberFormat(intlFor(locale), {
		maximumFractionDigits: digits,
	}).format(value);
}

function fmtInteger(
	locale: "vi" | "en",
	value: number | null | undefined,
): string {
	if (typeof value !== "number" || !Number.isFinite(value)) return "—";
	return new Intl.NumberFormat(intlFor(locale), {
		maximumFractionDigits: 0,
	}).format(value);
}

function asDate(value: string | undefined): Date {
	const parsed = value ? new Date(value) : new Date(Number.NaN);
	return Number.isFinite(parsed.getTime()) ? parsed : new Date();
}

function vietnamDateStamp(date: Date): string {
	const parts = new Intl.DateTimeFormat("en-CA", {
		timeZone: VIETNAM_TIME_ZONE,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).formatToParts(date);
	const read = (type: string) =>
		parts.find((part) => part.type === type)?.value ?? "";
	return `${read("year")}-${read("month")}-${read("day")}`;
}

function formatExportDate(date: Date, locale: "vi" | "en"): string {
	return new Intl.DateTimeFormat(intlFor(locale), {
		timeZone: VIETNAM_TIME_ZONE,
		dateStyle: "medium",
		timeStyle: "short",
	}).format(date);
}

function formatRadius(locale: "vi" | "en", radiusKm: number): string {
	const meters = Math.round(radiusKm * 1000);
	if (meters < 1000) return `${fmtInteger(locale, meters)} m`;
	const km =
		radiusKm === Math.floor(radiusKm) ? radiusKm : Number(radiusKm.toFixed(2));
	return `${fmtNumber(locale, km, 2)} km`;
}

function safeSlug(value: string): string {
	const cleaned = value
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.replace(/[đĐ]/g, "d")
		.replace(/[^A-Za-z0-9-]+/g, "-")
		.replace(/-+/g, "-")
		.replace(/^-+|-+$/g, "");
	return cleaned || "hue";
}

/**
 * Download file name: `Hue-Market-Research_<industry>_<radius-m>m_<YYYY-MM-DD>.pdf`
 * with the date taken in Vietnam time.
 */
export function reportFileName(snapshot: ReportSnapshot): string {
	const industryRaw =
		snapshot.analysis?.industry ?? snapshot.top?.industry ?? "hue";
	const radiusRaw = Number.isFinite(snapshot.analysis?.radiusKm)
		? snapshot.analysis.radiusKm
		: (snapshot.top?.radiusKm ?? 0);
	const radiusMeters = Math.max(1, Math.round(radiusRaw * 1000));
	const industry = safeSlug(String(industryRaw));
	const dateStamp = vietnamDateStamp(asDate(snapshot.createdAt));
	return `Hue-Market-Research_${industry}_${radiusMeters}m_${dateStamp}.pdf`;
}

function createPalette(
	rgb: (red: number, green: number, blue: number) => RGB,
): ReportPalette {
	return {
		ink: rgb(0.06, 0.09, 0.16),
		muted: rgb(0.28, 0.33, 0.41),
		teal: rgb(0.06, 0.46, 0.43),
		tealDark: rgb(0.05, 0.32, 0.31),
		soft: rgb(0.94, 0.97, 0.96),
		line: rgb(0.8, 0.84, 0.86),
		white: rgb(1, 1, 1),
		gold: rgb(0.7, 0.45, 0.1),
		indigo: rgb(0.23, 0.29, 0.67),
	};
}

function siteColors(palette: ReportPalette): readonly RGB[] {
	return [palette.teal, palette.gold, palette.indigo];
}

const REJECTED_REASON_LABELS: Record<string, [string, string]> = {
	"candidate:unnamed": ["Không tên", "Unnamed"],
	"candidate:non-commercial": [
		"Không thuộc nhóm thương mại",
		"Non-commercial POI",
	],
	"candidate:outside-scope": ["Ngoài phạm vi", "Outside scope"],
	"candidate:outside-territory": ["Ngoài địa giới", "Outside territory"],
	"candidate:duplicate-id": ["Trùng ID", "Duplicate ID"],
	"candidate:duplicate-coordinate": ["Trùng tọa độ", "Duplicate coordinates"],
	"candidate:invalid-geometry": ["Hình học không hợp lệ", "Invalid geometry"],
	"candidate:invalid-coordinate": [
		"Tọa độ không hợp lệ",
		"Invalid coordinates",
	],
	"candidate:missing-id": ["Thiếu ID", "Missing ID"],
	"missing:access": ["Thiếu dữ liệu tiếp cận", "Missing access data"],
	"missing:demand": ["Thiếu dữ liệu nhu cầu", "Missing demand data"],
	"missing:competition": [
		"Thiếu dữ liệu cạnh tranh",
		"Missing competition data",
	],
	unnamed: ["không tên", "unnamed"],
	no_name: ["không tên", "unnamed"],
	missing_name: ["không tên", "unnamed"],
	outside: ["ngoài địa giới", "outside territory"],
	outside_territory: ["ngoài địa giới", "outside territory"],
	out_of_scope: ["ngoài phạm vi", "outside scope"],
	duplicate: ["trùng lặp", "duplicate"],
	duplicate_id: ["trùng ID", "duplicate ID"],
	duplicate_coordinates: ["trùng tọa độ", "duplicate coordinates"],
	duplicate_coord: ["trùng tọa độ", "duplicate coordinates"],
	invalid: ["không hợp lệ", "invalid"],
	invalid_coordinates: ["tọa độ không hợp lệ", "invalid coordinates"],
	missing_coordinates: ["thiếu tọa độ", "missing coordinates"],
	review: ["cần rà soát", "needs review"],
	hidden: ["bị ẩn", "hidden"],
	excluded: ["bị loại trừ", "excluded"],
};

export function rejectedReasonLabel(key: string, locale: "vi" | "en"): string {
	const found = REJECTED_REASON_LABELS[key];
	return found
		? found[locale === "vi" ? 0 : 1]
		: locale === "vi"
			? "Cần rà soát"
			: "Needs review";
}

function sortedTopSites(snapshot: ReportSnapshot) {
	const sites = snapshot.top?.sites ?? [];
	return [...sites].sort((left, right) => left.rank - right.rank).slice(0, 5);
}

function scopeLabel(snapshot: ReportSnapshot, copy: ReportCopy): string {
	const top = snapshot.top;
	if (top) {
		const code = top.wardCode?.trim();
		if (code) {
			const name = top.wardName?.trim() || code;
			return fillTemplate(copy.scopeWard, { ward: name, code });
		}
		return copy.cityScope;
	}
	const names = snapshot.analysis.sites
		.slice(0, 3)
		.map((site) => site.name)
		.filter(Boolean);
	return names.length ? names.join(" · ") : copy.noData;
}

function weightsValue(
	snapshot: ReportSnapshot,
	copy: ReportCopy,
	locale: "vi" | "en",
): string {
	const weights = snapshot.analysis.weights;
	if (
		!weights ||
		!Number.isFinite(weights.demand) ||
		!Number.isFinite(weights.competition) ||
		!Number.isFinite(weights.access)
	)
		return copy.noData;
	const sum = weights.demand + weights.competition + weights.access;
	const base = fillTemplate(copy.weightsValue, {
		demand: fmtNumber(locale, weights.demand, 1),
		competition: fmtNumber(locale, weights.competition, 1),
		access: fmtNumber(locale, weights.access, 1),
		sum: fmtNumber(locale, sum, 1),
	});
	if (snapshot.analysis.weightsValid === false) {
		const reason = snapshot.analysis.weightsError ?? "invalid";
		return `${base} · ${fillTemplate(copy.invalidWeights, { reason })}`;
	}
	return base;
}

function candidatesValue(
	snapshot: ReportSnapshot,
	copy: ReportCopy,
	locale: "vi" | "en",
): string {
	const top = snapshot.top;
	if (!top) return copy.noData;
	return fillTemplate(copy.candidatesValue, {
		valid: fmtInteger(locale, top.valid),
		scored: fmtInteger(locale, top.scored),
		eligible: fmtInteger(locale, top.eligible),
		skipped: fmtInteger(locale, top.skipped),
	});
}

function summaryPriority(
	snapshot: ReportSnapshot,
	copy: ReportCopy,
	locale: "vi" | "en",
): string {
	const analysis = snapshot.analysis;
	if (snapshot.includeComparison && analysis.sites.length > 0) {
		const verdict = analysis.verdict;
		if (verdict.state === "tie" && verdict.tiedLeaders.length > 1) {
			return fillTemplate(copy.priorityTie, {
				letters: verdict.tiedLeaders.map((leader) => leader.letter).join(", "),
			});
		}
		if (verdict.state === "lead" && verdict.leader) {
			return fillTemplate(copy.priorityLeader, {
				letter: verdict.leader.letter,
				name: verdict.leader.name,
				score: fmtNumber(locale, verdict.leader.score, 1),
			});
		}
		return copy.priorityNone;
	}
	const topSites = sortedTopSites(snapshot);
	if (topSites.length > 0) {
		const first = topSites[0];
		const score =
			first.smoothedScore ?? first.result.scoreRaw ?? first.result.score;
		return fillTemplate(copy.priorityTop, {
			rank: String(first.rank),
			name: first.name,
			score: fmtNumber(locale, score, 1),
		});
	}
	return copy.priorityNone;
}

function mainLimitation(snapshot: ReportSnapshot, copy: ReportCopy): string {
	const analysis = snapshot.analysis;
	if (snapshot.includeComparison && analysis.sites.length > 0) {
		const verdict = analysis.verdict;
		if (verdict.state === "tie") return copy.limitationComparisonTie;
		if (
			verdict.state === "uncomparable" ||
			verdict.state === "roads-unloaded" ||
			verdict.state === "invalid-weights" ||
			verdict.state === "empty"
		) {
			return copy.limitationUncomparable;
		}
		const thinNames = verdict.thinSampleSites.map((site) => site.name);
		if (thinNames.length > 0) {
			return fillTemplate(copy.limitationThin, { names: thinNames.join(", ") });
		}
		const missing = verdict.missingAxesBySite.filter(
			(entry) => entry.axes.length > 0,
		);
		if (missing.length > 0) {
			return fillTemplate(copy.limitationMissingAxes, {
				letters: missing
					.map(
						(entry) =>
							`${entry.letter} (${entry.axes
								.map((axis) => copy.axisLabels[axis] ?? axis)
								.join(", ")})`,
					)
					.join("; "),
			});
		}
	}
	if (!analysis.roadsLoaded && snapshot.includeComparison) {
		return copy.limitationRoads;
	}
	const topSites = sortedTopSites(snapshot);
	const thinTop = topSites.filter((site) => site.result.thinSample);
	if (thinTop.length > 0) {
		return fillTemplate(copy.limitationThin, {
			names: thinTop.map((site) => site.name).join(", "),
		});
	}
	if (snapshot.top) return copy.limitationCandidateBias;
	return copy.limitationGeneric;
}

function drawCallout(
	layout: PdfLayout,
	title: string,
	body: string,
	palette: ReportPalette,
): void {
	const pad = 8;
	const size = 10;
	const titleHeight = 14;
	const maxWidth = layout.contentWidth - pad * 2 - 4;
	const measure = (value: string) => layout.measureText(value, size, false);
	const lines = wrapText(body, maxWidth, measure);
	const lineHeight = size * 1.35;
	const height = pad * 2 + titleHeight + lines.length * lineHeight;
	layout.ensure(height + 6);
	const top = layout.cursorY;
	const page = layout.page;
	page.drawRectangle({
		x: layout.left,
		y: top - height,
		width: layout.contentWidth,
		height,
		color: palette.soft,
	});
	page.drawRectangle({
		x: layout.left,
		y: top - height,
		width: 3,
		height,
		color: palette.teal,
	});
	layout.drawText(title, layout.left + pad + 4, top - pad - 9, {
		size: 10,
		bold: true,
		color: palette.tealDark,
	});
	lines.forEach((line, index) => {
		if (!line) return;
		layout.drawText(
			line,
			layout.left + pad + 4,
			top - pad - titleHeight - 9 - index * lineHeight,
			{ size, color: palette.ink },
		);
	});
	layout.cursorY = top - height - 8;
}

function drawCover(
	layout: PdfLayout,
	snapshot: ReportSnapshot,
	copy: ReportCopy,
	dateText: string,
): void {
	layout.heading(copy.brand, 1);
	layout.paragraph(snapshot.title || copy.documentTitle, {
		size: 11,
		color: layout.palette.muted,
		gapAfter: 2,
	});
	layout.paragraph(`${copy.generated}: ${dateText}`, {
		size: 10,
		color: layout.palette.muted,
		gapAfter: 8,
	});
}

function referenceLabel(unit: string, locale: "vi" | "en", fallback: string) {
	return unit === "ward-representative-center-circle"
		? locale === "vi"
			? "Vùng tham chiếu theo tâm đại diện phường, xã"
			: "Reference circles around representative ward centres"
		: fallback;
}
function drawSummary(
	layout: PdfLayout,
	snapshot: ReportSnapshot,
	copy: ReportCopy,
	dateText: string,
	industryName: string,
	radiusKm: number,
): void {
	const { analysis, locale } = snapshot;
	layout.heading(
		analysis.roadsLoaded && analysis.poisLoaded
			? copy.summary
			: copy.summary +
					(locale === "vi" ? " · Báo cáo sơ bộ" : " · Preliminary report"),
		2,
	);
	const referenceText =
		typeof analysis.referenceSize === "number" &&
		Number.isFinite(analysis.referenceSize)
			? fillTemplate(copy.referenceValue, {
					unit: referenceLabel(analysis.referenceUnit, locale, copy.noData),
					size: fmtInteger(locale, analysis.referenceSize),
				})
			: copy.noData;
	const rows: Array<[string, string]> = [
		[copy.fieldTitle, snapshot.title || copy.documentTitle],
		[copy.fieldIndustry, industryName || copy.noData],
		[
			copy.fieldRadius,
			Number.isFinite(radiusKm) && radiusKm > 0
				? formatRadius(locale, radiusKm)
				: copy.noData,
		],
		[copy.fieldScope, scopeLabel(snapshot, copy)],
		[copy.fieldDate, dateText],
		[
			copy.fieldDataset,
			analysis.dataVersion || snapshot.top?.dataVersion || copy.noData,
		],
		[
			copy.fieldFormula,
			analysis.formulaVersion || snapshot.top?.formulaVersion || copy.noData,
		],
		[copy.fieldReference, referenceText],
		[copy.fieldWeights, weightsValue(snapshot, copy, locale)],
		[copy.fieldCandidates, candidatesValue(snapshot, copy, locale)],
		[copy.fieldTerm, analysis.competitorTermLabel?.[locale] ?? copy.noData],
	];
	if (analysis.sites.length > 0) {
		rows.push([
			copy.fieldComparison,
			analysis.sites
				.slice(0, 3)
				.map((site) => `${site.letter} · ${site.name}`)
				.join(" · "),
		]);
	}
	layout.definitionList(rows);
	drawCallout(
		layout,
		copy.priorityTitle,
		summaryPriority(snapshot, copy, locale),
		layout.palette,
	);
	drawCallout(
		layout,
		copy.limitationTitle,
		mainLimitation(snapshot, copy),
		layout.palette,
	);
}

async function drawMapSection(
	layout: PdfLayout,
	snapshot: ReportSnapshot,
	copy: ReportCopy,
): Promise<void> {
	if (!snapshot.map) return;
	const mapHeight = 300;
	layout.ensure(24 + mapHeight + 12);
	layout.heading(copy.mapTitle, 2);
	const box = {
		x: layout.left,
		y: layout.cursorY - mapHeight,
		width: 510,
		height: mapHeight,
	};
	const { drawReportMap } = await import("./draw-report-map");
	drawReportMap(
		layout.page,
		layout.fonts.regular,
		snapshot.map,
		box,
		snapshot.locale,
	);
	layout.cursorY = box.y - 10;
}

function siteCaveats(
	site: TopSite,
	copy: ReportCopy,
	locale: "vi" | "en",
): string {
	const result = site.result;
	const { referencePoiCount, recordedSameIndustry } = topSiteCoverage(site);
	const confidence = site.confidence ?? computeSiteConfidence(result);
	const vi = locale === "vi";
	const same = recordedSameIndustry ?? "—";
	const total = referencePoiCount ?? "—";
	const parts: string[] = [
		`${confidenceTierLabel(confidence.tier, locale)} (${confidence.score}/100)`,
		vi
			? same + " cùng ngành / " + total + " POI tham chiếu"
			: same + " same industry / " + total + " reference POIs",
	];
	const s = site.stability;
	parts.push(
		s && s.best !== null && s.worst !== null
			? (vi ? "Hạng" : "Rank") +
					" " +
					s.best +
					"–" +
					s.worst +
					" (" +
					(s.ranks.length - s.missing) +
					"/" +
					s.ranks.length +
					(vi ? " cấu hình có điểm): " : " configurations scored): ") +
					s.ranks.map((r) => r ?? "—").join(" / ")
			: vi
				? "Chưa đánh giá độ ổn định"
				: "Rank stability not assessed",
	);
	if (result.reason) {
		parts.push(copy.reasonLabels[result.reason] ?? copy.noData);
	}
	if (result.matchedPoiCount === 0)
		parts.push(
			locale === "vi"
				? "Không ghi nhận không có nghĩa là không có đối thủ"
				: "Zero recorded does not mean no competitors",
		);
	if (result.thinSample) {
		parts.push(
			fillTemplate(copy.thinSampleCaveat, {
				count: fmtInteger(locale, result.matchedPoiCount ?? 0),
			}),
		);
	}
	if (result.missingAxes?.length) {
		parts.push(
			fillTemplate(copy.missingAxesCaveat, {
				axes: result.missingAxes
					.map((axis) => copy.axisLabels[axis] ?? axis)
					.join(", "),
			}),
		);
	}
	if (result.multiWard) parts.push(copy.multiWardCaveat);
	else if (result.outsideShare > 0) {
		parts.push(
			fillTemplate(copy.outsideShareCaveat, {
				percent: fmtNumber(locale, result.outsideShare * 100, 1),
			}),
		);
	}
	return parts.length ? parts.join("; ") : copy.noCaveat;
}

function drawRecommendations(
	layout: PdfLayout,
	snapshot: ReportSnapshot,
	copy: ReportCopy,
): void {
	const top = snapshot.top;
	if (!top) return;
	const locale = snapshot.locale;
	layout.heading(copy.recommendations, 2);
	const sites = sortedTopSites(snapshot);
	if (sites.length === 0) {
		layout.paragraph(copy.topEmpty, { size: 10, color: layout.palette.muted });
		layout.paragraph(copy.topNotListing, {
			size: 10,
			color: layout.palette.muted,
		});
		return;
	}
	const diversity =
		top.minDistanceM > 0
			? fillTemplate(copy.topDiversityOn, {
					meters: fmtInteger(locale, top.minDistanceM),
				})
			: copy.topDiversityOff;
	layout.paragraph(diversity, { size: 10, bold: true, gapAfter: 2 });
	if (top.rankingFormulaVersion) {
		layout.paragraph(
			locale === "vi"
				? "Phương pháp xếp hạng: điều chỉnh thận trọng cho khu vực ít dữ liệu (ưu tiên điểm có độ phủ dữ liệu cao; giữ điểm gốc để đối chiếu)."
				: "Ranking method: conservative adjustment for sparse areas (prioritizing higher-evidence sites; unadjusted scores preserved for comparison).",
			{ size: 9, color: layout.palette.muted, gapAfter: 2 },
		);
	}
	layout.paragraph(
		(locale === "vi" ? "Nguồn POI OSM: " : "OSM POI snapshot: ") +
			(top.poiSourceDate ?? copy.noData) +
			(sites.some((site) => site.stability?.best != null)
				? (locale === "vi"
						? ` · Độ ổn định trong nhóm ${sites.length} mốc đã chọn. Không xếp hạng lại toàn thành phố: `
						: ` · Stability among the ${sites.length} selected sites. Not a citywide reranking: `) +
					"500/750 m × 40/35/25, 60/20/20"
				: ""),
		{ size: 9, gapAfter: 3 },
	);
	layout.paragraph(
		fillTemplate(copy.topCandidateScope, {
			examined: fmtInteger(locale, top.examined),
			valid: fmtInteger(locale, top.valid),
			scored: fmtInteger(locale, top.scored),
			eligible: fmtInteger(locale, top.eligible),
			skipped: fmtInteger(locale, top.skipped),
		}),
		{ size: 10, color: layout.palette.muted, gapAfter: 2 },
	);
	layout.paragraph(
		locale === "vi"
			? "Không có điểm: " +
					fmtInteger(locale, top.valid - top.eligible) +
					". Chẩn đoán có thể trùng; số bỏ qua do khoảng cách tính sau khi chấm."
			: "Unscored: " +
					fmtInteger(locale, top.valid - top.eligible) +
					". Diagnostics can overlap; spacing exclusions follow scoring.",
		{ size: 9 },
	);
	const rejections = Object.entries(top.rejected)
		.filter(
			([key, count]) =>
				!key.startsWith("reason:") && !key.startsWith("axis:") && count > 0,
		)
		.sort(([left], [right]) => left.localeCompare(right));
	if (rejections.length > 0) {
		layout.paragraph(
			fillTemplate(copy.topRejected, {
				reasons: rejections
					.map(
						([reason, count]) =>
							`${rejectedReasonLabel(reason, locale)} ${fmtInteger(locale, count)}`,
					)
					.join("; "),
			}),
			{ size: 10, color: layout.palette.muted, gapAfter: 3 },
		);
	}

	const tiedRanks: string[] = [];
	for (let index = 1; index < sites.length; index += 1) {
		const previous = sites[index - 1];
		const current = sites[index];
		const prevScore = previous.smoothedScore ?? previous.result.scoreRaw;
		const currentScore = current.smoothedScore ?? current.result.scoreRaw;
		const tiedByScore =
			typeof prevScore === "number" &&
			typeof currentScore === "number" &&
			Math.abs(prevScore - currentScore) <= 1e-6;
		if (previous.rank === current.rank || tiedByScore) {
			for (const rank of [index, index + 1]) {
				const label = `#${rank}`;
				if (!tiedRanks.includes(label)) tiedRanks.push(label);
			}
		}
	}
	if (tiedRanks.length > 0) {
		layout.paragraph(
			fillTemplate(copy.topTieNote, { ranks: tiedRanks.join(", ") }),
			{ size: 10, color: layout.palette.gold, gapAfter: 3 },
		);
	}

	const headers = [
		copy.colRank,
		copy.colSite,
		copy.colWard,
		locale === "vi"
			? "Tọa độ (Vĩ độ, kinh độ)"
			: "Coordinates (latitude, longitude)",
		copy.colScore,
		copy.colCaveat,
	];
	const widths = [32, 102, 70, 114, 55, 137];
	const rows = sites.map((site, index) => {
		const result = site.result;
		const coords =
			Number.isFinite(site.lon) && Number.isFinite(site.lat)
				? `${site.lat.toFixed(6)}, ${site.lon.toFixed(6)}`
				: "—";
		const rawVal = site.rawScore ?? result.scoreRaw ?? result.score;
		const primaryVal = site.smoothedScore ?? rawVal;
		const showRaw =
			site.smoothedScore !== undefined &&
			typeof rawVal === "number" &&
			Number.isFinite(rawVal) &&
			typeof primaryVal === "number" &&
			Math.abs(primaryVal - rawVal) >= 0.05;
		const score =
			typeof primaryVal === "number" && Number.isFinite(primaryVal)
				? showRaw
					? `${fmtNumber(locale, primaryVal, 1)}/100\n(v2: ${fmtNumber(locale, rawVal, 1)})`
					: `${fmtNumber(locale, primaryVal, 1)}/100`
				: "—";
		return [
			`#${index + 1}`,
			site.name || "—",
			site.wardName || site.wardCode || "—",
			coords,
			score,
			siteCaveats(site, copy, locale),
		];
	});
	layout.table(headers, rows, widths, { fontSize: 9 });
	layout.paragraph(copy.dashNote, {
		size: 8.5,
		color: layout.palette.muted,
		gapAfter: 2,
	});
	const lowCount = top.lowEvidenceCount ?? top.lowEvidenceSites?.length ?? 0;
	const lowSites = top.lowEvidenceSites ?? [];
	if (lowCount > 0) {
		layout.paragraph(
			locale === "vi"
				? `Vị trí bằng chứng mỏng — xếp riêng để tránh thiên lệch thiếu dữ liệu OSM (${fmtInteger(locale, lowCount)} ứng viên đủ điểm nhưng có < 5 POI cùng ngành hoặc < 10 điểm tham chiếu):`
				: `Low-evidence sites — ranked separately to avoid OSM blind-spot bias (${fmtInteger(locale, lowCount)} scored candidates with < 5 same-industry or < 10 reference sites):`,
			{ size: 9, bold: true, color: layout.palette.muted, gapAfter: 2 },
		);
		if (lowSites.length > 0) {
			const lowHeaders = [
				copy.colRank,
				copy.colSite,
				copy.colWard,
				locale === "vi" ? "Điểm làm trơn (v2)" : "Smoothed (v2)",
				locale === "vi" ? "Bằng chứng" : "Evidence",
			];
			const lowWidths = [30, 130, 82, 92, 176];
			const lowRows = lowSites.slice(0, 5).map((site, idx) => {
				const confidence =
					site.confidence ?? computeSiteConfidence(site.result);
				const rawVal =
					site.rawScore ?? site.result.scoreRaw ?? site.result.score;
				const smVal = site.smoothedScore ?? rawVal;
				const scoreCell =
					typeof smVal === "number" && Number.isFinite(smVal)
						? `${fmtNumber(locale, smVal, 1)}/100 (v2: ${fmtNumber(locale, rawVal, 1)})`
						: "—";
				const evidenceCell =
					locale === "vi"
						? `${confidenceTierLabel("low", locale)} (${confidence.score}/100); ${confidence.recordedSameIndustry} cùng ngành / ${confidence.referencePoiCount} POI`
						: `${confidenceTierLabel("low", locale)} (${confidence.score}/100); ${confidence.recordedSameIndustry} same / ${confidence.referencePoiCount} POI`;
				return [
					`#${idx + 1}`,
					site.name || "—",
					site.wardName || site.wardCode || "—",
					scoreCell,
					evidenceCell,
				];
			});
			layout.table(lowHeaders, lowRows, lowWidths, { fontSize: 8.5 });
		}
	}
	layout.paragraph(copy.topNotListing, {
		size: 10,
		color: layout.palette.muted,
		gapAfter: 8,
	});
}

function drawComparisonChart(
	layout: PdfLayout,
	sites: readonly CompareSiteAnalysis[],
	copy: ReportCopy,
	locale: "vi" | "en",
): void {
	const palette = layout.palette;
	const top = layout.cursorY;
	const headingBaseline = top - 4;
	const chartHeight = 150;
	const plotTop = top - 22;
	const plotBottom = top - 126;
	const plotLeft = layout.left + 28;
	const plotRight = layout.left + layout.contentWidth - 6;
	const plotHeight = plotTop - plotBottom;
	const colors = siteColors(palette);

	// Legend row: letter + truncated site name.
	const cellWidth = layout.contentWidth / Math.max(1, sites.length);
	sites.forEach((site, index) => {
		const x = layout.left + index * cellWidth;
		layout.page.drawRectangle({
			x,
			y: headingBaseline - 2,
			width: 6,
			height: 6,
			color: colors[index % colors.length] ?? palette.teal,
		});
		const fullName = `${site.letter} · ${site.name}`;
		const label = truncateText(fullName, cellWidth - 14, (value) =>
			layout.measureText(value, 8.5, true),
		);
		layout.drawText(label, x + 10, headingBaseline - 1, {
			size: 8.5,
			bold: true,
			color: palette.ink,
		});
	});

	// Horizontal grid at 0, 50 and 100 with value labels.
	const ticks = [0, 50, 100];
	for (const tick of ticks) {
		const y = plotBottom + (tick / 100) * plotHeight;
		layout.page.drawLine({
			start: { x: plotLeft, y },
			end: { x: plotRight, y },
			thickness: tick === 0 ? 0.6 : 0.4,
			color: palette.line,
		});
		const label = fmtInteger(locale, tick);
		const labelWidth = layout.measureText(label, 7.5, false);
		layout.drawText(label, plotLeft - labelWidth - 4, y - 2.5, {
			size: 7.5,
			color: palette.muted,
		});
	}

	const axes: Array<{
		key: "demand" | "competition" | "access";
		label: string;
	}> = [
		{ key: "demand", label: copy.axisLabels.demand ?? "Demand" },
		{ key: "competition", label: copy.axisLabels.competition ?? "Competition" },
		{ key: "access", label: copy.axisLabels.access ?? "Access" },
	];
	const groupWidth = (plotRight - plotLeft) / axes.length;
	axes.forEach((axis, axisIndex) => {
		const center = plotLeft + groupWidth * (axisIndex + 0.5);
		const barWidth = Math.min(
			22,
			(groupWidth - 18) / Math.max(1, sites.length),
		);
		const gap = 4;
		const totalWidth =
			sites.length * barWidth + Math.max(0, sites.length - 1) * gap;
		const startX = center - totalWidth / 2;
		sites.forEach((site, siteIndex) => {
			const result = site.scoreResult;
			const value =
				result.percentiles?.[axis.key] ??
				result.pillarExplain?.[axis.key]?.percentileDisplay ??
				null;
			const x = startX + siteIndex * (barWidth + gap);
			if (typeof value === "number" && Number.isFinite(value)) {
				const clamped = Math.max(0, Math.min(100, value));
				const barHeight = (clamped / 100) * plotHeight;
				layout.page.drawRectangle({
					x,
					y: plotBottom,
					width: barWidth,
					height: Math.max(0.8, barHeight),
					color: colors[siteIndex % colors.length] ?? palette.teal,
				});
				const label = fmtNumber(locale, clamped, 1);
				const labelWidth = layout.measureText(label, 7.5, true);
				layout.drawText(
					label,
					Math.max(
						plotLeft,
						Math.min(plotRight - labelWidth, x + (barWidth - labelWidth) / 2),
					),
					plotBottom + barHeight + 3,
					{ size: 7.5, bold: true, color: palette.ink },
				);
			} else {
				const label = "—";
				const labelWidth = layout.measureText(label, 7.5, true);
				layout.drawText(
					label,
					x + (barWidth - labelWidth) / 2,
					plotBottom + 4,
					{
						size: 7.5,
						bold: true,
						color: palette.muted,
					},
				);
			}
		});
		const labelWidth = layout.measureText(axis.label, 8.5, true);
		layout.drawText(axis.label, center - labelWidth / 2, plotBottom - 12, {
			size: 8.5,
			bold: true,
			color: palette.muted,
		});
	});
	layout.cursorY = top - chartHeight - 4;
	layout.paragraph(copy.chartNote, {
		size: 8.5,
		color: palette.muted,
		gapAfter: 5,
	});
}

function weightedPoint(
	site: CompareSiteAnalysis,
	axis: "demand" | "competition" | "access",
): number | null {
	const explain = site.scoreResult.pillarExplain?.[axis];
	if (
		typeof explain?.weightedContributionDisplay === "number" &&
		Number.isFinite(explain.weightedContributionDisplay)
	)
		return explain.weightedContributionDisplay;
	const percentile = site.scoreResult.percentilesRaw?.[axis];
	const weight = explain?.weight ?? null;
	if (
		typeof percentile === "number" &&
		typeof weight === "number" &&
		Number.isFinite(percentile)
	)
		return (percentile * weight) / 100;
	return null;
}

function roadAccessText(
	site: CompareSiteAnalysis,
	copy: ReportCopy,
	locale: "vi" | "en",
): string {
	const result = site.scoreResult;
	const nearest = result.nearestMajorRoad;
	if (!nearest)
		return result.coverage?.roadsLoaded === false ? copy.roadNone : "—";
	return fillTemplate(copy.roadCell, {
		road: nearest.name || "—",
		meters: fmtInteger(locale, nearest.meters),
		main: fmtInteger(locale, result.main),
		local: fmtInteger(locale, result.local),
	});
}

function drawComparisonTable(
	layout: PdfLayout,
	sites: readonly CompareSiteAnalysis[],
	copy: ReportCopy,
	locale: "vi" | "en",
): void {
	const labelWidth = 122;
	const siteWidth =
		(layout.contentWidth - labelWidth) / Math.max(1, sites.length);
	const widths = [labelWidth, ...sites.map(() => siteWidth)];
	const headers = ["", ...sites.map((site) => `${site.letter} · ${site.name}`)];
	const cell = (value: number | null | undefined, digits = 1) =>
		fmtNumber(locale, value, digits);
	const rows: string[][] = [
		[
			`${copy.colCoords} (WGS84)`,
			...sites.map(
				({ coords }) => `${coords.lat.toFixed(6)}, ${coords.lon.toFixed(6)}`,
			),
		],
		[
			copy.rowOverall,
			...sites.map((site) => {
				const result = site.scoreResult;
				if (typeof result.score !== "number" || !Number.isFinite(result.score))
					return "—";
				const rankPart = site.rank !== null ? ` · #${site.rank}` : "";
				const tiePart = site.isTiedLeader ? ` · ${copy.tied}` : "";
				return `${cell(result.score)}${rankPart}${tiePart}`;
			}),
		],
		[copy.rowRaw, ...sites.map((site) => cell(site.scoreResult.scoreRaw, 2))],
		[
			copy.rowAxisDemand,
			...sites.map((site) =>
				cell(site.scoreResult.percentiles?.demand ?? null),
			),
		],
		[
			copy.rowAxisCompetition,
			...sites.map((site) =>
				cell(site.scoreResult.percentiles?.competition ?? null),
			),
		],
		[
			copy.rowAxisAccess,
			...sites.map((site) =>
				cell(site.scoreResult.percentiles?.access ?? null),
			),
		],
		[
			copy.rowWeightedDemand,
			...sites.map((site) => cell(weightedPoint(site, "demand"))),
		],
		[
			copy.rowWeightedCompetition,
			...sites.map((site) => cell(weightedPoint(site, "competition"))),
		],
		[
			copy.rowWeightedAccess,
			...sites.map((site) => cell(weightedPoint(site, "access"))),
		],
		[
			copy.rowCompetitors,
			...sites.map((site) => cell(site.scoreResult.countedCompetitorCount, 0)),
		],
		[
			copy.rowMatched,
			...sites.map((site) => cell(site.scoreResult.matchedPoiCount, 0)),
		],
		[
			copy.rowBroad,
			...sites.map((site) => cell(site.scoreResult.broadGroupCount, 0)),
		],
		[
			copy.rowAllPoi,
			...sites.map((site) => cell(site.scoreResult.coverage?.totalPois, 0)),
		],
		[
			copy.rowEstablishments,
			...sites.map((site) => cell(site.scoreResult.establishments, 0)),
		],
		[copy.rowRoad, ...sites.map((site) => roadAccessText(site, copy, locale))],
		[
			copy.rowDensity,
			...sites.map((site) =>
				cell(site.scoreResult.residentProxy?.weightedDensityPerKm2 ?? null, 0),
			),
		],
		[
			copy.rowWarnings,
			...sites.map((site) => {
				const warnings = (site.warnings ?? [])
					.map((warning) => warning.message?.[locale])
					.filter((message): message is string => Boolean(message));
				return warnings.length ? warnings.join("; ") : copy.warningNone;
			}),
		],
	];
	layout.table(headers, rows, widths, { fontSize: 9 });
	layout.paragraph(copy.dashNote, {
		size: 8.5,
		color: layout.palette.muted,
		gapAfter: 5,
	});
}

function drawFinanceBlock(
	layout: PdfLayout,
	snapshot: ReportSnapshot,
	copy: ReportCopy,
): void {
	if (!snapshot.includeFinance) return;
	const locale = snapshot.locale;
	layout.ensure(46);
	layout.heading(copy.financeTitle, 3);
	layout.paragraph(copy.financeNote, {
		size: 8.5,
		color: layout.palette.muted,
		gapAfter: 2,
	});
	const conflict = snapshot.analysis.verdict.financeConflict;
	const note = conflict?.note?.[locale];
	if (!conflict || conflict.status === "missing" || !note) {
		layout.paragraph(copy.financeMissing, {
			size: 10,
			color: layout.palette.muted,
			gapAfter: 4,
		});
		return;
	}
	const status =
		copy.financeStatus[conflict.status] ?? conflict.status ?? copy.noData;
	const metric = copy.financeMetric[conflict.metric] ?? conflict.metric ?? "—";
	const line = fillTemplate(copy.financeLine, {
		status,
		metric,
		location: conflict.locationLeader ?? "—",
		finance: conflict.financeLeader ?? "—",
		note,
	});
	layout.paragraph(line, { size: 10, color: layout.palette.ink, gapAfter: 4 });
}

function drawComparison(
	layout: PdfLayout,
	snapshot: ReportSnapshot,
	copy: ReportCopy,
): void {
	const analysis = snapshot.analysis;
	if (!snapshot.includeComparison || analysis.sites.length === 0) return;
	const locale = snapshot.locale;
	const sites = analysis.sites.slice(0, 3);
	layout.ensure(300);
	layout.heading(copy.comparison, 2);
	const radiusLabel =
		Number.isFinite(analysis.radiusKm) && analysis.radiusKm > 0
			? formatRadius(locale, analysis.radiusKm)
			: copy.noData;
	const intro = fillTemplate(copy.comparisonIntro, {
		industry: analysis.industryLabel?.[locale] ?? copy.noData,
		radius: radiusLabel,
		weights: analysis.weightsLabel || weightsValue(snapshot, copy, locale),
		reference: analysis.referenceSize
			? fmtInteger(locale, analysis.referenceSize)
			: copy.noData,
		dataset: analysis.dataVersion || copy.noData,
		formula: analysis.formulaVersion || copy.noData,
	});
	layout.paragraph(intro, {
		size: 10,
		color: layout.palette.muted,
		gapAfter: 3,
	});
	layout.paragraph(
		fillTemplate(copy.weightsValue, {
			demand: fmtNumber(locale, analysis.weights.demand, 1),
			competition: fmtNumber(locale, analysis.weights.competition, 1),
			access: fmtNumber(locale, analysis.weights.access, 1),
			sum: fmtNumber(
				locale,
				analysis.weights.demand +
					analysis.weights.competition +
					analysis.weights.access,
				1,
			),
		}),
		{ size: 10, color: layout.palette.muted, gapAfter: 4 },
	);
	layout.ensure(165);
	drawComparisonChart(layout, sites, copy, locale);
	layout.ensure(120);
	drawComparisonTable(layout, sites, copy, locale);

	// Verdict + caveats, including ties and missing axes.
	const verdict = analysis.verdict;
	if (verdict) {
		const headline = verdict.headline?.[locale];
		if (headline) {
			layout.paragraph(`${copy.verdictLabel}: ${headline}`, {
				size: 10,
				bold: true,
				color: layout.palette.tealDark,
				gapAfter: 2,
			});
		}
		if (verdict.state === "tie") {
			layout.paragraph(
				fillTemplate(copy.verdictTie, {
					letters: verdict.tiedLeaders
						.map((leader) => `${leader.letter} (${leader.name})`)
						.join(", "),
				}),
				{ size: 10, color: layout.palette.gold, gapAfter: 3 },
			);
		} else if (
			verdict.state === "uncomparable" ||
			verdict.state === "roads-unloaded" ||
			verdict.state === "invalid-weights"
		) {
			layout.paragraph(copy.verdictUncomparable, {
				size: 10,
				color: layout.palette.gold,
				gapAfter: 3,
			});
		}
		for (const missing of verdict.missingAxesBySite ?? []) {
			if (!missing.axes?.length) continue;
			const remediation = missing.remediation?.[locale];
			layout.paragraph(
				`${fillTemplate(copy.missingAxesLine, {
					letter: missing.letter,
					axes: missing.axes
						.map((axis) => copy.axisLabels[axis] ?? axis)
						.join(", "),
				})}${remediation ? ` — ${remediation}` : ""}`,
				{ size: 10, color: layout.palette.muted, gapAfter: 2 },
			);
		}
		const bullets = verdict.bullets?.[locale] ?? [];
		if (bullets.length > 0) {
			layout.bullets(bullets, { size: 10, gapAfter: 4 });
		}
	}

	const wins = analysis.matrix?.winsBySite ?? [];
	if (wins.length > 0) {
		const winsText = wins
			.map((entry) =>
				fillTemplate(copy.winsLine, {
					letter: entry.letter,
					wins: fmtInteger(locale, entry.wins),
					ties: fmtInteger(locale, entry.ties),
				}),
			)
			.join(" · ");
		layout.paragraph(
			fillTemplate(copy.sensitivityLine, {
				valid: fmtInteger(locale, analysis.matrix.validConfigs),
				total: fmtInteger(locale, analysis.matrix.totalConfigs),
				wins: winsText,
			}),
			{ size: 10, color: layout.palette.muted, gapAfter: 6 },
		);
	}

	drawFinanceBlock(layout, snapshot, copy);
}

function fmtVnd(locale: "vi" | "en", value: number | null | undefined): string {
	if (typeof value !== "number" || !Number.isFinite(value)) return "—";
	return `${fmtInteger(locale, value)} ₫`;
}

type TornadoRow = {
	field: string;
	lowerDeltaVnd: number | null;
	upperDeltaVnd: number | null;
	impact: number;
};

function drawTornadoChart(
	layout: PdfLayout,
	snapshot: ReportSnapshot,
	rows: readonly TornadoRow[],
	shockPct: number | undefined,
	siteLabel: string,
	copy: ReportCopy,
): void {
	if (!snapshot.includeFinance) return;
	const validRows = [...rows]
		.filter(
			(row) =>
				(typeof row.lowerDeltaVnd === "number" &&
					Number.isFinite(row.lowerDeltaVnd)) ||
				(typeof row.upperDeltaVnd === "number" &&
					Number.isFinite(row.upperDeltaVnd)),
		)
		.sort((a, b) => (b.impact || 0) - (a.impact || 0));
	if (validRows.length === 0) return;

	const locale = snapshot.locale;
	const palette = layout.palette;
	const shockText = fmtNumber(
		locale,
		typeof shockPct === "number" && Number.isFinite(shockPct) ? shockPct : 20,
		0,
	);
	const rowHeight = 20;
	const barHeight = 11;
	const headerHeight = 28;
	const axisFooterHeight = 18;
	const totalHeight =
		headerHeight + validRows.length * rowHeight + axisFooterHeight;

	layout.ensure(totalHeight + 16);

	const title = fillTemplate(copy.tornadoTitle, {
		site: siteLabel || "—",
		shock: shockText,
	});
	layout.paragraph(title, {
		size: 9.2,
		bold: true,
		color: palette.tealDark,
		gapAfter: 2,
	});

	let maxAbs = 0;
	for (const row of validRows) {
		if (
			typeof row.lowerDeltaVnd === "number" &&
			Number.isFinite(row.lowerDeltaVnd)
		) {
			maxAbs = Math.max(maxAbs, Math.abs(row.lowerDeltaVnd));
		}
		if (
			typeof row.upperDeltaVnd === "number" &&
			Number.isFinite(row.upperDeltaVnd)
		) {
			maxAbs = Math.max(maxAbs, Math.abs(row.upperDeltaVnd));
		}
	}
	if (maxAbs <= 0) maxAbs = 1;

	const labelColWidth = 112;
	const valuePad = 62;
	const plotLeft = layout.left + labelColWidth + valuePad;
	const plotRight = layout.left + layout.contentWidth - valuePad;
	const plotWidth = Math.max(80, plotRight - plotLeft);
	const halfWidth = plotWidth / 2;
	const zeroX = plotLeft + halfWidth;

	const chartTop = layout.cursorY;
	const chartBottom = chartTop - validRows.length * rowHeight;

	// Center zero axis
	layout.page.drawLine({
		start: { x: zeroX, y: chartTop + 2 },
		end: { x: zeroX, y: chartBottom - 2 },
		thickness: 0.7,
		color: palette.muted,
	});

	validRows.forEach((row, index) => {
		const rowTop = chartTop - index * rowHeight;
		const barY = rowTop - (rowHeight + barHeight) / 2;
		const labelY = barY + 2.5;

		// Faint horizontal guide per row
		layout.page.drawLine({
			start: { x: plotLeft, y: rowTop - rowHeight },
			end: { x: plotRight, y: rowTop - rowHeight },
			thickness: 0.25,
			color: palette.line,
		});

		const rawLabel = copy.tornadoFields[row.field] ?? row.field;
		const truncatedLabel = truncateText(rawLabel, labelColWidth - 6, (value) =>
			layout.measureText(value, 8, false),
		);
		layout.drawText(truncatedLabel, layout.left, labelY, {
			size: 8,
			color: palette.ink,
		});

		const drawDeltaBar = (delta: number) => {
			if (!Number.isFinite(delta) || delta === 0) return;
			const barWidth = Math.max(
				1,
				(Math.min(Math.abs(delta), maxAbs) / maxAbs) * halfWidth,
			);
			const isPositive = delta > 0;
			const x = isPositive ? zeroX : zeroX - barWidth;
			layout.page.drawRectangle({
				x,
				y: barY,
				width: barWidth,
				height: barHeight,
				color: isPositive ? palette.teal : palette.gold,
			});
			const sign = isPositive ? "+" : "";
			const valText = `${sign}${fmtVnd(locale, delta)}`;
			const textWidth = layout.measureText(valText, 6.8, false);
			const textX = isPositive
				? Math.min(layout.right - textWidth, x + barWidth + 3)
				: Math.max(layout.left + labelColWidth, x - textWidth - 3);
			layout.drawText(valText, textX, labelY + 0.5, {
				size: 6.8,
				color: isPositive ? palette.tealDark : palette.gold,
			});
		};

		if (
			typeof row.lowerDeltaVnd === "number" &&
			Number.isFinite(row.lowerDeltaVnd)
		) {
			drawDeltaBar(row.lowerDeltaVnd);
		}
		if (
			typeof row.upperDeltaVnd === "number" &&
			Number.isFinite(row.upperDeltaVnd)
		) {
			drawDeltaBar(row.upperDeltaVnd);
		}
	});

	// Zero label at axis bottom
	const zeroLabel = "0 ₫";
	const zeroLabelWidth = layout.measureText(zeroLabel, 7, false);
	layout.drawText(zeroLabel, zeroX - zeroLabelWidth / 2, chartBottom - 11, {
		size: 7,
		color: palette.muted,
	});

	layout.cursorY = chartBottom - axisFooterHeight;
	layout.paragraph(fillTemplate(copy.tornadoNote, { shock: shockText }), {
		size: 7.8,
		color: palette.muted,
		gapAfter: 6,
	});
}

function formatEvidenceStatusLabel(
	status: string,
	locale: "vi" | "en",
): string {
	const labels: Record<"vi" | "en", Record<string, string>> = {
		vi: {
			ok: "Đạt",
			verified: "Đã xác minh",
			thin_sample: "Mẫu mỏng",
			not_collected: "Chưa khảo sát",
			missing_layer: "Thiếu lớp",
			zero_recorded: "0 ghi nhận",
			scenario: "Kịch bản",
		},
		en: {
			ok: "OK",
			verified: "Verified",
			thin_sample: "Thin sample",
			not_collected: "Not collected",
			missing_layer: "Missing layer",
			zero_recorded: "Zero recorded",
			scenario: "Scenario",
		},
	};
	return (
		labels[locale][status] ??
		(status ? (locale === "vi" ? "Cần rà soát" : "Needs review") : "—")
	);
}

function evidenceGroupLabel(group: string, locale: "vi" | "en"): string {
	const labels = {
		vi: {
			territory_population: "Địa bàn và dân số",
			demand: "Địa bàn và dân số",
			competitor_price: "Đối thủ và giá",
			site_operations: "Mặt bằng và vận hành",
			customer: "Khách hàng",
		},
		en: {
			territory_population: "Territory and population",
			demand: "Territory and population",
			competitor_price: "Competitors and prices",
			site_operations: "Site and operations",
			customer: "Customers",
		},
	};
	return (
		labels[locale][group as keyof (typeof labels)["vi"]] ??
		(locale === "vi" ? "Khác" : "Other")
	);
}

function reasonCodeLabel(code: string, locale: "vi" | "en"): string {
	const labels = {
		vi: {
			verified_demand: "Đã xác minh nhu cầu",
			capacity_below_break_even: "Công suất thấp hơn điểm hòa vốn",
			missing_required_data: "Thiếu dữ liệu bắt buộc",
			invalid_scenario: "Kịch bản không hợp lệ",
			nonpositive_contribution: "Biên đóng góp không dương",
			access_constraint: "Hạn chế tiếp cận",
			missing_capacity_or_confirmed_rent:
				"Thiếu công suất hoặc giá thuê đã xác nhận",
			operational_evidence_missing: "Thiếu bằng chứng vận hành",
			checks_passed: "Đã đạt các bước kiểm tra",
			demand_below_break_even: "Nhu cầu thấp hơn điểm hòa vốn",
			thin_sample: "Mẫu mỏng",
			top5_candidate: "Mốc thuộc danh sách Top 5",
		},
		en: {
			verified_demand: "Demand verified",
			capacity_below_break_even: "Capacity below break-even",
			missing_required_data: "Required data missing",
			invalid_scenario: "Invalid scenario",
			nonpositive_contribution: "Non-positive contribution margin",
			access_constraint: "Access constraint",
			missing_capacity_or_confirmed_rent: "Capacity or confirmed rent missing",
			operational_evidence_missing: "Operational evidence missing",
			checks_passed: "Checks passed",
			demand_below_break_even: "Demand below break-even",
			thin_sample: "Thin sample",
			top5_candidate: "Top 5 candidate",
		},
	};
	return (
		labels[locale][code as keyof (typeof labels)["vi"]] ??
		(locale === "vi" ? "Cần rà soát" : "Needs review")
	);
}

function drawResearchAppendix(
	layout: PdfLayout,
	snapshot: ReportSnapshot,
	copy: ReportCopy,
	dateText: string,
): void {
	if (!snapshot.researchAddon) return;
	const addon =
		!snapshot.includeFinance && snapshot.researchAddon.financeIncluded
			? scrubResearchAddonFinance(snapshot.researchAddon, false)
			: snapshot.researchAddon;
	const locale = snapshot.locale;
	const siteRef = (id: string) =>
		snapshot.analysis.sites.find(
			({ coords }) =>
				id === [coords.lon.toFixed(6), coords.lat.toFixed(6)].join(","),
		)?.letter ?? id;
	const yesNo = (flag: boolean) => (flag ? copy.yes : copy.no);
	const shortlistLabel = (action: string | null | undefined) => {
		if (!action) return "—";
		return copy.researchShortlistLabels[action] ?? action;
	};

	layout.ensure(60);
	layout.heading(copy.researchAppendixTitle, 2);

	// 1. Six shared questions
	layout.heading(copy.researchQuestionsTitle, 3);
	const questionRows: Array<[string, string]> = Object.entries(
		addon.sixQuestions,
	).map(([question, answer]) => [question, answer || copy.noData]);
	if (questionRows.length > 0) {
		layout.definitionList(questionRows);
	} else {
		layout.paragraph(copy.noData, { size: 9, color: layout.palette.muted });
	}

	// 2. Four-pillar evidence table
	layout.ensure(50);
	layout.heading(copy.researchEvidenceTitle, 3);
	if (addon.evidenceTable.length === 0) {
		layout.paragraph(copy.researchEvidenceEmpty, {
			size: 9,
			color: layout.palette.muted,
			gapAfter: 4,
		});
	} else {
		const evidenceHeaders = [...copy.researchEvidenceCols];
		const evidenceWidths = [32, 76, 110, 102, 75, 115];
		const evidenceRows = addon.evidenceTable.map((row) => {
			const formattedVal =
				row.value === null || row.value === undefined
					? "—"
					: typeof row.value === "number"
						? `${fmtNumber(locale, row.value, 2)}${row.unit ? ` ${row.unit}` : ""}`
						: `${row.value}${row.unit ? ` ${row.unit}` : ""}`;
			return [
				row.siteId === "scope"
					? locale === "vi"
						? "TP Huế"
						: "City"
					: siteRef(row.siteId) || "—",
				evidenceGroupLabel(row.group, locale),
				[
					row.label,
					row.spatialScope,
					row.period === row.sourceDate ? null : row.period,
				]
					.filter(Boolean)
					.join(" · ") || "—",
				row.status === "thin_sample"
					? `${formatEvidenceStatusLabel(row.status, locale)} · ${formattedVal}`
					: formattedVal,
				formatEvidenceStatusLabel(row.status, locale),
				[
					row.source,
					row.sourceDate,
					row.sampleSize == null ? null : `n=${row.sampleSize}`,
					row.caveat,
				]
					.filter(Boolean)
					.join(" · ") || "—",
			];
		});
		layout.table(evidenceHeaders, evidenceRows, evidenceWidths, {
			fontSize: 8.2,
			headerFontSize: 8.2,
		});
	}

	// 3. Shortlist & candidate decisions
	layout.ensure(50);
	layout.heading(copy.researchDecisionsTitle, 3);
	const sl = addon.shortlistSummary;
	const slLine = fillTemplate(copy.researchShortlistSummary, {
		keep: fmtInteger(locale, sl.keep),
		defer: fmtInteger(locale, sl.defer),
		reject: fmtInteger(locale, sl.reject),
	});
	layout.paragraph(
		sl.deferAll ? `${slLine} · ${copy.researchDeferAll}` : slLine,
		{
			size: 9,
			bold: true,
			color: sl.deferAll ? layout.palette.gold : layout.palette.tealDark,
			gapAfter: 3,
		},
	);
	if (addon.candidateDecisions.length === 0) {
		layout.paragraph(copy.researchDecisionsEmpty, {
			size: 9,
			color: layout.palette.muted,
			gapAfter: 4,
		});
	} else {
		const decisionHeaders = [...copy.researchDecisionCols];
		const decisionWidths = [86, 44, 58, 172, 150];
		const decisionRows = addon.candidateDecisions.map((candidate) => {
			const siteDisplay = candidate.label ? candidate.label : candidate.siteId;
			const rankDisplay =
				candidate.geographicRank === null
					? "—"
					: `#${candidate.geographicRank}`;
			const reasons =
				candidate.reasonCodes.length > 0
					? ` [${candidate.reasonCodes.map((code) => reasonCodeLabel(code, locale)).join(", ")}]`
					: "";
			return [
				siteDisplay,
				rankDisplay,
				shortlistLabel(candidate.shortlistAction),
				`${candidate.scenarioConclusion || "—"}${reasons}`,
				candidate.nextAction || "—",
			];
		});
		layout.table(decisionHeaders, decisionRows, decisionWidths, {
			fontSize: 8.2,
			headerFontSize: 8.2,
		});
	}

	// 4. Verification quality, limitations & data dates (separate from export timestamp)
	layout.ensure(50);
	layout.heading(copy.researchVerificationTitle, 3);
	const vs = addon.verificationSummary;
	layout.paragraph(
		fillTemplate(copy.researchVerificationLine, {
			verified: fmtInteger(locale, vs.verifiedCount),
			pending: fmtInteger(locale, vs.pendingCount),
			disputed: fmtInteger(locale, vs.disputedCount),
			note: vs.note || copy.noData,
		}),
		{ size: 9, color: layout.palette.ink, gapAfter: 3 },
	);
	if (addon.limitations.length > 0) {
		layout.bullets([...addon.limitations], { size: 9, gapAfter: 3 });
	}
	const dateEntries = Object.entries(addon.dataDates ?? {});
	layout.paragraph(
		fillTemplate(copy.researchDataDatesLabel, { exportDate: dateText }),
		{ size: 9, bold: true, color: layout.palette.muted, gapAfter: 2 },
	);
	if (dateEntries.length === 0) {
		layout.paragraph(copy.researchDataDatesEmpty, {
			size: 8.5,
			color: layout.palette.muted,
			gapAfter: 4,
		});
	} else {
		layout.definitionList(
			dateEntries.map(([source, value]) => [source, value || copy.noData]),
		);
	}

	// 5. Before/after decision diff & outcome tracking
	layout.ensure(50);
	layout.heading(copy.researchHistoryTitle, 3);
	if (addon.weightVersionNote) {
		layout.paragraph(
			fillTemplate(copy.researchWeightVersion, {
				note: addon.weightVersionNote,
			}),
			{ size: 9, color: layout.palette.muted, gapAfter: 2 },
		);
	}
	if (addon.historyDiff) {
		const diff = addon.historyDiff;
		layout.paragraph(
			fillTemplate(copy.researchDiffSummary, {
				sites: diff.changedSiteIds.join(", ") || copy.none,
				scope: yesNo(diff.scopeChanged),
				weights: yesNo(diff.weightsChanged),
				dataset: yesNo(diff.datasetChanged),
				formula: yesNo(diff.formulaChanged),
			}),
			{ size: 9, color: layout.palette.ink, gapAfter: 2 },
		);
		if (diff.recommendationUnchanged && diff.unchangedReason) {
			layout.paragraph(
				`${copy.researchDiffUnchanged}: ${diff.unchangedReason}`,
				{ size: 8.5, color: layout.palette.muted, gapAfter: 2 },
			);
		}
		if (diff.comparabilityWarning) {
			layout.paragraph(
				fillTemplate(copy.researchDiffWarning, {
					warning: diff.comparabilityWarning,
				}),
				{ size: 8.5, color: layout.palette.gold, gapAfter: 2 },
			);
		}
		if (diff.siteDiffs.length > 0) {
			const diffHeaders = [...copy.researchDiffCols];
			const diffWidths = [86, 86, 98, 240];
			const diffRows = diff.siteDiffs.map((item) => {
				const siteLabel = item.label ? item.label : item.siteId;
				const gisPair = `${item.gisScoreBefore === null ? "—" : fmtNumber(locale, item.gisScoreBefore, 1)} -> ${item.gisScoreAfter === null ? "—" : fmtNumber(locale, item.gisScoreAfter, 1)}`;
				const slPair = `${shortlistLabel(item.shortlistBefore)} -> ${shortlistLabel(item.shortlistAfter)}`;
				const recPair = `${item.recommendationBefore ?? "—"} -> ${item.recommendationAfter ?? "—"}`;
				return [siteLabel, gisPair, slPair, recPair];
			});
			layout.table(diffHeaders, diffRows, diffWidths, {
				fontSize: 8.2,
				headerFontSize: 8.2,
			});
		}
	}

	const outcome = addon.outcomeSummary;
	layout.paragraph(
		fillTemplate(copy.researchOutcomeLine, {
			count: fmtInteger(locale, outcome.count),
			mode: copy.researchOutcomeModes[outcome.mode] ?? outcome.mode,
		}),
		{ size: 9, color: layout.palette.ink, gapAfter: 2 },
	);
	if (outcome.items.length > 0) {
		const outcomeHeaders = [...copy.researchOutcomeCols];
		const outcomeWidths = [110, 90, 68, 242];
		const outcomeRows = outcome.items.map((item) => [
			`${siteRef(item.siteId)} (${item.period})`,
			copy.researchOutcomeStatuses[item.status] ?? item.status,
			yesNo(item.zeroOrderRecorded),
			item.assumptionsToReview.length > 0
				? item.assumptionsToReview.join("; ")
				: "—",
		]);
		layout.table(outcomeHeaders, outcomeRows, outcomeWidths, {
			fontSize: 8.2,
			headerFontSize: 8.2,
		});
	}

	let financeHeadingPrinted = false;
	if (
		snapshot.includeFinance &&
		addon.financeIncluded &&
		addon.siteFinance?.length
	) {
		layout.heading(copy.researchFinanceTitle, 3);
		financeHeadingPrinted = true;
		for (const f of addon.siteFinance) {
			// Site heading, eleven single-line rows and the final list gap.
			layout.ensure(195);
			layout.paragraph(f.label, { size: 10, bold: true });
			layout.definitionList(
				[
					[
						locale === "vi"
							? "Giá áp dụng (đ/đơn)"
							: "Applied price (VND/order)",
						fmtVnd(locale, f.priceVnd),
					],
					[copy.researchFinanceRent, fmtVnd(locale, f.monthlyRentVnd)],
					[copy.researchFinanceFixed, fmtVnd(locale, f.fixedCostVnd)],
					[
						copy.researchFinanceVariable,
						fmtVnd(locale, f.variableCostPerOrderVnd),
					],
					[
						locale === "vi"
							? "Hòa vốn (đơn/tháng · đơn/ngày)"
							: "Break-even (monthly · daily orders)",
						fmtNumber(locale, f.breakEvenOrdersPerMonth, 0) +
							" · " +
							fmtNumber(locale, f.breakEvenOrdersPerDay, 0),
					],
					[
						locale === "vi" ? "Nhu cầu (đơn/tháng)" : "Demand (orders/month)",
						fmtNumber(locale, f.demand, 2),
					],
					[
						locale === "vi" ? "TAM (đ/tháng)" : "TAM (VND/month)",
						fmtVnd(locale, f.tamVnd),
					],
					[
						locale === "vi" ? "SAM (đ/tháng)" : "SAM (VND/month)",
						fmtVnd(locale, f.samVnd),
					],
					[
						locale === "vi" ? "SOM (đ/tháng)" : "SOM (VND/month)",
						fmtVnd(locale, f.somVnd),
					],
					[
						locale === "vi"
							? "Số đơn có thể bán/tháng"
							: "Sellable orders/month",
						fmtNumber(locale, f.sellableOrdersPerMonth, 2),
					],
					[
						locale === "vi"
							? "Chênh lệch sau định phí (đ/tháng)"
							: "Monthly surplus (VND)",
						fmtVnd(locale, f.surplus),
					],
				],
				{ labelWidth: 175 },
			);
			if (f.sensitivity?.length) {
				drawTornadoChart(
					layout,
					snapshot,
					f.sensitivity,
					f.sensitivityShockPct,
					f.label,
					copy,
				);
			}
		}
	}
	// 6. Optional finance summary — strictly gated by includeFinance AND addon.financeIncluded
	if (
		snapshot.includeFinance === true &&
		addon.financeIncluded &&
		addon.financeSummary
	) {
		layout.ensure(46);
		if (!financeHeadingPrinted) {
			layout.heading(copy.researchFinanceTitle, 3);
		}
		const fin = addon.financeSummary;
		layout.definitionList([
			[copy.researchFinanceRent, fmtVnd(locale, fin.monthlyRentVnd)],
			[copy.researchFinanceFixed, fmtVnd(locale, fin.fixedCostVnd)],
			[
				copy.researchFinanceVariable,
				fmtVnd(locale, fin.variableCostPerOrderVnd),
			],
			[
				copy.researchFinanceBreakEven,
				fmtNumber(locale, fin.breakEvenOrdersPerDay, 1),
			],
		]);
	}
}

function drawConclusion(
	layout: PdfLayout,
	snapshot: ReportSnapshot,
	copy: ReportCopy,
	dateText: string,
): void {
	const analysis = snapshot.analysis;
	const locale = snapshot.locale;
	const top = snapshot.top;
	layout.heading(copy.conclusion, 2);
	layout.ensure(40);
	if (snapshot.includeComparison && analysis.sites.length > 0) {
		layout.paragraph(copy.orderingComparison, { size: 10, gapAfter: 3 });
	}
	if (top) {
		layout.paragraph(copy.orderingTop, { size: 10, gapAfter: 3 });
		if (top.minDistanceM > 0) {
			layout.paragraph(copy.orderingDiversity, { size: 10, gapAfter: 3 });
		}
	}
	layout.paragraph(copy.fieldChecks, {
		size: 10,
		bold: true,
		color: layout.palette.tealDark,
		gapAfter: 6,
	});

	drawResearchAppendix(layout, snapshot, copy, dateText);

	if (!snapshot.includeMethod) {
		layout.paragraph(copy.fontCredit, {
			size: 8.5,
			color: layout.palette.muted,
			gapAfter: 4,
		});
		return;
	}

	layout.heading(copy.methodTitle, 2);
	layout.heading(copy.methodConfig, 3);
	const weights = analysis.weights;
	layout.definitionList([
		[copy.fieldIndustry, analysis.industryLabel?.[locale] ?? copy.noData],
		[
			copy.fieldRadius,
			Number.isFinite(analysis.radiusKm) && analysis.radiusKm > 0
				? formatRadius(locale, analysis.radiusKm)
				: copy.noData,
		],
		[copy.fieldWeights, weightsValue(snapshot, copy, locale)],
		[copy.fieldDataset, analysis.dataVersion || copy.noData],
		[copy.fieldFormula, analysis.formulaVersion || copy.noData],
		[
			copy.fieldReference,
			referenceLabel(analysis.referenceUnit, locale, copy.noData),
		],
		[copy.fieldTerm, analysis.competitorTermLabel?.[locale] ?? copy.noData],
	]);
	layout.heading(copy.methodFormulaTitle, 3);
	layout.paragraph(
		fillTemplate(copy.formulaLine, {
			d: fmtNumber(locale, weights.demand, 1),
			c: fmtNumber(locale, weights.competition, 1),
			a: fmtNumber(locale, weights.access, 1),
		}),
		{ size: 10, bold: true, gapAfter: 2 },
	);
	layout.paragraph(copy.formulaNote, {
		size: 10,
		color: layout.palette.muted,
		gapAfter: 2,
	});
	layout.paragraph(
		fillTemplate(copy.sampleNote, {
			size: fmtInteger(locale, analysis.referenceSize),
			unit: referenceLabel(analysis.referenceUnit, locale, copy.noData),
		}),
		{ size: 10, color: layout.palette.muted, gapAfter: 2 },
	);
	layout.paragraph(copy.missingNote, {
		size: 10,
		color: layout.palette.muted,
		gapAfter: 5,
	});

	layout.heading(copy.limitsTitle, 3);
	const limitItems = [...copy.limits];
	if (top) {
		const thinNames = sortedTopSites(snapshot)
			.filter((site) => site.result.thinSample)
			.map((site) => site.name);
		if (thinNames.length > 0) {
			limitItems.push(
				fillTemplate(copy.limitThinSites, { names: thinNames.join(", ") }),
			);
		}
		limitItems.push(
			fillTemplate(copy.limitTopCounts, {
				valid: fmtInteger(locale, top.valid),
				scored: fmtInteger(locale, top.scored),
				eligible: fmtInteger(locale, top.eligible),
				skipped: fmtInteger(locale, top.skipped),
			}),
		);
		const rejections = Object.entries(top.rejected)
			.filter(
				([key, count]) =>
					!key.startsWith("reason:") && !key.startsWith("axis:") && count > 0,
			)
			.sort(([left], [right]) => left.localeCompare(right));
		if (rejections.length > 0) {
			limitItems.push(
				fillTemplate(copy.limitRejected, {
					reasons: rejections
						.map(
							([reason, count]) =>
								`${rejectedReasonLabel(reason, locale)} ${fmtInteger(locale, count)}`,
						)
						.join("; "),
				}),
			);
		}
	}
	layout.bullets(limitItems, { size: 10, gapAfter: 5 });

	layout.heading(copy.sourcesTitle, 3);
	layout.bullets(
		copy.sources.map((source) => `${source.label} — ${source.license}`),
		{ size: 10, gapAfter: 4 },
	);
	layout.paragraph(copy.fontCredit, {
		size: 8.5,
		color: layout.palette.muted,
		gapAfter: 4,
	});
}

function drawPageFurniture(
	layout: PdfLayout,
	snapshot: ReportSnapshot,
	copy: ReportCopy,
	dateText: string,
): void {
	const palette = layout.palette;
	const fonts = layout.fonts;
	const total = layout.pages.length;
	layout.pages.forEach((page, index) => {
		const footerY = 18;
		page.drawLine({
			start: { x: layout.left, y: footerY + 9 },
			end: { x: layout.right, y: footerY + 9 },
			thickness: 0.4,
			color: palette.line,
		});
		page.drawText(copy.brand, {
			x: layout.left,
			y: footerY,
			size: 8,
			font: fonts.regular,
			color: palette.muted,
		});
		const dateWidth = fonts.regular.widthOfTextAtSize(dateText, 8);
		page.drawText(dateText, {
			x: (A4_PAGE.width - dateWidth) / 2,
			y: footerY,
			size: 8,
			font: fonts.regular,
			color: palette.muted,
		});
		const pageLabel = `${copy.page} ${index + 1} / ${total}`;
		const pageLabelWidth = fonts.regular.widthOfTextAtSize(pageLabel, 8);
		page.drawText(pageLabel, {
			x: layout.right - pageLabelWidth,
			y: footerY,
			size: 8,
			font: fonts.regular,
			color: palette.muted,
		});
		if (index > 0) {
			const headerY = A4_PAGE.height - 26;
			page.drawLine({
				start: { x: layout.left, y: headerY - 7 },
				end: { x: layout.right, y: headerY - 7 },
				thickness: 0.4,
				color: palette.line,
			});
			const headerTitle = truncateText(
				snapshot.title || copy.brand,
				layout.contentWidth - 140,
				(value) => fonts.regular.widthOfTextAtSize(value, 8),
			);
			page.drawText(headerTitle, {
				x: layout.left,
				y: headerY,
				size: 8,
				font: fonts.regular,
				color: palette.muted,
			});
			const stamp = truncateText(copy.documentTitle, 130, (value) =>
				fonts.regular.widthOfTextAtSize(value, 8),
			);
			const stampWidth = fonts.regular.widthOfTextAtSize(stamp, 8);
			page.drawText(stamp, {
				x: layout.right - stampWidth,
				y: headerY,
				size: 8,
				font: fonts.regular,
				color: palette.muted,
			});
		}
	});
}

async function renderReport(
	layout: PdfLayout,
	snapshot: ReportSnapshot,
	date: Date,
): Promise<void> {
	const copy = REPORT_COPY[snapshot.locale] ?? REPORT_COPY.vi;
	const locale = snapshot.locale;
	const dateText = formatExportDate(date, locale);
	const industryName =
		snapshot.analysis.industryLabel?.[locale] ??
		(snapshot.analysis.industry ? snapshot.analysis.industry : copy.noData);
	const radiusKm = Number.isFinite(snapshot.analysis.radiusKm)
		? snapshot.analysis.radiusKm
		: (snapshot.top?.radiusKm ?? 0);

	drawCover(layout, snapshot, copy, dateText);
	drawSummary(layout, snapshot, copy, dateText, industryName, radiusKm);
	await drawMapSection(layout, snapshot, copy);
	drawRecommendations(layout, snapshot, copy);
	drawComparison(layout, snapshot, copy);
	drawConclusion(layout, snapshot, copy, dateText);
	drawPageFurniture(layout, snapshot, copy, dateText);
}

/**
 * Build the complete PDF bytes. Exported so tests and future callers can
 * verify real `%PDF-` output without a browser download.
 */
export async function buildReportPdf(
	snapshot: ReportSnapshot,
	fonts: ReportPdfFonts,
): Promise<Uint8Array> {
	const [pdfLib, fontkitModule] = await Promise.all([
		import("pdf-lib"),
		import("@pdf-lib/fontkit"),
	]);
	const fontkit = ((fontkitModule as { default?: unknown }).default ??
		fontkitModule) as Fontkit;
	const doc = await pdfLib.PDFDocument.create();
	doc.registerFontkit(fontkit);
	const regular = await doc.embedFont(fonts.regular, { subset: true });
	const bold = await doc.embedFont(fonts.bold, { subset: true });
	const date = asDate(snapshot.createdAt);
	const copy = REPORT_COPY[snapshot.locale] ?? REPORT_COPY.vi;
	const title = snapshot.title || copy.documentTitle;
	doc.setTitle(title);
	doc.setAuthor(copy.brand);
	doc.setSubject(copy.documentTitle);
	doc.setCreator("ECOM · Huế Market Research");
	doc.setProducer("ECOM · pdf-lib");
	doc.setCreationDate(date);
	doc.setModificationDate(date);
	const palette = createPalette(pdfLib.rgb);
	const layout = new PdfLayout(doc, { regular, bold }, palette);
	await renderReport(layout, snapshot, date);
	return doc.save();
}

let cachedFonts: Promise<ReportPdfFonts> | null = null;

async function fetchFont(url: string): Promise<Uint8Array> {
	const response = await fetch(url);
	if (!response.ok) {
		throw new Error(`Font request failed (${response.status}): ${url}`);
	}
	return new Uint8Array(await response.arrayBuffer());
}

function loadReportFonts(): Promise<ReportPdfFonts> {
	if (!cachedFonts) {
		cachedFonts = Promise.all([
			fetchFont(REPORT_FONT_URLS.regular),
			fetchFont(REPORT_FONT_URLS.bold),
		])
			.then(([regular, bold]) => ({ regular, bold }))
			.catch((error) => {
				cachedFonts = null;
				throw error;
			});
	}
	return cachedFonts;
}

/**
 * Render the frozen snapshot and trigger a same-origin browser download.
 * Failures propagate so the caller can keep the report on screen and retry.
 */
export async function downloadPdf(snapshot: ReportSnapshot): Promise<void> {
	const fonts = await loadReportFonts();
	const bytes = await buildReportPdf(snapshot, fonts);
	const buffer = new ArrayBuffer(bytes.byteLength);
	new Uint8Array(buffer).set(bytes);
	const blob = new Blob([buffer], { type: "application/pdf" });
	const url = URL.createObjectURL(blob);
	try {
		const anchor = document.createElement("a");
		anchor.href = url;
		anchor.download = reportFileName(snapshot);
		anchor.rel = "noopener";
		document.body.appendChild(anchor);
		anchor.click();
		anchor.remove();
	} finally {
		setTimeout(() => URL.revokeObjectURL(url), 1500);
	}
}

/**
 * Download file name for the 1-page A4 decision brief:
 * `Hue-Decision-Brief_<industry>_<radius-m>m_<YYYY-MM-DD>.pdf`
 */
export function onePageDecisionFileName(snapshot: ReportSnapshot): string {
	const industryRaw =
		snapshot.analysis?.industry ?? snapshot.top?.industry ?? "hue";
	const radiusRaw = Number.isFinite(snapshot.analysis?.radiusKm)
		? snapshot.analysis.radiusKm
		: (snapshot.top?.radiusKm ?? 0);
	const radiusMeters = Math.max(1, Math.round(radiusRaw * 1000));
	const industry = safeSlug(String(industryRaw));
	const dateStamp = vietnamDateStamp(asDate(snapshot.createdAt));
	return `Hue-Decision-Brief_${industry}_${radiusMeters}m_${dateStamp}.pdf`;
}

function fitLines(
	text: string,
	maxWidth: number,
	maxLines: number,
	measure: (value: string) => number,
): string[] {
	const wrapped = wrapText(text, maxWidth, measure).filter(
		(line, _index, all) => line.length > 0 || all.length === 1,
	);
	if (wrapped.length <= maxLines) return wrapped;
	const clipped = wrapped.slice(0, maxLines);
	clipped[maxLines - 1] = truncateText(
		`${clipped[maxLines - 1]} ${wrapped[maxLines] ?? ""}`.trim(),
		maxWidth,
		measure,
	);
	return clipped;
}

type OnePageCandidate = {
	badge: string;
	name: string;
	ward: string;
	scoreText: string;
	reason: string;
};

function selectOnePageCandidates(
	snapshot: ReportSnapshot,
	locale: "vi" | "en",
): OnePageCandidate[] {
	const vi = locale === "vi";
	if (snapshot.includeComparison && snapshot.analysis.sites.length > 0) {
		const ordered = [...snapshot.analysis.sites].sort(
			(a, b) => (a.rank ?? 99) - (b.rank ?? 99) || a.index - b.index,
		);
		return ordered.slice(0, 3).map((site) => {
			const res = site.scoreResult;
			const scoreVal = res.scoreRaw ?? res.score;
			const scoreText =
				typeof scoreVal === "number" && Number.isFinite(scoreVal)
					? `${fmtNumber(locale, scoreVal, 1)}/100`
					: "—";
			const p = res.percentiles;
			const parts: string[] = [];
			if (p) {
				parts.push(
					vi
						? `Nhu cầu ${fmtNumber(locale, p.demand, 0)} · Cạnh tranh ${fmtNumber(locale, p.competition, 0)} · Tiếp cận ${fmtNumber(locale, p.access, 0)}`
						: `Demand ${fmtNumber(locale, p.demand, 0)} · Competition ${fmtNumber(locale, p.competition, 0)} · Access ${fmtNumber(locale, p.access, 0)}`,
				);
			} else {
				parts.push(vi ? "Thiếu trục chấm điểm" : "Missing scoring axes");
			}
			if (res.thinSample) {
				parts.push(
					vi
						? `Ít dữ liệu (${fmtInteger(locale, res.matchedPoiCount ?? 0)} POI)`
						: `Limited data (${fmtInteger(locale, res.matchedPoiCount ?? 0)} POIs)`,
				);
			} else if (typeof res.countedCompetitorCount === "number") {
				parts.push(
					vi
						? `${fmtInteger(locale, res.countedCompetitorCount)} đối thủ cùng ngành`
						: `${fmtInteger(locale, res.countedCompetitorCount)} same-industry competitors`,
				);
			}
			return {
				badge: site.rank ? `#${site.rank} · ${site.letter}` : site.letter,
				name: site.name || site.letter,
				ward: res.wardName || res.ward || "—",
				scoreText,
				reason: parts.join(" · "),
			};
		});
	}
	return sortedTopSites(snapshot)
		.slice(0, 3)
		.map((site, idx) => {
			const scoreVal =
				site.smoothedScore ?? site.result.scoreRaw ?? site.result.score;
			const scoreText =
				typeof scoreVal === "number" && Number.isFinite(scoreVal)
					? `${fmtNumber(locale, scoreVal, 1)}/100`
					: "—";
			const p = site.result.percentiles;
			const parts: string[] = [];
			if (p) {
				parts.push(
					vi
						? `Nhu cầu ${fmtNumber(locale, p.demand, 0)} · Cạnh tranh ${fmtNumber(locale, p.competition, 0)} · Tiếp cận ${fmtNumber(locale, p.access, 0)}`
						: `Demand ${fmtNumber(locale, p.demand, 0)} · Competition ${fmtNumber(locale, p.competition, 0)} · Access ${fmtNumber(locale, p.access, 0)}`,
				);
			}
			if (site.result.thinSample) {
				parts.push(
					vi
						? "Ít dữ liệu — cần kiểm chứng tại chỗ"
						: "Limited data — verify on-site",
				);
			}
			return {
				badge: `#${idx + 1}`,
				name: site.name || `#${idx + 1}`,
				ward: site.wardName || site.wardCode || "—",
				scoreText,
				reason:
					parts.join(" · ") ||
					(vi ? "Điểm tham chiếu sàng lọc" : "Screening reference site"),
			};
		});
}

function buildOnePageFinanceLines(
	snapshot: ReportSnapshot,
	locale: "vi" | "en",
): string[] {
	if (!snapshot.includeFinance) return [];
	const vi = locale === "vi";
	const lines: string[] = [];
	const addon = snapshot.researchAddon
		? scrubResearchAddonFinance(snapshot.researchAddon, true)
		: null;
	if (addon?.siteFinance && addon.siteFinance.length > 0) {
		for (const row of addon.siteFinance.slice(0, 3)) {
			const rent =
				typeof row.monthlyRentVnd === "number"
					? `${fmtInteger(locale, row.monthlyRentVnd)} ₫`
					: "—";
			const fixed =
				typeof row.fixedCostVnd === "number"
					? `${fmtInteger(locale, row.fixedCostVnd)} ₫`
					: "—";
			const beDay =
				typeof row.breakEvenOrdersPerDay === "number"
					? `${fmtNumber(locale, row.breakEvenOrdersPerDay, 1)}`
					: "—";
			const surplus =
				typeof row.surplus === "number"
					? `${fmtInteger(locale, row.surplus)} ₫`
					: "—";
			lines.push(
				vi
					? `${row.label}: thuê ${rent} · định phí ${fixed} · hòa vốn ${beDay} đơn/ngày · thặng dư ${surplus}`
					: `${row.label}: rent ${rent} · fixed ${fixed} · break-even ${beDay} orders/day · surplus ${surplus}`,
			);
		}
	} else if (addon?.financeSummary) {
		const fs = addon.financeSummary;
		lines.push(
			vi
				? `Thuê tháng: ${typeof fs.monthlyRentVnd === "number" ? `${fmtInteger(locale, fs.monthlyRentVnd)} ₫` : "—"} · Định phí: ${typeof fs.fixedCostVnd === "number" ? `${fmtInteger(locale, fs.fixedCostVnd)} ₫` : "—"} · Hòa vốn: ${typeof fs.breakEvenOrdersPerDay === "number" ? `${fmtNumber(locale, fs.breakEvenOrdersPerDay, 1)} đơn/ngày` : "—"}`
				: `Monthly rent: ${typeof fs.monthlyRentVnd === "number" ? `${fmtInteger(locale, fs.monthlyRentVnd)} ₫` : "—"} · Fixed cost: ${typeof fs.fixedCostVnd === "number" ? `${fmtInteger(locale, fs.fixedCostVnd)} ₫` : "—"} · Break-even: ${typeof fs.breakEvenOrdersPerDay === "number" ? `${fmtNumber(locale, fs.breakEvenOrdersPerDay, 1)} orders/day` : "—"}`,
		);
	}
	const conflict = snapshot.analysis.verdict.financeConflict;
	if (conflict && conflict.status !== "missing") {
		const note = conflict.note?.[locale];
		if (note) lines.push(note);
	}
	if (lines.length === 0) {
		lines.push(
			vi
				? "Chưa có dòng chi phí/hòa vốn chi tiết trong ảnh chụp này; hãy nhập số liệu tài chính để tính ngưỡng hòa vốn."
				: "No itemized cost or break-even entries in this snapshot; enter financial inputs to calculate break-even.",
		);
	}
	lines.push(
		vi
			? "Số liệu tài chính do người dùng nhập để ước tính."
			: "Financial figures are user-entered estimates.",
	);
	return lines;
}

/**
 * Build a strictly 1-page A4 executive decision brief PDF with embedded
 * BeVietnamPro fonts, fixed line caps, zero overflow, and strict finance/privacy
 * isolation. Calls `doc.addPage` exactly once.
 */
export async function buildOnePageDecisionPdf(
	snapshot: ReportSnapshot,
	fonts: ReportPdfFonts,
): Promise<Uint8Array> {
	const [pdfLib, fontkitModule] = await Promise.all([
		import("pdf-lib"),
		import("@pdf-lib/fontkit"),
	]);
	const fontkit = ((fontkitModule as { default?: unknown }).default ??
		fontkitModule) as Fontkit;
	const doc = await pdfLib.PDFDocument.create();
	doc.registerFontkit(fontkit);
	const regular = await doc.embedFont(fonts.regular, { subset: true });
	const bold = await doc.embedFont(fonts.bold, { subset: true });

	const locale: "vi" | "en" = snapshot.locale === "en" ? "en" : "vi";
	const vi = locale === "vi";
	const copy = REPORT_COPY[locale] ?? REPORT_COPY.vi;
	const date = asDate(snapshot.createdAt);
	const dateText = formatExportDate(date, locale);
	const title =
		snapshot.title ||
		(vi
			? "Tóm tắt quyết định mặt bằng Huế (1 trang A4)"
			: "Huế Site Decision Brief (1-page A4)");

	doc.setTitle(title);
	doc.setAuthor(copy.brand);
	doc.setSubject(
		vi ? "Tóm tắt quyết định 1 trang A4" : "1-page A4 decision brief",
	);
	doc.setCreator("ECOM · Huế Market Research");
	doc.setProducer("ECOM · pdf-lib");
	doc.setCreationDate(date);
	doc.setModificationDate(date);

	// Strictly 1 A4 page — never call addPage again.
	const page = doc.addPage([A4_PAGE.width, A4_PAGE.height]);
	const palette = createPalette(pdfLib.rgb);
	const margin = 36;
	const left = margin;
	const right = A4_PAGE.width - margin;
	const contentWidth = right - left;

	const measureRegular = (size: number) => (value: string) =>
		regular.widthOfTextAtSize(value, size);
	const measureBold = (size: number) => (value: string) =>
		bold.widthOfTextAtSize(value, size);

	// Scrub researchAddon strictly according to snapshot.includeFinance.
	const safeAddon = snapshot.researchAddon
		? scrubResearchAddonFinance(snapshot.researchAddon, snapshot.includeFinance)
		: null;

	const industryName =
		snapshot.analysis.industryLabel?.[locale] ??
		(snapshot.analysis.industry ? snapshot.analysis.industry : copy.noData);
	const radiusKm = Number.isFinite(snapshot.analysis.radiusKm)
		? snapshot.analysis.radiusKm
		: (snapshot.top?.radiusKm ?? 0);
	const radiusText =
		Number.isFinite(radiusKm) && radiusKm > 0
			? formatRadius(locale, radiusKm)
			: copy.noData;
	const scopeText = scopeLabel(snapshot, copy);

	// ---- Band 1: Header banner ----
	const headerHeight = 56;
	const headerBottom = A4_PAGE.height - margin - headerHeight;
	page.drawRectangle({
		x: left,
		y: headerBottom,
		width: contentWidth,
		height: headerHeight,
		color: palette.tealDark,
	});
	const headerTitle = truncateText(title, contentWidth - 20, measureBold(13));
	page.drawText(headerTitle, {
		x: left + 10,
		y: headerBottom + 34,
		size: 13,
		font: bold,
		color: palette.white,
	});
	const metaLine = truncateText(
		vi
			? `${copy.brand} · Xuất: ${dateText} · Kỳ dữ liệu: 2025 (hành chính) + 2026 (OSM/Overture/vĩ mô ước tính)`
			: `${copy.brand} · Exported: ${dateText} · Data period: 2025 (admin) + 2026 (OSM/Overture/macro est.)`,
		contentWidth - 20,
		measureRegular(8),
	);
	page.drawText(metaLine, {
		x: left + 10,
		y: headerBottom + 14,
		size: 8,
		font: regular,
		color: palette.soft,
	});

	let y = headerBottom - 12;

	// ---- Band 2: Business question + Scope & Map source ----
	const band2Height = 76;
	const band2Bottom = y - band2Height;
	page.drawRectangle({
		x: left,
		y: band2Bottom,
		width: contentWidth,
		height: band2Height,
		color: palette.soft,
		borderColor: palette.line,
		borderWidth: 0.6,
	});
	page.drawText(
		vi ? "1. Câu hỏi quyết định & phạm vi" : "1. Decision question & scope",
		{
			x: left + 10,
			y: y - 15,
			size: 9.5,
			font: bold,
			color: palette.tealDark,
		},
	);
	const questionText = vi
		? `Nên ưu tiên khảo sát vị trí nào cho ngành ${industryName} trong bán kính ${radiusText} (${scopeText})? ${summaryPriority(snapshot, copy, locale)}`
		: `Which site should be surveyed first for ${industryName} within ${radiusText} (${scopeText})? ${summaryPriority(snapshot, copy, locale)}`;
	const qLines = fitLines(
		questionText,
		contentWidth - 20,
		2,
		measureRegular(8.5),
	);
	qLines.forEach((line, idx) => {
		page.drawText(line, {
			x: left + 10,
			y: y - 29 - idx * 12,
			size: 8.5,
			font: regular,
			color: palette.ink,
		});
	});
	const attributionLine = truncateText(
		vi
			? `Trọng số: ${weightsValue(snapshot, copy, locale)} · Nguồn bản đồ: © OpenStreetMap (ODbL) · OCHA COD-AB · Overture Places`
			: `Weights: ${weightsValue(snapshot, copy, locale)} · Map sources: © OpenStreetMap (ODbL) · OCHA COD-AB · Overture Places`,
		contentWidth - 20,
		measureRegular(7.5),
	);
	page.drawText(attributionLine, {
		x: left + 10,
		y: band2Bottom + 8,
		size: 7.5,
		font: regular,
		color: palette.muted,
	});

	y = band2Bottom - 12;

	// ---- Band 3: Top 3 candidates + reasons ----
	page.drawText(
		vi
			? "2. Top 3 ứng viên ưu tiên & lý do sàng lọc"
			: "2. Top 3 priority candidates & screening reasons",
		{
			x: left,
			y: y - 10,
			size: 10,
			font: bold,
			color: palette.tealDark,
		},
	);
	y -= 18;

	const candidates = selectOnePageCandidates(snapshot, locale);
	const cardHeight = 56;
	const cardGap = 6;
	if (candidates.length === 0) {
		page.drawRectangle({
			x: left,
			y: y - cardHeight,
			width: contentWidth,
			height: cardHeight,
			borderColor: palette.line,
			borderWidth: 0.6,
			color: palette.white,
		});
		page.drawText(
			truncateText(
				vi
					? "Chưa có ứng viên đủ điểm trong ảnh chụp hiện tại."
					: "No scored candidates available in the current snapshot.",
				contentWidth - 20,
				measureRegular(8.5),
			),
			{
				x: left + 10,
				y: y - 30,
				size: 8.5,
				font: regular,
				color: palette.muted,
			},
		);
		y -= cardHeight + cardGap;
	} else {
		for (const candidate of candidates) {
			const cardBottom = y - cardHeight;
			page.drawRectangle({
				x: left,
				y: cardBottom,
				width: contentWidth,
				height: cardHeight,
				color: palette.white,
				borderColor: palette.line,
				borderWidth: 0.6,
			});
			page.drawRectangle({
				x: left,
				y: cardBottom,
				width: 3,
				height: cardHeight,
				color: palette.teal,
			});
			const scoreWidth = measureBold(9.5)(candidate.scoreText);
			page.drawText(candidate.scoreText, {
				x: right - 10 - scoreWidth,
				y: y - 16,
				size: 9.5,
				font: bold,
				color: palette.tealDark,
			});
			const titleText = truncateText(
				`${candidate.badge} · ${candidate.name} (${candidate.ward})`,
				contentWidth - 28 - scoreWidth,
				measureBold(9),
			);
			page.drawText(titleText, {
				x: left + 10,
				y: y - 16,
				size: 9,
				font: bold,
				color: palette.ink,
			});
			const reasonLines = fitLines(
				candidate.reason,
				contentWidth - 20,
				2,
				measureRegular(8),
			);
			reasonLines.forEach((line, idx) => {
				page.drawText(line, {
					x: left + 10,
					y: y - 31 - idx * 11,
					size: 8,
					font: regular,
					color: palette.muted,
				});
			});
			y = cardBottom - cardGap;
		}
	}

	y -= 6;

	// ---- Band 4: Break-even / finance (ONLY when snapshot.includeFinance === true) ----
	if (snapshot.includeFinance) {
		const finLines = buildOnePageFinanceLines(snapshot, locale);
		const finHeight = 104;
		const finBottom = y - finHeight;
		page.drawRectangle({
			x: left,
			y: finBottom,
			width: contentWidth,
			height: finHeight,
			color: palette.soft,
			borderColor: palette.line,
			borderWidth: 0.6,
		});
		page.drawText(vi ? "3. Hòa vốn & tài chính" : "3. Break-even & finance", {
			x: left + 10,
			y: y - 15,
			size: 9.5,
			font: bold,
			color: palette.tealDark,
		});
		let finY = y - 30;
		const maxFinY = finBottom + 10;
		for (const rawLine of finLines.slice(0, 5)) {
			if (finY < maxFinY) break;
			const wrapped = fitLines(
				rawLine,
				contentWidth - 20,
				1,
				measureRegular(8),
			);
			page.drawText(wrapped[0] ?? "", {
				x: left + 10,
				y: finY,
				size: 8,
				font: regular,
				color: palette.ink,
			});
			finY -= 13;
		}
		y = finBottom - 12;
	}

	// ---- Band 5: Main risk & Next action side-by-side cards ----
	const footerTop = 52;
	const colGap = 12;
	const colWidth = (contentWidth - colGap) / 2;
	const cardTop = y;
	const bottomCardHeight = Math.min(
		180,
		Math.max(116, cardTop - footerTop - 8),
	);
	const bottomCardY = cardTop - bottomCardHeight;

	const sectionNumber = snapshot.includeFinance ? "4" : "3";
	const nextNumber = snapshot.includeFinance ? "5" : "4";

	// Left card: Main risk
	page.drawRectangle({
		x: left,
		y: bottomCardY,
		width: colWidth,
		height: bottomCardHeight,
		color: palette.white,
		borderColor: palette.line,
		borderWidth: 0.6,
	});
	page.drawRectangle({
		x: left,
		y: bottomCardY + bottomCardHeight - 3,
		width: colWidth,
		height: 3,
		color: palette.gold,
	});
	page.drawText(
		vi
			? `${sectionNumber}. Rủi ro chính cần lưu ý`
			: `${sectionNumber}. Main risk to watch`,
		{
			x: left + 10,
			y: cardTop - 17,
			size: 9.5,
			font: bold,
			color: palette.ink,
		},
	);
	const riskBullets: string[] = [
		mainLimitation(snapshot, copy),
		vi
			? "Rủi ro mùa mưa lũ (T10–T11): cần dự phòng 5–10 ngày gián đoạn/năm và kiểm tra cốt nền mặt bằng."
			: "Seasonal flood risk (Oct–Nov): reserve 5–10 disruption days/year and inspect ground-floor plinth.",
		vi
			? "Điểm sàng lọc dùng để ưu tiên khảo sát thực địa."
			: "Screening scores prioritize field visits.",
	];
	if (safeAddon?.limitations?.length) {
		riskBullets.push(safeAddon.limitations[0]);
	}
	const riskText = riskBullets.map((item) => `• ${item}`).join("\n");
	const riskLines = fitLines(riskText, colWidth - 20, 7, measureRegular(8));
	riskLines.forEach((line, idx) => {
		page.drawText(line, {
			x: left + 10,
			y: cardTop - 32 - idx * 12,
			size: 8,
			font: regular,
			color: palette.ink,
		});
	});

	// Right card: Next action
	const rightColX = left + colWidth + colGap;
	page.drawRectangle({
		x: rightColX,
		y: bottomCardY,
		width: colWidth,
		height: bottomCardHeight,
		color: palette.white,
		borderColor: palette.line,
		borderWidth: 0.6,
	});
	page.drawRectangle({
		x: rightColX,
		y: bottomCardY + bottomCardHeight - 3,
		width: colWidth,
		height: 3,
		color: palette.teal,
	});
	page.drawText(
		vi ? `${nextNumber}. Hành động tiếp theo` : `${nextNumber}. Next action`,
		{
			x: rightColX + 10,
			y: cardTop - 17,
			size: 9.5,
			font: bold,
			color: palette.tealDark,
		},
	);
	const nextBullets: string[] = [
		vi
			? `Ưu tiên khảo sát thực địa: ${summaryPriority(snapshot, copy, locale)}`
			: `Prioritize field survey: ${summaryPriority(snapshot, copy, locale)}`,
		vi
			? "Kiểm tra trực tiếp: mặt tiền, chỗ đậu xe, cốt nền chống ngập, điều khoản hợp đồng thuê."
			: "Verify on-site: frontage, parking, flood plinth height, and lease terms.",
		vi
			? "Đếm lưu lượng khách theo khung giờ thực tế và đối chiếu đối thủ gần nhất trước khi chốt."
			: "Count hourly foot traffic and verify nearby competitors before signing.",
	];
	const nextText = nextBullets.map((item) => `• ${item}`).join("\n");
	const nextLines = fitLines(nextText, colWidth - 20, 7, measureRegular(8));
	nextLines.forEach((line, idx) => {
		page.drawText(line, {
			x: rightColX + 10,
			y: cardTop - 32 - idx * 12,
			size: 8,
			font: regular,
			color: palette.ink,
		});
	});

	// ---- Band 6: Pinned footer ----
	const footerY = 22;
	page.drawLine({
		start: { x: left, y: footerY + 12 },
		end: { x: right, y: footerY + 12 },
		thickness: 0.5,
		color: palette.line,
	});
	const pageLabel = vi ? "Trang 1 / 1" : "Page 1 / 1";
	const pageLabelWidth = measureBold(8)(pageLabel);
	const privacyFooter = truncateText(
		vi
			? "Bảo mật: không chứa ghi chú riêng, số điện thoại, lịch sử AI hay vị trí GPS cá nhân · Be Vietnam Pro (SIL OFL 1.1)"
			: "Privacy: excludes private notes, phone numbers, AI history, and personal GPS · Be Vietnam Pro (SIL OFL 1.1)",
		contentWidth - pageLabelWidth - 14,
		measureRegular(7.5),
	);
	page.drawText(privacyFooter, {
		x: left,
		y: footerY,
		size: 7.5,
		font: regular,
		color: palette.muted,
	});
	page.drawText(pageLabel, {
		x: right - pageLabelWidth,
		y: footerY,
		size: 8,
		font: bold,
		color: palette.muted,
	});

	return doc.save();
}

/**
 * Render the 1-page A4 decision brief from the frozen snapshot and trigger a
 * browser download.
 */
export async function downloadOnePageDecisionPdf(
	snapshot: ReportSnapshot,
): Promise<void> {
	const fonts = await loadReportFonts();
	const bytes = await buildOnePageDecisionPdf(snapshot, fonts);
	const buffer = new ArrayBuffer(bytes.byteLength);
	new Uint8Array(buffer).set(bytes);
	const blob = new Blob([buffer], { type: "application/pdf" });
	const url = URL.createObjectURL(blob);
	try {
		const anchor = document.createElement("a");
		anchor.href = url;
		anchor.download = onePageDecisionFileName(snapshot);
		anchor.rel = "noopener";
		document.body.appendChild(anchor);
		anchor.click();
		anchor.remove();
	} finally {
		setTimeout(() => URL.revokeObjectURL(url), 1500);
	}
}
