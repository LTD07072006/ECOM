/**
 * Mặt bằng — những con số dân cư và hình học mà bản in được phép nêu.
 *
 * Pure module: no React, no file read. It sums the published ward attributes
 * and measures the published boundary rings, so the report can state a profile
 * total and a geometry total apart from the yearbook's city figure. It never
 * converts one into the other: the two sources count different things.
 */

import { populationProvenance } from "./legal-subset";
import type { Data } from "./model";
import { wardRecords } from "./wards";

/** City portal figures for the 2025 yearbook, quoted as published. */
export const yearbookFigures = {
	population: populationProvenance.yearbook.people,
	areaKm2: 4_947.11,
	density: 240.6,
} as const;

export type ProfileTotals = {
	/** Wards carrying both a profile population and a profile area. */
	wards: number;
	population: number;
	areaKm2: number;
};

/** Sum of the 2025 reorganisation profile attributes; null without wards. */
export function profileTotals(data: Data): ProfileTotals | null {
	let wards = 0;
	let population = 0;
	let areaKm2 = 0;
	for (const record of wardRecords(data)) {
		if (record.population === null || record.areaKm2 === null) continue;
		if (!Number.isFinite(record.population) || !Number.isFinite(record.areaKm2))
			continue;
		if (record.areaKm2 <= 0) continue;
		wards += 1;
		population += record.population;
		areaKm2 += record.areaKm2;
	}
	return wards ? { wards, population, areaKm2 } : null;
}

/** Same sphere the research note measured with. */
const earthRadiusKm = 6371.0088;

function ringKm2(ring: number[][]): number {
	let sum = 0;
	for (let index = 0; index + 1 < ring.length; index += 1) {
		const [lon1, lat1] = ring[index];
		const [lon2, lat2] = ring[index + 1];
		sum +=
			(Math.PI / 180) *
			(lon2 - lon1) *
			((Math.sin((Math.PI / 180) * lat1) + Math.sin((Math.PI / 180) * lat2)) /
				2);
	}
	return Math.abs(sum) * earthRadiusKm * earthRadiusKm;
}

/**
 * Area of the published boundary rings, measured on the drawn geometry. It is
 * an indicator of the boundary set, not a cadastral measurement; null when the
 * two boundary layers are absent.
 */
export function publishedGeometryKm2(data: Data): number | null {
	const features = data.wards?.features.length
		? data.wards.features
		: (data.city?.features ?? []);
	let total = 0;
	let measured = false;
	for (const feature of features) {
		const geometry = feature.geometry;
		if (!geometry) continue;
		if (geometry.type === "Polygon") {
			total += ringKm2(geometry.coordinates[0]);
			measured = true;
		} else if (geometry.type === "MultiPolygon") {
			for (const polygon of geometry.coordinates) {
				total += ringKm2(polygon[0]);
				measured = true;
			}
		}
	}
	return measured ? total : null;
}

/** The yearbook area minus the drawn geometry, in km² and percent. */
export function geometryDeficit(geometryKm2: number): {
	km2: number;
	percent: number;
} {
	const km2 = yearbookFigures.areaKm2 - geometryKm2;
	return { km2, percent: (km2 / yearbookFigures.areaKm2) * 100 };
}
