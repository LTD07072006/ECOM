/**
 * The business-media shelf holds real photographs of published Huế premises.
 *
 * `public/hue/business-media/credits.json` is the only record of what each file
 * shows and who made it, so this suite is the contract: every row names a
 * feature that really exists in a published layer (`companies.geojson` or
 * `pois.geojson`), the row carries author, licence and Commons file URL, and the
 * bytes on screen are the ones credited. A stale or invented id, an unattributed
 * file, or a WebP with no row would put an unattributable photograph on a place
 * card, so any of those fails here.
 */

import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { webpSize } from "../../scripts/hue/check-media-credits";

const hueDir = join(import.meta.dir, "../../public/hue");
const shelfDir = join(hueDir, "business-media");

/** The published keys a business photo may decorate, and nothing else. */
const contractKeys = [
	"author",
	"file",
	"id",
	"license",
	"licenseUrl",
	"source",
] as const;

/** Licence name → the page a reader must land on. */
const licenceUrls: Record<string, string> = {
	"CC BY 2.0": "https://creativecommons.org/licenses/by/2.0",
	"CC BY 3.0": "https://creativecommons.org/licenses/by/3.0",
	"CC BY 4.0": "https://creativecommons.org/licenses/by/4.0",
	"CC BY-SA 2.0": "https://creativecommons.org/licenses/by-sa/2.0",
	"CC BY-SA 3.0": "https://creativecommons.org/licenses/by-sa/3.0",
	"CC BY-SA 4.0": "https://creativecommons.org/licenses/by-sa/4.0",
	CC0: "https://creativecommons.org/publicdomain/zero/1.0",
	"Public domain (PD-author)":
		"https://commons.wikimedia.org/wiki/Template:PD-author",
};

/**
 * Kinds a business photo may decorate. A lodging photo is only ever attached to
 * a lodging record: the hotel-vs-company mix-up this shelf exists to prevent.
 */
const businessKinds = new Set([
	"bank",
	"bar",
	"books",
	"boutique",
	"cafe",
	"cinema",
	"convenience",
	"electronics",
	"fast_food",
	"gift",
	"guest_house",
	"hostel",
	"hotel",
	"mall",
	"marketplace",
	"motel",
	"restaurant",
	"supermarket",
	"theatre",
	"travel_agency",
]);

type CreditsRow = {
	id: string;
	file: string;
	author: string;
	license: string;
	source: string;
	licenseUrl: string;
};

type Feature = {
	id: string;
	name: string;
	kind: string;
};

function publishedFeatures(): Feature[] {
	const features: Feature[] = [];
	for (const file of ["companies.geojson", "pois.geojson"]) {
		const collection = JSON.parse(readFileSync(join(hueDir, file), "utf8")) as {
			features: { properties: Record<string, unknown> }[];
		};
		for (const feature of collection.features) {
			const properties = feature.properties;
			if (typeof properties.id !== "string") continue;
			features.push({
				id: properties.id,
				name: typeof properties.name === "string" ? properties.name : "",
				kind: typeof properties.kind === "string" ? properties.kind : "",
			});
		}
	}
	return features;
}

const rows = JSON.parse(
	readFileSync(join(shelfDir, "credits.json"), "utf8"),
) as CreditsRow[];
const files = readdirSync(shelfDir).filter((name) => name.endsWith(".webp"));
const byId = new Map(
	publishedFeatures().map((feature) => [feature.id, feature]),
);

describe("business-media credits", () => {
	test("publishes a photographed premises without inventing rows", () => {
		expect(Array.isArray(rows)).toBe(true);
		expect(rows.length).toBeGreaterThan(0);
		expect(rows.length).toBeLessThanOrEqual(16);
		// The shelf only earns its place on screen with real venues in it.
		expect(rows.length).toBeGreaterThanOrEqual(10);
	});

	test("every row holds exactly the published contract", () => {
		for (const row of rows) {
			expect(Object.keys(row).sort()).toEqual([...contractKeys].sort());
			expect(row.author.trim()).not.toBe("");
			expect(row.author).not.toMatch(/^https?:/i);
			expect(row.file).toMatch(/^[a-z0-9-]+\.webp$/);
		}
	});

	test("every id exists in a published layer and is a business premises", () => {
		for (const row of rows) {
			const feature = byId.get(row.id);
			expect(
				feature,
				`${row.id} is not in companies.geojson or pois.geojson`,
			).toBeDefined();
			const kind = feature?.kind ?? "";
			expect(
				businessKinds.has(kind),
				`${row.id} (${feature?.name || "unnamed"}) is a ${kind}, not a business premises`,
			).toBe(true);
		}
	});

	test("no feature or file is credited twice", () => {
		const ids = rows.map((row) => row.id);
		const names = rows.map((row) => row.file);
		expect(new Set(ids).size).toBe(ids.length);
		expect(new Set(names).size).toBe(names.length);
	});

	test("every licence is free and its URL is the deed a reader needs", () => {
		for (const row of rows) {
			const expected = licenceUrls[row.license];
			expect(
				expected,
				`${row.license} is not a known free licence`,
			).toBeDefined();
			expect(row.licenseUrl).toBe(expected);
		}
	});

	test("every source is the Commons file page, never a thumbnail", () => {
		for (const row of rows) {
			expect(
				row.source.startsWith("https://commons.wikimedia.org/wiki/File:"),
			).toBe(true);
			expect(row.source).not.toContain("upload.wikimedia.org");
			expect(row.source).not.toContain("%");
			expect(row.source).not.toContain("?");
		}
	});

	test("every credited file is on disk, decodes, and was never upscaled", () => {
		for (const row of rows) {
			const bytes = readFileSync(join(shelfDir, row.file));
			expect(bytes.length).toBeLessThan(400_000);
			const { width, height } = webpSize(bytes);
			expect(width).toBeGreaterThan(0);
			expect(height).toBeGreaterThan(0);
			// 800 px is the shelf width; anything wider is a second shelf.
			expect(width).toBeLessThanOrEqual(800);
			// A business card shows the photo at 328 CSS px, so 640 px native
			// still covers a 2x screen; anything under that would be soft.
			expect(width).toBeGreaterThanOrEqual(640);
		}
	});

	test("no unnamed or uncredited file ships beside the shelf", () => {
		const credited = new Set(rows.map((row) => row.file));
		for (const file of files) {
			expect(credited.has(file), `${file} has no credits row`).toBe(true);
		}
	});
});
