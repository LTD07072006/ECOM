import { expect, test } from "bun:test";
import { decisionIndicatorCodes } from "../../../src/features/decision/model";
import {
	loadLegalChecklistBySector,
	seedDefaultLegalReadiness,
} from "../../../src/features/decision/legal-readiness-repository";
import {
	buildProvinceMapEtag,
	loadComparableDatabaseCatalog,
	loadDatabaseCatalog,
	loadProvinceMap,
	loadProvinceMapSnapshot,
	PROVINCE_MAP_DISPLAY_DECIMALS,
	PROVINCE_MAP_FULL_DECIMALS,
	searchDatabaseGeographies,
} from "../../../src/features/geography/database-repository";
import { loadPublishedSurveyStudies } from "../../../src/features/decision/survey-evidence-repository";
import { loadMapLayers } from "../../../src/features/map/layer-repository";
import { sourcesAreComparable } from "../../../src/features/map/layers";

const databaseTest = process.env.RUN_DB_TESTS === "1" ? test : test.skip;

databaseTest("loads the public geography catalog from PostgreSQL", async () => {
	const catalog = await loadDatabaseCatalog();

	expect(catalog.mode).toBe("database");
	expect(catalog.geographies).toHaveLength(3356);
	const hanoi = catalog.geographies.find((geo) => geo.code === "01");
	expect(hanoi?.displayName).toBe("Hà Nội");
	expect(
		catalog.geographies.find((geo) => geo.code === "00004")?.parentId,
	).toBe(hanoi?.id);
	expect(
		catalog.observations.filter((row) => row.indicator === "POP_AVG"),
	).toHaveLength(35);
	expect(
		catalog.observations.find(
			(row) => row.geoId === hanoi?.id && row.indicator === "POP_AVG",
		),
	).toMatchObject({
		indicator: "POP_AVG",
		value: 8857526,
		period: "2025",
		quality: "supported",
		dataset: {
			publicationStatus: "published",
			owner: "Market Intelligence Data Steward",
		},
	});
	expect(catalog.geographies.some((geo) => geo.code.startsWith("DEMO-"))).toBe(
		false,
	);
});

databaseTest(
	"Wave 2 exposes published provincial series, comparable GRDP sources, airports and ports",
	async () => {
		const layers = await loadMapLayers();
		const growth = layers.indicators.filter(
			(layer) => layer.indicator === "GRDP_GROWTH",
		);
		expect(growth.map((layer) => Object.keys(layer.values).length)).toEqual([
			34, 4,
		]);
		expect(sourcesAreComparable(growth[0], growth[1])).toBe(true);

		const fdi = layers.indicators.find(
			(layer) => layer.indicator === "FDI_LICENSED",
		);
		if (!fdi) throw new Error("Expected FDI_LICENSED layer");
		expect(
			Object.values(fdi.values).filter((value) => value === null),
		).toHaveLength(3);
		expect(Object.values(fdi.values)).toContain(-15.69689842);
		expect(sourcesAreComparable(growth[0], fdi)).toBe(false);
		expect(
			sourcesAreComparable(growth[0], {
				...growth[1],
				periodStart: "2024-01-01",
			}),
		).toBe(false);
		expect(layers.infrastructure?.kinds).toMatchObject({
			airport: 23,
			seaport: 8,
		});
		const points = layers.infrastructure?.points.features ?? [];
		expect(points.find((feature) => feature.id === "VVLT")).toMatchObject({
			properties: { province: "Đồng Nai", airportOperationalStatus: "planned" },
		});
		expect(points.find((feature) => feature.id === "VNQNG-DQ")).toMatchObject({
			properties: { province: "Quảng Ngãi", kind: "seaport" },
			geometry: { coordinates: [108.7864, 15.4086] },
		});
		expect(
			layers.infrastructure?.points.features.find(
				(feature) => feature.properties.code === "HAN",
			)?.properties.province,
		).toBe("Hà Nội");
		expect(layers.infrastructure?.dataset.source.license).toBe("Public Domain");
	},
);

databaseTest(
	"targeted profiles and map use the same selected provincial cohort",
	async () => {
		const layers = await loadMapLayers();
		const complete = await loadDatabaseCatalog();
		const hanoi = complete.geographies.find((geo) => geo.code === "01");
		if (!hanoi) throw new Error("Expected Hanoi geography");
		const targeted = await loadDatabaseCatalog([hanoi.id]);
		expect(targeted.geographies.map((geo) => geo.id)).toEqual([hanoi.id]);
		for (const layer of layers.indicators.filter(
			(item, index, all) =>
				all.findIndex((other) => other.indicator === item.indicator) === index,
		)) {
			const observation = targeted.observations.find(
				(row) => row.indicator === layer.indicator,
			);
			expect(observation?.dataset?.id).toBe(layer.dataset.id);
			expect(observation?.value).toBe(layer.values[hanoi.id] ?? null);
			expect(layer.valueDetails?.[hanoi.id]?.quality).toBe(
				observation?.quality,
			);
		}
		expect(
			(await loadDatabaseCatalog(undefined, false)).observations,
		).toHaveLength(0);
	},
);

databaseTest(
	"serves only the published province boundary snapshot with its attribution",
	async () => {
		const map = await loadProvinceMap();
		expect(map.features).toHaveLength(34);
		expect(
			map.features.every((feature) =>
				["Polygon", "MultiPolygon"].includes(feature.geometry.type),
			),
		).toBe(true);
		expect(map.dataset).toMatchObject({
			version: "COD-AB v02",
			source: { license: "CC BY 3.0 IGO" },
		});
	},
);

test("province map ETag covers the served geometry precision", () => {
	const tag = { geographyVersionId: "gov-v1", datasetId: "ds-v1" };
	expect(PROVINCE_MAP_DISPLAY_DECIMALS).toBeLessThan(
		PROVINCE_MAP_FULL_DECIMALS,
	);
	expect(buildProvinceMapEtag(tag)).toBe('W/"provinces-g5-gov-v1-ds-v1"');
	expect(buildProvinceMapEtag(tag, PROVINCE_MAP_FULL_DECIMALS)).toBe(
		'W/"provinces-g6-gov-v1-ds-v1"',
	);
	expect(buildProvinceMapEtag(null)).toBeNull();
});

function boundaryRings(geometry: {
	type: string;
	coordinates: number[][][] | number[][][][];
}): number[][][] {
	return geometry.type === "MultiPolygon"
		? (geometry.coordinates as number[][][][]).flat()
		: (geometry.coordinates as number[][][]);
}

databaseTest(
	"province map display payload keeps every ring and vertex sub-meter accurate",
	async () => {
		const full = await loadProvinceMap();
		let consulted = 0;
		const snapshot = await loadProvinceMapSnapshot(() => {
			consulted += 1;
			return false;
		});
		expect(consulted).toBe(1);
		expect(snapshot?.dataset?.id).toBe(full.dataset?.id);
		const display = snapshot?.data;
		if (!display) throw new Error("Expected a display snapshot");
		expect(display.features).toHaveLength(34);
		expect(display.features).toHaveLength(full.features.length);

		const referenceById = new Map(full.features.map((item) => [item.id, item]));
		let maxLongitudeShift = 0;
		let maxLatitudeShift = 0;
		for (const feature of display.features) {
			const reference = referenceById.get(feature.id);
			if (!reference) throw new Error(`Unknown feature ${feature.id}`);
			expect(feature.properties).toEqual(reference.properties);
			expect(feature.geometry.type).toBe(reference.geometry.type);
			const displayRings = boundaryRings(feature.geometry);
			const fullRings = boundaryRings(reference.geometry);
			expect(displayRings.length).toBe(fullRings.length);
			for (const [ringIndex, ring] of displayRings.entries()) {
				const referenceRing = fullRings[ringIndex];
				expect(ring.length).toBe(referenceRing.length);
				for (const [pointIndex, point] of ring.entries()) {
					maxLongitudeShift = Math.max(
						maxLongitudeShift,
						Math.abs(point[0] - referenceRing[pointIndex][0]),
					);
					maxLatitudeShift = Math.max(
						maxLatitudeShift,
						Math.abs(point[1] - referenceRing[pointIndex][1]),
					);
				}
			}
		}
		// 1e-5° rounding shifts coordinates by at most half a grid step (~0.55 m);
		// the slack only absorbs float subtraction noise.
		expect(maxLongitudeShift).toBeLessThanOrEqual(5.1e-6);
		expect(maxLatitudeShift).toBeLessThanOrEqual(5.1e-6);
		// Every province stays selectable and shareable: ids match the catalog.
		const catalogIds = new Set(
			(await loadDatabaseCatalog(undefined, false, "province")).geographies.map(
				(geo) => geo.id,
			),
		);
		const featureIds = display.features.flatMap((feature) =>
			typeof feature.id === "string" ? [feature.id] : [],
		);
		expect(new Set(featureIds).size).toBe(34);
		expect(featureIds.every((id) => catalogIds.has(id))).toBe(true);
		// The seam only pays off if the served bytes shrink.
		const displayBytes = JSON.stringify(display).length;
		const fullBytes = JSON.stringify(full.features).length;
		expect(displayBytes).toBeLessThan(fullBytes * 0.95);
	},
);

databaseTest(
	"a current province map tag skips the geometry and attribution reads",
	async () => {
		const snapshot = await loadProvinceMapSnapshot(() => true);
		expect(snapshot?.tag.geographyVersionId).toBeTruthy();
		expect(snapshot?.tag.datasetId).toBeTruthy();
		expect(snapshot?.data).toBeNull();
		expect(snapshot?.dataset).toBeNull();
	},
);

databaseTest(
	"catalog reuses one dataset metadata object per published dataset",
	async () => {
		const catalog = await loadDatabaseCatalog(undefined, true, "province");
		const byDataset = new Map<
			string,
			NonNullable<(typeof catalog.observations)[number]["dataset"]>
		>();
		for (const observation of catalog.observations) {
			const dataset = observation.dataset;
			if (!dataset) throw new Error("Expected dataset metadata");
			expect(observation.source?.id).toBe(dataset.source?.id ?? "");
			const key = dataset.id ?? dataset.code;
			const seen = byDataset.get(key);
			if (seen === undefined) byDataset.set(key, dataset);
			else expect(dataset === seen).toBe(true);
		}
		expect(byDataset.size).toBeGreaterThan(0);
	},
);

databaseTest(
	"province-level catalog loads only 34 provinces with all 4 decision sector indicators and seeds legal readiness",
	async () => {
		const provinceCatalog = await loadDatabaseCatalog(
			undefined,
			true,
			"province",
		);
		expect(provinceCatalog.geographies).toHaveLength(34);
		expect(
			provinceCatalog.geographies.every((geo) => geo.level === "province"),
		).toBe(true);
		const presentIndicators = new Set(
			provinceCatalog.observations.map((obs) => obs.indicator),
		);
		for (const code of decisionIndicatorCodes) {
			expect(presentIndicators.has(code)).toBe(true);
		}

		const seeded = await seedDefaultLegalReadiness();
		expect(seeded.references).toBeGreaterThanOrEqual(20);
		expect(seeded.requirements).toBe(32);
		const checklist = await loadLegalChecklistBySector();
		expect(checklist.retail).toHaveLength(6);
		expect(checklist.manufacturing).toHaveLength(4);
		expect(checklist.logistics).toHaveLength(4);
		expect(checklist.enterprise).toHaveLength(6);
	},
);

databaseTest(
	"searchDatabaseGeographies reports transparent missing-data exclusions and never coerces null to zero (ECOM-13)",
	async () => {
		const result = await searchDatabaseGeographies({
			level: "province",
			indicator: "FDI_LICENSED",
			min: -1000,
		});
		expect(result.mode).toBe("database");
		expect(result.numericFilter).toMatchObject({
			indicator: "FDI_LICENSED",
			matchedCount: 31,
			excludedMissingCount: 3,
			excludedOutOfRangeCount: 0,
		});
		expect(result.geographies).toHaveLength(31);

		const accented = await searchDatabaseGeographies({
			query: "Hà Nội",
			level: "province",
			indicator: "POP_AVG",
			min: 1_000_000,
			quality: "supported",
		});
		expect(accented.geographies.map((g) => g.code)).toContain("01");
		expect(accented.numericFilter?.matchedCount).toBeGreaterThanOrEqual(1);
	},
);

databaseTest(
	"loadComparableDatabaseCatalog returns available periods and published survey query handles empty state (ECOM-09 / ECOM-12)",
	async () => {
		const provinces = await loadDatabaseCatalog(undefined, false, "province");
		const ids = provinces.geographies.slice(0, 2).map((g) => g.id);
		const comparable = await loadComparableDatabaseCatalog(ids);
		expect(comparable.availablePeriods).toContain("2025");
		expect(comparable.geographies).toHaveLength(2);
		expect(comparable.observations.length).toBeGreaterThan(0);
		const historical = await loadComparableDatabaseCatalog(ids, "2025");
		expect(historical.observations.length).toBeGreaterThan(0);
		for (const observation of historical.observations) {
			expect(observation.history?.at(-1)).toMatchObject({
				periodEnd: observation.periodEnd,
				value: observation.value,
				quality: observation.quality,
			});
			expect(
				observation.history?.every(
					(point) => point.periodEnd <= observation.periodEnd,
				),
			).toBe(true);
		}

		const studies = await loadPublishedSurveyStudies("retail", ids);
		expect(Array.isArray(studies)).toBe(true);
	},
);
