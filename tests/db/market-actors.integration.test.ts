import { afterAll, describe, expect, test } from "bun:test";
import { databasePool } from "../../src/db/pool";
import {
	createMarketActorDraft,
	loadVerifiedMarketActors,
	reviewMarketActor,
} from "../../src/features/decision/market-actors-repository";

const run = process.env.RUN_DB_TESTS === "1";
const createdActorIds: string[] = [];

describe.skipIf(!run)(
	"market_actors four-eyes verification lifecycle on live PostgreSQL",
	() => {
		afterAll(async () => {
			if (createdActorIds.length === 0) return;
			const sql = databasePool();
			await sql`delete from market_entry.market_actors where actor_id = any(${createdActorIds}::uuid[])`;
		});

		test("enforces four-eyes, non-demo, license check, verify visibility, and retire", async () => {
			const sql = databasePool();
			const [province] = await sql<{ geo_id: string }[]>`
        select g.geo_id
        from market_entry.geo_units g
        join market_entry.geography_versions gv using (geography_version_id)
        where gv.status = 'active' and g.level = 'province' and g.admin_code = '01'
        limit 1
      `;
			expect(province).toBeDefined();

			// 1. Draft with verified license (non-demo)
			const realDraft = await createMarketActorDraft({
				geoId: province.geo_id,
				sector: "retail",
				actorKind: "distributor",
				name: "Integration Test Distributor VN",
				channelPresence: "b2b_direct",
				sourceName: "National Business Registration Portal",
				sourceUrl: "https://dangkykinhdoanh.gov.vn/integration-test-actor",
				sourceLicense: "Public Official Registry",
				licenseVerified: true,
				isDemo: false,
				actor: "steward-alpha",
			});
			expect(realDraft.ok).toBe(true);
			if (!realDraft.ok) return;
			createdActorIds.push(realDraft.data.actorId);

			// Self-review must fail (409)
			const selfVerify = await reviewMarketActor({
				actorId: realDraft.data.actorId,
				action: "verify",
				note: "Attempting self review on own draft.",
				actor: "steward-alpha",
			});
			expect(selfVerify).toMatchObject({ ok: false, status: 409 });

			// Independent reviewer succeeds (200)
			const verified = await reviewMarketActor({
				actorId: realDraft.data.actorId,
				action: "verify",
				note: "Independently verified business license and URL.",
				actor: "reviewer-beta",
			});
			expect(verified.ok).toBe(true);
			if (verified.ok) {
				expect(verified.data.verificationStatus).toBe("verified");
				expect(verified.data.verifiedBy).toBe("reviewer-beta");
			}

			// Visible in public verified query
			const publicRows = await loadVerifiedMarketActors({
				sector: "retail",
				geoIds: [province.geo_id],
			});
			expect(
				publicRows.some((row) => row.actorId === realDraft.data.actorId),
			).toBe(true);

			// Retire removes it from public query
			const retired = await reviewMarketActor({
				actorId: realDraft.data.actorId,
				action: "retire",
				note: "Retiring integration test actor cleanly.",
				actor: "reviewer-beta",
			});
			expect(retired.ok).toBe(true);
			const afterRetire = await loadVerifiedMarketActors({
				sector: "retail",
				geoIds: [province.geo_id],
			});
			expect(
				afterRetire.some((row) => row.actorId === realDraft.data.actorId),
			).toBe(false);

			// 2. Demo actor cannot be verified even by independent reviewer
			const demoDraft = await createMarketActorDraft({
				geoId: province.geo_id,
				sector: "retail",
				actorKind: "competitor",
				name: "Integration Test Demo Competitor",
				channelPresence: "online",
				sourceName: "Demo Source",
				sourceUrl: "https://example.org/demo-actor",
				sourceLicense: "Internal Demo",
				licenseVerified: true,
				isDemo: true,
				actor: "steward-alpha",
			});
			expect(demoDraft.ok).toBe(true);
			if (demoDraft.ok) {
				createdActorIds.push(demoDraft.data.actorId);
				const demoVerify = await reviewMarketActor({
					actorId: demoDraft.data.actorId,
					action: "verify",
					note: "Trying to verify a demo actor should fail.",
					actor: "reviewer-beta",
				});
				expect(demoVerify).toMatchObject({ ok: false, status: 409 });
			}

			// 3. Unlicensed actor cannot be verified unless licenseVerified is true
			const unlicensedDraft = await createMarketActorDraft({
				geoId: province.geo_id,
				sector: "logistics",
				actorKind: "supplier",
				name: "Integration Test Unlicensed Supplier",
				channelPresence: "b2b_direct",
				sourceName: "Unchecked Directory",
				sourceUrl: "https://example.org/unlicensed-actor",
				sourceLicense: "Pending License Verification",
				licenseVerified: false,
				isDemo: false,
				actor: "steward-alpha",
			});
			expect(unlicensedDraft.ok).toBe(true);
			if (unlicensedDraft.ok) {
				createdActorIds.push(unlicensedDraft.data.actorId);
				const unlicensedVerify = await reviewMarketActor({
					actorId: unlicensedDraft.data.actorId,
					action: "verify",
					note: "Should fail because licenseVerified is false.",
					actor: "reviewer-beta",
				});
				expect(unlicensedVerify).toMatchObject({ ok: false, status: 409 });
			}
		});
	},
);
