import { expect, test } from "bun:test";
import { randomBytes, randomUUID } from "node:crypto";
import airports from "../../data/sprint3/airports.json";
import ports from "../../data/sprint3/ports.json";
import { databasePool } from "../../src/db/pool";
import { loadInfrastructureNear } from "../../src/features/isochrone/repository";

const databaseTest = process.env.RUN_DB_TESTS === "1" ? test : test.skip;
const VIETNAM: [[number, number], [number, number]] = [
	[100, 6],
	[118, 26],
];
const idsOf = async (kind: string) =>
	(await loadInfrastructureNear(VIETNAM))
		.filter((poi) => poi.kind === kind)
		.map((poi) => poi.id)
		.sort();

databaseTest(
	"nearby infrastructure lists only facilities in service",
	async () => {
		expect(await idsOf("airport")).toEqual(
			airports
				.filter(
					(airport) =>
						airport.longitude !== null &&
						airport.airportOperationalStatus === "operational",
				)
				.map((airport) => airport.id)
				.sort(),
		);
		expect(await idsOf("seaport")).toEqual(ports.map((port) => port.id).sort());
	},
);

databaseTest(
	"a newer published release of a kind replaces the older one instead of adding to it",
	async () => {
		const sql = databasePool();
		const sourceId = randomUUID();
		const datasetId = randomUUID();
		const key = `QA-${randomBytes(4).toString("hex").toUpperCase()}`;
		const airportsBefore = await idsOf("airport");
		try {
			await sql`
				insert into market_entry.source_registry
					(source_id, publisher, title, url, source_type, license, access_right, citation_text, verified_at)
				values (${sourceId}, 'QA', ${key}, 'https://example.test/ports', 'manual', 'test-only', 'public', 'QA', now())`;
			await sql`
				insert into market_entry.dataset_versions
					(dataset_version_id, source_id, dataset_code, version_label, checksum, published_at,
						owner_name, data_as_of, reviewed_at, review_due_at, publication_status)
				values (${datasetId}, ${sourceId}, ${key}, 'v1', ${randomBytes(32).toString("hex")}, now(),
					'QA', current_date, now(), now() + interval '1 day', 'published')`;
			await sql`
				insert into market_entry.infrastructure_pois
					(dataset_version_id, geo_id, source_key, name, kind, operational_status, reference_url, geom)
				select ${datasetId}, poi.geo_id, ${key}, 'QA port', 'seaport', 'operational', 'https://example.test/ports', poi.geom
				from market_entry.infrastructure_pois poi where poi.kind = 'seaport' limit 1`;
			expect(await idsOf("seaport")).toEqual([key]);
			expect(await idsOf("airport")).toEqual(airportsBefore);
		} finally {
			await sql`delete from market_entry.infrastructure_pois where dataset_version_id = ${datasetId}`;
			await sql`delete from market_entry.dataset_versions where dataset_version_id = ${datasetId}`;
			await sql`delete from market_entry.source_registry where source_id = ${sourceId}`;
		}
	},
);
