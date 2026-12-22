/**
 * Direct browser PDF export for the Huế market research report.
 *
 * The heavy dependencies (`pdf-lib`, `@pdf-lib/fontkit`, the D3-free vector
 * map renderer) are imported lazily when the user downloads, so no PDF code
 * reaches the initial page bundle. The snapshot passed in is frozen by the
 * caller; this module only measures, lays out and draws it, never re-runs the
 * scoring engine or reads the DOM.
 */
import type { PDFPage, PDFDocument as PdfDocumentType, RGB } from "pdf-lib";
import type { CompareSiteAnalysis } from "../compare-analysis";
import { toUtm48N } from "../coordinates";
import type { ReportSnapshot } from "./compare-snapshot";
import { REPORT_COPY, type ReportCopy } from "./pdf-copy";
import {
	A4_PAGE,
	PdfLayout,
	type ReportFonts,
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

function rejectedReasonLabel(key: string, locale: "vi" | "en"): string {
	const found = REJECTED_REASON_LABELS[key];
	return found ? found[locale === "vi" ? 0 : 1] : key;
}

function sortedTopSites(snapshot: ReportSnapshot) {
	const sites = snapshot.top?.sites ?? [];
	return [...sites]
		.sort(
			(left, right) =>
				left.rank - right.rank || left.id.localeCompare(right.id),
		)
		.slice(0, 5);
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
		const score = first.result.scoreRaw ?? first.result.score;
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
		size: 9.5,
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
		size: 9,
		color: layout.palette.muted,
		gapAfter: 8,
	});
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
	layout.heading(copy.summary, 2);
	const referenceText =
		typeof analysis.referenceSize === "number" &&
		Number.isFinite(analysis.referenceSize)
			? fillTemplate(copy.referenceValue, {
					unit: analysis.referenceUnit || copy.noData,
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

type FallbackPin = {
	lon: number;
	lat: number;
	label: string;
	color: RGB;
};

function niceScaleMeters(scale: number, maxWidth: number): number {
	const candidates = [
		10, 20, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000,
	];
	let chosen = candidates[0];
	let chosenWidth = 0;
	for (const meters of candidates) {
		const width = meters * scale;
		if (width <= maxWidth) {
			chosen = meters;
			chosenWidth = width;
		}
	}
	if (chosenWidth < 24) return candidates[candidates.length - 1];
	return chosen;
}

/**
 * Vector fallback when the shared map builder could not produce a map: same
 * UTM 48N projection, radius circles, scale bar, north arrow and source
 * credit, labelled "Sơ đồ vị trí" rather than a basemap.
 */
function drawFallbackSchematic(
	page: PDFPage,
	fonts: ReportFonts,
	palette: ReportPalette,
	box: { x: number; y: number; width: number; height: number },
	snapshot: ReportSnapshot,
	copy: ReportCopy,
	locale: "vi" | "en",
): void {
	page.drawRectangle({
		x: box.x,
		y: box.y,
		width: box.width,
		height: box.height,
		color: palette.white,
		borderColor: palette.line,
		borderWidth: 0.8,
	});
	const titleHeight = 18;
	const creditHeight = 16;
	const frame = {
		x: box.x + 10,
		y: box.y + creditHeight + 4,
		width: box.width - 20,
		height: box.height - titleHeight - creditHeight - 8,
	};
	page.drawRectangle({
		x: frame.x,
		y: frame.y,
		width: frame.width,
		height: frame.height,
		color: palette.soft,
		borderColor: palette.line,
		borderWidth: 0.5,
	});
	page.drawText(copy.schematicTitle, {
		x: box.x + 10,
		y: box.y + box.height - 13,
		size: 9,
		font: fonts.bold,
		color: palette.tealDark,
	});
	const credit = truncateText(copy.mapSource, box.width - 20, (value) =>
		fonts.regular.widthOfTextAtSize(value, 6.5),
	);
	page.drawText(credit, {
		x: box.x + 10,
		y: box.y + 6,
		size: 6.5,
		font: fonts.regular,
		color: palette.muted,
	});

	const topSites = sortedTopSites(snapshot);
	const analysisSites = snapshot.analysis.sites.slice(0, 3);
	const colors = siteColors(palette);
	const pins: FallbackPin[] = [];
	for (const site of topSites) {
		pins.push({
			lon: site.lon,
			lat: site.lat,
			label: `#${site.rank}`,
			color: palette.muted,
		});
	}
	analysisSites.forEach((site, index) => {
		pins.push({
			lon: site.coords.lon,
			lat: site.coords.lat,
			label: site.letter,
			color: colors[index % colors.length] ?? palette.teal,
		});
	});

	type Projected = FallbackPin & { easting: number; northing: number };
	const projected: Projected[] = [];
	for (const pin of pins) {
		const utm = toUtm48N(pin.lon, pin.lat);
		if (!utm) continue;
		projected.push({ ...pin, easting: utm.easting, northing: utm.northing });
	}
	if (projected.length === 0) {
		page.drawText(copy.noData, {
			x: frame.x + frame.width / 2 - 24,
			y: frame.y + frame.height / 2,
			size: 9,
			font: fonts.regular,
			color: palette.muted,
		});
		return;
	}

	const radiusKm = Number.isFinite(snapshot.analysis.radiusKm)
		? snapshot.analysis.radiusKm
		: (snapshot.top?.radiusKm ?? 0);
	const radiusMeters =
		Number.isFinite(radiusKm) && radiusKm > 0 ? radiusKm * 1000 : 0;
	let minEasting = Number.POSITIVE_INFINITY;
	let maxEasting = Number.NEGATIVE_INFINITY;
	let minNorthing = Number.POSITIVE_INFINITY;
	let maxNorthing = Number.NEGATIVE_INFINITY;
	for (const pin of projected) {
		minEasting = Math.min(minEasting, pin.easting - radiusMeters);
		maxEasting = Math.max(maxEasting, pin.easting + radiusMeters);
		minNorthing = Math.min(minNorthing, pin.northing - radiusMeters);
		maxNorthing = Math.max(maxNorthing, pin.northing + radiusMeters);
	}
	let spanX = maxEasting - minEasting;
	let spanY = maxNorthing - minNorthing;
	if (!(spanX > 0)) {
		minEasting -= 100;
		maxEasting += 100;
		spanX = 200;
	}
	if (!(spanY > 0)) {
		minNorthing -= 100;
		maxNorthing += 100;
		spanY = 200;
	}
	const pad = 22;
	const availW = Math.max(40, frame.width - pad * 2);
	const availH = Math.max(40, frame.height - pad * 2);
	const scale = Math.min(availW / spanX, availH / spanY);
	const centerE = (minEasting + maxEasting) / 2;
	const centerN = (minNorthing + maxNorthing) / 2;
	const toX = (easting: number) =>
		frame.x + frame.width / 2 + (easting - centerE) * scale;
	const toY = (northing: number) =>
		frame.y + frame.height / 2 + (northing - centerN) * scale;

	if (radiusMeters > 0) {
		for (const pin of projected) {
			page.drawCircle({
				x: toX(pin.easting),
				y: toY(pin.northing),
				size: radiusMeters * scale,
				borderColor: palette.teal,
				borderWidth: 0.6,
				borderOpacity: 0.55,
			});
		}
	}
	for (const pin of projected) {
		const px = toX(pin.easting);
		const py = toY(pin.northing);
		page.drawCircle({
			x: px,
			y: py,
			size: pin.label.length > 1 ? 3.1 : 3.6,
			color: pin.color,
			borderColor: palette.white,
			borderWidth: 0.8,
		});
		const labelWidth = fonts.bold.widthOfTextAtSize(pin.label, 8);
		let lx = px + 5;
		if (lx + labelWidth > frame.x + frame.width - 2) {
			lx = px - 5 - labelWidth;
		}
		let ly = py - 3;
		ly = Math.min(Math.max(ly, frame.y + 4), frame.y + frame.height - 11);
		page.drawText(pin.label, {
			x: Math.max(frame.x + 2, lx),
			y: ly,
			size: 8,
			font: fonts.bold,
			color: pin.color,
		});
	}

	// Legend for the default marker.
	page.drawCircle({
		x: frame.x + 12,
		y: frame.y + frame.height - 10,
		size: 2.6,
		color: palette.teal,
	});
	page.drawText(copy.mapLegend, {
		x: frame.x + 18,
		y: frame.y + frame.height - 13,
		size: 7,
		font: fonts.regular,
		color: palette.muted,
	});

	// North arrow.
	const northX = frame.x + frame.width - 14;
	const northY = frame.y + frame.height - 12;
	page.drawLine({
		start: { x: northX, y: northY },
		end: { x: northX, y: northY + 12 },
		thickness: 0.8,
		color: palette.ink,
	});
	page.drawLine({
		start: { x: northX, y: northY + 12 },
		end: { x: northX - 3, y: northY + 6 },
		thickness: 0.8,
		color: palette.ink,
	});
	page.drawLine({
		start: { x: northX, y: northY + 12 },
		end: { x: northX + 3, y: northY + 6 },
		thickness: 0.8,
		color: palette.ink,
	});
	page.drawText(copy.north, {
		x: northX - 2.5,
		y: northY + 15,
		size: 7.5,
		font: fonts.bold,
		color: palette.ink,
	});

	// Scale bar computed from the UTM projection scale.
	const meters = niceScaleMeters(scale, Math.min(96, frame.width * 0.3));
	const barWidth = meters * scale;
	const barX = frame.x + 10;
	const barY = frame.y + 10;
	page.drawLine({
		start: { x: barX, y: barY },
		end: { x: barX + barWidth, y: barY },
		thickness: 1,
		color: palette.ink,
	});
	page.drawLine({
		start: { x: barX, y: barY - 3 },
		end: { x: barX, y: barY + 3 },
		thickness: 1,
		color: palette.ink,
	});
	page.drawLine({
		start: { x: barX + barWidth, y: barY - 3 },
		end: { x: barX + barWidth, y: barY + 3 },
		thickness: 1,
		color: palette.ink,
	});
	const scaleLabel =
		meters >= 1000
			? `${fmtNumber(locale, meters / 1000, 1)} km`
			: `${fmtInteger(locale, meters)} m`;
	page.drawText(scaleLabel, {
		x: barX,
		y: barY - 10,
		size: 7,
		font: fonts.regular,
		color: palette.muted,
	});
}

async function drawMapSection(
	layout: PdfLayout,
	snapshot: ReportSnapshot,
	copy: ReportCopy,
): Promise<void> {
	const hasMarkers =
		snapshot.analysis.sites.length > 0 || (snapshot.top?.sites.length ?? 0) > 0;
	if (!snapshot.map && !hasMarkers) return;
	const mapHeight = 300;
	layout.ensure(24 + mapHeight + 12);
	layout.heading(snapshot.map ? copy.mapTitle : copy.schematicTitle, 2);
	const box = {
		x: layout.left,
		y: layout.cursorY - mapHeight,
		width: 510,
		height: mapHeight,
	};
	if (snapshot.map) {
		const { drawReportMap } = await import("./draw-report-map");
		drawReportMap(
			layout.page,
			layout.fonts.regular,
			snapshot.map,
			box,
			snapshot.locale,
		);
	} else {
		drawFallbackSchematic(
			layout.page,
			layout.fonts,
			layout.palette,
			box,
			snapshot,
			copy,
			snapshot.locale,
		);
	}
	layout.cursorY = box.y - 10;
}

function siteCaveats(
	site: { result: CompareSiteAnalysis["scoreResult"] },
	copy: ReportCopy,
	locale: "vi" | "en",
): string {
	const result = site.result;
	const parts: string[] = [];
	if (result.reason) {
		parts.push(copy.reasonLabels[result.reason] ?? result.reason);
	}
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
			size: 9.5,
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
	layout.paragraph(diversity, { size: 9.5, bold: true, gapAfter: 2 });
	layout.paragraph(
		fillTemplate(copy.topCandidateScope, {
			valid: fmtInteger(locale, top.valid),
			scored: fmtInteger(locale, top.scored),
			eligible: fmtInteger(locale, top.eligible),
			skipped: fmtInteger(locale, top.skipped),
		}),
		{ size: 9.5, color: layout.palette.muted, gapAfter: 2 },
	);
	const rejections = Object.entries(top.rejected)
		.filter(([, count]) => typeof count === "number" && count > 0)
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
			{ size: 9.5, color: layout.palette.muted, gapAfter: 3 },
		);
	}

	const tiedRanks: string[] = [];
	for (let index = 1; index < sites.length; index += 1) {
		const previous = sites[index - 1];
		const current = sites[index];
		const prevScore = previous.result.scoreRaw;
		const currentScore = current.result.scoreRaw;
		const tiedByScore =
			typeof prevScore === "number" &&
			typeof currentScore === "number" &&
			Math.abs(prevScore - currentScore) <= 1e-6;
		if (previous.rank === current.rank || tiedByScore) {
			for (const rank of [previous.rank, current.rank]) {
				const label = `#${rank}`;
				if (!tiedRanks.includes(label)) tiedRanks.push(label);
			}
		}
	}
	if (tiedRanks.length > 0) {
		layout.paragraph(
			fillTemplate(copy.topTieNote, { ranks: tiedRanks.join(", ") }),
			{ size: 9.5, color: layout.palette.gold, gapAfter: 3 },
		);
	}

	const headers = [
		copy.colRank,
		copy.colSite,
		copy.colWard,
		copy.colCoords,
		copy.colScore,
		copy.colCaveat,
	];
	const widths = [38, 110, 75, 100, 50, 137];
	const rows = sites.map((site) => {
		const result = site.result;
		const coords =
			Number.isFinite(site.lon) && Number.isFinite(site.lat)
				? `${site.lat.toFixed(5)}, ${site.lon.toFixed(5)}`
				: "—";
		const scoreRaw = result.scoreRaw ?? result.score;
		const score =
			typeof scoreRaw === "number" && Number.isFinite(scoreRaw)
				? `${fmtNumber(locale, scoreRaw, 1)}/100`
				: "—";
		return [
			`#${site.rank}`,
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
	layout.paragraph(copy.topNotListing, {
		size: 9.5,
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
			size: 9.5,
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
	layout.paragraph(line, { size: 9.5, color: layout.palette.ink, gapAfter: 4 });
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
		size: 9.5,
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
		{ size: 9, color: layout.palette.muted, gapAfter: 4 },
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
				{ size: 9.5, color: layout.palette.gold, gapAfter: 3 },
			);
		} else if (
			verdict.state === "uncomparable" ||
			verdict.state === "roads-unloaded" ||
			verdict.state === "invalid-weights"
		) {
			layout.paragraph(copy.verdictUncomparable, {
				size: 9.5,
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
				{ size: 9, color: layout.palette.muted, gapAfter: 2 },
			);
		}
		const bullets = verdict.bullets?.[locale] ?? [];
		if (bullets.length > 0) {
			layout.bullets(bullets, { size: 9.5, gapAfter: 4 });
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
			{ size: 9, color: layout.palette.muted, gapAfter: 6 },
		);
	}

	drawFinanceBlock(layout, snapshot, copy);
}

function drawConclusion(
	layout: PdfLayout,
	snapshot: ReportSnapshot,
	copy: ReportCopy,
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
		[copy.fieldReference, analysis.referenceUnit || copy.noData],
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
		size: 9.5,
		color: layout.palette.muted,
		gapAfter: 2,
	});
	layout.paragraph(
		fillTemplate(copy.sampleNote, {
			size: fmtInteger(locale, analysis.referenceSize),
			unit: analysis.referenceUnit || copy.noData,
		}),
		{ size: 9.5, color: layout.palette.muted, gapAfter: 2 },
	);
	layout.paragraph(copy.missingNote, {
		size: 9.5,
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
			.filter(([, count]) => typeof count === "number" && count > 0)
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
	layout.bullets(limitItems, { size: 9.5, gapAfter: 5 });

	layout.heading(copy.sourcesTitle, 3);
	layout.bullets(
		copy.sources.map((source) => `${source.label} — ${source.license}`),
		{ size: 9, gapAfter: 4 },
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
				layout.contentWidth - 50,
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
	drawConclusion(layout, snapshot, copy);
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
