/**
 * Huế report map on a PDF page (spec §3.3–§3.4) — the drawing half of the
 * report map, in its own module so `pdf-lib` stays a dynamic import of the
 * export path and never rides along with the comparison screen.
 *
 * The geometry (frames, clipped lines, rings, scale) comes from
 * `report-map.ts`; this file only turns it into PDF operators and text: one
 * bottom-left origin, y up, a single scale per frame, and a clipped graphics
 * state around the map fields so a stray segment can never paint over the
 * legend, the inset or the attribution.
 */

import type { PDFFont, PDFPage } from "pdf-lib";
import {
	clip,
	closePath,
	endPath,
	fill,
	LineCapStyle,
	LineJoinStyle,
	lineTo,
	moveTo,
	popGraphicsState,
	pushGraphicsState,
	rgb,
	setFillingRgbColor,
	setLineCap,
	setLineJoin,
	setLineWidth,
	setStrokingRgbColor,
	stroke,
} from "pdf-lib";
import {
	projectToFrame,
	type ReportMap,
	type ReportMapFrame,
} from "./report-map";

export type ReportMapBox = {
	x: number;
	y: number;
	width: number;
	height: number;
};

function inkColor(color: readonly [number, number, number]) {
	return rgb(color[0], color[1], color[2]);
}

const ink = {
	ward: [0.32, 0.39, 0.45] as const,
	road: [0.64, 0.38, 0.15] as const,
	pin: [0.09, 0.29, 0.41] as const,
	ring: [0.13, 0.55, 0.5] as const,
	frame: [0.72, 0.78, 0.82] as const,
	muted: [0.42, 0.47, 0.5] as const,
	text: [0.11, 0.17, 0.2] as const,
};

/** Stroke one polyline list in page points, clipped to the frame. */
function strokeLines(
	page: PDFPage,
	frame: ReportMapFrame,
	lines: readonly (readonly [number, number][])[],
	color: readonly [number, number, number],
	width: number,
): void {
	if (!lines.length) return;
	page.pushOperators(
		pushGraphicsState(),
		setStrokingRgbColor(color[0], color[1], color[2]),
		setLineWidth(width),
		setLineCap(LineCapStyle.Round),
		setLineJoin(LineJoinStyle.Round),
	);
	// Clip to the frame rectangle: outside geometry is dropped, not painted.
	const [x0, y0] = [frame.x, frame.y];
	const [x1, y1] = [frame.x + frame.width, frame.y + frame.height];
	page.pushOperators(
		moveTo(x0, y0),
		lineTo(x1, y0),
		lineTo(x1, y1),
		lineTo(x0, y1),
		closePath(),
		clip(),
		endPath(),
	);
	for (const line of lines) {
		const [first, ...rest] = line;
		if (!first) continue;
		const [sx, sy] = projectToFrame(frame, first[0], first[1]);
		page.pushOperators(moveTo(sx, sy));
		for (const point of rest) {
			const [px, py] = projectToFrame(frame, point[0], point[1]);
			page.pushOperators(lineTo(px, py));
		}
		page.pushOperators(stroke());
	}
	page.pushOperators(popGraphicsState());
}

function drawFrameEdge(page: PDFPage, frame: ReportMapFrame): void {
	page.pushOperators(
		pushGraphicsState(),
		setStrokingRgbColor(ink.frame[0], ink.frame[1], ink.frame[2]),
		setLineWidth(0.5),
		moveTo(frame.x, frame.y),
		lineTo(frame.x + frame.width, frame.y),
		lineTo(frame.x + frame.width, frame.y + frame.height),
		lineTo(frame.x, frame.y + frame.height),
		closePath(),
		stroke(),
		popGraphicsState(),
	);
}

/** A filled dot plus its label; the label is skipped when it leaves the frame. */
function drawPin(
	page: PDFPage,
	font: PDFFont,
	frame: ReportMapFrame,
	pin: ReportMap["pins"][number],
	dotRadius = 1.8,
): void {
	const [x, y] = projectToFrame(frame, pin.x, pin.y);
	if (
		x < frame.x ||
		x > frame.x + frame.width ||
		y < frame.y ||
		y > frame.y + frame.height
	)
		return;
	// A filled dot: pdf-lib's circle draws an outline, so fill a diamond.
	page.pushOperators(
		pushGraphicsState(),
		setFillingRgbColor(ink.pin[0], ink.pin[1], ink.pin[2]),
		moveTo(x + dotRadius, y),
		lineTo(x, y + dotRadius),
		lineTo(x - dotRadius, y),
		lineTo(x, y - dotRadius),
		closePath(),
		fill(),
		popGraphicsState(),
	);
	const label = pin.letter ? `${pin.letter} · ${pin.label}` : pin.label;
	const size = 5.5;
	const width = font.widthOfTextAtSize(label, size);
	const bx = Math.min(Math.max(x + 3, frame.x), frame.x + frame.width - width);
	const by = Math.min(Math.max(y + 3, frame.y), frame.y + frame.height - size);
	page.drawText(label, {
		x: bx,
		y: by,
		size,
		font,
		color: inkColor(ink.text),
	});
}

function drawRing(
	page: PDFPage,
	frame: ReportMapFrame,
	ring: readonly [number, number][],
	radiusPoints: number,
): void {
	if (ring.length < 2) return;
	const centre = ring.reduce(
		(sum, point) => [
			sum[0] + point[0] / ring.length,
			sum[1] + point[1] / ring.length,
		],
		[0, 0],
	);
	const [x, y] = projectToFrame(frame, centre[0], centre[1]);
	if (!Number.isFinite(radiusPoints) || radiusPoints <= 0) return;
	const segments = 48;
	page.pushOperators(
		pushGraphicsState(),
		setStrokingRgbColor(ink.ring[0], ink.ring[1], ink.ring[2]),
		setLineWidth(0.5),
	);
	for (let index = 0; index <= segments; index += 1) {
		const angle = (index / segments) * Math.PI * 2;
		const px = x + Math.cos(angle) * radiusPoints;
		const py = y + Math.sin(angle) * radiusPoints;
		page.pushOperators(index === 0 ? moveTo(px, py) : lineTo(px, py));
	}
	page.pushOperators(closePath(), stroke(), popGraphicsState());
}

function drawScaleBar(page: PDFPage, font: PDFFont, map: ReportMap): void {
	const frame = map.main;
	const x = frame.x + 4;
	// Inside the lower edge of the map frame, clear of the WGS84 table below.
	const y = frame.y + 12;
	const length = map.scaleBar.points;
	if (!(length > 0)) return;
	page.drawLine({
		start: { x, y },
		end: { x: x + length, y },
		thickness: 0.8,
		color: inkColor(ink.text),
	});
	page.drawLine({
		start: { x, y: y - 2 },
		end: { x, y: y + 2 },
		thickness: 0.8,
		color: inkColor(ink.text),
	});
	page.drawLine({
		start: { x: x + length, y: y - 2 },
		end: { x: x + length, y: y + 2 },
		thickness: 0.8,
		color: inkColor(ink.text),
	});
	const label =
		map.scaleBar.metres >= 1000
			? `${map.scaleBar.metres / 1000} km`
			: `${map.scaleBar.metres} m`;
	page.drawText(label, {
		x: x + length / 2 - font.widthOfTextAtSize(label, 5.5) / 2,
		y: y + 3,
		size: 5.5,
		font,
		color: inkColor(ink.text),
	});
}

/**
 * Draw the report map into `box` (PDF points, bottom-left origin) with one
 * embedded font. Draws the field frame, clipped ward and road lines, radius
 * rings, pins, the north arrow, the scale bar, the legend, the zoom inset, the
 * attribution line and the WGS84 coordinate table.
 *
 * Deterministic and synchronous: it never fetches a basemap, a tile or an
 * image, so a blocked network still produces this map.
 */
export function drawReportMap(
	page: PDFPage,
	font: PDFFont,
	map: ReportMap,
	box: ReportMapBox,
	locale: "vi" | "en",
): void {
	// Geometry frames are local to the report-map box; this renderer places the
	// same frame at the requested PDF origin without shifting the page globally.
	const offsetFrame = (frame: ReportMapFrame): ReportMapFrame => ({
		...frame,
		x: frame.x + box.x,
		y: frame.y + box.y,
	});
	const shifted: ReportMap = {
		...map,
		main: offsetFrame(map.main),
		inset: map.inset
			? { ...offsetFrame(map.inset), pinLabels: map.inset.pinLabels }
			: null,
	};
	const frame = shifted.main;
	const title = shifted.title[locale];
	const small = 6;
	const tiny = 5;
	const pad = 3;

	page.drawText(title, {
		x: box.x,
		y: box.y + box.height - 8,
		size: 8,
		font,
		color: inkColor(ink.text),
	});

	strokeLines(page, frame, shifted.wards, ink.ward, 0.4);
	strokeLines(page, frame, shifted.roads, ink.road, 0.35);
	drawFrameEdge(page, frame);

	for (const pin of shifted.pins) {
		drawRing(page, frame, pin.ring, pin.radiusKm * 1000 * frame.scale);
		drawPin(page, font, frame, pin);
	}

	// North arrow, top-right of the field.
	const nx = frame.x + frame.width - 8;
	const ny = frame.y + frame.height - 10;
	page.drawLine({
		start: { x: nx, y: ny - 4 },
		end: { x: nx, y: ny + 8 },
		thickness: 0.7,
		color: inkColor(ink.text),
	});
	page.drawText("N", {
		x: nx - 1.8,
		y: ny + 9,
		size: 5,
		font,
		color: inkColor(ink.text),
	});

	drawScaleBar(page, font, shifted);

	// Legend column, right of the field frame, top-aligned.
	const legendX = frame.x + frame.width + 6;
	let legendY = frame.y + frame.height - 10;
	const swatchSize = 5;
	for (const entry of map.legend) {
		const swatchColor =
			entry.swatch === "road"
				? ink.road
				: entry.swatch === "ward"
					? ink.ward
					: entry.swatch === "ring"
						? ink.ring
						: ink.pin;
		page.drawRectangle({
			x: legendX,
			y: legendY,
			width: swatchSize,
			height: swatchSize,
			borderColor: inkColor(swatchColor),
			borderWidth: 0.6,
		});
		const label = entry.label;
		const maxWidth = box.x + box.width - legendX - swatchSize - 3;
		const fitted =
			font.widthOfTextAtSize(label, tiny) > maxWidth
				? `${label.slice(0, Math.max(4, Math.floor(label.length * (maxWidth / font.widthOfTextAtSize(label, tiny)))))}…`
				: label;
		page.drawText(fitted, {
			x: legendX + swatchSize + 3,
			y: legendY,
			size: tiny,
			font,
			color: inkColor(ink.text),
		});
		legendY -= swatchSize + 3.5;
	}

	if (shifted.inset) {
		const inset = shifted.inset;
		// Ring scale is intentionally enlarged for the primary-location inset.
		const insetRadius = Math.max(map.pins[0]?.radiusKm ?? 0, 0.15) * 1000;
		drawFrameEdge(page, inset);
		page.drawText(locale === "vi" ? "Phóng to" : "Zoom inset", {
			x: inset.x,
			y: inset.y + inset.height + 2,
			size: tiny,
			font,
			color: inkColor(ink.muted),
		});
		for (const pin of shifted.pins) {
			if (!inset.pinLabels.includes(pin.label)) continue;
			const [x, y] = projectToFrame(inset, pin.x, pin.y);
			const radius = insetRadius * inset.scale;
			if (radius > 0) {
				const ringSegments = 32;
				page.pushOperators(
					pushGraphicsState(),
					setStrokingRgbColor(ink.ring[0], ink.ring[1], ink.ring[2]),
					setLineWidth(0.45),
				);
				for (let index = 0; index <= ringSegments; index += 1) {
					const angle = (index / ringSegments) * Math.PI * 2;
					const px = x + Math.cos(angle) * radius;
					const py = y + Math.sin(angle) * radius;
					page.pushOperators(index === 0 ? moveTo(px, py) : lineTo(px, py));
				}
				page.pushOperators(closePath(), stroke(), popGraphicsState());
			}
			page.drawCircle({
				x,
				y,
				size: 1.5,
				borderColor: inkColor(ink.pin),
				borderWidth: 0.6,
			});
		}
	}

	// Attribution sits inside the box, directly under the map.
	const credit = shifted.credits[locale];
	const creditWidth = box.width - 2 * pad;
	const bottomBandY = box.y + 6;
	const tableLineHeight = tiny + 1.5;
	const tableHeight = Math.min(shifted.coordinates.length, 5) * tableLineHeight;
	const creditSize = 4.5;
	const maxCreditLines = Math.max(
		1,
		Math.floor((frame.y - 24 - tableHeight) / (creditSize + 1.5)),
	);
	const words = credit.split(" ");
	const creditLines: string[] = [];
	let current = "";
	for (const word of words) {
		const next = current ? `${current} ${word}` : word;
		if (font.widthOfTextAtSize(next, creditSize) > creditWidth && current) {
			creditLines.push(current);
			current = word;
		} else current = next;
	}
	if (current) creditLines.push(current);
	const clippedCreditLines = creditLines.slice(0, maxCreditLines);
	let creditY = bottomBandY + tableHeight + 3;
	for (const line of clippedCreditLines) {
		page.drawText(line, {
			x: box.x + pad,
			y: creditY,
			size: creditSize,
			font,
			color: inkColor(ink.muted),
		});
		creditY -= creditSize + 1.5;
	}

	// WGS84 table, right under the attribution.
	if (shifted.coordinates.length) {
		let rowY = bottomBandY + tableHeight - tableLineHeight + 3;
		for (const row of shifted.coordinates.slice(0, 5)) {
			const text = `${row.label}  ${row.text}`;
			page.drawText(text, {
				x: box.x + pad,
				y: rowY,
				size: tiny,
				font,
				color: inkColor(ink.text),
			});
			rowY -= tiny + 1.5;
		}
	}

	for (const note of shifted.notes) {
		page.drawText(note[locale], {
			x: box.x + pad,
			y: box.y + box.height - 18,
			size: tiny,
			font,
			color: inkColor(ink.muted),
		});
	}

	if (shifted.fallback) {
		page.drawText(locale === "vi" ? "Sơ đồ vị trí" : "Location diagram", {
			x: box.x + pad,
			y: box.y + box.height - 26,
			size: small,
			font,
			color: inkColor(ink.muted),
		});
	}
}
