/**
 * Huế map sprites: one pin per industry, drawn once with Canvas 2D and handed to
 * the SDK as an image, so no sprite server, token or remote request is involved.
 *
 * The categories here are **visual only**. A pin says what a place looks like at
 * a glance; how many cafés a radius holds stays with `market-categories.ts` and
 * the ward analysis. The four market categories keep their legend colour, so a
 * pin, its legend row and its count can never disagree.
 *
 * Rastered at `mapIconPixelRatio` and drawn at a fixed CSS size, so a pin is the
 * same crisp shape on a phone and on a projector.
 */
import { marketCategories } from "./market-categories";
import type { Data } from "./model";
import { poiGroup } from "./points";
import {
	paintSightSealGlyph,
	SIGHT_SEAL_GLYPH_BOX,
	SIGHT_SEAL_INNER_POINTS,
	SIGHT_SEAL_INNER_STROKE,
	SIGHT_SEAL_OUTER_POINTS,
	SIGHT_SEAL_OUTER_STROKE,
	SIGHT_SEAL_PALETTE,
	SIGHT_SEAL_VIEWBOX,
	sightSealGlyphKey,
	sightSealGlyphs,
} from "./sight-seal-art";
import { poiAnchoredSights } from "./sights-data";

export type MapIconId =
	| "pin-cafe"
	| "pin-restaurant"
	| "pin-hotel"
	| "pin-tourism"
	| "pin-worship"
	| "pin-school"
	| "pin-health"
	| "pin-shop"
	| "pin-place"
	| "pin-landmark-featured"
	| `pin-seal-${string}`
	| "pin-company-osm"
	| "pin-company-overture";

/** The white mark inside the body; every one fits inside `mapIconGlyphBox`. */
type MapIconGlyph =
	| "cup"
	| "cutlery"
	| "bed"
	| "star"
	| "tier"
	| "cap"
	| "cross"
	| "basket"
	| "disc"
	| "building"
	| "towers"
	| "seal";

export type MapIcon = {
	id: MapIconId;
	/** Body fill; a market category reuses its legend colour. */
	fill: string;
	glyph: MapIconGlyph;
	/** V5 point silhouette; selected pins and heritage seals keep their own form. */
	shape:
		| "pin"
		| "circle"
		| "square"
		| "rounded"
		| "diamond"
		| "company"
		| "seal";
	/** CSS pixels; the raster is `mapIconPixelRatio` times this. */
	width: number;
	height: number;
};

/** Two device pixels per CSS pixel: sharp on a phone, on a retina laptop. */
export const mapIconPixelRatio = 2;

const categoryColor = (id: string, fallback: string): string =>
	marketCategories.find((category) => category.id === id)?.color ?? fallback;

const badgeSize = { width: 18, height: 18 } as const;
const companySize = { width: 16, height: 16 } as const;

/** Catalog order is registration order; each id is the SDK's `icon-image` name. */
const seal = {
	fill: SIGHT_SEAL_PALETTE.vermilion,
	glyph: "seal",
	shape: "seal",
	width: 44,
	height: 44,
} as const;
export const featuredSealExpression = [
	"match",
	["get", "id"],
	...poiAnchoredSights.flatMap((s) => [s.anchor.osm, `pin-seal-${s.id}`]),
	"pin-landmark-featured",
];
export const mapIcons: readonly MapIcon[] = [
	{
		id: "pin-cafe",
		fill: categoryColor("cafe", "#7a3f10"),
		glyph: "cup",
		shape: "circle",
		...badgeSize,
	},
	{
		id: "pin-restaurant",
		fill: categoryColor("restaurant", "#b02b4b"),
		glyph: "cutlery",
		shape: "square",
		...badgeSize,
	},
	{
		id: "pin-hotel",
		fill: categoryColor("hotel", "#0f6b7a"),
		glyph: "bed",
		shape: "rounded",
		...badgeSize,
	},
	{
		id: "pin-tourism",
		fill: categoryColor("tourism", "#2d7a3f"),
		glyph: "star",
		shape: "diamond",
		...badgeSize,
	},
	{
		id: "pin-worship",
		fill: "#9a6414",
		glyph: "tier",
		shape: "diamond",
		...badgeSize,
	},
	{
		id: "pin-school",
		fill: "#21618c",
		glyph: "cap",
		shape: "square",
		...badgeSize,
	},
	{
		id: "pin-health",
		fill: "#c62828",
		glyph: "cross",
		shape: "square",
		...badgeSize,
	},
	{
		id: "pin-shop",
		fill: "#8a6d00",
		glyph: "basket",
		shape: "square",
		...badgeSize,
	},
	{
		id: "pin-place",
		fill: "#175fc1",
		glyph: "disc",
		shape: "circle",
		...badgeSize,
	},
	// The published sights with a real photo: one traditional vermilion/gold
	// seal, so the city overview reads as a heritage map before any name is drawn.
	{
		id: "pin-landmark-featured",
		...seal,
	},
	...poiAnchoredSights.map(
		(s): MapIcon => ({ ...seal, id: `pin-seal-${s.id}` }),
	),
	{
		id: "pin-company-osm",
		fill: "#174b68",
		glyph: "disc",
		shape: "company",
		...companySize,
	},
	{
		id: "pin-company-overture",
		fill: "#5546ac",
		glyph: "disc",
		shape: "company",
		...companySize,
	},
];

const iconsById = new Map<string, MapIcon>(
	mapIcons.map((icon) => [icon.id, icon]),
);

export function mapIconById(id: string): MapIcon | null {
	return iconsById.get(id) ?? null;
}

/**
 * OSM kinds the visual groups would otherwise blur: a café and a restaurant are
 * both food, but a pin says which. Every other kind falls back to its
 * `points.ts` group, and a kind no group names gets the neutral pin.
 */
const kindIcons: Record<string, MapIconId> = {
	cafe: "pin-cafe",
	coffee: "pin-cafe",
	tea: "pin-cafe",
	restaurant: "pin-restaurant",
	fast_food: "pin-restaurant",
	food_court: "pin-restaurant",
	bar: "pin-restaurant",
	pub: "pin-restaurant",
	biergarten: "pin-restaurant",
	hotel: "pin-hotel",
	guest_house: "pin-hotel",
	hostel: "pin-hotel",
	motel: "pin-hotel",
	apartment: "pin-hotel",
	chalet: "pin-hotel",
	attraction: "pin-tourism",
	viewpoint: "pin-tourism",
	view: "pin-tourism",
	information: "pin-tourism",
	ticket: "pin-tourism",
	artwork: "pin-tourism",
	travel_agency: "pin-tourism",
	lighthouse: "pin-tourism",
	museum: "pin-tourism",
	gallery: "pin-tourism",
	theatre: "pin-tourism",
	arts_centre: "pin-tourism",
	memorial: "pin-tourism",
	monument: "pin-tourism",
	ceremonial_gate: "pin-tourism",
	obelisk: "pin-tourism",
	stupa: "pin-tourism",
	place_of_worship: "pin-worship",
	monastery: "pin-worship",
	grave_yard: "pin-worship",
	cross: "pin-worship",
	shrine: "pin-worship",
	school: "pin-school",
	university: "pin-school",
	college: "pin-school",
	kindergarten: "pin-school",
	library: "pin-school",
	language_school: "pin-school",
	driver_training: "pin-school",
	research_institute: "pin-school",
	hospital: "pin-health",
	pharmacy: "pin-health",
	clinic: "pin-health",
	doctors: "pin-health",
	dentist: "pin-health",
	veterinary: "pin-health",
	herbalist: "pin-health",
};

/** The `points.ts` group a kind belongs to, when it names one. */
const groupIcons: Record<string, MapIconId> = {
	shopping: "pin-shop",
	food: "pin-restaurant",
	lodging: "pin-hotel",
	education: "pin-school",
	health: "pin-health",
	tourism: "pin-tourism",
	culture: "pin-worship",
};

export const mapIconFallback: MapIconId = "pin-place";

/**
 * The pin for one OSM kind. Reading the shared group table keeps the map's own
 * taxonomy out of it: a shape is a drawing choice, never a market count.
 */
export function mapIconForKind(kind: string): MapIconId {
	const key = kind.trim();
	return kindIcons[key] ?? groupIcons[poiGroup(key)] ?? mapIconFallback;
}

/** A sample company is a badge; its source decides which one. */
export function mapCompanyIcon(siteType: string | null | undefined): MapIconId {
	return siteType?.trim() === "overture-place"
		? "pin-company-overture"
		: "pin-company-osm";
}

/** The sights with a published POI row and a real photo, in catalog order. */
export const featuredLandmarkIds: readonly string[] = poiAnchoredSights.map(
	(sight) => sight.anchor.osm,
);

/** Every kind the loaded point file carries, so no feature lands on a guess. */
export function mapPoiKinds(data: Data): string[] {
	const kinds = new Set<string>();
	for (const feature of data.pois?.features ?? []) {
		const kind = feature.properties?.kind;
		if (typeof kind === "string" && kind.trim()) kinds.add(kind.trim());
	}
	return [...kinds].sort();
}

/**
 * `icon-image` for the POI layers: the explicit kinds first, then every kind the
 * file actually loaded. A kind the pairs miss keeps the neutral pin rather than
 * drawing nothing at all.
 */
export function mapIconExpression(
	kinds: readonly string[] = [],
): readonly unknown[] {
	const pairs = new Map<string, MapIconId>(Object.entries(kindIcons));
	for (const kind of kinds) pairs.set(kind, mapIconForKind(kind));
	const expression: unknown[] = ["match", ["get", "kind"]];
	for (const [kind, icon] of pairs) expression.push(kind, icon);
	expression.push(mapIconFallback);
	return expression;
}

/** `icon-image` for the company badges, from the point's source type. */
export function mapCompanyIconExpression(): readonly unknown[] {
	return [
		"match",
		["get", "siteType"],
		"overture-place",
		"pin-company-overture",
		"pin-company-osm",
	];
}

/** A raw RGBA raster, exactly what `map.addImage` accepts with a ratio. */
export type MapIconImage = {
	width: number;
	height: number;
	data: Uint8ClampedArray;
};

/** The 2D subset the pins use, so a test can stand in for the canvas. */
export type MapIconContext = {
	beginPath(): void;
	closePath(): void;
	moveTo(x: number, y: number): void;
	lineTo(x: number, y: number): void;
	bezierCurveTo(
		c1x: number,
		c1y: number,
		c2x: number,
		c2y: number,
		x: number,
		y: number,
	): void;
	arc(
		x: number,
		y: number,
		radius: number,
		start: number,
		end: number,
		counterClockwise?: boolean,
	): void;
	fill(): void;
	stroke(): void;
	scale(x: number, y: number): void;
	lineWidth: number;
	strokeStyle: string;
	fillStyle: string;
	shadowColor: string;
	shadowBlur: number;
	shadowOffsetY: number;
	getImageData(
		x: number,
		y: number,
		width: number,
		height: number,
	): MapIconImage;
};

export type MapIconCanvas = {
	width: number;
	height: number;
	getContext(kind: "2d"): MapIconContext | null;
};

export type MapIconCanvasFactory = (
	width: number,
	height: number,
) => MapIconCanvas | null;

export function mapIconPixelSize(icon: MapIcon): {
	width: number;
	height: number;
} {
	return {
		width: icon.width * mapIconPixelRatio,
		height: icon.height * mapIconPixelRatio,
	};
}

export type MapIconBox = { x0: number; y0: number; x1: number; y1: number };

/** Where the white glyph may draw, in the icon's design grid. */
export function mapIconGlyphBox(icon: MapIcon): MapIconBox {
	if (icon.shape === "seal") {
		const scale = Math.min(icon.width, icon.height) / SIGHT_SEAL_VIEWBOX;
		return {
			x0: SIGHT_SEAL_GLYPH_BOX.x0 * scale,
			y0: SIGHT_SEAL_GLYPH_BOX.y0 * scale,
			x1: SIGHT_SEAL_GLYPH_BOX.x1 * scale,
			y1: SIGHT_SEAL_GLYPH_BOX.y1 * scale,
		};
	}
	const half = Math.max(1, icon.width / 2 - 2);
	const cx = icon.width / 2;
	const cy = icon.height / 2;
	return { x0: cx - half, y0: cy - half, x1: cx + half, y1: cy + half };
}

/** Fractions of the glyph box: -1 is its top-left corner, 1 its bottom-right. */
function grid(box: MapIconBox) {
	const x = (fraction: number) =>
		box.x0 + ((box.x1 - box.x0) * (fraction + 1)) / 2;
	const y = (fraction: number) =>
		box.y0 + ((box.y1 - box.y0) * (fraction + 1)) / 2;
	return { x, y };
}

function poly(
	ctx: MapIconContext,
	box: MapIconBox,
	points: readonly (readonly [number, number])[],
): void {
	const { x, y } = grid(box);
	ctx.beginPath();
	points.forEach(([fx, fy], index) => {
		if (index === 0) ctx.moveTo(x(fx), y(fy));
		else ctx.lineTo(x(fx), y(fy));
	});
	ctx.closePath();
	ctx.fill();
}

function lines(
	ctx: MapIconContext,
	box: MapIconBox,
	segments: readonly (readonly [number, number, number, number])[],
): void {
	const { x, y } = grid(box);
	ctx.beginPath();
	for (const [x1, y1, x2, y2] of segments) {
		ctx.moveTo(x(x1), y(y1));
		ctx.lineTo(x(x2), y(y2));
	}
	ctx.stroke();
}

function disc(
	ctx: MapIconContext,
	box: MapIconBox,
	fx: number,
	fy: number,
	fr: number,
): void {
	const { x, y } = grid(box);
	const cx = x(fx);
	const cy = y(fy);
	const radius = (Math.min(box.x1 - box.x0, box.y1 - box.y0) * fr) / 2;
	ctx.beginPath();
	ctx.arc(cx, cy, radius, 0, Math.PI * 2);
	ctx.fill();
}

/** One white mark per category; each stays inside `mapIconGlyphBox`. */
function paintGlyph(ctx: MapIconContext, icon: MapIcon, box: MapIconBox): void {
	const strokeWidth = Math.max(1, icon.width * 0.07);
	switch (icon.glyph) {
		case "seal":
			paintSightSealGlyph(
				ctx,
				sightSealGlyphs[sightSealGlyphKey(icon.id.replace(/^pin-seal-/, ""))],
				box,
				{
					ink: SIGHT_SEAL_PALETTE.glyph,
					cut: icon.fill,
				},
			);
			return;
		case "cup":
			poly(ctx, box, [
				[-0.7, -0.55],
				[0.35, -0.55],
				[0.2, 0.45],
				[-0.55, 0.45],
			]);
			ctx.lineWidth = strokeWidth;
			lines(ctx, box, [
				[0.4, -0.3, 0.9, -0.3],
				[0.4, 0.1, 0.9, 0.1],
				[0.9, -0.3, 0.9, 0.1],
				[-0.7, 0.8, 0.9, 0.8],
			]);
			return;
		case "cutlery":
			ctx.lineWidth = strokeWidth;
			lines(ctx, box, [
				[-0.75, -0.9, -0.75, 0.9],
				[-0.95, -0.9, -0.95, -0.2],
				[-0.55, -0.9, -0.55, -0.2],
				[-0.95, -0.2, -0.55, -0.2],
			]);
			poly(ctx, box, [
				[0.35, -0.9],
				[0.8, -0.55],
				[0.6, 0.9],
				[0.35, 0.9],
			]);
			return;
		case "bed":
			poly(ctx, box, [
				[-0.75, -0.05],
				[0.95, -0.05],
				[0.95, 0.5],
				[-0.75, 0.5],
			]);
			ctx.lineWidth = strokeWidth;
			lines(ctx, box, [
				[-0.75, -0.8, -0.75, 0.75],
				[-0.75, 0.75, 0.95, 0.75],
			]);
			disc(ctx, box, -0.45, -0.35, 0.4);
			return;
		case "star": {
			const points: [number, number][] = [];
			for (let i = 0; i < 10; i += 1) {
				const angle = -Math.PI / 2 + (i * Math.PI) / 5;
				const radius = i % 2 === 0 ? 0.95 : 0.42;
				points.push([Math.cos(angle) * radius, Math.sin(angle) * radius]);
			}
			poly(ctx, box, points);
			return;
		}
		case "tier":
			poly(ctx, box, [
				[-0.95, 0.85],
				[0.95, 0.85],
				[0.6, 0.3],
				[-0.6, 0.3],
			]);
			poly(ctx, box, [
				[-0.75, 0.15],
				[0.75, 0.15],
				[0.45, -0.4],
				[-0.45, -0.4],
			]);
			poly(ctx, box, [
				[-0.5, -0.55],
				[0.5, -0.55],
				[0.22, -0.95],
				[-0.22, -0.95],
			]);
			return;
		case "cap":
			poly(ctx, box, [
				[-0.95, -0.3],
				[0, 0.15],
				[0.95, -0.3],
				[0, -0.75],
			]);
			ctx.lineWidth = strokeWidth;
			lines(ctx, box, [
				[0.95, -0.3, 0.95, 0.5],
				[0.95, 0.5, 0.5, 0.62],
			]);
			return;
		case "cross":
			poly(ctx, box, [
				[-0.28, -0.95],
				[0.28, -0.95],
				[0.28, 0.95],
				[-0.28, 0.95],
			]);
			poly(ctx, box, [
				[-0.95, -0.35],
				[0.95, -0.35],
				[0.95, 0.2],
				[-0.95, 0.2],
			]);
			return;
		case "basket":
			poly(ctx, box, [
				[-0.95, -0.2],
				[0.95, -0.2],
				[0.65, 0.8],
				[-0.65, 0.8],
			]);
			ctx.lineWidth = strokeWidth;
			lines(ctx, box, [
				[-0.5, -0.25, -0.5, -0.85],
				[-0.5, -0.85, 0.5, -0.85],
				[0.5, -0.85, 0.5, -0.25],
			]);
			return;
		case "disc":
			disc(ctx, box, 0, 0, 0.75);
			return;
		case "building": {
			poly(ctx, box, [
				[-0.7, -0.95],
				[0.7, -0.95],
				[0.7, 0.95],
				[-0.7, 0.95],
			]);
			// Windows are the body colour, so the block reads as a window grid.
			const { x, y } = grid(box);
			ctx.fillStyle = icon.fill;
			for (const fy of [-0.6, -0.05])
				for (const fx of [-0.4, 0.05]) {
					const left = x(fx);
					const top = y(fy);
					const size = (box.x1 - box.x0) * 0.22;
					ctx.beginPath();
					ctx.moveTo(left, top);
					ctx.lineTo(left + size, top);
					ctx.lineTo(left + size, top + size);
					ctx.lineTo(left, top + size);
					ctx.closePath();
					ctx.fill();
				}
			return;
		}
		case "towers":
			poly(ctx, box, [
				[-0.95, -0.1],
				[-0.25, -0.1],
				[-0.25, 0.95],
				[-0.95, 0.95],
			]);
			poly(ctx, box, [
				[-0.1, -0.95],
				[0.95, -0.95],
				[0.95, 0.95],
				[-0.1, 0.95],
			]);
			return;
	}
}

/** The white mark, on its own, so a glyph can be checked without a canvas. */
export function paintMapGlyph(ctx: MapIconContext, icon: MapIcon): void {
	ctx.fillStyle = "#ffffff";
	ctx.strokeStyle = "#ffffff";
	paintGlyph(ctx, icon, mapIconGlyphBox(icon));
	ctx.fillStyle = "#ffffff";
	ctx.strokeStyle = "#ffffff";
}

/** The featured sight seal: vermilion field, chamfered outer rule, inner rule. */
function paintSealBody(ctx: MapIconContext, icon: MapIcon): void {
	const scale = Math.min(icon.width, icon.height) / SIGHT_SEAL_VIEWBOX;
	const outline = (points: readonly (readonly [number, number])[]) => {
		ctx.beginPath();
		points.forEach(([x, y], index) => {
			if (index === 0) ctx.moveTo(x * scale, y * scale);
			else ctx.lineTo(x * scale, y * scale);
		});
		ctx.closePath();
	};
	ctx.fillStyle = icon.fill;
	ctx.shadowColor = "rgba(16, 42, 67, 0.38)";
	ctx.shadowBlur = 3;
	ctx.shadowOffsetY = 1;
	outline(SIGHT_SEAL_OUTER_POINTS);
	ctx.fill();
	ctx.shadowColor = "rgba(0, 0, 0, 0)";
	ctx.shadowBlur = 0;
	ctx.shadowOffsetY = 0;
	ctx.strokeStyle = SIGHT_SEAL_PALETTE.gold;
	ctx.lineWidth = SIGHT_SEAL_OUTER_STROKE * scale;
	ctx.stroke();
	outline(SIGHT_SEAL_INNER_POINTS);
	ctx.strokeStyle = SIGHT_SEAL_PALETTE.goldSoft;
	ctx.lineWidth = SIGHT_SEAL_INNER_STROKE * scale;
	ctx.stroke();
}

/** A water-drop pin or a round badge, in the icon's own design grid. */
function paintBody(ctx: MapIconContext, icon: MapIcon): void {
	const { width, height } = icon;
	ctx.fillStyle = icon.fill;
	ctx.strokeStyle = "#ffffff";
	ctx.lineWidth = icon.shape === "company" ? 1.4 : 1.2;
	ctx.shadowColor = "rgba(16, 42, 67, 0.24)";
	ctx.shadowBlur = 2;
	ctx.shadowOffsetY = 1;
	ctx.beginPath();
	const inset = 0.9;
	if (icon.shape === "pin") {
		const cx = width / 2;
		const cy = width * 0.39;
		const r = width * 0.35;
		ctx.moveTo(cx, height - 0.6);
		ctx.bezierCurveTo(cx - r * 0.55, cy + r, cx - r, cy + r * 0.15, cx - r, cy);
		ctx.arc(cx, cy, r, Math.PI, 0, false);
		ctx.bezierCurveTo(
			cx + r,
			cy + r * 0.15,
			cx + r * 0.55,
			cy + r,
			cx,
			height - 0.6,
		);
		ctx.closePath();
	} else if (icon.shape === "circle" || icon.shape === "company") {
		ctx.arc(width / 2, height / 2, width / 2 - inset, 0, Math.PI * 2);
	} else if (icon.shape === "diamond") {
		ctx.moveTo(width / 2, inset);
		ctx.lineTo(width - inset, height / 2);
		ctx.lineTo(width / 2, height - inset);
		ctx.lineTo(inset, height / 2);
		ctx.closePath();
	} else {
		const radius = icon.shape === "rounded" ? 3.5 : 1.5;
		const left = inset,
			top = inset,
			right = width - inset,
			bottom = height - inset;
		ctx.moveTo(left + radius, top);
		ctx.lineTo(right - radius, top);
		ctx.lineTo(right, top + radius);
		ctx.lineTo(right, bottom - radius);
		ctx.lineTo(right - radius, bottom);
		ctx.lineTo(left + radius, bottom);
		ctx.lineTo(left, bottom - radius);
		ctx.lineTo(left, top + radius);
		ctx.closePath();
	}
	ctx.fill();
	ctx.shadowColor = "rgba(0, 0, 0, 0)";
	ctx.shadowBlur = 0;
	ctx.shadowOffsetY = 0;
	ctx.stroke();
	if (icon.shape === "company") {
		ctx.beginPath();
		ctx.arc(width / 2, height / 2, width * 0.235, 0, Math.PI * 2);
		ctx.lineWidth = 1.75;
		ctx.stroke();
	}
}

/** One complete sprite: shadowed body, white rim, white industry mark. */
export function paintMapIcon(ctx: MapIconContext, icon: MapIcon): void {
	if (icon.shape === "seal") paintSealBody(ctx, icon);
	else paintBody(ctx, icon);
	if (icon.shape === "pin" || icon.shape === "seal") paintMapGlyph(ctx, icon);
}

/** A canvas at the raster size; null when the page cannot give one. */
function createIconCanvas(width: number, height: number): MapIconCanvas | null {
	if (typeof document === "undefined") return null;
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	// SAFETY: a real canvas is exactly this surface; the type only narrows the
	// 2D context to the calls the pins make, which it also implements.
	return canvas as unknown as MapIconCanvas;
}

/** Rasterises one pin at retina size; null when there is no 2D context. */
export function mapIconImage(
	id: MapIconId,
	create: MapIconCanvasFactory = createIconCanvas,
): MapIconImage | null {
	const icon = iconsById.get(id);
	if (!icon) throw new Error(`Unknown map icon: ${id}`);
	const { width, height } = mapIconPixelSize(icon);
	const canvas = create(width, height);
	const ctx = canvas?.getContext("2d");
	if (!canvas || !ctx) return null;
	ctx.scale(mapIconPixelRatio, mapIconPixelRatio);
	paintMapIcon(ctx, icon);
	return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

export type MapIconTarget = {
	hasImage?(id: string): boolean;
	addImage(
		id: string,
		image: MapIconImage,
		options?: { pixelRatio?: number },
	): void;
};

/**
 * Registers every pin on the live map. One sprite the renderer refuses costs that
 * one category: names, roads, shapes and selection stay their own layers.
 */
export function registerMapIcons(
	map: MapIconTarget,
	create: MapIconCanvasFactory = createIconCanvas,
): number {
	let added = 0;
	for (const icon of mapIcons) {
		if (map.hasImage?.(icon.id)) continue;
		const image = mapIconImage(icon.id, create);
		if (!image) continue;
		try {
			map.addImage(icon.id, image, { pixelRatio: mapIconPixelRatio });
			added += 1;
		} catch {
			// A texture the GPU refuses costs one pin category, never the map.
		}
	}
	return added;
}
