import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { geometryContains } from "../src/features/hue/competition";
import { type Coordinates, distanceKm } from "../src/features/hue/points";

const directory = new URL("../public/hue/", import.meta.url);
const text = (value: unknown) =>
	typeof value === "string" ? value.trim() : "";
const fold = (name: string) =>
	name
		.toLowerCase()
		.normalize("NFD")
		.replace(/\p{M}/gu, "")
		.replaceAll("đ", "d")
		.replace(/[^\p{L}\p{N}]+/gu, " ")
		.trim();
function category(value: string) {
	const kind = fold(value).replaceAll(" ", "_");
	return ["coffee_shop", "coffee", "ca_phe"].includes(kind) ? "cafe" : kind;
}

export function parsePermission([flag, origin, credit, ...files]: string[]) {
	const provenance = text(origin),
		attribution = text(credit);
	if (flag !== "--authorized" || !provenance || !attribution || !files.length)
		throw new Error(
			'Required: --authorized "provenance" "attribution" FILE...',
		);
	return { authorized: true, provenance, attribution, files };
}

export function decodeTile(path: string, bytes: Uint8Array) {
	const match = path
		.replaceAll("\\", "/")
		.match(/(?:^|\/)14\/(\d+)\/(\d+)\.(?:mvt|pbf)(?:\.gz)?$/i);
	if (!match || Number(match[1]) >= 16384 || Number(match[2]) >= 16384)
		throw new Error("Expected XYZ 14/x/y.pbf or .mvt");
	const raw = bytes[0] === 31 && bytes[1] === 139 ? gunzipSync(bytes) : bytes;
	const layer = new VectorTile(new PbfReader(raw)).layers.poi;
	if (!layer) return [];
	return Array.from({ length: layer.length }, (_, i) =>
		layer.feature(i).toGeoJSON(Number(match[1]), Number(match[2]), 14),
	);
}

function collection(path: string): GeoJSON.FeatureCollection {
	const data = JSON.parse(readFileSync(path, "utf8"));
	if (data?.type !== "FeatureCollection" || !Array.isArray(data.features))
		throw new Error("Expected GeoJSON FeatureCollection");
	return data;
}
function shipped(file: string): GeoJSON.FeatureCollection {
	return JSON.parse(readFileSync(new URL(file, directory), "utf8"));
}

export function importPois(
	rows: unknown[],
	rights: { authorized: boolean; provenance: string; attribution: string },
) {
	if (
		rights.authorized !== true ||
		!text(rights.provenance) ||
		!text(rights.attribution)
	)
		throw new Error("Missing permission or source details");
	const wards = shipped("wards.geojson").features;
	const seen = new Map<string, Coordinates[]>();
	function duplicate(key: string, point: Coordinates) {
		const locations = seen.get(key) ?? [];
		if (locations.some((other) => distanceKm(other, point) <= 0.025))
			return true;
		locations.push(point);
		seen.set(key, locations);
		return false;
	}
	for (const { properties: p, geometry: g } of shipped("pois.geojson")
		.features) {
		if (!p?.name || g.type !== "Point") continue;
		const [lon, lat] = g.coordinates;
		const key = `${category(p.kind)}:${fold(p.name)}`;
		const locations = seen.get(key) ?? [];
		locations.push({ lon, lat });
		seen.set(key, locations);
	}
	const features = [];
	for (const row of rows) {
		const f = row as GeoJSON.Feature | undefined;
		if (f?.type !== "Feature" || f.geometry?.type !== "Point") continue;
		const coords = f.geometry.coordinates;
		if (
			!Array.isArray(coords) ||
			coords.length !== 2 ||
			!coords.every(Number.isFinite)
		)
			continue;
		const [lon, lat] = coords;
		const p = f.properties;
		const name = text(p?.name) || text(p?.["name:vi"]);
		const kind = category(text(p?.kind) || text(p?.subclass) || text(p?.class));
		if (!fold(name) || !kind || Math.abs(lon) > 180 || Math.abs(lat) > 90)
			continue;
		const point = { lon, lat };
		const ward = wards.find((w) => geometryContains(w.geometry, point))
			?.properties?.code;
		const key = `${kind}:${fold(name)}`;
		if (!ward || duplicate(key, point)) continue;
		const id = `wemap/${createHash("sha256")
			.update(JSON.stringify([key, lon, lat]))
			.digest("hex")
			.slice(0, 24)}`;
		const sourceId = f.id ?? p?.id;
		features.push({
			type: "Feature",
			geometry: { type: "Point", coordinates: [lon, lat] },
			properties: {
				id,
				name,
				kind,
				ward,
				address: text(p?.address) || null,
				openingHours: text(p?.openingHours) || null,
				representative: false,
				establishment: false,
				verification: "unverified",
				source: "WeMap",
				sourceIds: [
					typeof sourceId === "number" || text(sourceId)
						? `wemap/${sourceId}`
						: id,
				],
				provenance: rights.provenance,
				attribution: rights.attribution,
			},
		});
	}
	return { type: "FeatureCollection", features };
}

if (import.meta.main) {
	const rights = parsePermission(process.argv.slice(2));
	const rows = rights.files.flatMap((path) =>
		/\.geojson$/i.test(path)
			? collection(path).features
			: decodeTile(path, readFileSync(path)),
	);
	const output = importPois(rows, rights);
	if (!output.features.length)
		throw new Error("No new valid POIs; nothing written");
	writeFileSync(
		new URL("pois-wemap.geojson", directory),
		`${JSON.stringify(output)}\n`,
		{ flag: "wx" },
	);
	console.log(
		`Wrote ${output.features.length} of ${rows.length} candidates to public/hue/pois-wemap.geojson`,
	);
}
