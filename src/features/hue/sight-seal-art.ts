/**
 * Traditional Huế sight seals, drawn for this map and never traced from an
 * existing icon set. One shared geometry feeds both the DOM marker seal and
 * the SD map sprite, so the two can never disagree on a shape.
 *
 * The field is citadel vermilion with a gold double rule (chamfered outer rule,
 * square inner rule) and a white glyph. Glyphs are hand-drawn silhouettes on a
 * 24-unit grid with thick strokes and generous cut-outs so they stay legible
 * down at map-marker size.
 */
import { type SightKind, sightById } from "./sights-data";

export const SIGHT_SEAL_VIEWBOX = 48;

export const SIGHT_SEAL_PALETTE = {
	vermilion: "#9e2a2b",
	gold: "#b58938",
	goldSoft: "#d8b467",
	glyph: "#ffffff",
} as const;

/** Outer double rule: chamfered square, then an inset square rule. */
export const SIGHT_SEAL_OUTER_POINTS = [
	[8, 3],
	[40, 3],
	[45, 8],
	[45, 40],
	[40, 45],
	[8, 45],
	[3, 40],
	[3, 8],
] as const;

export const SIGHT_SEAL_INNER_POINTS = [
	[8, 8],
	[40, 8],
	[40, 40],
	[8, 40],
] as const;

export const SIGHT_SEAL_OUTER_STROKE = 2.4;
export const SIGHT_SEAL_INNER_STROKE = 1.3;

/** Glyph field inside the inner rule, in the 48-unit seal viewBox. */
export const SIGHT_SEAL_GLYPH_BOX = {
	x0: 10,
	y0: 10,
	x1: 38,
	y1: 38,
} as const;

export const SIGHT_SEAL_GLYPH_GRID = 24;
/** Stroke weight in glyph-grid units; keeps marks readable at small sizes. */
export const SIGHT_SEAL_GLYPH_STROKE = 2.2;

export type SightSealPoint = readonly [x: number, y: number];
export type SightSealInk = "ink" | "cut";
export type SightSealMark =
	| {
			kind: "stroke";
			points: readonly SightSealPoint[];
			closed?: boolean;
			color?: SightSealInk;
	  }
	| {
			kind: "fill";
			points: readonly SightSealPoint[];
			color?: SightSealInk;
	  }
	| {
			kind: "circle";
			cx: number;
			cy: number;
			r: number;
			color?: SightSealInk;
	  };

export type SightSealGlyphKey =
	| "ngo-mon"
	| "dien-thai-hoa"
	| "ky-dai"
	| "bao-tang-co-vat"
	| "truong-tien"
	| "cho-dong-ba"
	| "pass"
	| "pagoda"
	| "tomb"
	| "church"
	| "station"
	| "hill"
	| "lagoon"
	| "school"
	| "fallback";

export const sightSealGlyphs: Record<
	SightSealGlyphKey,
	readonly SightSealMark[]
> = {
	// Ngọ Môn: two-tier pavilion roof over a wall with three arched gateways.
	"ngo-mon": [
		{
			kind: "stroke",
			points: [
				[2.6, 8.6],
				[5.8, 5.2],
				[12, 4.2],
				[18.2, 5.2],
				[21.4, 8.6],
			],
		},
		{
			kind: "stroke",
			points: [
				[4.4, 10.8],
				[7.8, 8.9],
				[12, 8.4],
				[16.2, 8.9],
				[19.6, 10.8],
			],
		},
		{
			kind: "fill",
			points: [
				[4, 11.8],
				[20, 11.8],
				[20, 20.4],
				[4, 20.4],
			],
		},
		{
			kind: "fill",
			color: "cut",
			points: [
				[10, 20.4],
				[10, 16.6],
				[10.8, 15.2],
				[12, 14.6],
				[13.2, 15.2],
				[14, 16.6],
				[14, 20.4],
			],
		},
		{
			kind: "fill",
			color: "cut",
			points: [
				[5.8, 20.4],
				[5.8, 17.4],
				[6.3, 16.5],
				[6.9, 16.2],
				[7.5, 16.5],
				[8, 17.4],
				[8, 20.4],
			],
		},
		{
			kind: "fill",
			color: "cut",
			points: [
				[16, 20.4],
				[16, 17.4],
				[16.5, 16.5],
				[17.1, 16.2],
				[17.7, 16.5],
				[18.2, 17.4],
				[18.2, 20.4],
			],
		},
	],
	// Điện Thái Hòa: wide double-eave palace roof, colonnaded bays, terrace.
	"dien-thai-hoa": [
		{
			kind: "stroke",
			points: [
				[3.2, 9.6],
				[4.8, 8.2],
				[7.6, 5],
				[16.4, 5],
				[19.2, 8.2],
				[20.8, 9.6],
			],
		},
		{
			kind: "stroke",
			points: [
				[2.4, 12.8],
				[5, 11.2],
				[19, 11.2],
				[21.6, 12.8],
			],
		},
		{
			kind: "fill",
			points: [
				[5.2, 13.4],
				[18.8, 13.4],
				[18.8, 19.4],
				[5.2, 19.4],
			],
		},
		{
			kind: "fill",
			color: "cut",
			points: [
				[10.2, 19.4],
				[10.2, 15.6],
				[11, 14.8],
				[13, 14.8],
				[13.8, 15.6],
				[13.8, 19.4],
			],
		},
		{
			kind: "fill",
			color: "cut",
			points: [
				[6.8, 19.4],
				[6.8, 15.6],
				[8.6, 15.6],
				[8.6, 19.4],
			],
		},
		{
			kind: "fill",
			color: "cut",
			points: [
				[15.4, 19.4],
				[15.4, 15.6],
				[17.2, 15.6],
				[17.2, 19.4],
			],
		},
		{
			kind: "fill",
			points: [
				[3.4, 20.2],
				[20.6, 20.2],
				[21.4, 21.8],
				[2.6, 21.8],
			],
		},
	],
	// Kỳ Đài: three-step tower base, tall flagpole and waving flag.
	"ky-dai": [
		{
			kind: "fill",
			points: [
				[4, 21],
				[20, 21],
				[19.1, 18.4],
				[4.9, 18.4],
			],
		},
		{
			kind: "fill",
			points: [
				[5.8, 17.8],
				[18.2, 17.8],
				[17.3, 15],
				[6.7, 15],
			],
		},
		{
			kind: "fill",
			points: [
				[7.6, 14.4],
				[16.4, 14.4],
				[15.4, 11.6],
				[8.6, 11.6],
			],
		},
		{
			kind: "stroke",
			points: [
				[12, 2.4],
				[12, 11.8],
			],
		},
		{
			kind: "fill",
			points: [
				[12.8, 2.4],
				[18.6, 2.9],
				[19.1, 4.5],
				[18.6, 6.3],
				[12.8, 5.8],
			],
		},
	],
	// Bảo tàng Cổ vật Cung đình: museum pediment, columns and stylobate.
	"bao-tang-co-vat": [
		{
			kind: "fill",
			points: [
				[3, 9.2],
				[12, 3.8],
				[21, 9.2],
			],
		},
		{ kind: "circle", cx: 12, cy: 7, r: 1.2, color: "cut" },
		{
			kind: "fill",
			points: [
				[4.2, 9.8],
				[19.8, 9.8],
				[19.8, 11.4],
				[4.2, 11.4],
			],
		},
		{
			kind: "fill",
			points: [
				[5.4, 12],
				[7.8, 12],
				[7.8, 19.6],
				[5.4, 19.6],
			],
		},
		{
			kind: "fill",
			points: [
				[10.8, 12],
				[13.2, 12],
				[13.2, 19.6],
				[10.8, 19.6],
			],
		},
		{
			kind: "fill",
			points: [
				[16.2, 12],
				[18.6, 12],
				[18.6, 19.6],
				[16.2, 19.6],
			],
		},
		{
			kind: "fill",
			points: [
				[3.2, 20.4],
				[20.8, 20.4],
				[21.6, 22],
				[2.4, 22],
			],
		},
	],
	// Cầu Trường Tiền: steel truss arches over the deck, piers and river waves.
	"truong-tien": [
		{
			kind: "stroke",
			points: [
				[4.8, 11.8],
				[6.6, 9.4],
				[8.4, 8.2],
				[10.4, 9.4],
				[12.2, 11.8],
			],
		},
		{
			kind: "stroke",
			points: [
				[11.8, 11.8],
				[13.6, 9.4],
				[15.4, 8.2],
				[17.4, 9.4],
				[19.2, 11.8],
			],
		},
		{
			kind: "fill",
			points: [
				[1.8, 12],
				[22.2, 12],
				[22.2, 13.8],
				[1.8, 13.8],
			],
		},
		{
			kind: "stroke",
			points: [
				[4.8, 14.2],
				[4.8, 17.2],
			],
		},
		{
			kind: "stroke",
			points: [
				[12, 14.2],
				[12, 17.2],
			],
		},
		{
			kind: "stroke",
			points: [
				[19.2, 14.2],
				[19.2, 17.2],
			],
		},
		{
			kind: "stroke",
			points: [
				[2.6, 19.2],
				[5.2, 18.2],
				[8, 19.2],
				[10.8, 18.2],
				[13.6, 19.2],
				[16.4, 18.2],
				[19.2, 19.2],
				[21.4, 18.4],
			],
		},
		{
			kind: "stroke",
			points: [
				[4.4, 21.4],
				[7.2, 20.6],
				[10, 21.4],
				[12.8, 20.6],
				[15.6, 21.4],
				[18.4, 20.6],
			],
		},
	],
	// Chợ Đông Ba: clock-tower market hall with canopy, bays and steps.
	"cho-dong-ba": [
		{
			kind: "fill",
			points: [
				[9.8, 4.8],
				[14.2, 4.8],
				[14.2, 9.6],
				[9.8, 9.6],
			],
		},
		{
			kind: "fill",
			points: [
				[8.6, 5],
				[12, 2.2],
				[15.4, 5],
			],
		},
		{ kind: "circle", cx: 12, cy: 6.9, r: 1.25, color: "cut" },
		{
			kind: "fill",
			points: [
				[1.8, 11.6],
				[4.4, 9.2],
				[19.6, 9.2],
				[22.2, 11.6],
				[20.2, 12.6],
				[3.8, 12.6],
			],
		},
		{
			kind: "fill",
			points: [
				[4.4, 13.2],
				[19.6, 13.2],
				[19.6, 19.4],
				[4.4, 19.4],
			],
		},
		{
			kind: "fill",
			color: "cut",
			points: [
				[10.4, 19.4],
				[10.4, 15],
				[13.6, 15],
				[13.6, 19.4],
			],
		},
		{
			kind: "fill",
			color: "cut",
			points: [
				[6.2, 19.4],
				[6.2, 15.6],
				[8.6, 15.6],
				[8.6, 19.4],
			],
		},
		{
			kind: "fill",
			color: "cut",
			points: [
				[15.4, 19.4],
				[15.4, 15.6],
				[17.8, 15.6],
				[17.8, 19.4],
			],
		},
		{
			kind: "fill",
			points: [
				[3.4, 20.2],
				[20.6, 20.2],
				[21.2, 21.6],
				[2.8, 21.6],
			],
		},
	],
	// Hải Vân Quan: mountain pass peaks flanking a crenellated gate.
	pass: [
		{
			kind: "fill",
			points: [
				[1.4, 20.2],
				[5.2, 7.8],
				[8.6, 20.2],
			],
		},
		{
			kind: "fill",
			points: [
				[15.4, 20.2],
				[18.8, 6.8],
				[22.6, 20.2],
			],
		},
		{
			kind: "fill",
			points: [
				[8.8, 11.2],
				[15.2, 11.2],
				[15.2, 20.2],
				[8.8, 20.2],
			],
		},
		{
			kind: "fill",
			points: [
				[8.8, 9.4],
				[10.2, 9.4],
				[10.2, 11.2],
				[8.8, 11.2],
			],
		},
		{
			kind: "fill",
			points: [
				[10.8, 9.4],
				[13.2, 9.4],
				[13.2, 11.2],
				[10.8, 11.2],
			],
		},
		{
			kind: "fill",
			points: [
				[13.8, 9.4],
				[15.2, 9.4],
				[15.2, 11.2],
				[13.8, 11.2],
			],
		},
		{
			kind: "fill",
			color: "cut",
			points: [
				[10.6, 20.2],
				[10.6, 17.4],
				[11.3, 16],
				[12, 15.6],
				[12.7, 16],
				[13.4, 17.4],
				[13.4, 20.2],
			],
		},
	],
	// Chùa Huế: three diminishing pagoda roofs and spire.
	pagoda: [
		{
			kind: "stroke",
			points: [
				[12, 1.8],
				[12, 3.8],
			],
		},
		{
			kind: "fill",
			points: [
				[8.2, 6.2],
				[9.8, 4.2],
				[14.2, 4.2],
				[15.8, 6.2],
			],
		},
		{
			kind: "fill",
			points: [
				[10, 6.8],
				[14, 6.8],
				[14, 9],
				[10, 9],
			],
		},
		{
			kind: "fill",
			points: [
				[6.2, 11.2],
				[8.4, 9.2],
				[15.6, 9.2],
				[17.8, 11.2],
			],
		},
		{
			kind: "fill",
			points: [
				[8.4, 11.8],
				[15.6, 11.8],
				[15.6, 14.4],
				[8.4, 14.4],
			],
		},
		{
			kind: "fill",
			points: [
				[4.2, 16.6],
				[6.8, 14.6],
				[17.2, 14.6],
				[19.8, 16.6],
			],
		},
		{
			kind: "fill",
			points: [
				[6.8, 17.2],
				[17.2, 17.2],
				[17.2, 20.2],
				[6.8, 20.2],
			],
		},
		{
			kind: "fill",
			color: "cut",
			points: [
				[10.4, 20.2],
				[10.4, 17.8],
				[12, 17.2],
				[13.6, 17.8],
				[13.6, 20.2],
			],
		},
	],
	// Lăng tẩm: stepped terraces with a roofed stele pavilion.
	tomb: [
		{
			kind: "fill",
			points: [
				[2.4, 21],
				[21.6, 21],
				[20.4, 18.4],
				[3.6, 18.4],
			],
		},
		{
			kind: "fill",
			points: [
				[5, 17.6],
				[19, 17.6],
				[18, 15.2],
				[6, 15.2],
			],
		},
		{
			kind: "fill",
			points: [
				[7.6, 14.4],
				[16.4, 14.4],
				[15.6, 12.2],
				[8.4, 12.2],
			],
		},
		{
			kind: "fill",
			points: [
				[9.4, 8.2],
				[14.6, 8.2],
				[14.6, 12.3],
				[9.4, 12.3],
			],
		},
		{
			kind: "fill",
			points: [
				[7.4, 8.6],
				[9.8, 5.2],
				[14.2, 5.2],
				[16.6, 8.6],
			],
		},
		{
			kind: "fill",
			color: "cut",
			points: [
				[10.8, 12.3],
				[10.8, 10],
				[11.4, 9.4],
				[12.6, 9.4],
				[13.2, 10],
				[13.2, 12.3],
			],
		},
	],
	// Nhà thờ: gothic spire with cross, rose window, pointed door and aisles.
	church: [
		{
			kind: "stroke",
			points: [
				[12, 1.2],
				[12, 3.6],
			],
		},
		{
			kind: "stroke",
			points: [
				[10.5, 1.9],
				[13.5, 1.9],
			],
		},
		{
			kind: "fill",
			points: [
				[8.2, 8.4],
				[12, 3.2],
				[15.8, 8.4],
			],
		},
		{
			kind: "fill",
			points: [
				[9.2, 8],
				[14.8, 8],
				[14.8, 19.6],
				[9.2, 19.6],
			],
		},
		{
			kind: "fill",
			points: [
				[3, 16.4],
				[5.8, 13.8],
				[9.2, 13.8],
				[9.2, 19.6],
				[3, 19.6],
			],
		},
		{
			kind: "fill",
			points: [
				[14.8, 13.8],
				[18.2, 13.8],
				[21, 16.4],
				[21, 19.6],
				[14.8, 19.6],
			],
		},
		{ kind: "circle", cx: 12, cy: 10.8, r: 1.35, color: "cut" },
		{
			kind: "fill",
			color: "cut",
			points: [
				[10.4, 19.6],
				[10.4, 16.6],
				[11.1, 15],
				[12, 14.4],
				[12.9, 15],
				[13.6, 16.6],
				[13.6, 19.6],
			],
		},
	],
	// Ga Huế: locomotive front with split windshield, lamps and wheels.
	station: [
		{
			kind: "fill",
			points: [
				[5, 6.8],
				[19, 6.8],
				[20.4, 8.2],
				[20.4, 16.4],
				[19, 17.8],
				[5, 17.8],
				[3.6, 16.4],
				[3.6, 8.2],
			],
		},
		{
			kind: "fill",
			color: "cut",
			points: [
				[6.4, 9.2],
				[11.4, 9.2],
				[11.4, 12.6],
				[6.4, 12.6],
			],
		},
		{
			kind: "fill",
			color: "cut",
			points: [
				[12.6, 9.2],
				[17.6, 9.2],
				[17.6, 12.6],
				[12.6, 12.6],
			],
		},
		{ kind: "circle", cx: 7.2, cy: 15.4, r: 1, color: "cut" },
		{ kind: "circle", cx: 16.8, cy: 15.4, r: 1, color: "cut" },
		{ kind: "circle", cx: 7.2, cy: 19.8, r: 1.4 },
		{ kind: "circle", cx: 16.8, cy: 19.8, r: 1.4 },
	],
	// Đồi Vọng Cảnh: rounded lookout hill, sun and winding trail.
	hill: [
		{ kind: "circle", cx: 5.4, cy: 5.6, r: 2.1 },
		{
			kind: "fill",
			points: [
				[2, 20.4],
				[4, 16.4],
				[7, 13.2],
				[10.4, 11.8],
				[14, 11.6],
				[17.4, 13],
				[20.2, 16],
				[22, 20.4],
			],
		},
		{
			kind: "stroke",
			color: "cut",
			points: [
				[13.4, 20.2],
				[11.6, 17.8],
				[13.6, 16],
				[12.2, 14.2],
			],
		},
	],
	// Phá Tam Giang: roofed fishing boat over two lagoon wave lines.
	lagoon: [
		{
			kind: "fill",
			points: [
				[5.2, 14.8],
				[17.4, 14.8],
				[15.6, 16.8],
				[7, 16.8],
			],
		},
		{
			kind: "fill",
			points: [
				[9, 12.6],
				[10.2, 10.8],
				[13.8, 10.8],
				[15, 12.6],
			],
		},
		{
			kind: "stroke",
			points: [
				[10.2, 12.2],
				[10.2, 14.8],
			],
		},
		{
			kind: "stroke",
			points: [
				[13.8, 12.2],
				[13.8, 14.8],
			],
		},
		{
			kind: "stroke",
			points: [
				[2.4, 19],
				[5.2, 17.8],
				[8, 19],
				[10.8, 17.8],
				[13.6, 19],
				[16.4, 17.8],
				[19.2, 19],
				[21.6, 18.2],
			],
		},
		{
			kind: "stroke",
			points: [
				[4.4, 21.3],
				[7.2, 20.3],
				[10, 21.3],
				[12.8, 20.3],
				[15.6, 21.3],
				[18.4, 20.3],
			],
		},
	],
	// Unknown sight: a plain diamond seal mark so nothing renders blank.
	fallback: [
		{
			kind: "stroke",
			closed: true,
			points: [
				[12, 2.6],
				[21.4, 12],
				[12, 21.4],
				[2.6, 12],
			],
		},
		{ kind: "circle", cx: 12, cy: 12, r: 2 },
	],
	// Quốc Học Huế: two-tier historic school gate over a crimson arched wall.
	school: [
		{
			kind: "stroke",
			points: [
				[4.2, 10.4],
				[7.2, 7.6],
				[12, 6.2],
				[16.8, 7.6],
				[19.8, 10.4],
			],
		},
		{
			kind: "stroke",
			points: [
				[6.4, 7.1],
				[9.2, 4.4],
				[14.8, 4.4],
				[17.6, 7.1],
			],
		},
		{
			kind: "fill",
			color: "ink",
			points: [
				[3.6, 10.6],
				[20.4, 10.6],
				[20.4, 19.6],
				[3.6, 19.6],
			],
		},
		{
			kind: "fill",
			color: "cut",
			points: [
				[9.6, 19.6],
				[9.6, 14.2],
				[12, 12.2],
				[14.4, 14.2],
				[14.4, 19.6],
			],
		},
		{
			kind: "fill",
			color: "cut",
			points: [
				[5.2, 19.6],
				[5.2, 15.8],
				[7.4, 15.8],
				[7.4, 19.6],
			],
		},
		{
			kind: "fill",
			color: "cut",
			points: [
				[16.6, 19.6],
				[16.6, 15.8],
				[18.8, 15.8],
				[18.8, 19.6],
			],
		},
	],
};

const exactSightGlyphs: Record<string, SightSealGlyphKey> = {
	"ngo-mon": "ngo-mon",
	"dien-thai-hoa": "dien-thai-hoa",
	"ky-dai": "ky-dai",
	"bao-tang-co-vat": "bao-tang-co-vat",
	"truong-tien": "truong-tien",
	"cho-dong-ba": "cho-dong-ba",
};

const kindGlyphs: Record<SightKind, SightSealGlyphKey> = {
	gate: "ngo-mon",
	"flag-tower": "ky-dai",
	pass: "pass",
	pagoda: "pagoda",
	bridge: "truong-tien",
	palace: "dien-thai-hoa",
	museum: "bao-tang-co-vat",
	tomb: "tomb",
	market: "cho-dong-ba",
	church: "church",
	station: "station",
	hill: "hill",
	lagoon: "lagoon",
	school: "school",
};

/** Resolve a sight id or published OSM anchor to its seal glyph. */
export function sightSealGlyphKey(id: string): SightSealGlyphKey {
	const exact = exactSightGlyphs[id];
	if (exact) return exact;
	const sight = sightById(id);
	if (!sight) return "fallback";
	return kindGlyphs[sight.kind] ?? "fallback";
}

export type SightSealGlyphContext = {
	beginPath(): void;
	closePath(): void;
	moveTo(x: number, y: number): void;
	lineTo(x: number, y: number): void;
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
	lineWidth: number;
	strokeStyle: string;
	fillStyle: string;
	lineCap?: string;
	lineJoin?: string;
};

/** Draw one glyph on any 2D surface; the DOM and canvas share these marks. */
export function paintSightSealGlyph(
	ctx: SightSealGlyphContext,
	marks: readonly SightSealMark[],
	box: { x0: number; y0: number; x1: number; y1: number },
	colors: { ink: string; cut: string } = {
		ink: SIGHT_SEAL_PALETTE.glyph,
		cut: SIGHT_SEAL_PALETTE.vermilion,
	},
): void {
	const mapX = (value: number) =>
		box.x0 + (value / SIGHT_SEAL_GLYPH_GRID) * (box.x1 - box.x0);
	const mapY = (value: number) =>
		box.y0 + (value / SIGHT_SEAL_GLYPH_GRID) * (box.y1 - box.y0);
	const scale =
		Math.min(box.x1 - box.x0, box.y1 - box.y0) / SIGHT_SEAL_GLYPH_GRID;
	ctx.lineCap = "round";
	ctx.lineJoin = "round";
	for (const mark of marks) {
		const color = mark.color === "cut" ? colors.cut : colors.ink;
		if (mark.kind === "circle") {
			ctx.fillStyle = color;
			ctx.beginPath();
			ctx.arc(mapX(mark.cx), mapY(mark.cy), mark.r * scale, 0, Math.PI * 2);
			ctx.fill();
			continue;
		}
		ctx.beginPath();
		mark.points.forEach(([px, py], index) => {
			if (index === 0) ctx.moveTo(mapX(px), mapY(py));
			else ctx.lineTo(mapX(px), mapY(py));
		});
		if (mark.kind === "fill" || mark.closed) ctx.closePath();
		if (mark.kind === "fill") {
			ctx.fillStyle = color;
			ctx.fill();
		} else {
			ctx.strokeStyle = color;
			ctx.lineWidth = SIGHT_SEAL_GLYPH_STROKE * scale;
			ctx.stroke();
		}
	}
}
