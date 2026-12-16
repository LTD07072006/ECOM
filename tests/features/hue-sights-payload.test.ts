/**
 * QA-04 (second half) — the sights cards must not flash grey boxes.
 *
 * Two levers, both measured from the shipped bytes rather than trusted:
 *   1. a card photograph is a 640 px card (half the pixels of the 900 px file
 *      the shelf shipped), inside a stated byte budget;
 *   2. the first screenful (8 cards) is preloaded while a reader is still on
 *      the comparison tab, so switching to "Khám phá Huế" draws finished
 *      images instead of empty frames.
 *
 * Attribution is part of the contract: the credit line states the change that
 * was actually applied to the file, and `credits.json` mirrors the record.
 */

import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FieldPanel } from "../../src/features/hue/FieldPanel";
import type { Data } from "../../src/features/hue/model";
import { SightPreload, sightPreloads } from "../../src/features/hue/Sights";
import { sights } from "../../src/features/hue/sights-data";
import type { useFieldwork } from "../../src/features/hue/useFieldwork";
import type { Locale } from "../../src/lib/i18n/locale";
import { LocaleProvider } from "../../src/lib/i18n/provider";

const hueDir = join(import.meta.dir, "../../public/hue");

/** The eleven cards this feature owns; the five landmarks read the media shelf. */
const shelf = sights.filter((sight) =>
	sight.photo.file.startsWith("/hue/sights/"),
);

/** Card width the QA-04 spec asks for, and the byte budget that follows it. */
const cardWidth = 640;
const cardBytes = 70_000;

/** 24-bit little-endian canvas size from the WebP header, no decoder needed. */
function webpSize(bytes: Buffer): { width: number; height: number } {
	if (bytes.toString("ascii", 0, 4) !== "RIFF") throw new Error("not a RIFF");
	if (bytes.toString("ascii", 8, 12) !== "WEBP") throw new Error("not WebP");
	const chunk = bytes.toString("ascii", 12, 16);
	if (chunk === "VP8 ") {
		return {
			width: bytes.readUInt16LE(26) & 0x3fff,
			height: bytes.readUInt16LE(28) & 0x3fff,
		};
	}
	if (chunk === "VP8L") {
		const bits = bytes.readUInt32LE(21);
		return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
	}
	if (chunk === "VP8X") {
		return {
			width: bytes.readUIntLE(24, 3) + 1,
			height: bytes.readUIntLE(27, 3) + 1,
		};
	}
	throw new Error(`unhandled WebP chunk ${chunk}`);
}

const Provider = LocaleProvider as unknown as (props: {
	locale: Locale;
}) => ReactElement;

/* --------------------------------------------------------- the card budget */

describe("hue sights · card payload", () => {
	test("every shelf photograph is a 640 px card inside the byte budget", () => {
		expect(shelf.length).toBeGreaterThanOrEqual(8);
		for (const sight of shelf) {
			const photo = sight.photo;
			const path = join(hueDir, "..", photo.file);
			const bytes = readFileSync(path);
			// The record must describe the bytes that ship, not a plan.
			const size = webpSize(bytes);
			expect({ file: photo.file, ...size }).toEqual({
				file: photo.file,
				width: photo.width,
				height: photo.height,
			});
			expect(bytes.length).toBe(photo.bytes);
			expect(createHash("sha256").update(bytes).digest("hex")).toBe(
				photo.sha256,
			);
			// A card is drawn at 272–380 CSS px, so 640 px is the 1.7–2.3x card.
			expect(photo.width).toBeLessThanOrEqual(cardWidth);
			expect(bytes.length).toBeLessThanOrEqual(cardBytes);
			expect(statSync(path).size).toBe(photo.bytes);
		}
	});

	test("the credit line states the downscale the file actually took", () => {
		for (const sight of shelf) {
			for (const locale of ["vi", "en"] as const) {
				const change = sight.photo.change[locale];
				expect(change).toContain(String(cardWidth));
				expect(change).not.toContain("900 px");
			}
			// Author and licence are untouched by a resize.
			expect(sight.photo.author).not.toBe("");
			expect(sight.photo.license).not.toBe("");
			expect(
				sight.photo.page.startsWith("https://commons.wikimedia.org/"),
			).toBe(true);
		}
	});

	test("the shelf credits file mirrors the shipped records", () => {
		const credits = JSON.parse(
			readFileSync(join(hueDir, "sights", "credits.json"), "utf8"),
		);
		expect(credits).toEqual(shelf.map(({ photo }) => photo));
	});
});

/* ------------------------------------------------------------- the preload */

describe("hue sights · first screenful preload", () => {
	test("the preload list is the first eight cards, distinct and on disk", () => {
		expect(sightPreloads).toHaveLength(8);
		expect(sightPreloads.map((photo) => photo.file)).toEqual(
			sights.slice(0, 8).map((sight) => sight.photo.file),
		);
		expect(new Set(sightPreloads.map((photo) => photo.file)).size).toBe(8);
		for (const photo of sightPreloads) {
			expect(statSync(join(hueDir, "..", photo.file)).size).toBe(photo.bytes);
		}
	});

	test("the links ask for the eight card images at low priority", () => {
		const html = renderToStaticMarkup(createElement(SightPreload));
		const links = html.match(/<link [^>]+>/g) ?? [];
		expect(links).toHaveLength(8);
		for (const [index, link] of links.entries()) {
			expect(link).toContain('rel="preload"');
			expect(link).toContain('as="image"');
			expect(link).toContain(`href="${sightPreloads[index].file}"`);
			// The map layers are the heavy fetch on this page: the gallery never
			// competes with them for bandwidth.
			expect(link).toMatch(/fetchpriority="low"/i);
		}
	});

	test("the comparison tab mounts the preload before the gallery exists", () => {
		// QA-04: the reader is on "Chấm vị trí" when the eight images should start
		// loading, so the discovery tab they open next has them already decoded.
		const html = renderPanel();
		const links = html.match(/<link [^>]+>/g) ?? [];
		expect(links.map((link) => /href="([^"]+)"/.exec(link)?.[1])).toEqual(
			sightPreloads.map((photo) => photo.file),
		);
		expect(html).toContain("hue-site");
	});
});

/* ---------------------------------------------------------------- fixture */

const noop = () => undefined;

/** The comparison tab's own work state; only the fields the panel reads. */
function work() {
	return {
		mode: "sites",
		gapActive: false,
		placing: false,
		setPlacing: noop,
		changeMode: noop,
		painted: {},
		sites: {
			pins: [],
			onPins: noop,
			sector: "food" as const,
			onSector: noop,
			radiusKm: 1,
			onRadius: noop,
			gap: false,
			onGap: noop,
			onFit: noop,
		},
		discovery: {
			saved: [],
			onSave: noop,
			onShow: noop,
			onChange: noop,
			privateSession: false,
		},
	} as unknown as ReturnType<typeof useFieldwork>;
}

function renderPanel(): string {
	const data: Data = {};
	return renderToStaticMarkup(
		createElement(
			Provider,
			{ locale: "vi" },
			createElement(FieldPanel, {
				work: work(),
				data,
				selection: null,
				onSelect: noop,
				onMap: noop,
			}),
		),
	);
}
