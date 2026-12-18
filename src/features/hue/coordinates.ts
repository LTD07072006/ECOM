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
import proj4 from "proj4";

export type CoordinateAxis = "lat" | "lon";

export type UtmCoordinate = {
	zone: 48;
	hemisphere: "N";
	easting: number;
	northing: number;
	epsg: "EPSG:32648";
};

/** One component of a typed pair, before the two are put in their places. */
type Component = { value: number; axis?: CoordinateAxis };

const UTM_48N_EPSG = "EPSG:32648" as const;
const UTM_48N_DEF = "+proj=utm +zone=48 +datum=WGS84 +units=m +no_defs";
const WGS84_EPSG = "EPSG:4326" as const;

proj4.defs(UTM_48N_EPSG, UTM_48N_DEF);
const wgs84ToUtm48N = proj4(WGS84_EPSG, UTM_48N_EPSG);

/** Reasonable UTM Zone 48N meter bounds covering Central Vietnam and adjacent longitudes. */
const utmMinEasting = 100_000;
const utmMaxEasting = 900_000;
const utmMinNorthing = 0;
const utmMaxNorthing = 10_000_000;

/** WGS84 ellipsoid parameters for accurate geodesic meter offsets. */
const wgs84SemiMajorM = 6_378_137.0;
const wgs84Flattening = 1 / 298.257223563;
const wgs84EccentricitySq = 2 * wgs84Flattening - wgs84Flattening ** 2;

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

/** Optional datum prefix before a WGS84 decimal or DMS pair. */
const wgs84Prefix = /^(?:WGS\s*-?\s*84|EPSG\s*:\s*4326)\s*(?:[:;,]\s*|\s+)/i;

/**
 * UTM Zone 48N / 48P / 48Q (EPSG:32648) meter pairs, e.g.:
 * - `48N 775000 1822000`
 * - `48P 775000 1822000`
 * - `48N 775000 E, 1822000 N`
 * - `UTM 48N 775000, 1822000`
 * - `EPSG:32648 775000, 1822000`
 */
const utmZone48Pattern = new RegExp(
	String.raw`^(?:(?:UTM\s+)?48\s*[NPQ]|EPSG\s*:\s*32648)\s*[:;,]?\s*(?:([EN])\s*)?(${decimal})\s*(?:m\s*)?([EN])?\s*(?:[,;/·]\s*|\s+)(?:([EN])\s*)?(${decimal})\s*(?:m\s*)?([EN])?$`,
	"i",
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

/** Strict GeoJSON `[lon, lat]` array pair, keeping longitude-first axis order. */
const geoJsonPairPattern = new RegExp(
	String.raw`^\[\s*([+-]?${decimal})\s*,\s*([+-]?${decimal})\s*\]$`,
);

function readGeoJsonPair(text: string): [number, number] | null {
	const match = geoJsonPairPattern.exec(text);
	if (!match) return null;
	const lon = Number(match[1]);
	const lat = Number(match[2]);
	if (!validLongitude(lon) || !validLatitude(lat)) return null;
	return [lon, lat];
}

function readDd(text: string): [number, number] | null {
	const rawTokens = text.split(/[,;/·]|\s+/).filter((token) => token !== "");
	const tokens: string[] = [];
	for (const token of rawTokens) {
		if (/^[NSEWnsew]$/.test(token) && tokens.length > 0) {
			tokens[tokens.length - 1] = `${tokens[tokens.length - 1]}${token}`;
		} else {
			tokens.push(token);
		}
	}
	if (tokens.length !== 2) return null;
	const first = readDdToken(tokens[0]);
	const second = readDdToken(tokens[1]);
	if (!first || !second) return null;
	return pair(first, second);
}

/**
 * Projects a WGS84 longitude/latitude pair into UTM Zone 48N (EPSG:32648)
 * metres. Returns null when the input is non-finite, outside WGS84 Northern
 * Hemisphere UTM bounds, or far outside Zone 48N (102°E–108°E with ±6° edge margin).
 */
export function toUtm48N(lon: number, lat: number): UtmCoordinate | null {
	if (!validLongitude(lon) || !validLatitude(lat)) return null;
	if (lat < 0 || lat > 84 || lon < 96 || lon > 114) return null;
	try {
		const [easting, northing] = wgs84ToUtm48N.forward([lon, lat]);
		if (
			!Number.isFinite(easting) ||
			!Number.isFinite(northing) ||
			easting < utmMinEasting ||
			easting > utmMaxEasting ||
			northing < utmMinNorthing ||
			northing > utmMaxNorthing
		)
			return null;
		return {
			zone: 48,
			hemisphere: "N",
			easting,
			northing,
			epsg: UTM_48N_EPSG,
		};
	} catch {
		return null;
	}
}

/**
 * Inverse-projects UTM Zone 48N (EPSG:32648) metres back to WGS84 `[lon, lat]`.
 * Validates easting in `100000..900000` and northing in `0..10000000`.
 */
export function fromUtm48N(
	easting: number,
	northing: number,
): [number, number] | null {
	if (
		!Number.isFinite(easting) ||
		!Number.isFinite(northing) ||
		easting < utmMinEasting ||
		easting > utmMaxEasting ||
		northing < utmMinNorthing ||
		northing > utmMaxNorthing
	)
		return null;
	try {
		const [lon, lat] = wgs84ToUtm48N.inverse([easting, northing]);
		if (!validLongitude(lon) || !validLatitude(lat)) return null;
		return [lon, lat];
	} catch {
		return null;
	}
}

function readUtm(text: string): [number, number] | null {
	const match = utmZone48Pattern.exec(text);
	if (!match) return null;
	const [, leadA, rawA, trailA, leadB, rawB, trailB] = match;
	if ((leadA && trailA) || (leadB && trailB)) return null;
	const tagA = (leadA ?? trailA)?.toUpperCase();
	const tagB = (leadB ?? trailB)?.toUpperCase();
	const a = Number(rawA);
	const b = Number(rawB);
	if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
	let easting: number;
	let northing: number;
	if (!tagA && !tagB) {
		easting = a;
		northing = b;
	} else if (tagA === "E" && tagB === "N") {
		easting = a;
		northing = b;
	} else if (tagA === "N" && tagB === "E") {
		easting = b;
		northing = a;
	} else {
		return null;
	}
	return fromUtm48N(easting, northing);
}

/**
 * Reads one pasted pair and returns it in GeoJSON order, `[lng, lat]`, or null.
 * Accepts decimal degrees (`16.46419, 107.57525`), degrees–minutes–seconds
 * (`16°27'51.1"N 107°34'30.9"E`), WGS84-prefixed pairs
 * (`WGS84 16.4637°N, 107.5909°E`), and UTM Zone 48N/48P pairs
 * (`48N 775000 E, 1822000 N`) with either prime style.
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
	const geoJson = readGeoJsonPair(clean);
	if (geoJson) return geoJson;
	const utm = readUtm(clean);
	if (utm) return utm;
	const stripped = clean.replace(wgs84Prefix, "").trim();
	if (!stripped) return null;
	return readDms(stripped) ?? readDd(stripped);
}

/** `16.46419, 107.57525`: latitude first, keeping the source precision. */
export function formatLatLng(lon: number, lat: number, minimum = 0): string {
	return `${printDecimal(lat, minimum)}, ${printDecimal(lon, minimum)}`;
}

/**
 * `16.4539007, 107.5616013`: dot-decimal `lat, lon` keeping source precision,
 * validated for WGS84 bounds so invalid inputs print `—` instead of broken text.
 */
export function formatLatLngDot(lon: number, lat: number, minimum = 0): string {
	if (!validLongitude(lon) || !validLatitude(lat)) return "—";
	return `${printDecimal(lat, minimum)}, ${printDecimal(lon, minimum)}`;
}

/**
 * `16.45390° N · 107.56160° E`: clean decimal degrees with hemisphere letters
 * and a middle-dot separator (never using a comma as both decimal and pair separator).
 * For display only — callers must keep raw WGS84 numbers untouched.
 */
export function formatDdHemisphere(
	lon: number,
	lat: number,
	decimals = 5,
): string {
	if (!validLongitude(lon) || !validLatitude(lat)) return "—";
	const places = Math.max(0, Math.min(8, Math.floor(decimals)));
	const latPole = lat < 0 ? "S" : "N";
	const lonPole = lon < 0 ? "W" : "E";
	return `${Math.abs(lat).toFixed(places)}° ${latPole} · ${Math.abs(lon).toFixed(places)}° ${lonPole}`;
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

/**
 * `48N 776636 E, 1822002 N`: UTM Zone 48N (EPSG:32648) in plain ASCII digits,
 * rounded to nearest metre by default (or `decimals` decimal places), clear and
 * copyable back into `parseCoordinates`.
 */
export function formatUtm(lon: number, lat: number, decimals = 0): string {
	const utm = toUtm48N(lon, lat);
	if (!utm) return "—";
	const places = Math.max(0, Math.min(3, Math.floor(decimals)));
	const easting =
		places === 0
			? String(Math.round(utm.easting))
			: utm.easting.toFixed(places);
	const northing =
		places === 0
			? String(Math.round(utm.northing))
			: utm.northing.toFixed(places);
	return `${utm.zone}${utm.hemisphere} ${easting} E, ${northing} N`;
}

/**
 * `UTM 48N 776636 E, 1822002 N`: UTM Zone 48N (WGS84 / EPSG:32648) with
 * explicit zone label, directly round-trippable through `parseCoordinates`.
 */
export function formatUtm48N(lon: number, lat: number, decimals = 0): string {
	const formatted = formatUtm(lon, lat, decimals);
	return formatted === "—" ? "—" : `UTM ${formatted}`;
}

/**
 * `WGS84 16.463700°N, 107.590900°E`: explicit WGS84 datum label with plain
 * ASCII digits, keeping the source's full published precision.
 */
export function formatWgs84(lon: number, lat: number, minimum = 6): string {
	if (!validLongitude(lon) || !validLatitude(lat)) return "—";
	const latPole = lat < 0 ? "S" : "N";
	const lonPole = lon < 0 ? "W" : "E";
	return `WGS84 ${printDecimal(Math.abs(lat), minimum)}°${latPole}, ${printDecimal(Math.abs(lon), minimum)}°${lonPole}`;
}

/**
 * Offsets a WGS84 coordinate by `northMeters` and `eastMeters` along the WGS84
 * ellipsoid (using meridional and prime-vertical radii of curvature), returning
 * `[newLon, newLat]` rounded cleanly to 7 decimal places.
 */
export function nudgeCoordinates(
	lon: number,
	lat: number,
	northMeters: number,
	eastMeters: number,
): [number, number] {
	if (
		!validLongitude(lon) ||
		!validLatitude(lat) ||
		!Number.isFinite(northMeters) ||
		!Number.isFinite(eastMeters)
	)
		return [lon, lat];
	const latRad = (lat * Math.PI) / 180;
	const sinLat = Math.sin(latRad);
	const cosLat = Math.cos(latRad);
	const denom = 1 - wgs84EccentricitySq * sinLat * sinLat;
	const meridionalRadius =
		(wgs84SemiMajorM * (1 - wgs84EccentricitySq)) / (denom * Math.sqrt(denom));
	const primeVerticalRadius = wgs84SemiMajorM / Math.sqrt(denom);
	const deltaLat = (northMeters / meridionalRadius) * (180 / Math.PI);
	const deltaLon =
		Math.abs(cosLat) > 1e-12
			? (eastMeters / (primeVerticalRadius * cosLat)) * (180 / Math.PI)
			: 0;
	const nextLat = Math.max(-90, Math.min(90, lat + deltaLat));
	const rawLon = lon + deltaLon;
	const nextLon =
		rawLon > 180 ? rawLon - 360 : rawLon < -180 ? rawLon + 360 : rawLon;
	return [Number(nextLon.toFixed(7)) || 0, Number(nextLat.toFixed(7)) || 0];
}
