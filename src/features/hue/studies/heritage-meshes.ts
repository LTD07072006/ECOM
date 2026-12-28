/**
 * Architectural landmark meshes for the Huế Heritage 3D view.
 *
 * Pure module: no React, no DOM, no network. Every mesh is an interleaved
 * Float32Array of x,y,z,r,g,b triangles. Coordinates are metres in a world
 * frame whose x axis points east, y north and z up, relative to the landmark's
 * sight point; z = 0 is local ground. Colour channels are 0..1 with directional
 * shading baked per face. Faces are emitted with outward CCW winding, and thin
 * two-sided elements (flag, star) duplicate both sides.
 *
 * Geometry is an original, schematic reconstruction from the published
 * dimensions in docs/research/hue-pr45-desktop-landmarks-3d.md, not a survey.
 * The source study documents conflicting numbers; this module uses the
 * metres/bearings supplied by the product brief:
 *  - citadel long axis 36.3° north of east, front facing southeast;
 *  - Ngọ Môn base 57.77 × 27.06 m, height 4.76 m, 9 roofs on a 1.14 m
 *    secondary platform, centre +9 m east / +2.6 m north;
 *  - Kỳ Đài base 35.5 × 18.1 m approximate, 17.5 m tiers + 37 m pole,
 *    centre +1.7 m east / −4 m north;
 *  - Trường Tiền 402.6 m at bearing 133.2°, centre +8 m east / −6 m north
 *    of the [107.5887855, 16.4689507] POI origin.
 */

type RGB = readonly [number, number, number];
type Vec3 = [number, number, number];
type Vec2 = [number, number];

const LIGHT: Vec3 = normalize3([0.45, -0.35, 0.82]);

const PALETTE = {
	brick: [0.62, 0.39, 0.29],
	brickDark: [0.49, 0.3, 0.23],
	stone: [0.72, 0.68, 0.58],
	stoneLight: [0.82, 0.78, 0.68],
	gateDark: [0.06, 0.055, 0.05],
	woodRed: [0.58, 0.18, 0.12],
	woodDark: [0.3, 0.11, 0.075],
	plaster: [0.78, 0.72, 0.58],
	roofTeal: [0.16, 0.35, 0.37],
	roofGold: [0.82, 0.62, 0.2],
	gold: [0.96, 0.8, 0.28],
	red: [0.86, 0.06, 0.06],
	yellow: [1, 0.84, 0.12],
	steel: [0.38, 0.42, 0.45],
	steelLight: [0.52, 0.56, 0.58],
	concrete: [0.63, 0.61, 0.56],
	concreteDark: [0.47, 0.46, 0.43],
	asphalt: [0.23, 0.23, 0.24],
	paint: [0.88, 0.84, 0.62],
	sidewalk: [0.67, 0.65, 0.61],
} as const satisfies Record<string, RGB>;

function clamp01(value: number): number {
	return value < 0 ? 0 : value > 1 ? 1 : value;
}

function add3(a: Vec3, b: Vec3): Vec3 {
	return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function sub3(a: Vec3, b: Vec3): Vec3 {
	return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function scale3(a: Vec3, k: number): Vec3 {
	return [a[0] * k, a[1] * k, a[2] * k];
}

function cross3(a: Vec3, b: Vec3): Vec3 {
	return [
		a[1] * b[2] - a[2] * b[1],
		a[2] * b[0] - a[0] * b[2],
		a[0] * b[1] - a[1] * b[0],
	];
}

function dot3(a: Vec3, b: Vec3): number {
	return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function length3(a: Vec3): number {
	return Math.hypot(a[0], a[1], a[2]);
}

function normalize3(a: Vec3): Vec3 {
	const l = length3(a);
	return l > 0 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 1];
}

function shaded(color: RGB, normal: Vec3): [number, number, number] {
	const ndl = Math.max(0, dot3(normal, LIGHT));
	const k = 0.46 + 0.54 * ndl;
	return [clamp01(color[0] * k), clamp01(color[1] * k), clamp01(color[2] * k)];
}

function scaledColor(color: RGB, factor: number): RGB {
	return [
		clamp01(color[0] * factor),
		clamp01(color[1] * factor),
		clamp01(color[2] * factor),
	];
}

type Frame = {
	/** World east/north of the local origin, relative to the sight point. */
	oe: number;
	on: number;
	/** Local +u (along the main axis) in east/north. */
	ue: number;
	un: number;
	/** Local +v (front, or bridge side) in east/north. */
	ve: number;
	vn: number;
};

function citadelFrame(oe: number, on: number): Frame {
	// 36.3° north of east; perpendicular +v faces southeast (front).
	const angle = (36.3 * Math.PI) / 180;
	const c = Math.cos(angle);
	const s = Math.sin(angle);
	return { oe, on, ue: c, un: s, ve: s, vn: -c };
}

function bridgeFrame(oe: number, on: number): Frame {
	// Bearing 133.2° measured clockwise from north; +u runs NW → SE.
	const bearing = (133.2 * Math.PI) / 180;
	const ue = Math.sin(bearing);
	const un = Math.cos(bearing);
	return { oe, on, ue, un, ve: -un, vn: ue };
}

class MeshBuilder {
	private readonly values: number[] = [];

	constructor(
		private readonly frame: Frame,
		readonly detailed: boolean,
	) {}

	private world(point: Vec3): Vec3 {
		const { oe, on, ue, un, ve, vn } = this.frame;
		return [
			oe + point[0] * ue + point[1] * ve,
			on + point[0] * un + point[1] * vn,
			point[2],
		];
	}

	private direction(vector: Vec3): Vec3 {
		const { ue, un, ve, vn } = this.frame;
		return [
			vector[0] * ue + vector[1] * ve,
			vector[0] * un + vector[1] * vn,
			vector[2],
		];
	}

	tri(a: Vec3, b: Vec3, c: Vec3, color: RGB, hintLocal: Vec3): void {
		const wa = this.world(a);
		const wb = this.world(b);
		const wc = this.world(c);
		let normal = cross3(sub3(wb, wa), sub3(wc, wa));
		const len = length3(normal);
		if (len < 1e-8) return;
		const hint = this.direction(hintLocal);
		if (dot3(normal, hint) < 0) {
			normal = scale3(normal, -1 / len);
			const [r, g, bl] = shaded(color, normal);
			this.emit(wa, wc, wb, r, g, bl);
			return;
		}
		normal = scale3(normal, 1 / len);
		const [r, g, bl] = shaded(color, normal);
		this.emit(wa, wb, wc, r, g, bl);
	}

	private emit(
		a: Vec3,
		b: Vec3,
		c: Vec3,
		r: number,
		g: number,
		bl: number,
	): void {
		this.values.push(
			a[0],
			a[1],
			a[2],
			r,
			g,
			bl,
			b[0],
			b[1],
			b[2],
			r,
			g,
			bl,
			c[0],
			c[1],
			c[2],
			r,
			g,
			bl,
		);
	}

	quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, color: RGB, hintLocal: Vec3): void {
		this.tri(a, b, c, color, hintLocal);
		this.tri(a, c, d, color, hintLocal);
	}

	quadDouble(
		a: Vec3,
		b: Vec3,
		c: Vec3,
		d: Vec3,
		color: RGB,
		hintLocal: Vec3,
	): void {
		this.quad(a, b, c, d, color, hintLocal);
		const back: Vec3 = [-hintLocal[0], -hintLocal[1], -hintLocal[2]];
		this.quad(a, b, c, d, color, back);
	}

	box(
		cu: number,
		cv: number,
		cw: number,
		du: number,
		dv: number,
		dw: number,
		color: RGB,
		options: { bottom?: boolean } = {},
	): void {
		const u0 = cu - du / 2;
		const u1 = cu + du / 2;
		const v0 = cv - dv / 2;
		const v1 = cv + dv / 2;
		const w0 = cw - dw / 2;
		const w1 = cw + dw / 2;
		const p = (u: number, v: number, w: number): Vec3 => [u, v, w];
		this.quad(
			p(u0, v0, w1),
			p(u1, v0, w1),
			p(u1, v1, w1),
			p(u0, v1, w1),
			color,
			[0, 0, 1],
		);
		if (options.bottom !== false) {
			this.quad(
				p(u0, v0, w0),
				p(u1, v0, w0),
				p(u1, v1, w0),
				p(u0, v1, w0),
				color,
				[0, 0, -1],
			);
		}
		this.quad(
			p(u0, v0, w0),
			p(u1, v0, w0),
			p(u1, v0, w1),
			p(u0, v0, w1),
			color,
			[0, -1, 0],
		);
		this.quad(
			p(u0, v1, w0),
			p(u1, v1, w0),
			p(u1, v1, w1),
			p(u0, v1, w1),
			color,
			[0, 1, 0],
		);
		this.quad(
			p(u0, v0, w0),
			p(u0, v1, w0),
			p(u0, v1, w1),
			p(u0, v0, w1),
			color,
			[-1, 0, 0],
		);
		this.quad(
			p(u1, v0, w0),
			p(u1, v1, w0),
			p(u1, v1, w1),
			p(u1, v0, w1),
			color,
			[1, 0, 0],
		);
	}

	frustum(
		cu: number,
		cv: number,
		hu0: number,
		hv0: number,
		hu1: number,
		hv1: number,
		w0: number,
		w1: number,
		color: RGB,
	): void {
		const b = (su: number, sv: number): Vec3 => [
			cu + su * hu0,
			cv + sv * hv0,
			w0,
		];
		const t = (su: number, sv: number): Vec3 => [
			cu + su * hu1,
			cv + sv * hv1,
			w1,
		];
		this.quad(b(-1, -1), b(1, -1), t(1, -1), t(-1, -1), color, [0, -1, 0.3]);
		this.quad(b(-1, 1), b(1, 1), t(1, 1), t(-1, 1), color, [0, 1, 0.3]);
		this.quad(b(-1, -1), b(-1, 1), t(-1, 1), t(-1, -1), color, [-1, 0, 0.3]);
		this.quad(b(1, -1), b(1, 1), t(1, 1), t(1, -1), color, [1, 0, 0.3]);
		this.quad(t(-1, -1), t(1, -1), t(1, 1), t(-1, 1), color, [0, 0, 1]);
	}

	prism(points: readonly Vec2[], w0: number, w1: number, color: RGB): void {
		if (points.length < 3) return;
		let cu = 0;
		let cv = 0;
		for (const [u, v] of points) {
			cu += u;
			cv += v;
		}
		cu /= points.length;
		cv /= points.length;
		const top: Vec3[] = points.map(([u, v]) => [u, v, w1]);
		const bottom: Vec3[] = points.map(([u, v]) => [u, v, w0]);
		for (let i = 0; i < points.length; i++) {
			const j = (i + 1) % points.length;
			const [u0, v0] = points[i];
			const [u1, v1] = points[j];
			const hu = (u0 + u1) / 2 - cu;
			const hv = (v0 + v1) / 2 - cv;
			this.quad(bottom[i], bottom[j], top[j], top[i], color, [hu, hv, 0]);
		}
		for (let i = 1; i < points.length - 1; i++) {
			this.tri(top[0], top[i], top[i + 1], color, [0, 0, 1]);
			this.tri(bottom[0], bottom[i], bottom[i + 1], color, [0, 0, -1]);
		}
	}

	cylinder(
		cu: number,
		cv: number,
		w0: number,
		w1: number,
		r0: number,
		r1: number,
		segments: number,
		color: RGB,
		options: { capTop?: boolean; capBottom?: boolean } = {},
	): void {
		const ring = (r: number, w: number): Vec3[] => {
			const out: Vec3[] = [];
			for (let i = 0; i < segments; i++) {
				const a = (i / segments) * Math.PI * 2;
				out.push([cu + Math.cos(a) * r, cv + Math.sin(a) * r, w]);
			}
			return out;
		};
		const bottom = ring(r0, w0);
		const top = ring(r1, w1);
		for (let i = 0; i < segments; i++) {
			const j = (i + 1) % segments;
			const a = (i / segments) * Math.PI * 2;
			const b = ((i + 1) / segments) * Math.PI * 2;
			const hint: Vec3 = [Math.cos((a + b) / 2), Math.sin((a + b) / 2), 0];
			this.quad(bottom[i], bottom[j], top[j], top[i], color, hint);
			if (options.capTop !== false) {
				this.tri(
					[cu, cv, w1],
					[top[i][0], top[i][1], w1],
					[top[j][0], top[j][1], w1],
					color,
					[0, 0, 1],
				);
			}
			if (options.capBottom) {
				this.tri(
					[cu, cv, w0],
					[bottom[i][0], bottom[i][1], w0],
					[bottom[j][0], bottom[j][1], w0],
					color,
					[0, 0, -1],
				);
			}
		}
	}

	octa(
		cu: number,
		cv: number,
		cw: number,
		ru: number,
		rw: number,
		color: RGB,
	): void {
		const top: Vec3 = [cu, cv, cw + rw];
		const bottom: Vec3 = [cu, cv, cw - rw];
		const ring: Vec3[] = [
			[cu + ru, cv, cw],
			[cu, cv + ru, cw],
			[cu - ru, cv, cw],
			[cu, cv - ru, cw],
		];
		for (let i = 0; i < 4; i++) {
			const a = ring[i];
			const b = ring[(i + 1) % 4];
			const hint: Vec3 = [
				Math.cos(((i + 0.5) / 4) * Math.PI * 2),
				Math.sin(((i + 0.5) / 4) * Math.PI * 2),
				0.5,
			];
			this.tri(a, b, top, color, hint);
			this.tri(a, b, bottom, color, [hint[0], hint[1], -0.5]);
		}
	}

	member(a: Vec3, b: Vec3, thick: number, color: RGB, depth = thick): void {
		const d = sub3(b, a);
		const len = length3(d);
		if (len < 1e-6) return;
		const dn = scale3(d, 1 / len);
		const ref: Vec3 = Math.abs(dn[2]) > 0.9 ? [0, 1, 0] : [0, 0, 1];
		const side = normalize3(cross3(dn, ref));
		const up = cross3(side, dn);
		const s = scale3(side, thick / 2);
		const t = scale3(up, depth / 2);
		const corner = (origin: Vec3, su: number, st: number): Vec3 =>
			add3(origin, add3(scale3(s, su), scale3(t, st)));
		const a1 = corner(a, 1, 1);
		const a2 = corner(a, 1, -1);
		const a3 = corner(a, -1, -1);
		const a4 = corner(a, -1, 1);
		const b1 = corner(b, 1, 1);
		const b2 = corner(b, 1, -1);
		const b3 = corner(b, -1, -1);
		const b4 = corner(b, -1, 1);
		this.quad(a1, a2, b2, b1, color, side);
		this.quad(a4, a3, b3, b4, color, [-side[0], -side[1], -side[2]]);
		this.quad(a1, a4, b4, b1, color, up);
		this.quad(a2, a3, b3, b2, color, [-up[0], -up[1], -up[2]]);
		this.quad(a1, a4, a3, a2, color, [-dn[0], -dn[1], -dn[2]]);
		this.quad(b1, b2, b3, b4, color, dn);
	}

	surface(
		hu: number,
		hv: number,
		cols: number,
		rows: number,
		height: (u: number, v: number) => number,
		color: (u: number, v: number, iu: number, iv: number) => RGB,
		offsetU = 0,
		offsetV = 0,
	): void {
		for (let iu = 0; iu < cols; iu++) {
			const u0 = -hu + (iu / cols) * hu * 2;
			const u1 = -hu + ((iu + 1) / cols) * hu * 2;
			for (let iv = 0; iv < rows; iv++) {
				const v0 = -hv + (iv / rows) * hv * 2;
				const v1 = -hv + ((iv + 1) / rows) * hv * 2;
				const p00: Vec3 = [offsetU + u0, offsetV + v0, height(u0, v0)];
				const p10: Vec3 = [offsetU + u1, offsetV + v0, height(u1, v0)];
				const p11: Vec3 = [offsetU + u1, offsetV + v1, height(u1, v1)];
				const p01: Vec3 = [offsetU + u0, offsetV + v1, height(u0, v1)];
				this.quad(
					p00,
					p10,
					p11,
					p01,
					color((u0 + u1) / 2, (v0 + v1) / 2, iu, iv),
					[0, 0, 1],
				);
			}
		}
	}

	finish(): Float32Array {
		return new Float32Array(this.values);
	}
}

/* -------------------------------------------------------------- shared parts */

function archedPortal(
	b: MeshBuilder,
	vFace: number,
	cu: number,
	wBase: number,
	width: number,
	springH: number,
	rise: number,
	options: { frame?: RGB; dark?: RGB } = {},
): void {
	const frameColor = options.frame ?? PALETTE.stoneLight;
	const dark = options.dark ?? PALETTE.gateDark;
	const half = width / 2;
	const springW = wBase + springH;
	const vPanel = vFace + 0.035;
	const segments = b.detailed ? 10 : 5;
	// Dark recessed panel: rectangle below the spring line.
	b.quad(
		[cu - half, vPanel, wBase],
		[cu + half, vPanel, wBase],
		[cu + half, vPanel, springW],
		[cu - half, vPanel, springW],
		dark,
		[0, 1, 0],
	);
	// Dark arch fan above the spring line.
	const center: Vec3 = [cu, vPanel, springW];
	for (let i = 0; i < segments; i++) {
		const a0 = (i / segments) * Math.PI;
		const a1 = ((i + 1) / segments) * Math.PI;
		const p0: Vec3 = [
			cu + Math.cos(a0) * half,
			vPanel,
			springW + Math.sin(a0) * rise,
		];
		const p1: Vec3 = [
			cu + Math.cos(a1) * half,
			vPanel,
			springW + Math.sin(a1) * rise,
		];
		b.tri(center, p0, p1, dark, [0, 1, 0]);
	}
	// Stone jambs.
	const jambThick = Math.max(0.32, width * 0.11);
	b.box(
		cu - half - jambThick / 2,
		vFace + 0.18,
		wBase + springH / 2,
		jambThick,
		0.46,
		springH,
		frameColor,
	);
	b.box(
		cu + half + jambThick / 2,
		vFace + 0.18,
		wBase + springH / 2,
		jambThick,
		0.46,
		springH,
		frameColor,
	);
	// Plinth blocks at the base of the jambs.
	b.box(
		cu - half - jambThick / 2,
		vFace + 0.26,
		wBase + 0.18,
		jambThick + 0.16,
		0.6,
		0.36,
		frameColor,
	);
	b.box(
		cu + half + jambThick / 2,
		vFace + 0.26,
		wBase + 0.18,
		jambThick + 0.16,
		0.6,
		0.36,
		frameColor,
	);
	// Segmented voussoir arch.
	const archRadius = half + jambThick / 2;
	const vArch = vFace + 0.18;
	for (let i = 0; i < segments; i++) {
		const a0 = (i / segments) * Math.PI;
		const a1 = ((i + 1) / segments) * Math.PI;
		const p0: Vec3 = [
			cu + Math.cos(a0) * archRadius,
			vArch,
			springW + Math.sin(a0) * (rise + jambThick * 0.35),
		];
		const p1: Vec3 = [
			cu + Math.cos(a1) * archRadius,
			vArch,
			springW + Math.sin(a1) * (rise + jambThick * 0.35),
		];
		b.member(p0, p1, 0.5, frameColor, jambThick);
	}
	// Keystone.
	b.box(
		cu,
		vArch + 0.02,
		springW + rise + jambThick * 0.42,
		jambThick * 0.8,
		0.56,
		jambThick * 0.85,
		frameColor,
	);
}

function parapet(
	b: MeshBuilder,
	u0: number,
	v0: number,
	u1: number,
	v1: number,
	w: number,
	height: number,
	thickness: number,
	color: RGB,
	postSpacing: number,
): void {
	const du = u1 - u0;
	const dv = v1 - v0;
	const length = Math.hypot(du, dv);
	if (length < 0.05) return;
	const cu = (u0 + u1) / 2;
	const cv = (v0 + v1) / 2;
	const alongU = Math.abs(du) >= Math.abs(dv);
	const wallDU = alongU ? Math.abs(du) : thickness;
	const wallDV = alongU ? thickness : Math.abs(dv);
	b.box(cu, cv, w + height / 2, wallDU, wallDV, height, color, {
		bottom: false,
	});
	// Capping course.
	b.box(
		cu,
		cv,
		w + height + 0.06,
		alongU ? Math.abs(du) + 0.12 : thickness + 0.14,
		alongU ? thickness + 0.14 : Math.abs(dv) + 0.12,
		0.12,
		PALETTE.stoneLight,
		{ bottom: false },
	);
	const posts = Math.max(1, Math.round(length / postSpacing));
	for (let i = 0; i <= posts; i++) {
		const t = i / posts;
		const pu = u0 + du * t;
		const pv = v0 + dv * t;
		const size = thickness + 0.12;
		b.box(pu, pv, w + height + 0.24, size, size, 0.36, PALETTE.stoneLight, {
			bottom: false,
		});
	}
}

function stairs(
	b: MeshBuilder,
	cu: number,
	vFoot: number,
	width: number,
	targetH: number,
	run: number,
	direction: -1 | 1,
	color: RGB,
): void {
	// Start at ground level and climb toward the terrace.
	const steps = b.detailed ? 12 : 5;
	const stepDV = run / steps;
	for (let k = 0; k < steps; k++) {
		const top = targetH * ((k + 1) / steps);
		const v = vFoot + direction * (k + 0.5) * stepDV;
		b.box(cu, v, top / 2, width, stepDV + 0.02, top, color, {
			bottom: false,
		});
	}
}

function curvedRoof(
	b: MeshBuilder,
	cu: number,
	cv: number,
	hu: number,
	hv: number,
	ridgeHalf: number,
	eaveW: number,
	ridgeW: number,
	color: RGB,
	trim: RGB,
	cornerLift = 0.35,
): void {
	const cols = b.detailed ? 20 : 8;
	const rows = b.detailed ? 10 : 4;
	const height = (u: number, v: number): number => {
		const tu =
			Math.abs(u) <= ridgeHalf
				? 1
				: Math.max(
						0,
						1 - (Math.abs(u) - ridgeHalf) / Math.max(1e-3, hu - ridgeHalf),
					);
		const tv = Math.max(0, 1 - Math.abs(v) / hv);
		const t = Math.min(tu, tv);
		const d = 1 - t;
		const sag = 1 - d ** 0.72;
		const au = Math.abs(u) / hu;
		const av = Math.abs(v) / hv;
		return eaveW + (ridgeW - eaveW) * sag + cornerLift * au ** 4 * av ** 4;
	};
	b.surface(
		hu,
		hv,
		cols,
		rows,
		height,
		(_u, _v, iu, iv) => {
			const stripe = (iu + iv * 2) % 3;
			const factor = stripe === 0 ? 1.02 : stripe === 1 ? 0.9 : 0.96;
			return scaledColor(color, b.detailed ? factor : 1);
		},
		cu,
		cv,
	);
	// Ridge beam.
	b.member(
		[cu - ridgeHalf, cv, ridgeW + 0.08],
		[cu + ridgeHalf, cv, ridgeW + 0.08],
		0.3,
		trim,
		0.34,
	);
	// Eave trim members on all four edges, lifted at the corners.
	const lifted = eaveW + cornerLift;
	const corners: Vec3[] = [
		[cu - hu, cv - hv, lifted],
		[cu + hu, cv - hv, lifted],
		[cu + hu, cv + hv, lifted],
		[cu - hu, cv + hv, lifted],
	];
	const edgeMid: Vec3[] = [
		[cu, cv - hv, eaveW + 0.02],
		[cu + hu, cv, eaveW + 0.02],
		[cu, cv + hv, eaveW + 0.02],
		[cu - hu, cv, eaveW + 0.02],
	];
	for (let i = 0; i < 4; i++) {
		b.member(corners[i], edgeMid[i], 0.25, trim, 0.22);
		b.member(edgeMid[i], corners[(i + 1) % 4], 0.25, trim, 0.22);
	}
	// Ridge ornaments at both ends.
	b.octa(cu - ridgeHalf, cv, ridgeW + 0.36, 0.26, 0.34, trim);
	b.octa(cu + ridgeHalf, cv, ridgeW + 0.36, 0.26, 0.34, trim);
}

/* ------------------------------------------------------------------ Ngọ Môn */

function buildNgoMon(detailed: boolean): Float32Array {
	const b = new MeshBuilder(citadelFrame(9, 2.6), detailed);
	const H = 4.76;
	const halfU = 57.77 / 2;
	const halfV = 27.06 / 2;
	const wingInner = 17.5;
	const wingCenter = (wingInner + halfU) / 2;
	const wingWidth = halfU - wingInner;

	// Stepped stone plinth and brick body in a U plan: rear crossbar plus two
	// forward wings opening toward the southeast forecourt.
	b.box(0, -halfV / 2, 0.175, halfU * 2, halfV, 0.35, PALETTE.stone, {
		bottom: false,
	});
	b.box(wingCenter, halfV / 2, 0.175, wingWidth, halfV, 0.35, PALETTE.stone, {
		bottom: false,
	});
	b.box(-wingCenter, halfV / 2, 0.175, wingWidth, halfV, 0.35, PALETTE.stone, {
		bottom: false,
	});
	const bodyCenterW = (0.35 + H) / 2;
	const bodyH = H - 0.35;
	b.box(0, -halfV / 2, bodyCenterW, halfU * 2, halfV, bodyH, PALETTE.brick, {
		bottom: false,
	});
	b.box(
		wingCenter,
		halfV / 2,
		bodyCenterW,
		wingWidth,
		halfV,
		bodyH,
		PALETTE.brick,
		{
			bottom: false,
		},
	);
	b.box(
		-wingCenter,
		halfV / 2,
		bodyCenterW,
		wingWidth,
		halfV,
		bodyH,
		PALETTE.brickDark,
		{
			bottom: false,
		},
	);

	// Stone string courses / cornice bands.
	for (const bandW of [2.0, H - 0.22]) {
		const bandH = 0.2;
		b.box(
			0,
			-halfV - 0.05,
			bandW,
			halfU * 2 + 0.2,
			0.14,
			bandH,
			PALETTE.stoneLight,
			{
				bottom: false,
			},
		);
		b.box(halfU + 0.05, 0, bandW, 0.14, halfV * 2, bandH, PALETTE.stoneLight, {
			bottom: false,
		});
		b.box(-halfU - 0.05, 0, bandW, 0.14, halfV * 2, bandH, PALETTE.stoneLight, {
			bottom: false,
		});
		b.box(0, 0.05, bandW, wingInner * 2, 0.14, bandH, PALETTE.stoneLight, {
			bottom: false,
		});
		for (const sign of [-1, 1]) {
			b.box(
				sign * (wingInner - 0.05),
				halfV / 2,
				bandW,
				0.14,
				halfV,
				bandH,
				PALETTE.stoneLight,
				{ bottom: false },
			);
			b.box(
				sign * wingCenter,
				halfV + 0.05,
				bandW,
				wingWidth,
				0.14,
				bandH,
				PALETTE.stoneLight,
				{ bottom: false },
			);
		}
	}

	// Terrace paving on top of the U base.
	const pavingW = H + 0.035;
	b.box(0, -halfV / 2, pavingW, halfU * 2, halfV, 0.06, PALETTE.stoneLight, {
		bottom: false,
	});
	b.box(
		wingCenter,
		halfV / 2,
		pavingW,
		wingWidth,
		halfV,
		0.06,
		PALETTE.stoneLight,
		{
			bottom: false,
		},
	);
	b.box(
		-wingCenter,
		halfV / 2,
		pavingW,
		wingWidth,
		halfV,
		0.06,
		PALETTE.stoneLight,
		{
			bottom: false,
		},
	);

	// Five gate openings: three central portals on the rear wall front face
	// (v = 0) and one in each wing front face (v = halfV).
	archedPortal(b, 0, 0, 0, 4.3, 2.7, 1.35);
	for (const sign of [-1, 1]) {
		archedPortal(b, 0, sign * 7.7, 0, 2.7, 2.35, 1.0);
		archedPortal(b, halfV, sign * wingCenter, 0, 2.3, 2.25, 0.95);
	}

	// Flanking stone stairs climbing from the forecourt to the terrace.
	for (const sign of [-1, 1]) {
		stairs(b, sign * 12.3, 2.8, 4.0, H, 2.8, -1, PALETTE.stone);
		shadeTree(b, sign * 11, 10, 5);
	}

	// Terrace parapet around outer edges, courtyard walls and wing fronts.
	const parapetW = H + 0.07;
	const parH = 0.85;
	const parT = 0.28;
	const postSpacing = detailed ? 2.6 : 7;
	parapet(
		b,
		-halfU + 0.3,
		-halfV + 0.3,
		halfU - 0.3,
		-halfV + 0.3,
		parapetW,
		parH,
		parT,
		PALETTE.plaster,
		postSpacing,
	);
	parapet(
		b,
		-halfU + 0.3,
		-halfV + 0.3,
		-halfU + 0.3,
		halfV - 0.3,
		parapetW,
		parH,
		parT,
		PALETTE.plaster,
		postSpacing,
	);
	parapet(
		b,
		halfU - 0.3,
		-halfV + 0.3,
		halfU - 0.3,
		halfV - 0.3,
		parapetW,
		parH,
		parT,
		PALETTE.plaster,
		postSpacing,
	);
	for (const sign of [-1, 1]) {
		parapet(
			b,
			sign * (wingInner + 0.25),
			0.3,
			sign * (wingInner + 0.25),
			halfV - 0.3,
			parapetW,
			parH,
			parT,
			PALETTE.plaster,
			postSpacing,
		);
		parapet(
			b,
			sign * (wingInner + 0.25),
			halfV - 0.28,
			sign * (halfU - 0.3),
			halfV - 0.28,
			parapetW,
			parH,
			parT,
			PALETTE.plaster,
			postSpacing,
		);
	}
	// Courtyard-side parapet on the rear wall, leaving the stair openings.
	parapet(
		b,
		-wingInner + 0.25,
		0.28,
		-14.5,
		0.28,
		parapetW,
		parH,
		parT,
		PALETTE.plaster,
		postSpacing,
	);
	parapet(
		b,
		-9.9,
		0.28,
		9.9,
		0.28,
		parapetW,
		parH,
		parT,
		PALETTE.plaster,
		postSpacing,
	);
	parapet(
		b,
		14.5,
		0.28,
		wingInner - 0.25,
		0.28,
		parapetW,
		parH,
		parT,
		PALETTE.plaster,
		postSpacing,
	);

	// Secondary platform, 1.14 m high, centred on the rear crossbar.
	const platformH = 1.14;
	const platformW = H + platformH;
	const platformCenterV = -6.35;
	b.box(
		0,
		platformCenterV,
		H + platformH / 2,
		38,
		12.6,
		platformH,
		PALETTE.plaster,
	);
	b.box(
		0,
		platformCenterV,
		platformW + 0.08,
		38.4,
		13.0,
		0.16,
		PALETTE.stoneLight,
		{ bottom: false },
	);

	// Nine roof modules: five primary halls in front, four secondary halls
	// behind. Each carries two curved tiled roof tiers.
	type Module = {
		u: number;
		v: number;
		hu: number;
		hv: number;
		gold: boolean;
	};
	const modules: Module[] = [];
	for (let i = 0; i < 5; i++) {
		modules.push({
			u: (i - 2) * 7.2,
			v: -4.35,
			hu: 3.4,
			hv: 4.45,
			gold: i === 2,
		});
	}
	for (let i = 0; i < 4; i++) {
		modules.push({
			u: (i - 1.5) * 7.2,
			v: -10.45,
			hu: 3.25,
			hv: 2.45,
			gold: false,
		});
	}

	for (const module of modules) {
		const roofColor = module.gold ? PALETTE.roofGold : PALETTE.roofTeal;
		const trimColor = module.gold ? PALETTE.gold : PALETTE.woodDark;
		const lowerEave = platformW + 3.1;
		const lowerRidge = platformW + 4.9;
		const upperEave = platformW + 5.35;
		const upperRidge = platformW + 7.5;
		const eaveHU = module.hu + 0.62;
		const eaveHV = module.hv + 0.62;
		const lowerRidgeHalf = Math.max(0.45, module.hu * 0.42);
		const upperRidgeHalf = Math.max(0.35, module.hu * 0.25);

		// Inner lower storey walls.
		const wallInset = 0.85;
		b.box(
			module.u,
			module.v,
			platformW + 1.55,
			(module.hu - wallInset) * 2,
			(module.hv - wallInset) * 2,
			3.1,
			module.gold ? PALETTE.plaster : PALETTE.woodDark,
			{ bottom: false },
		);
		// Front screen-door panels on each primary hall.
		if (module.hv > 3.5) {
			b.box(
				module.u,
				module.v + module.hv - wallInset + 0.03,
				platformW + 1.5,
				module.hu * 1.15,
				0.11,
				2.35,
				PALETTE.woodRed,
				{ bottom: false },
			);
		}
		// Upper storey drum between the two roof tiers.
		b.box(
			module.u,
			module.v,
			lowerRidge + 0.36,
			module.hu * 1.16,
			module.hv * 1.1,
			1.15,
			PALETTE.woodRed,
			{ bottom: false },
		);
		if (module.gold) {
			b.box(
				module.u,
				module.v,
				lowerRidge + 0.98,
				module.hu * 1.22,
				module.hv * 1.16,
				0.16,
				PALETTE.gold,
				{ bottom: false },
			);
		}

		// Colonnade under the lower eaves.
		const colHU = eaveHU - 0.78;
		const colHV = eaveHV - 0.78;
		const colPositions: Vec2[] = [];
		if (detailed) {
			const nu = Math.max(2, Math.round((colHU * 2) / 2.3));
			const nv = Math.max(2, Math.round((colHV * 2) / 2.3));
			for (let i = 0; i < nu; i++) {
				const u = -colHU + (i / nu) * colHU * 2;
				colPositions.push([module.u + u, module.v - colHV]);
				colPositions.push([module.u + u, module.v + colHV]);
			}
			for (let i = 1; i < nv; i++) {
				const v = -colHV + (i / nv) * colHV * 2;
				colPositions.push([module.u - colHU, module.v + v]);
				colPositions.push([module.u + colHU, module.v + v]);
			}
		} else {
			colPositions.push(
				[module.u - colHU, module.v - colHV],
				[module.u + colHU, module.v - colHV],
				[module.u - colHU, module.v + colHV],
				[module.u + colHU, module.v + colHV],
			);
		}
		const colSegments = detailed ? 8 : 5;
		for (const [cu, cv] of colPositions) {
			b.cylinder(
				cu,
				cv,
				platformW,
				lowerEave + 0.04,
				0.17,
				0.15,
				colSegments,
				PALETTE.woodRed,
				{ capTop: true },
			);
			b.cylinder(
				cu,
				cv,
				platformW,
				platformW + 0.22,
				0.25,
				0.23,
				colSegments,
				PALETTE.stoneLight,
				{ capTop: true },
			);
		}
		// Eave lintel beams around the colonnade.
		const beamW = lowerEave - 0.18;
		b.member(
			[module.u - colHU, module.v - colHV, beamW],
			[module.u + colHU, module.v - colHV, beamW],
			0.22,
			PALETTE.woodDark,
		);
		b.member(
			[module.u - colHU, module.v + colHV, beamW],
			[module.u + colHU, module.v + colHV, beamW],
			0.22,
			PALETTE.woodDark,
		);
		b.member(
			[module.u - colHU, module.v - colHV, beamW],
			[module.u - colHU, module.v + colHV, beamW],
			0.22,
			PALETTE.woodDark,
		);
		b.member(
			[module.u + colHU, module.v - colHV, beamW],
			[module.u + colHU, module.v + colHV, beamW],
			0.22,
			PALETTE.woodDark,
		);

		// Two curved roof tiers.
		curvedRoof(
			b,
			module.u,
			module.v,
			eaveHU,
			eaveHV,
			lowerRidgeHalf,
			lowerEave,
			lowerRidge,
			roofColor,
			trimColor,
			0.34,
		);
		curvedRoof(
			b,
			module.u,
			module.v,
			module.hu * 0.64,
			module.hv * 0.64,
			upperRidgeHalf,
			upperEave,
			upperRidge,
			roofColor,
			trimColor,
			0.28,
		);
	}

	// Gold finial and ridge crest on the central Ngũ Phụng roof.
	const centralV = -4.35;
	const centralTop = platformW + 7.5;
	b.cylinder(
		0,
		centralV,
		centralTop + 0.05,
		centralTop + 0.85,
		0.34,
		0.16,
		8,
		PALETTE.gold,
		{ capTop: true },
	);
	b.octa(0, centralV, centralTop + 1.03, 0.38, 0.42, PALETTE.gold);

	return b.finish();
}

/* -------------------------------------------------------------------- Kỳ Đài */

function buildKyDai(detailed: boolean): Float32Array {
	const b = new MeshBuilder(citadelFrame(1.7, -4), detailed);
	const totalTierH = 17.5;

	// Three battered brick tiers (5.5 m + 6.0 m + 6.0 m = 17.5 m).
	const tiers = [
		{ w0: 0, w1: 5.5, hu0: 17.75, hv0: 9.05, hu1: 16.4, hv1: 8.15 },
		{ w0: 5.5, w1: 11.5, hu0: 15.8, hv0: 7.55, hu1: 14.5, hv1: 6.7 },
		{ w0: 11.5, w1: 17.5, hu0: 13.9, hv0: 6.1, hu1: 12.7, hv1: 5.35 },
	];
	for (const tier of tiers) {
		b.frustum(
			0,
			0,
			tier.hu0,
			tier.hv0,
			tier.hu1,
			tier.hv1,
			tier.w0,
			tier.w1,
			PALETTE.brick,
		);
		// Stone band at the top of each tier.
		b.frustum(
			0,
			0,
			tier.hu1 + 0.14,
			tier.hv1 + 0.14,
			tier.hu1 + 0.14,
			tier.hv1 + 0.14,
			tier.w1 - 0.28,
			tier.w1,
			PALETTE.stoneLight,
		);
		// 1 m parapet/balustrade around each tier top.
		const pu = tier.hu1 - 0.35;
		const pv = tier.hv1 - 0.35;
		const topW = tier.w1;
		const postSpacing = detailed ? 3.0 : 8;
		const parH = 1.0;
		const parT = 0.24;
		parapet(b, -pu, -pv, pu, -pv, topW, parH, parT, PALETTE.stone, postSpacing);
		parapet(b, -pu, pv, pu, pv, topW, parH, parT, PALETTE.stone, postSpacing);
		parapet(b, -pu, -pv, -pu, pv, topW, parH, parT, PALETTE.stone, postSpacing);
		parapet(b, pu, -pv, pu, pv, topW, parH, parT, PALETTE.stone, postSpacing);
	}

	// Arched openings: 4 m wide at the lower/middle tiers, 2 m at the top.
	archedPortal(b, 9.05 - 0.02, 0, 0, 4.0, 3.2, 1.55, {
		frame: PALETTE.stoneLight,
	});
	archedPortal(b, 7.55 + 0.02, 0, 5.5, 4.0, 2.4, 1.3, {
		frame: PALETTE.stoneLight,
	});
	archedPortal(b, 6.1 + 0.02, 0, 11.5, 2.0, 1.8, 0.85, {
		frame: PALETTE.stoneLight,
	});
	// Small side arch on the top tier.
	for (const sign of [-1, 1]) {
		archedPortal(b, 6.1 + 0.02, sign * 5.4, 12.35, 1.3, 1.5, 0.65, {
			frame: PALETTE.stone,
		});
	}

	// Side stair on the left between tiers (simple stepped blocks).
	const stairSteps = detailed ? 10 : 4;
	for (const tier of tiers) {
		for (let k = 0; k < stairSteps; k++) {
			const top = tier.w0 + ((k + 1) / stairSteps) * (tier.w1 - tier.w0);
			const u =
				-(tier.hu1 + (tier.hu0 - tier.hu1) * (1 - (k + 1) / stairSteps)) - 1.2;
			b.box(u, -tier.hv1 * 0.35, top / 2, 1.8, 2.4, top, PALETTE.brickDark, {
				bottom: false,
			});
		}
	}

	// Concrete flag pole, 37 m from the 17.5 m tier top.
	const poleBase = totalTierH;
	const poleTop = 54.3;
	b.cylinder(0, 0, poleBase, poleBase + 1.5, 2.1, 1.6, 10, PALETTE.concrete, {
		capTop: true,
	});
	b.cylinder(
		0,
		0,
		poleBase + 1.5,
		poleTop,
		1.05,
		0.3,
		detailed ? 12 : 8,
		PALETTE.concrete,
		{ capTop: true },
	);
	// Small top finial reaching 54.5 m.
	b.octa(0, 0, 54.35, 0.28, 0.15, PALETTE.concrete);

	// Red flag with a yellow five-point star, double-sided and gently waving.
	const flagLen = 7.6;
	const flagHeight = 5.0;
	const flagTop = poleTop - 3.6;
	const flagU0 = 0.35;
	const flagV = (s: number, t: number): number => {
		const sN = clamp01(s / flagLen);
		const tN = clamp01(t / flagHeight);
		return 0.34 * Math.sin(sN * 5.6 - tN * 2.2) * sN + 0.04 * sN;
	};
	const cols = detailed ? 14 : 6;
	const rows = detailed ? 6 : 2;
	for (let iu = 0; iu < cols; iu++) {
		const s0 = (iu / cols) * flagLen;
		const s1 = ((iu + 1) / cols) * flagLen;
		for (let iv = 0; iv < rows; iv++) {
			const t0 = (iv / rows) * flagHeight;
			const t1 = ((iv + 1) / rows) * flagHeight;
			const p = (s: number, t: number): Vec3 => [
				flagU0 + s,
				flagV(s, t),
				flagTop - t,
			];
			const a = p(s0, t0);
			const bb = p(s1, t0);
			const c = p(s1, t1);
			const d = p(s0, t1);
			b.quadDouble(a, bb, c, d, PALETTE.red, [0, 1, 0]);
		}
	}

	// Yellow star centred on the flag, mapped onto the wave surface both sides.
	const starCenterS = flagLen / 2;
	const starCenterT = flagHeight * 0.5;
	const starRadius = 1.42;
	const starU = flagU0 + starCenterS;
	const starW = flagTop - starCenterT;
	const surfaceV = (u: number, w: number): number =>
		flagV(u - flagU0, flagTop - w);
	const starPoints: { u: number; w: number }[] = [];
	for (let i = 0; i < 10; i++) {
		const angle = Math.PI / 2 + (i * Math.PI) / 5;
		const radius = i % 2 === 0 ? starRadius : starRadius * 0.382;
		starPoints.push({
			u: starU + Math.cos(angle) * radius,
			w: starW + Math.sin(angle) * radius,
		});
	}
	const emitStarSide = (offset: number, hint: Vec3): void => {
		const center: Vec3 = [starU, surfaceV(starU, starW) + offset, starW];
		for (let i = 0; i < 10; i++) {
			const p1 = starPoints[i];
			const p2 = starPoints[(i + 1) % 10];
			const v1: Vec3 = [p1.u, surfaceV(p1.u, p1.w) + offset, p1.w];
			const v2: Vec3 = [p2.u, surfaceV(p2.u, p2.w) + offset, p2.w];
			b.tri(center, v1, v2, PALETTE.yellow, hint);
		}
	};
	emitStarSide(0.055, [0, 1, 0]);
	emitStarSide(-0.055, [0, -1, 0]);

	return b.finish();
}

/* -------------------------------------------------------------- Trường Tiền */

function buildTruongTien(detailed: boolean): Float32Array {
	const b = new MeshBuilder(bridgeFrame(8, -6), detailed);
	const length = 402.6;
	const half = length / 2;
	const deckTop = 5.6;
	const roadHalf = 3.0;
	const sidewalkOuter = 4.95;
	const deckHalf = 5.0;
	const totalSpans = 6;
	const spanLength = length / totalSpans;
	const pierHalfU = 1.9;

	// Deck slab and roadway.
	b.box(0, 0, deckTop - 0.4, length, deckHalf * 2, 0.8, PALETTE.concreteDark, {
		bottom: false,
	});
	b.box(0, 0, deckTop + 0.03, length, roadHalf * 2, 0.06, PALETTE.asphalt, {
		bottom: false,
	});
	for (const sign of [-1, 1]) {
		// Raised sidewalk and kerb.
		b.box(
			0,
			sign * ((roadHalf + sidewalkOuter) / 2),
			deckTop + 0.08,
			length,
			sidewalkOuter - roadHalf,
			0.16,
			PALETTE.sidewalk,
			{ bottom: false },
		);
		b.box(
			0,
			sign * (roadHalf + 0.07),
			deckTop + 0.12,
			length,
			0.14,
			0.24,
			PALETTE.stoneLight,
			{ bottom: false },
		);
	}

	// Centre lane dashes and edge lines.
	if (detailed) {
		for (let u = -half + 2; u < half - 2; u += 7) {
			b.box(u, 0, deckTop + 0.07, 2.6, 0.14, 0.03, PALETTE.paint, {
				bottom: false,
			});
		}
	} else {
		for (let u = -half + 6; u < half - 6; u += 22) {
			b.box(u, 0, deckTop + 0.07, 5, 0.16, 0.03, PALETTE.paint, {
				bottom: false,
			});
		}
	}
	for (const sign of [-1, 1]) {
		b.box(
			0,
			sign * (roadHalf - 0.16),
			deckTop + 0.065,
			length - 4,
			0.12,
			0.03,
			PALETTE.paint,
			{ bottom: false },
		);
	}

	// Five intermediate piers with cutwaters and two end abutments.
	const pierPositions: number[] = [];
	for (let k = 1; k < totalSpans; k++)
		pierPositions.push(-half + k * spanLength);
	for (const u of pierPositions) {
		const pierPolygon: Vec2[] = [
			[u - pierHalfU, -3.6],
			[u - pierHalfU, 3.6],
			[u - pierHalfU * 0.55, 5.4],
			[u, 6.0],
			[u + pierHalfU * 0.55, 5.4],
			[u + pierHalfU, 3.6],
			[u + pierHalfU, -3.6],
			[u + pierHalfU * 0.55, -5.4],
			[u, -6.0],
			[u - pierHalfU * 0.55, -5.4],
		];
		b.prism(pierPolygon, 0, 4.15, PALETTE.concrete);
		b.box(u, 0, 4.35, pierHalfU * 2.5, 10.6, 0.45, PALETTE.stone, {
			bottom: false,
		});
		// Bearing pedestals under both truss planes.
		for (const side of [-1, 1]) {
			b.box(u, side * 4.65, 4.85, 1.6, 1.1, 0.7, PALETTE.concreteDark, {
				bottom: false,
			});
		}
	}
	for (const end of [-1, 1]) {
		const u = end * (half - 1.6);
		b.box(u, 0, 2.6, 3.2, 11.4, 5.2, PALETTE.concrete, { bottom: false });
		b.box(end * (half - 0.15), 0, 5.45, 0.35, 10.4, 0.35, PALETTE.stone, {
			bottom: false,
		});
	}

	// Six steel arched lattice spans, each with two truss planes.
	const trussV = 4.7;
	const bottomChordZ = 6.05;
	const archRise = 5.45;
	const panels = detailed ? 16 : 6;
	for (let span = 0; span < totalSpans; span++) {
		const start = -half + span * spanLength;
		const end = start + spanLength;
		const panelLength = spanLength / panels;
		const archZ = (s: number): number =>
			bottomChordZ + archRise * (1 - (2 * s - 1) ** 2);
		const nodeU = (i: number): number => start + i * panelLength;
		for (const side of [-1, 1]) {
			const v = side * trussV;
			// Bottom chord.
			b.member(
				[start, v, bottomChordZ - 0.22],
				[end, v, bottomChordZ - 0.22],
				0.34,
				PALETTE.steel,
				0.42,
			);
			// Curved top chord.
			for (let i = 0; i < panels; i++) {
				const u0 = nodeU(i);
				const u1 = nodeU(i + 1);
				const s0 = i / panels;
				const s1 = (i + 1) / panels;
				b.member(
					[u0, v, archZ(s0)],
					[u1, v, archZ(s1)],
					0.42,
					PALETTE.steelLight,
					0.48,
				);
			}
			// Verticals, diagonals and comb-like lattice.
			for (let i = 0; i <= panels; i++) {
				const u = nodeU(i);
				const s = i / panels;
				const topZ = archZ(s);
				if (i > 0 && i < panels) {
					b.member(
						[u, v, bottomChordZ + 0.15],
						[u, v, topZ - 0.1],
						0.2,
						PALETTE.steel,
					);
				}
				if (i < panels) {
					const nextTop = archZ((i + 1) / panels);
					const uNext = nodeU(i + 1);
					const drawDiagonal = detailed ? i < panels - 1 : i % 2 === 0;
					if (drawDiagonal) {
						b.member(
							[u, v, bottomChordZ + 0.15],
							[uNext, v, nextTop - 0.15],
							0.13,
							PALETTE.steel,
						);
					} else {
						b.member(
							[u, v, topZ - 0.15],
							[uNext, v, bottomChordZ + 0.15],
							0.13,
							PALETTE.steel,
						);
					}
					if (detailed && i > 0 && i < panels - 1) {
						b.member(
							[u, v, topZ - 0.2],
							[uNext, v, bottomChordZ + 0.15],
							0.11,
							PALETTE.steel,
						);
					}
				}
			}
		}
		// Keep overhead bracing clear of traffic where the arches meet the deck.
		const clearance = deckTop + 4;
		for (let i = 0; i <= panels; i++) {
			const u = nodeU(i);
			const topZ = archZ(i / panels);
			if (topZ < clearance) continue;
			b.member([u, -trussV, topZ], [u, trussV, topZ], 0.18, PALETTE.steel);
			if (i < panels) {
				const uNext = nodeU(i + 1);
				const nextZ = archZ((i + 1) / panels);
				const braces = nextZ >= clearance && (detailed || i % 2 === 0);
				if (braces) {
					b.member(
						[u, -trussV, topZ],
						[uNext, trussV, nextZ],
						0.12,
						PALETTE.steel,
					);
					b.member(
						[uNext, -trussV, nextZ],
						[u, trussV, topZ],
						0.12,
						PALETTE.steel,
					);
				}
			}
		}
	}

	// Railings along both sidewalks, with balusters at the detailed LOD.
	const railV = sidewalkOuter - 0.12;
	const railBase = deckTop + 0.16;
	const railH = 1.12;
	const postSpacing = detailed ? 2.4 : 9;
	for (const side of [-1, 1]) {
		const v = side * railV;
		b.member(
			[-half, v, railBase + railH],
			[half, v, railBase + railH],
			0.16,
			PALETTE.steel,
		);
		b.member(
			[-half, v, railBase + railH * 0.55],
			[half, v, railBase + railH * 0.55],
			0.1,
			PALETTE.steel,
		);
		const count = Math.ceil(length / postSpacing);
		for (let i = 0; i <= count; i++) {
			const u = -half + (i / count) * length;
			b.member([u, v, railBase], [u, v, railBase + railH], 0.12, PALETTE.steel);
		}
		if (detailed) {
			const balusters = Math.ceil(length / 1.2);
			for (let i = 0; i <= balusters; i++) {
				const u = -half + (i / balusters) * length;
				b.member(
					[u, v, railBase],
					[u, v, railBase + railH * 0.55],
					0.045,
					PALETTE.steel,
					0.045,
				);
			}
		}
	}

	return b.finish();
}

// Illustrative planting, not mapped tree locations. Share the building draw call.
function shadeTree(
	b: MeshBuilder,
	u: number,
	v: number,
	h: number,
	base = 0,
): void {
	const crown = base + h * 0.67;
	b.cylinder(u, v, base, crown, h * 0.045, h * 0.025, 5, [0.34, 0.24, 0.16], {
		capTop: false,
	});
	b.octa(u, v, crown, h * 0.39, h * 0.33, [0.16, 0.38, 0.18]);
	if (b.detailed) {
		b.octa(
			u + h * 0.15,
			v,
			crown + h * 0.06,
			h * 0.28,
			h * 0.24,
			[0.29, 0.5, 0.2],
		);
		b.octa(
			u - h * 0.13,
			v + h * 0.1,
			crown,
			h * 0.27,
			h * 0.23,
			[0.2, 0.44, 0.23],
		);
	}
}

// Phước Duyên's seven octagonal storeys, centred on the temple POI.
// The silhouette and planting are illustrative, not a surveyed site plan.
function buildThienMu(detailed: boolean): Float32Array {
	const b = new MeshBuilder(
		{ oe: 0, on: 0, ue: 1, un: 0, ve: 0, vn: 1 },
		detailed,
	);
	b.cylinder(0, 0, 0, 0.6, 6, 5.7, 8, PALETTE.stone);
	b.cylinder(0, 0, 0.6, 1, 5, 5, 8, PALETTE.stoneLight);
	for (let level = 0; level < 7; level++) {
		const z = 1 + level * 2.7;
		const r = 4 - level * 0.35;
		b.cylinder(0, 0, z, z + 2.35, r, r, 8, PALETTE.brick, { capTop: false });
		b.cylinder(
			0,
			0,
			z + 2.35,
			z + 2.7,
			r + 0.36,
			level === 6 ? 0.45 : r - 0.35,
			8,
			PALETTE.stoneLight,
			{ capBottom: true },
		);
		if (!detailed) continue;
		b.cylinder(0, 0, z + 2.15, z + 2.35, r, r + 0.36, 8, PALETTE.brickDark, {
			capTop: false,
		});
		// Alternate arched niches and small round vents on the flat faces.
		for (let face = 0; face < 8; face++) {
			const a = ((face + 0.5) * Math.PI) / 4;
			const x = Math.cos(a),
				y = Math.sin(a);
			const d = r * Math.cos(Math.PI / 8) + 0.025;
			const point = (u: number, h: number): Vec3 => [
				x * d - y * u,
				y * d + x * u,
				z + h,
			];
			const niche = face % 2 === 0;
			const radius = niche ? 0.48 : 0.2;
			const normal: Vec3 = [x, y, 0];
			if (niche)
				b.quad(
					point(-radius, 0.15),
					point(radius, 0.15),
					point(radius, 1.3),
					point(-radius, 1.3),
					PALETTE.gateDark,
					normal,
				);
			const arc = (i: number) =>
				point(
					radius * Math.cos((i * Math.PI) / 4),
					1.3 + radius * Math.sin((i * Math.PI) / 4),
				);
			for (let i = 0; i < (niche ? 4 : 8); i++)
				b.tri(point(0, 1.3), arc(i), arc(i + 1), PALETTE.gateDark, normal);
		}
	}
	b.cylinder(0, 0, 19.9, 21, 0.45, 0.06, 8, PALETTE.gold);
	for (const side of [-1, 1]) {
		shadeTree(b, side * 11, -5, 7);
		shadeTree(b, side * 10, 6, 9);
		shadeTree(b, side * 7, 11, 8);
	}
	return b.finish();
}

function buildQuocHocHue(detailed: boolean): Float32Array {
	const b = new MeshBuilder(citadelFrame(0, 0), detailed);
	const crimson: RGB = [0.64, 0.16, 0.14];
	const crimsonLight: RGB = [0.74, 0.21, 0.18];
	const tileRed: RGB = [0.58, 0.22, 0.15];
	const cream: RGB = [0.9, 0.86, 0.76];
	const windowDark: RGB = [0.14, 0.16, 0.18];

	// School plans give half-spans and the base of each storey.
	function block(
		u: number,
		v: number,
		base: number,
		hu: number,
		hv: number,
		h: number,
		color: RGB,
	) {
		b.box(u, v, base + h / 2, hu * 2, hv * 2, h, color);
	}

	// Grounded courtyard terrace (64 x 46 m).
	block(0, 0, 0, 31.5, 22.5, 0.28, PALETTE.stoneLight);
	block(0, -5, 0.28, 14, 6, 0.08, PALETTE.plaster);
	// Low crimson perimeter wall along front (gate side).
	block(-19.5, -20.5, 0.28, 10.5, 0.55, 1.9, crimson);
	block(19.5, -20.5, 0.28, 10.5, 0.55, 1.9, crimson);
	block(-19.5, -20.5, 2.18, 10.7, 0.68, 0.26, cream);
	block(19.5, -20.5, 2.18, 10.7, 0.68, 0.26, cream);

	// Iconic crimson triple-arched main gate with two-tier roof.
	block(0, -20.5, 0.28, 9.2, 1.45, 5.1, crimson);
	block(0, -20.5, 5.38, 9.55, 1.75, 0.36, cream);
	block(0, -20.5, 5.74, 6.2, 1.3, 2.55, crimsonLight);
	block(0, -20.5, 8.29, 6.5, 1.5, 0.3, cream);
	archedPortal(b, -19.05, 0, 0.28, 4.2, 2.8, 1.65, { frame: cream });
	archedPortal(b, -19.05, -6.1, 0.28, 2.4, 2.0, 1.0, { frame: cream });
	archedPortal(b, -19.05, 6.1, 0.28, 2.4, 2.0, 1.0, { frame: cream });
	curvedRoof(b, 0, -20.5, 10.8, 3.0, 5.2, 5.52, 7.1, tileRed, cream, 0.35);
	curvedRoof(b, 0, -20.5, 7.6, 2.5, 3.4, 8.42, 10.2, tileRed, cream, 0.45);
	b.octa(0, -20.5, 10.65, 0.42, 0.55, PALETTE.gold);

	// Main two-storey French-Indochinese school building (42 x 11 m).
	block(0, 7.5, 0.28, 21.0, 5.6, 0.65, PALETTE.stone);
	block(0, 7.5, 0.93, 20.6, 5.3, 4.0, crimson);
	block(0, 7.5, 4.93, 21.05, 5.7, 0.35, cream);
	block(0, 7.5, 5.28, 20.6, 5.3, 3.9, crimsonLight);
	block(0, 7.5, 9.18, 21.15, 5.8, 0.38, cream);
	curvedRoof(b, 0, 7.5, 22.8, 7.1, 13.5, 9.48, 13.3, tileRed, cream, 0.25);
	// Symmetrical side wings framing the courtyard.
	for (const side of [-1, 1] as const) {
		const wx = side * 19.5;
		block(wx, -1.0, 0.28, 4.6, 7.4, 0.55, PALETTE.stone);
		block(wx, -1.0, 0.83, 4.3, 7.1, 3.7, crimson);
		block(wx, -1.0, 4.53, 4.65, 7.45, 0.3, cream);
		block(wx, -1.0, 4.83, 4.3, 7.1, 3.4, crimsonLight);
		block(wx, -1.0, 8.23, 4.7, 7.55, 0.32, cream);
		curvedRoof(b, wx, -1.0, 5.6, 8.4, 1.8, 8.48, 11.4, tileRed, cream, 0.22);
	}

	// Courtyard flagpole.
	b.cylinder(0, -6.5, 0.28, 0.72, 0.58, 0.55, 8, PALETTE.stoneLight, {
		capTop: true,
	});
	b.cylinder(0, -6.5, 0.72, 11.8, 0.11, 0.06, 8, cream, { capTop: true });
	block(1.18, -6.5, 10.2, 1.12, 0.04, 1.5, PALETTE.red);

	// Facade bays, pilasters, arches & windows (high detail LOD adds rich rhythm).
	const bayCount = detailed ? 9 : 3;
	const baySpan = 36;
	for (let i = 0; i < bayCount; i += 1) {
		const u = -baySpan / 2 + (baySpan * i) / (bayCount - 1);
		// Ground & upper dark window recesses on front facade.
		block(u, 2.08, 1.5, 0.92, 0.16, 2.35, windowDark);
		block(u, 2.08, 5.9, 0.92, 0.16, 2.25, windowDark);
		if (detailed) {
			// Cream trim sills, colonnade pilasters, and rear facade windows.
			block(u, 1.98, 1.38, 1.1, 0.18, 0.18, cream);
			block(u, 1.98, 5.78, 1.1, 0.18, 0.18, cream);
			block(u, 1.98, 8.2, 1.1, 0.18, 0.18, cream);
			block(u + 1.95, 2.04, 0.93, 0.24, 0.28, 8.25, cream);
			block(u, 12.92, 1.6, 0.92, 0.16, 2.25, windowDark);
			block(u, 12.92, 6.0, 0.92, 0.16, 2.15, windowDark);
		}
	}

	// Courtyard shade trees (royal poinciana style).
	const treePositions: readonly (readonly [number, number])[] = detailed
		? [
				[-10.5, -10.5],
				[10.5, -10.5],
				[-10.5, -2.5],
				[10.5, -2.5],
				[-24.5, -13.5],
				[24.5, -13.5],
			]
		: [
				[-10.5, -10.5],
				[10.5, -10.5],
			];
	for (const [tx, ty] of treePositions) {
		shadeTree(b, tx, ty, 6, 0.28);
		if (detailed)
			b.octa(tx + 0.9, ty - 0.5, 5.35, 0.55, 0.45, [0.88, 0.22, 0.16]);
	}

	return b.finish();
}

/* ------------------------------------------------------------------ exports */

/**
 * Build a landmark triangle mesh relative to its sight point, or an empty
 * buffer for an unknown id. `detailed` selects the higher-detail LOD.
 */
export function landmarkMesh(id: string, detailed: boolean): Float32Array {
	switch (id) {
		case "ngo-mon":
			return buildNgoMon(detailed);
		case "ky-dai":
			return buildKyDai(detailed);
		case "truong-tien":
			return buildTruongTien(detailed);
		case "thien-mu":
			return buildThienMu(detailed);
		case "quoc-hoc-hue":
			return buildQuocHocHue(detailed);
		default:
			return new Float32Array(0);
	}
}
