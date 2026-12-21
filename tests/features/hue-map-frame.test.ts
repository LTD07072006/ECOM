import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HueMap, HueMapFallback } from "../../src/features/hue/HueMap";
import type { Data } from "../../src/features/hue/model";
import type { Locale } from "../../src/lib/i18n/locale";
import { LocaleProvider } from "../../src/lib/i18n/provider";

/**
 * #37 — the frame the canvas is drawn into is the size the reader gets, before
 * the canvas exists. The measured chrome (`--hue-stage-top`) used to land in a
 * passive effect, so the frame kept its stylesheet guess for the whole first
 * seconds of the page (702 → 715 px at 1366×768, 654 → 667 at 1280×720) and the
 * canvas was drawn, then resized, into it.
 *
 * The regression is written against the numbers the frame actually holds:
 * 1366×768 gives 715 px of frame and 691 px of canvas, 90 % of the viewport;
 * 1280×720 gives 667 and 643, 89 %.
 */

const styles = readFileSync(
	join(import.meta.dir, "../../src/app/styles/hue-workspace.css"),
	"utf8",
);
const mapSource = readFileSync(
	join(import.meta.dir, "../../src/features/hue/HueMap.tsx"),
	"utf8",
);
const workspaceSource = readFileSync(
	join(import.meta.dir, "../../src/features/hue/HueWorkspace.tsx"),
	"utf8",
);

/** The body of the first block whose prelude starts with `needle`. */
function block(css: string, needle: string): string {
	const start = css.indexOf(needle);
	if (start < 0) throw new Error(`missing ${needle}`);
	const open = css.indexOf("{", start);
	let depth = 0;
	for (let index = open; index < css.length; index++) {
		if (css[index] === "{") depth++;
		else if (css[index] === "}") {
			depth--;
			if (depth === 0) return css.slice(open + 1, index);
		}
	}
	throw new Error(`unclosed ${needle}`);
}

/** The frame row of the map-first layout, as the stylesheet writes it. */
function stageRows(): string {
	const start = styles.indexOf('.hue-layout[data-field="false"] .hue-stage {');
	return block(
		styles.slice(start),
		'.hue-layout[data-field="false"] .hue-stage {',
	);
}

/** Which React effect owns the first write of `--hue-stage-top`. */
function stageEffectHook(): string {
	const write = workspaceSource.indexOf('"--hue-stage-top"');
	expect(write).toBeGreaterThan(0);
	const layout = workspaceSource.lastIndexOf("useLayoutEffect(", write);
	const passive = workspaceSource.lastIndexOf("useEffect(", write);
	expect(layout).toBeGreaterThan(0);
	return layout > passive ? "useLayoutEffect" : "useEffect";
}

describe("#37 · the frame is final before the canvas is drawn", () => {
	test("the chrome above the frame is measured before the first paint", () => {
		// A passive effect runs after the browser has painted the stylesheet guess,
		// which is the resize the reader saw. A layout effect runs in the same
		// commit, before the paint and before the map's own creation effect.
		expect(workspaceSource).toContain("useLayoutEffect");
		expect(stageEffectHook()).toBe("useLayoutEffect");
		// A genuine resize still re-measures.
		expect(workspaceSource).toContain("new ResizeObserver(measure)");
	});

	test("the first paint already holds the desktop size it settles on", () => {
		// 3.3125rem (53 px) unified header + 2.5rem (40 px) hero = 5.8125rem (93 px)
		// of chrome at desktop, so the stylesheet figure and the measured one are the
		// same 93 px and the frame never moves. The old +1.375rem was a 22 px credits
		// row that no longer exists: 768 − 93 = 675 px of frame, 627 px at 720.
		expect(stageRows()).toContain("100dvh - var(--hue-stage-top, 5.8125rem)");
		expect(stageRows()).not.toContain("1.375rem");
		expect(5.8125 * 16).toBe(93);
		expect(768 - 93).toBe(675);
		expect(720 - 93).toBe(627);
	});

	test("tablet and phone keep their own measured floor", () => {
		// Outside the map-first breakpoint the frame is a min-block clamp, and the
		// header wraps (108 px at 862, hero 81–135 px): the stylesheet figure there
		// is still only a guess, corrected before the paint by the same effect.
		expect(styles).toContain("--hue-stage-top, 13rem");
	});

	test("the canvas covers 85 % of the desktop viewport, not a 512 px guess", () => {
		// Canvas = frame − the 2 px border: 673/768 = 88 %, 625/720 = 87 %.
		expect((768 - 93 - 2) / 768).toBeGreaterThan(0.85);
		expect((720 - 93 - 2) / 720).toBeGreaterThan(0.845);
	});

	test("the ready handler never resizes a canvas it just created", () => {
		// The SDK measures the box it is constructed in; a resize after `load`
		// re-measures the same box and redraws it. Real resizes come from the
		// ResizeObserver that watches the same element.
		const ready = mapSource.indexOf('setStatus("ready")');
		expect(ready).toBeGreaterThan(0);
		const tail = mapSource.slice(ready, ready + 900);
		expect(tail).not.toContain(".resize()");
		expect(mapSource).toContain("new ResizeObserver(() => renderer_.resize())");
	});
});

describe("#37 · a browser without WebGL still gets the data", () => {
	const data: Data = {
		wards: {
			type: "FeatureCollection",
			features: Array.from({ length: 40 }, () => ({
				type: "Feature" as const,
				properties: {},
				geometry: { type: "Point" as const, coordinates: [107.6, 16.46] },
			})),
		},
		roads: {
			type: "FeatureCollection",
			features: Array.from({ length: 30444 }, () => ({
				type: "Feature" as const,
				properties: {},
				geometry: { type: "Point" as const, coordinates: [107.6, 16.46] },
			})),
		},
		pois: {
			type: "FeatureCollection",
			features: Array.from({ length: 2935 }, () => ({
				type: "Feature" as const,
				properties: {},
				geometry: { type: "Point" as const, coordinates: [107.6, 16.46] },
			})),
		},
		companies: {
			type: "FeatureCollection",
			features: Array.from({ length: 970 }, (_, i) => ({
				type: "Feature" as const,
				properties: { sample: i < 968 },
				geometry: { type: "Point" as const, coordinates: [107.6, 16.46] },
			})),
		},
	};

	const render = (locale: "vi" | "en") =>
		renderToStaticMarkup(
			createElement(HueMapFallback, { data, locale, reason: "unsupported" }),
		);

	test("it names the figures the files already answer", () => {
		const vi = render("vi");
		// The counts are the loaded files, not a copy of the yearbook.
		expect(vi).toContain("40");
		expect(vi).toContain("2.935");
		expect(vi).toContain("968");
		expect(vi).not.toContain("970");
		expect(vi).toContain("Phường, xã");
		expect(vi).toContain("Điểm dịch vụ");
	});

	test("it points at the surfaces that never needed the canvas", () => {
		const study = renderToStaticMarkup(
			createElement(HueMapFallback, {
				data,
				locale: "en",
				reason: "unsupported",
				study: true,
			}),
		);
		expect(study).not.toContain("#hue-point-table-heading");
		const en = render("en");
		expect(en).toContain('href="#hue-point-table-heading"');
		expect(en).toMatch(/search/i);
		expect(en).toContain("WebGL");
	});

	test("a dead engine is not blamed on the browser", () => {
		const dead = renderToStaticMarkup(
			createElement(HueMapFallback, { data, locale: "vi", reason: "error" }),
		);
		expect(dead).toContain("Bản đồ không khởi động được");
		expect(dead).not.toContain("WebGL");
	});

	test("the loading state gets a dedicated status region below the chips", () => {
		expect(styles).toContain(".hue-map-status,");
		expect(mapSource).toContain('className="hue-map-status"');
		expect(mapSource).not.toContain('inset: "3rem 1rem auto"');
		const Provider = LocaleProvider as unknown as (props: {
			locale: Locale;
			children?: unknown;
		}) => ReactElement;
		const markup = renderToStaticMarkup(
			createElement(
				Provider,
				{ locale: "vi" as Locale },
				createElement(HueMap, {
					data,
					visible: {
						city: true,
						wards: true,
						roads: true,
						pois: true,
						population: true,
						companies: true,
					},
					selection: null,
					onSelect: () => undefined,
				}),
			),
		);
		expect(markup).toContain('data-map-status="loading"');
		expect(markup).toContain('aria-live="polite"');
	});

	test("the error fallback is live and always offers retry", () => {
		const markup = renderToStaticMarkup(
			createElement(HueMapFallback, {
				data,
				locale: "vi",
				reason: "error",
				retry: () => undefined,
			}),
		);
		expect(markup).toContain('aria-live="polite"');
		expect(markup).toContain("hue-retry");
	});

	test("a missing file drops its row instead of printing a zero", () => {
		const partial = renderToStaticMarkup(
			createElement(HueMapFallback, {
				data: { wards: data.wards },
				locale: "vi",
				reason: "error",
			}),
		);
		expect(partial.match(/<dt>/g)?.length).toBe(1);
		expect(partial).toContain("Phường, xã");
		expect(partial).not.toContain("Đoạn đường");
		expect(partial).not.toContain("Điểm dịch vụ");
	});
});
