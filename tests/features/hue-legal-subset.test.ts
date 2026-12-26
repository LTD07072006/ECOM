import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LegalSubset } from "../../src/features/hue/LegalSubset";
import {
	legalAudit,
	legalEntityFields,
	legalImportWorkflow,
	legalSubset,
	legalSubsetCsv,
	legalWorkflowIssue,
	noLicence,
	populationProvenance,
	publishedQuality,
} from "../../src/features/hue/legal-subset";
import type { Data } from "../../src/features/hue/model";
import type { Locale } from "../../src/lib/i18n/locale";
import { LocaleProvider } from "../../src/lib/i18n/provider";

const root = join(import.meta.dir, "../..");

const collection = (
	features: GeoJSON.Feature[],
): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features });

function point(
	properties: Record<string, unknown>,
	lon = 107.5983449,
	lat = 16.4695754,
): GeoJSON.Feature {
	return {
		type: "Feature",
		properties,
		geometry: { type: "Point", coordinates: [lon, lat] },
	};
}

/** A row the importer may publish: licensed workflow, verified, dated. */
const legalRow = point({
	id: "legal/1",
	importWorkflow: legalImportWorkflow,
	verification: "verified",
	verifiedDate: "2026-12-15",
	name: "Công ty TNHH Một",
	industry: "Bán buôn",
	address: "12 Lê Lợi, Phú Hội",
	ward: "19783",
	accuracyM: 8,
	source: "gis191",
	taxCode: "3300123456",
});

const grantedLicence = {
	workflow: legalImportWorkflow,
	accessRight: "public" as const,
	redistribution: true,
	taxPermitted: true,
	sourceUrl: "https://gishue.hue.gov.vn/",
	grantedOn: "2026-12-20",
};

describe("legal import workflow name", () => {
	test("the published name is the one the importer writes", () => {
		expect(legalWorkflowIssue(legalImportWorkflow)).toBeNull();
	});

	test("anything else is refused, so no other import can claim the subset", () => {
		for (const name of [
			"",
			"HUE-LEGAL-ENTITIES-V1",
			"hue-legal-entities",
			"hue-legal-entities-v1 ",
			"../hue-legal-entities-v1",
			"gis191-legal-entities-v1",
			"hue-legal-entities-v10",
			null,
			7,
		]) {
			expect(legalWorkflowIssue(name)).not.toBeNull();
		}
	});
});

describe("verified legal subset", () => {
	test("no written redistribution right means zero rows, whatever the files hold", () => {
		const data: Data = {
			companies: collection([legalRow]),
		};
		const subset = legalSubset(data);
		expect(subset.rows).toHaveLength(0);
		expect(subset.licence).toEqual(noLicence);
		expect(subset.excluded.licence).toBe(1);
	});

	test("unverified, undated or foreign-workflow rows never enter the subset", () => {
		const data: Data = {
			companies: collection([
				legalRow,
				point({
					...legalRow.properties,
					id: "legal/2",
					verification: "unverified",
				}),
				point({ ...legalRow.properties, id: "legal/3", verifiedDate: "" }),
				point({
					...legalRow.properties,
					id: "legal/4",
					importWorkflow: "gis191-legal-entities-v1",
				}),
			]),
		};
		const subset = legalSubset(data, grantedLicence);
		expect(subset.rows.map((row) => row.id)).toEqual(["legal/1"]);
		expect(subset.excluded).toEqual({
			licence: 0,
			workflow: 1,
			fields: 0,
			unverified: 1,
			undated: 1,
			nogeometry: 0,
		});
	});

	test("a row carries the licensed fields only, and tax only when permitted", () => {
		const data: Data = { companies: collection([legalRow]) };
		const withoutTax = legalSubset(data, {
			...grantedLicence,
			taxPermitted: false,
		});
		expect(withoutTax.rows[0].taxCode).toBeNull();
		expect(withoutTax.rows[0].industry).toBe("Bán buôn");
		expect(withoutTax.rows[0].address).toBe("12 Lê Lợi, Phú Hội");
		expect(withoutTax.rows[0].ward).toBe("19783");
		expect(withoutTax.rows[0].lat).toBe(16.4695754);
		expect(withoutTax.rows[0].lon).toBe(107.5983449);
		expect(withoutTax.rows[0].accuracyM).toBe(8);
		expect(withoutTax.rows[0].source).toBe("gis191");
		expect(withoutTax.rows[0].verifiedDate).toBe("2026-12-15");

		const withTax = legalSubset(data, grantedLicence);
		expect(withTax.rows[0].taxCode).toBe("3300123456");
		expect([...legalEntityFields]).toContain("taxCode");
	});

	test("a row without a pin is not a row", () => {
		const data: Data = {
			companies: collection([
				{
					type: "Feature",
					properties: legalRow.properties,
					geometry: {
						type: "LineString",
						coordinates: [
							[107.5, 16.4],
							[107.6, 16.5],
						],
					},
				},
			]),
		};
		const subset = legalSubset(data, grantedLicence);
		expect(subset.rows).toHaveLength(0);
		expect(subset.excluded.nogeometry).toBe(1);
	});
});

describe("quality audit", () => {
	const data: Data = {
		wards: collection([
			point({ code: "19783", name: "Phường Phú Hội" }),
			point({ code: "19786", name: "Phường Vĩnh Ninh" }),
			point({ code: "19789", name: "Phường Thuận Hòa" }),
		]),
		companies: collection([
			legalRow,
			point(
				{
					...legalRow.properties,
					id: "legal/2",
					address: "",
					ward: "19786",
				},
				107.5,
				16.4,
			),
			// Same coordinate as the first row: kept, reported, never merged.
			point({ ...legalRow.properties, id: "legal/3", ward: "19783" }),
		]),
	};

	test("counts, coverage, gaps and the review queue stay separate figures", () => {
		const subset = legalSubset(data, grantedLicence);
		const audit = legalAudit(subset, data);
		expect(audit.rows).toBe(3);
		expect(audit.wardsTotal).toBe(3);
		expect(audit.wardsCovered).toBe(2);
		expect(audit.missingAddress).toBe(1);
		expect(audit.duplicateGroups).toBe(1);
		expect(audit.duplicateRows).toBe(2);
		expect(audit.reviewRows).toBe(0);
		expect(audit.verifiedFrom).toBe("2026-12-15");
		expect(audit.verifiedTo).toBe("2026-12-15");
		expect(audit.sources).toEqual(["gis191"]);
		expect(audit.wards.map((ward) => [ward.code, ward.rows])).toEqual([
			["19783", 2],
			["19786", 1],
			["19789", 0],
		]);
	});

	test("an unlicensed subset audits as empty without inventing coverage", () => {
		const subset = legalSubset(data);
		const audit = legalAudit(subset, data);
		expect(audit.rows).toBe(0);
		expect(audit.wardsCovered).toBe(0);
		expect(audit.wardsTotal).toBe(3);
		expect(audit.verifiedFrom).toBeNull();
		expect(audit.sources).toEqual([]);
		expect(audit.missingAddress).toBe(0);
		expect(audit.duplicateGroups).toBe(0);
	});

	test("a row marked for review is counted, not published as verified", () => {
		const reviewData: Data = {
			companies: collection([
				legalRow,
				point({
					...legalRow.properties,
					id: "legal/9",
					verification: "review",
				}),
			]),
		};
		const subset = legalSubset(reviewData, grantedLicence);
		expect(subset.rows).toHaveLength(1);
		expect(legalAudit(subset, reviewData).reviewRows).toBe(0);
		expect(legalAudit(subset, reviewData).reviewCandidates).toBe(1);
	});
});

describe("CSV", () => {
	test("a column appears only when the licence permits that field", () => {
		const data: Data = { companies: collection([legalRow]) };
		const noTax = legalSubsetCsv(legalSubset(data, grantedLicence), {
			taxPermitted: false,
		});
		expect(noTax.split("\r\n")[0]).not.toContain("tax_code");
		const tax = legalSubsetCsv(legalSubset(data, grantedLicence), {
			taxPermitted: true,
		});
		expect(tax.split("\r\n")[0]).toContain("tax_code");
		expect(tax.split("\r\n")[1]).toContain("3300123456");
	});

	test("no licence writes the header alone, never a fabricated row", () => {
		const data: Data = { companies: collection([legalRow]) };
		const csv = legalSubsetCsv(legalSubset(data), { taxPermitted: false });
		expect(csv.split("\r\n")).toHaveLength(1);
	});

	test("a formula in a source field cannot execute in a spreadsheet", () => {
		const data: Data = {
			companies: collection([
				point({ ...legalRow.properties, address: "=1+1", industry: "@x" }),
			]),
		};
		const csv = legalSubsetCsv(legalSubset(data, grantedLicence), {
			taxPermitted: true,
		});
		expect(csv).toContain(`"'=1+1"`);
		expect(csv).toContain(`"'@x"`);
	});
});

describe("population provenance", () => {
	test("the two published figures are named and never converted into each other", () => {
		expect(populationProvenance.yearbook.people).toBe(1190336);
		expect(populationProvenance.arrangement.people).toBe(1432986);
		expect(populationProvenance.convertible).toBe(false);
		expect(populationProvenance.yearbook.source).toContain(
			"Niên giám thống kê",
		);
		expect(populationProvenance.arrangement.source).toContain(
			"Hồ sơ sắp xếp đơn vị hành chính",
		);
	});
});

describe("published files", () => {
	test("quality covers published points, not only the empty legal subset", () => {
		const layer = (key: string) =>
			JSON.parse(readFileSync(join(root, `public/hue/${key}.geojson`), "utf8"));
		const data = {
			wards: layer("wards"),
			pois: layer("pois"),
			companies: layer("companies"),
		};
		expect(publishedQuality({})).toBeNull();
		const q = publishedQuality(data);
		if (!q) throw Error("Missing published snapshot");
		expect(q.rows).toHaveLength(40);
		expect(q.total).toEqual([2935, 772, 2344, 733, 7, 0, 179]);
		expect(q.rows.filter((row) => row.values[1] > 0)).toHaveLength(33);
		expect(q.csv.split("\r\n")).toHaveLength(41);
	});
	test("reject malformed grants, coordinates and identifiers", () => {
		const data = { companies: collection([legalRow]) };
		expect(
			legalSubset(
				{
					companies: collection([
						point({ ...legalRow.properties, accuracyM: null }),
					]),
				},
				grantedLicence,
			).excluded.fields,
		).toBe(1);
		expect(
			legalSubset(data, { ...grantedLicence, workflow: "other" }).rows,
		).toHaveLength(0);
		for (const bad of [
			point({ ...legalRow.properties, name: "" }),
			point({ ...legalRow.properties }, 190),
			point({ ...legalRow.properties, accuracyM: -1 }),
		])
			expect(
				legalSubset({ companies: collection([bad]) }, grantedLicence).rows,
			).toHaveLength(0);
	});
	test("no verified legal entity ships today", () => {
		const companies = JSON.parse(
			readFileSync(join(root, "public/hue/companies.geojson"), "utf8"),
		) as GeoJSON.FeatureCollection;
		const subset = legalSubset({ companies });
		expect(subset.rows).toHaveLength(0);
		expect(legalAudit(subset, { companies }).rows).toBe(0);
	});
});

const Provider = LocaleProvider as unknown as (props: {
	locale: Locale;
}) => ReactElement;

function renderDashboard(locale: Locale, data: Data): string {
	return renderToStaticMarkup(
		createElement(Provider, { locale }, createElement(LegalSubset, { data })),
	);
}

describe("the dashboard on the general workspace", () => {
	const data: Data = {
		wards: collection([point({ code: "19783", name: "Phường Phú Hội" })]),
		companies: collection([
			point({
				...legalRow.properties,
				verification: "unverified",
				importWorkflow: undefined,
			}),
		]),
	};

	test("says the subset is empty on purpose and disables the CSV", () => {
		const html = renderDashboard("en", data);
		expect(html).toContain("Verified legal subset");
		expect(html).toContain("No written redistribution right");
		expect(html).toContain("No verified row yet");
		expect(html).toContain('data-empty="true"');
		expect(html).toContain('class="hue-legal-csv"');
		expect(html).toContain("disabled");
	});

	test("names the one validated workflow and the gated tax field in both locales", () => {
		const vi = renderDashboard("vi", data);
		expect(vi).toContain("Tập con pháp lý đã xác minh");
		expect(vi).toContain(legalImportWorkflow);
		expect(vi).toContain("Mã số thuế chỉ xuất hiện khi văn bản cho phép");
		expect(vi).toContain("Niên giám thống kê (Cổng TTĐT TP. Huế)");
		expect(vi).toContain("Không quy đổi giữa hai nguồn");
		const en = renderDashboard("en", data);
		expect(en).toContain(legalImportWorkflow);
		expect(en).toContain("No conversion between the two sources");
		expect(en).toContain("Statistical yearbook (Huế city portal)");
	});

	test("every ward the layer publishes is listed, covered or not", () => {
		const html = renderDashboard("en", data);
		expect(html).toContain("Phường Phú Hội");
		expect(html).toContain("0/1 units hold at least one verified row");
		expect(html).toContain("none yet");
	});
});
