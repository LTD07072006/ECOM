/**
 * Small layout engine on top of pdf-lib: measured wrapping, pagination,
 * repeating table headers and footers. pdf-lib is imported as types only so
 * the heavy PDF bundle stays behind the dynamic export entry point.
 */
import type { PDFDocument, PDFFont, PDFPage, RGB } from "pdf-lib";

export const A4_PAGE = { width: 595.28, height: 841.89 } as const;
/** 15 mm margins. */
export const REPORT_MARGIN = 42.52;
export const REPORT_CONTENT_WIDTH = A4_PAGE.width - REPORT_MARGIN * 2;

export type ReportFonts = { regular: PDFFont; bold: PDFFont };

export type ReportPalette = {
	ink: RGB;
	muted: RGB;
	teal: RGB;
	tealDark: RGB;
	soft: RGB;
	line: RGB;
	white: RGB;
	gold: RGB;
	indigo: RGB;
};

export type MeasureText = (text: string) => number;

export type TableOptions = {
	fontSize?: number;
	headerFontSize?: number;
};

/**
 * Word wrap measured in points. Newlines are respected, and a token wider
 * than the column is split by code point so it never runs off the page.
 */
export function wrapText(
	text: string,
	maxWidth: number,
	measure: MeasureText,
): string[] {
	const lines: string[] = [];
	const blocks = String(text ?? "").split(/\r?\n/);
	for (const block of blocks) {
		const words = block.trim().split(/\s+/).filter(Boolean);
		if (words.length === 0) {
			lines.push("");
			continue;
		}
		let line = "";
		for (const word of words) {
			const candidate = line ? `${line} ${word}` : word;
			if (measure(candidate) <= maxWidth) {
				line = candidate;
				continue;
			}
			if (line) {
				lines.push(line);
				line = "";
			}
			if (measure(word) <= maxWidth) {
				line = word;
				continue;
			}
			let chunk = "";
			for (const character of Array.from(word)) {
				const next = chunk + character;
				if (chunk && measure(next) > maxWidth) {
					lines.push(chunk);
					chunk = character;
				} else {
					chunk = next;
				}
			}
			line = chunk;
		}
		if (line) lines.push(line);
	}
	return lines.length ? lines : [""];
}

/** Clamp a single line with an ASCII ellipsis when it cannot fit. */
export function truncateText(
	text: string,
	maxWidth: number,
	measure: MeasureText,
): string {
	if (measure(text) <= maxWidth) return text;
	const suffix = "...";
	let out = "";
	for (const character of Array.from(text)) {
		if (measure(out + character + suffix) > maxWidth) break;
		out += character;
	}
	return out ? `${out}${suffix}` : suffix;
}

export class PdfLayout {
	readonly doc: PDFDocument;
	readonly fonts: ReportFonts;
	readonly palette: ReportPalette;
	readonly pages: PDFPage[] = [];
	private current: PDFPage;
	private y = 0;

	constructor(doc: PDFDocument, fonts: ReportFonts, palette: ReportPalette) {
		this.doc = doc;
		this.fonts = fonts;
		this.palette = palette;
		this.current = doc.addPage([A4_PAGE.width, A4_PAGE.height]);
		this.pages.push(this.current);
		this.y = A4_PAGE.height - REPORT_MARGIN;
	}

	get page(): PDFPage {
		return this.current;
	}

	get cursorY(): number {
		return this.y;
	}

	set cursorY(value: number) {
		this.y = value;
	}

	get left(): number {
		return REPORT_MARGIN;
	}

	get right(): number {
		return A4_PAGE.width - REPORT_MARGIN;
	}

	get bottom(): number {
		return REPORT_MARGIN;
	}

	get contentWidth(): number {
		return REPORT_CONTENT_WIDTH;
	}

	get remaining(): number {
		return this.y - this.bottom;
	}

	addPage(): PDFPage {
		this.current = this.doc.addPage([A4_PAGE.width, A4_PAGE.height]);
		this.pages.push(this.current);
		this.y = A4_PAGE.height - REPORT_MARGIN;
		return this.current;
	}

	ensure(height: number): boolean {
		if (this.y - height < this.bottom) {
			this.addPage();
			return true;
		}
		return false;
	}

	measureText(text: string, size: number, bold = false): number {
		const font = bold ? this.fonts.bold : this.fonts.regular;
		return font.widthOfTextAtSize(text, size);
	}

	drawText(
		text: string,
		x: number,
		baseline: number,
		options: { size?: number; bold?: boolean; color?: RGB } = {},
	): void {
		const size = options.size ?? 10;
		this.current.drawText(text, {
			x,
			y: baseline,
			size,
			font: options.bold ? this.fonts.bold : this.fonts.regular,
			color: options.color ?? this.palette.ink,
		});
	}

	heading(text: string, level: 1 | 2 | 3 = 2): void {
		const size = level === 1 ? 19 : level === 2 ? 13 : 11;
		const before = level === 1 ? 0 : level === 2 ? 10 : 6;
		const after = level === 1 ? 8 : level === 2 ? 6 : 4;
		if (before > 0) {
			this.y -= before;
			if (this.y < this.bottom) this.addPage();
		}
		const rule = level <= 2 ? 6 : 0;
		this.ensure(size * 1.45 + after + rule + 34);
		const baseline = this.y - size * 0.9;
		this.drawText(text, this.left, baseline, {
			size,
			bold: true,
			color: this.palette.tealDark,
		});
		this.y = baseline - 3;
		if (level <= 2) {
			this.current.drawLine({
				start: { x: this.left, y: this.y },
				end: { x: this.right, y: this.y },
				thickness: level === 1 ? 1.1 : 0.6,
				color: this.palette.teal,
			});
			this.y -= 3;
		}
		this.y -= after;
	}

	paragraph(
		text: string,
		options: {
			size?: number;
			color?: RGB;
			bold?: boolean;
			gapAfter?: number;
			indent?: number;
			lineHeightFactor?: number;
			maxWidth?: number;
		} = {},
	): number {
		const size = options.size ?? 10;
		const indent = options.indent ?? 0;
		const maxWidth = (options.maxWidth ?? this.contentWidth) - indent;
		const bold = options.bold ?? false;
		const measure: MeasureText = (value) => this.measureText(value, size, bold);
		const lines = wrapText(text, maxWidth, measure);
		const lineHeight = size * (options.lineHeightFactor ?? 1.35);
		let drawn = 0;
		for (const line of lines) {
			if (this.y - lineHeight < this.bottom) this.addPage();
			const baseline = this.y - size * 0.82;
			if (line) {
				this.drawText(line, this.left + indent, baseline, {
					size,
					color: options.color ?? this.palette.ink,
					bold,
				});
			}
			this.y -= lineHeight;
			drawn += lineHeight;
		}
		const gap = options.gapAfter ?? 4;
		this.y -= gap;
		return drawn + gap;
	}

	bullets(
		items: readonly string[],
		options: {
			size?: number;
			color?: RGB;
			gapAfter?: number;
			itemGap?: number;
		} = {},
	): void {
		const size = options.size ?? 10;
		const lineHeight = size * 1.35;
		const indent = 12;
		const measure: MeasureText = (value) =>
			this.measureText(value, size, false);
		for (const item of items) {
			const lines = wrapText(item, this.contentWidth - indent, measure);
			if (this.y - lineHeight * Math.min(lines.length, 2) < this.bottom) {
				this.addPage();
			}
			lines.forEach((line, index) => {
				if (this.y - lineHeight < this.bottom) this.addPage();
				const baseline = this.y - size * 0.82;
				if (index === 0) {
					this.drawText("•", this.left, baseline, {
						size,
						color: options.color ?? this.palette.teal,
					});
				}
				if (line) {
					this.drawText(line, this.left + indent, baseline, {
						size,
						color: options.color ?? this.palette.ink,
					});
				}
				this.y -= lineHeight;
			});
			this.y -= options.itemGap ?? 2;
		}
		this.y -= options.gapAfter ?? 4;
	}

	definitionList(
		rows: ReadonlyArray<readonly [string, string]>,
		options: { labelWidth?: number; size?: number } = {},
	): void {
		const labelWidth = options.labelWidth ?? 140;
		const size = options.size ?? 10;
		const gap = 8;
		const valueWidth = this.contentWidth - labelWidth - gap;
		const lineHeight = size * 1.32;
		const measure: MeasureText = (value) =>
			this.measureText(value, size, false);
		for (const [label, value] of rows) {
			const lines = wrapText(value, valueWidth, measure);
			const rowHeight = lines.length * lineHeight;
			if (this.y - rowHeight - 3 < this.bottom) this.addPage();
			const top = this.y;
			this.drawText(label, this.left, top - 9 * 0.82, {
				size: 9,
				bold: true,
				color: this.palette.muted,
			});
			let cursor = top;
			for (const line of lines) {
				this.drawText(
					line,
					this.left + labelWidth + gap,
					cursor - size * 0.82,
					{
						size,
						color: this.palette.ink,
					},
				);
				cursor -= lineHeight;
			}
			this.y = top - rowHeight - 2;
		}
		this.y -= 4;
	}

	/**
	 * Table with measured wrapping and a header repeated on every page. Normal
	 * rows stay whole; an unusually tall row is split by wrapped line.
	 */
	table(
		headers: readonly string[],
		rows: ReadonlyArray<readonly string[]>,
		widths: readonly number[],
		options: TableOptions = {},
	): void {
		const size = options.fontSize ?? 9;
		const headerSize = options.headerFontSize ?? size;
		const lineHeight = size * 1.3;
		const headerLineHeight = headerSize * 1.3;
		const padX = 4;
		const padY = 3;
		const x0 = this.left;
		const totalWidth = widths.reduce((sum, width) => sum + width, 0);
		const regularMeasure: MeasureText = (value) =>
			this.measureText(value, size, false);
		const boldMeasure: MeasureText = (value) =>
			this.measureText(value, headerSize, true);
		const cellLines = (value: string, width: number, header: boolean) =>
			wrapText(
				value,
				Math.max(8, width - padX * 2),
				header ? boldMeasure : regularMeasure,
			);
		const headerLines = headers.map((header, index) =>
			cellLines(header, widths[index] ?? 20, true),
		);
		const headerHeight =
			Math.max(1, ...headerLines.map((lines) => lines.length)) *
				headerLineHeight +
			padY * 2;

		const drawHeader = () => {
			const top = this.y;
			this.current.drawRectangle({
				x: x0,
				y: top - headerHeight,
				width: totalWidth,
				height: headerHeight,
				color: this.palette.soft,
			});
			let x = x0;
			headerLines.forEach((lines, columnIndex) => {
				const width = widths[columnIndex] ?? 20;
				lines.forEach((line, lineIndex) => {
					if (!line) return;
					this.drawText(
						line,
						x + padX,
						top - padY - headerSize * 0.82 - lineIndex * headerLineHeight,
						{ size: headerSize, bold: true, color: this.palette.tealDark },
					);
				});
				x += width;
			});
			this.current.drawLine({
				start: { x: x0, y: top - headerHeight },
				end: { x: x0 + totalWidth, y: top - headerHeight },
				thickness: 0.6,
				color: this.palette.teal,
			});
			this.y = top - headerHeight;
		};

		this.ensure(headerHeight + lineHeight + padY * 2);
		drawHeader();

		for (const row of rows) {
			const linesByColumn = widths.map((width, columnIndex) =>
				cellLines(row[columnIndex] ?? "", width, false),
			);
			const totalLines = Math.max(
				1,
				...linesByColumn.map((lines) => lines.length),
			);
			let lineStart = 0;
			const wholeHeight = totalLines * lineHeight + padY * 2;
			if (
				wholeHeight > this.remaining &&
				wholeHeight + headerHeight <=
					A4_PAGE.height - REPORT_MARGIN - this.bottom
			) {
				this.addPage();
				drawHeader();
			}
			while (lineStart < totalLines) {
				const available = this.y - this.bottom;
				const fit = Math.floor((available - padY * 2) / lineHeight);
				if (fit < 1) {
					this.addPage();
					drawHeader();
					continue;
				}
				const chunk = Math.min(totalLines - lineStart, fit);
				const rowHeight = chunk * lineHeight + padY * 2;
				const top = this.y;
				let x = x0;
				linesByColumn.forEach((lines, columnIndex) => {
					const width = widths[columnIndex] ?? 20;
					for (let index = lineStart; index < lineStart + chunk; index += 1) {
						const line = lines[index];
						if (!line) continue;
						this.drawText(
							line,
							x + padX,
							top - padY - size * 0.82 - (index - lineStart) * lineHeight,
							{ size, color: this.palette.ink },
						);
					}
					x += width;
				});
				this.current.drawLine({
					start: { x: x0, y: top - rowHeight },
					end: { x: x0 + totalWidth, y: top - rowHeight },
					thickness: 0.4,
					color: this.palette.line,
				});
				this.y = top - rowHeight;
				lineStart += chunk;
				if (lineStart < totalLines) {
					this.addPage();
					drawHeader();
				}
			}
		}
		this.y -= 6;
	}
}
