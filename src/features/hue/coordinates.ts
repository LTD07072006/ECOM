/**
 * Coordinates as text (HUE §4.1/§4.2) — the one place a pasted pair is read and
 * a stored pair is printed. No network, no map instance and no city bounds: a
 * pair is either a place on Earth or nothing. Whether it falls inside Huế is the
 * jump form's question, not this module's.
 *
 * Two reader-facing rules:
 * - the printed decimal pair keeps the digits the data file published, so a
 *   seven-decimal POI is never rounded to five on its own card;
 * - every output here is plain ASCII digits and a dot, because the text is
 *   pasted into another map.
 */
export type CoordinateAxis = "lat" | "lon";
/** One component of a typed pair, before the two are put in their places. */
type Component = { value: number; axis?: CoordinateAxis };

/** Anything too long to be a coordinate pair is rejected before any parsing. */
const maxLength = 96;

/** `16.46419`, `-90`, `.5` — no exponent, no thousands separator. */
const decimal = String.raw`\d+(?:\.\d+)?`;

const ddToken = new RegExp(
	String.raw`^([+-]?${decimal})\s*°?\s*([NSEWnsew])?$`,
);

/** One DMS component: degrees, then optional minutes and seconds, then the pole. */
const dmsComponent = new RegExp(
	String.raw`(${decimal})\s*°\s*(?:(${decimal})\s*'\s*)?(?:(${decimal})\s*"\s*)?([NSEWnsew])`,
	"g",
);

/** The decimal places a value already carries, capped so float noise stays out. */
function decimalPlaces(value: number): number {
	const text = String(Math.abs(value));
	const dot = text.indexOf(".");
	return dot < 0 ? 0 : Math.min(text.length - dot - 1, 12);
}

/** The value exactly as the source stated it; `—` when it is not a number. */
function printDecimal(value: number, minimum: number): string {
	if (!Number.isFinite(value)) return "—";
	return value.toFixed(Math.max(minimum, decimalPlaces(value)));
}

function validLatitude(value: number): boolean {
	return Number.isFinite(value) && value >= -90 && value <= 90;
}

function validLongitude(value: number): boolean {
	return Number.isFinite(value) && value >= -180 && value <= 180;
}

/**
 * The angle in decimal degrees. A hemisphere letter carries the sign, so `16°S`
 * and `-16°` name the same parallel. Minutes and seconds past sixty are not an
 * angle at all, so they make the component unusable.
 */
function degrees(
	degreesText: string,
	minutesText: string | undefined,
	secondsText: string | undefined,
	pole: string,
): Component | null {
	const minutes = minutesText === undefined ? 0 : Number(minutesText);
	const seconds = secondsText === undefined ? 0 : Number(secondsText);
	if (!(minutes < 60) || !(seconds < 60)) return null;
	const poleUpper = pole.toUpperCase();
	const sign = poleUpper === "S" || poleUpper === "W" ? -1 : 1;
	const value = Number(degreesText) + minutes / 60 + seconds / 3600;
	const axis = poleUpper === "N" || poleUpper === "S" ? "lat" : "lon";
	return { value: sign * Math.abs(value), axis };
}

/** A typed pair put in its places: longitude first, as GeoJSON keeps it. */
function pair(a: Component, b: Component): [number, number] | null {
	// Latitude first is what a reader types. A pair that leads with a longitude
	// (GeoJSON order) or with a value past 90° is the same place, not an error.
	const swap =
		a.axis === "lon" ||
		(a.axis === undefined && Math.abs(a.value) > 90 && Math.abs(b.value) <= 90);
	const lat = swap ? b : a;
	const lon = swap ? a : b;
	if (lat.axis === "lon" || lon.axis === "lat") return null;
	if (!validLatitude(lat.value) || !validLongitude(lon.value)) return null;
	return [lon.value, lat.value];
}

function readDdToken(text: string): Component | null {
	const match = ddToken.exec(text);
	if (!match) return null;
	const value = Number(match[1]);
	if (!Number.isFinite(value)) return null;
	const pole = match[2];
	if (!pole) return { value };
	const poleUpper = pole.toUpperCase();
	const sign = poleUpper === "S" || poleUpper === "W" ? -1 : 1;
	return {
		value: sign * Math.abs(value),
		axis: poleUpper === "N" || poleUpper === "S" ? "lat" : "lon",
	};
}

function readDms(text: string): [number, number] | null {
	const found: Component[] = [];
	let broken = false;
	const rest = text.replace(dmsComponent, (_match, deg, min, sec, pole) => {
		const component = degrees(deg, min, sec, pole);
		if (component) found.push(component);
		else broken = true;
		return "";
	});
	if (broken || found.length !== 2) return null;
	// One pair and nothing else: a name left in the field is not a coordinate.
	if (!/^[\s,;/·]*$/.test(rest)) return null;
	return pair(found[0], found[1]);
}

function readDd(text: string): [number, number] | null {
	const tokens = text.split(/[,;]|\s+/).filter((token) => token !== "");
	if (tokens.length !== 2) return null;
	const first = readDdToken(tokens[0]);
	const second = readDdToken(tokens[1]);
	if (!first || !second) return null;
	return pair(first, second);
}

/**
 * Reads one pasted pair and returns it in GeoJSON order, `[lng, lat]`, or null.
 * Accepts decimal degrees (`16.46419, 107.57525`) and degrees–minutes–seconds
 * (`16°27'51.1"N 107°34'30.9"E`) anywhere on Earth, with either prime style.
 */
export function parseCoordinates(text: string): [number, number] | null {
	const clean = text
		.normalize("NFKC")
		.replace(/[′’]/g, "'")
		.replace(/[″”]/g, '"')
		// NFKC splits the double prime into two single ones before the line above.
		.replace(/''/g, '"')
		.trim();
	if (!clean || clean.length > maxLength) return null;
	return readDms(clean) ?? readDd(clean);
}

/** `16.46419, 107.57525`: latitude first, keeping the source precision. */
export function formatLatLng(lon: number, lat: number, minimum = 0): string {
	return `${printDecimal(lat, minimum)}, ${printDecimal(lon, minimum)}`;
}

/** `[107.57525, 16.46419]`: GeoJSON order, longitude first. */
export function formatGeoJson(lon: number, lat: number, minimum = 0): string {
	return `[${printDecimal(lon, minimum)}, ${printDecimal(lat, minimum)}]`;
}

/**
 * One value at the source's own precision, padded to `minimum` places: a
 * seven-digit published pair stays seven digits in a link or a study readout.
 */
export function formatDecimal(value: number, minimum = 0): string {
	return printDecimal(value, minimum);
}

/** `16.4715175,107.6012051`: latitude first, no space, for a URL parameter. */
export function formatCoordinatePair(
	lon: number,
	lat: number,
	minimum = 0,
): string {
	return `${printDecimal(lat, minimum)},${printDecimal(lon, minimum)}`;
}

/**
 * One angle as DMS, seconds to a tenth. The carry is real: a latitude a hair
 * under a whole degree prints `17°00'00.0"N`, never `16°60'00.0"N`.
 */
function dmsComponentText(value: number, axis: CoordinateAxis): string {
	if (!Number.isFinite(value)) return "—";
	const pole = axis === "lat" ? (value < 0 ? "S" : "N") : value < 0 ? "W" : "E";
	const abs = Math.abs(value);
	let wholeDegrees = Math.floor(abs);
	let minutes = Math.floor((abs - wholeDegrees) * 60);
	let seconds = Number((((abs - wholeDegrees) * 60 - minutes) * 60).toFixed(1));
	if (seconds >= 60) {
		seconds = 0;
		minutes += 1;
	}
	if (minutes >= 60) {
		minutes = 0;
		wholeDegrees += 1;
	}
	const secondText = seconds.toFixed(1).padStart(4, "0");
	return `${wholeDegrees}°${String(minutes).padStart(2, "0")}'${secondText}"${pole}`;
}

/** `16°27'51.1"N, 107°34'30.9"E`: the form other tools paste back in. */
export function formatDms(lon: number, lat: number): string {
	return `${dmsComponentText(lat, "lat")}, ${dmsComponentText(lon, "lon")}`;
}
