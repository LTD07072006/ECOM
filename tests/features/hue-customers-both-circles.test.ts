import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Data } from "../../src/features/hue/model";
import {
	focusPadding,
	focusStudyRadius,
	radiusBounds,
	studyToolbarInsets,
} from "../../src/features/hue/radius-focus";
import { Customers } from "../../src/features/hue/studies/Customers";
import {
	demoCenters,
	type StudyScope,
} from "../../src/features/hue/studies/study";
import type { WemapMap } from "../../src/features/hue/wemap-map";
import type { Locale } from "../../src/lib/i18n/locale";
import { LocaleProvider } from "../../src/lib/i18n/provider";

const Provider = LocaleProvider as unknown as (props: {
	locale: Locale;
	children?: ReactElement;
}) => ReactElement;

const empty: GeoJSON.FeatureCollection = {
	type: "FeatureCollection",
	features: [],
};
const data: Data = { pois: empty, wards: empty, city: empty };
const scope: StudyScope = {
	wards: [],
	centers: [demoCenters[0], demoCenters[1]],
	industry: "cafe",
	radiusKm: 0.5,
};

function renderCustomers(locale: "vi" | "en", centers = scope.centers): string {
	return renderToStaticMarkup(
		createElement(
			Provider,
			{ locale },
			createElement(Customers, {
				locale,
				onlineBasemap: false,
				data,
				scope: { ...scope, centers },
				update: () => {},
				loadRoads: () => {},
			}),
		),
	);
}

type ToolbarRect = { top: number; bottom: number };

/** Minimal map implementing the projection and framing calls a radius fit uses. */
function fakeMap(
	options: {
		width?: number;
		height?: number;
		frameX?: number;
		frameY?: number;
		toolbarRect?: ToolbarRect | null;
	} = {},
) {
	const width = options.width ?? 760;
	const height = options.height ?? 520;
	const frameX = options.frameX ?? 40;
	const frameY = options.frameY ?? 100;
	let lon = 107.58;
	let lat = 16.46;
	let zoom = 12;

	const world = (z: number) => 512 * 2 ** z;
	const projectWorld = (lng: number, latitude: number, z: number) => {
		const size = world(z);
		const sin = Math.sin((latitude * Math.PI) / 180);
		return {
			x: size * ((lng + 180) / 360),
			y: size * (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)),
		};
	};
	const project = (
		coordinates: [number, number] | { lng: number; lat: number },
	) => {
		const [lng, latitude] = Array.isArray(coordinates)
			? coordinates
			: [coordinates.lng, coordinates.lat];
		const point = projectWorld(lng, latitude, zoom);
		const center = projectWorld(lon, lat, zoom);
		return {
			x: width / 2 + point.x - center.x,
			y: height / 2 + point.y - center.y,
		};
	};
	const unproject = ([x, y]: [number, number]) => {
		const size = world(zoom);
		const center = projectWorld(lon, lat, zoom);
		const worldX = center.x + (x - width / 2);
		const worldY = center.y + (y - height / 2);
		const n = Math.PI - (2 * Math.PI * worldY) / size;
		return {
			lng: (worldX / size) * 360 - 180,
			lat: (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))),
		};
	};

	const tools = options.toolbarRect
		? {
				getBoundingClientRect: () => ({
					x: frameX,
					y: options.toolbarRect!.top,
					top: options.toolbarRect!.top,
					bottom: options.toolbarRect!.bottom,
					left: frameX,
					right: frameX + width,
					width,
					height: options.toolbarRect!.bottom - options.toolbarRect!.top,
				}),
			}
		: null;
	const studyFrame = {
		querySelector: (selector: string) =>
			selector === ".hue-tools" ? tools : null,
	};
	const canvas = {
		closest: (selector: string) =>
			selector === ".study-map" ? studyFrame : null,
		ownerDocument: { querySelector: () => null },
		getBoundingClientRect: () => ({
			x: frameX,
			y: frameY,
			top: frameY,
			bottom: frameY + height,
			left: frameX,
			right: frameX + width,
			width,
			height,
		}),
	};
	const map = {
		getCanvas: () => canvas,
		project: (coordinates: [number, number] | { lng: number; lat: number }) =>
			project(coordinates),
		unproject: (coordinates: [number, number]) => unproject(coordinates),
		jumpTo: (next: { center?: [number, number]; zoom?: number }) => {
			if (next.center) {
				lon = next.center[0];
				lat = next.center[1];
			}
			if (typeof next.zoom === "number") zoom = next.zoom;
		},
		getCenter: () => ({ lng: lon, lat }),
		getZoom: () => zoom,
	};
	return {
		map: map as unknown as WemapMap,
		project,
	};
}

describe("Customers · both circles stay in view", () => {
	test("the map offers one Xem cả hai / View both button in each locale", () => {
		expect(renderCustomers("vi", [demoCenters[0]])).not.toContain("Xem cả hai");
		const vi = renderCustomers("vi");
		expect(vi).toContain("Xem cả hai");
		expect(vi.match(/Xem cả hai/g) ?? []).toHaveLength(1);
		const en = renderCustomers("en");
		expect(en).toContain("View both");
		expect(en.match(/View both/g) ?? []).toHaveLength(1);
	});

	test("Customers wires the both-circle fit to samples, centres, radius, basemap source and the button", () => {
		const source = readFileSync(
			join(import.meta.dir, "../../src/features/hue/studies/Customers.tsx"),
			"utf8",
		);
		expect(source).toContain(
			"fitRadius={centers.length === 2 ? fitRadius : null}",
		);
		expect(source).toContain("setFitNonce((value) => value + 1)");
		const memo = source.slice(
			source.indexOf("const fitRadius = useMemo"),
			source.indexOf(");", source.indexOf("const fitRadius = useMemo")),
		);
		expect(memo).toContain("centers");
		expect(memo).toContain("scope.radiusKm");
		expect(memo).toContain("activeBasemap");
		expect(memo).toContain("fitNonce");
	});

	test("StudyMap fits the radius prop on a new map or engine and after the single-focus effect", () => {
		const source = readFileSync(
			join(import.meta.dir, "../../src/features/hue/studies/StudyMap.tsx"),
			"utf8",
		);
		expect(source).toContain("fitRadius?:");
		expect(source).toContain(
			"focusStudyRadius(map, fitRadius.centers, fitRadius.radiusKm)",
		);
		expect(source).toContain("[map, engine, fitRadius]");
		const focusEffect = source.indexOf(
			"map.jumpTo({ center: [lon, lat], zoom: zoom ?? 14 })",
		);
		const fitEffect = source.indexOf("focusStudyRadius(map, fitRadius.centers");
		expect(focusEffect).toBeGreaterThan(-1);
		expect(fitEffect).toBeGreaterThan(focusEffect);
	});

	test("a floating study toolbar is reserved as a top inset but a non-overlapping one is ignored", () => {
		const frame = { x: 40, y: 100, width: 760, height: 520 };
		const insets = { top: 12, right: 0, bottom: 0, left: 0 };
		expect(studyToolbarInsets(frame, insets, 196)).toEqual({
			...insets,
			top: 96,
		});
		expect(studyToolbarInsets(frame, insets, 120)).toEqual({
			...insets,
			top: 20,
		});
		expect(studyToolbarInsets(frame, insets, 100)).toEqual(insets);
		expect(studyToolbarInsets(frame, insets, 80)).toEqual(insets);
		expect(studyToolbarInsets(frame, insets, null)).toEqual(insets);
		// A pathologically tall toolbar still leaves the visible floor.
		expect(studyToolbarInsets(frame, insets, 10_000).top).toBe(520 - 48);
	});

	test("focusStudyRadius frames both circles inside the padded canvas below the toolbar", () => {
		const frameY = 100;
		const toolbarBottom = 196;
		const fake = fakeMap({
			width: 760,
			height: 520,
			frameX: 40,
			frameY,
			toolbarRect: { top: 108, bottom: toolbarBottom },
		});
		const centers = [demoCenters[0], demoCenters[1]];
		expect(focusStudyRadius(fake.map, centers, 0.5)).toBe(true);

		const bounds = radiusBounds(centers, 0.5) as [
			number,
			number,
			number,
			number,
		];
		const corners = [
			fake.project([bounds[0], bounds[1]]),
			fake.project([bounds[2], bounds[1]]),
			fake.project([bounds[2], bounds[3]]),
			fake.project([bounds[0], bounds[3]]),
		];
		const xs = corners.map((point) => point.x);
		const ys = corners.map((point) => point.y);
		const toolbarCover = toolbarBottom - frameY;

		expect(Math.min(...ys)).toBeGreaterThanOrEqual(
			toolbarCover + focusPadding - 1,
		);
		expect(Math.min(...xs)).toBeGreaterThanOrEqual(focusPadding - 1);
		expect(Math.max(...xs)).toBeLessThanOrEqual(760 - focusPadding + 1);
		expect(Math.max(...ys)).toBeLessThanOrEqual(520 - focusPadding + 1);

		for (const center of centers) {
			const projected = fake.project([center.lon, center.lat]);
			expect(projected.x).toBeGreaterThanOrEqual(focusPadding - 1);
			expect(projected.x).toBeLessThanOrEqual(760 - focusPadding + 1);
			expect(projected.y).toBeGreaterThanOrEqual(toolbarCover + 1);
			expect(projected.y).toBeLessThanOrEqual(520 - focusPadding + 1);
		}
	});

	test("a larger radius zooms the pair out instead of clipping one circle", () => {
		const small = fakeMap({ toolbarRect: { top: 108, bottom: 196 } });
		const large = fakeMap({ toolbarRect: { top: 108, bottom: 196 } });
		const centers = [demoCenters[0], demoCenters[1]];
		expect(focusStudyRadius(small.map, centers, 0.5)).toBe(true);
		expect(focusStudyRadius(large.map, centers, 1)).toBe(true);
		const smallBounds = radiusBounds(centers, 0.5) as number[];
		const largeBounds = radiusBounds(centers, 1) as number[];
		expect(largeBounds[2] - largeBounds[0]).toBeGreaterThan(
			smallBounds[2] - smallBounds[0],
		);
		const smallSpan =
			small.project([smallBounds[2], smallBounds[3]]).x -
			small.project([smallBounds[0], smallBounds[1]]).x;
		const largeSpan =
			large.project([largeBounds[2], largeBounds[3]]).x -
			large.project([largeBounds[0], largeBounds[1]]).x;
		expect(largeSpan).toBeLessThanOrEqual(760 - 2 * focusPadding + 1);
		expect(largeSpan).toBeGreaterThan(0);
		expect(smallSpan).toBeLessThanOrEqual(760 - 2 * focusPadding + 1);
	});
});
