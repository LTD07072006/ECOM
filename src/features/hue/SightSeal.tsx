import {
	SIGHT_SEAL_GLYPH_BOX,
	SIGHT_SEAL_GLYPH_GRID,
	SIGHT_SEAL_GLYPH_STROKE,
	SIGHT_SEAL_INNER_POINTS,
	SIGHT_SEAL_INNER_STROKE,
	SIGHT_SEAL_OUTER_POINTS,
	SIGHT_SEAL_OUTER_STROKE,
	SIGHT_SEAL_PALETTE,
	SIGHT_SEAL_VIEWBOX,
	type SightSealMark,
	type SightSealPoint,
	sightSealGlyphKey,
	sightSealGlyphs,
} from "./sight-seal-art";

function pathData(points: readonly SightSealPoint[], closed: boolean): string {
	const body = points.map(([x, y]) => `${x} ${y}`).join(" L ");
	return `M ${body}${closed ? " Z" : ""}`;
}

function markPaint(mark: SightSealMark): string {
	return mark.color === "cut"
		? SIGHT_SEAL_PALETTE.vermilion
		: SIGHT_SEAL_PALETTE.glyph;
}

function sealMark(mark: SightSealMark, index: number) {
	const paint = markPaint(mark);
	if (mark.kind === "circle") {
		return (
			<circle key={index} cx={mark.cx} cy={mark.cy} r={mark.r} fill={paint} />
		);
	}
	const d = pathData(mark.points, mark.kind === "fill" || mark.closed === true);
	if (mark.kind === "fill") {
		return <path key={index} d={d} fill={paint} />;
	}
	return (
		<path
			key={index}
			d={d}
			fill="none"
			stroke={paint}
			strokeWidth={SIGHT_SEAL_GLYPH_STROKE}
			strokeLinecap="round"
			strokeLinejoin="round"
		/>
	);
}

/**
 * Reusable traditional seal for a Huế sight. Later Heritage markers can place
 * it by sight id (or published OSM anchor) without re-drawing the field, rules
 * or glyph; unknown ids keep a plain fallback seal.
 */
export function SightSeal({ id }: { id: string }) {
	const glyphKey = sightSealGlyphKey(id);
	const marks = sightSealGlyphs[glyphKey];
	const scale =
		(SIGHT_SEAL_GLYPH_BOX.x1 - SIGHT_SEAL_GLYPH_BOX.x0) / SIGHT_SEAL_GLYPH_GRID;
	return (
		<svg
			xmlns="http://www.w3.org/2000/svg"
			width={SIGHT_SEAL_VIEWBOX}
			height={SIGHT_SEAL_VIEWBOX}
			viewBox={`0 0 ${SIGHT_SEAL_VIEWBOX} ${SIGHT_SEAL_VIEWBOX}`}
			aria-hidden="true"
			focusable="false"
			data-sight={id}
			data-seal-glyph={glyphKey}
		>
			<path
				d={pathData(SIGHT_SEAL_OUTER_POINTS, true)}
				fill={SIGHT_SEAL_PALETTE.vermilion}
				stroke={SIGHT_SEAL_PALETTE.gold}
				strokeWidth={SIGHT_SEAL_OUTER_STROKE}
				strokeLinejoin="round"
			/>
			<path
				d={pathData(SIGHT_SEAL_INNER_POINTS, true)}
				fill="none"
				stroke={SIGHT_SEAL_PALETTE.goldSoft}
				strokeWidth={SIGHT_SEAL_INNER_STROKE}
			/>
			<g
				transform={`translate(${SIGHT_SEAL_GLYPH_BOX.x0} ${SIGHT_SEAL_GLYPH_BOX.y0}) scale(${scale})`}
			>
				{marks.map((mark, index) => sealMark(mark, index))}
			</g>
		</svg>
	);
}
