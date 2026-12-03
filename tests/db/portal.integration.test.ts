import { afterAll, describe, expect, test } from "bun:test";
import { databasePool } from "../../src/db/pool";
import {
	addPhoto,
	listPhotos,
	saveChecklist,
	getChecklist,
} from "../../src/features/field/repository";
import {
	consumeLoginToken,
	createOrganization,
	portalSessionIdentity,
	requestLoginLink,
} from "../../src/features/portal/identity";
import {
	finalApprove,
	firstReview,
	partnerParks,
	submitPartnerUpdate,
} from "../../src/features/portal/partner";
import {
	createProject,
	createSurvey,
	deleteProject,
} from "../../src/features/projects/repository";

const run = process.env.RUN_DB_TESTS === "1";
const suffix = Date.now().toString(36);
const domain = `t${suffix}.example`;
const created = {
	orgs: [] as string[],
	projects: [] as string[],
	parcelCodes: [] as string[],
	parkCodes: [] as string[],
};

describe.skipIf(!run)("external portal", () => {
	afterAll(async () => {
		const sql = databasePool();
		for (const id of created.projects) await deleteProject(id);
		await sql`delete from market_entry.industrial_parcels where code = any(${created.parcelCodes}::text[])`;
		await sql`delete from market_entry.industrial_parks where code = any(${created.parkCodes}::text[])`;
		await sql`update market_entry.industrial_parks set partner_org_id = null where partner_org_id = any(${created.orgs}::uuid[])`;
		await sql`delete from market_entry.partner_submissions where org_id = any(${created.orgs}::uuid[])`;
		await sql`delete from market_entry.portal_users where email like ${`%@${domain}`}`;
		await sql`delete from market_entry.portal_login_tokens where email like ${`%@${domain}`}`;
		await sql`delete from market_entry.portal_organizations where org_id = any(${created.orgs}::uuid[])`;
	});

	test("magic link: unknown domains get nothing, org domain is provisioned, token is single use", async () => {
		const prev = process.env.ECOM_PORTAL_DEV_LINKS;
		process.env.ECOM_PORTAL_DEV_LINKS = "1";
		expect(
			await requestLoginLink(`x@unknown-${suffix}.example`, "http://localhost"),
		).toEqual({});
		const orgId = await createOrganization({
			name: "Test Investor",
			kind: "investor",
			emailDomains: [domain],
			provinceCode: null,
			createdBy: "test",
		});
		created.orgs.push(orgId);
		const { devLink } = await requestLoginLink(
			`An@${domain}`,
			"http://localhost",
		);
		const token = devLink?.split("#")[1] ?? "";
		expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
		const session = await consumeLoginToken(token);
		expect(session).not.toBeNull();
		expect(await consumeLoginToken(token)).toBeNull();
		const identity = await portalSessionIdentity(session?.session ?? null);
		expect(identity).toMatchObject({
			kind: "external",
			role: "investor",
			email: `an@${domain}`,
			orgId,
		});
		process.env.ECOM_PORTAL_DEV_LINKS = prev;
	});

	test("partner update needs two different operators, then lands in the catalog", async () => {
		const orgId = await createOrganization({
			name: "Test Park Dev",
			kind: "park_developer",
			emailDomains: [`p.${domain}`],
			provinceCode: null,
			createdBy: "test",
		});
		created.orgs.push(orgId);
		const sql = databasePool();
		const [user] = await sql<
			{ user_id: string }[]
		>`insert into market_entry.portal_users (email, org_id) values (${`dev@p.${domain}`}, ${orgId}) returning user_id`;
		const identity = {
			kind: "external" as const,
			actor: `ext-${user.user_id}`,
			role: "partner" as const,
			userId: user.user_id,
			email: `dev@p.${domain}`,
			orgId,
			orgKind: "park_developer" as const,
			provinceCode: null,
		};
		expect(await partnerParks(identity)).toHaveLength(0);
		const denied = await submitPartnerUpdate(identity, { parkCode: "PILOT_A" });
		expect(denied.ok).toBe(false);
		const parkCode = `TEST-PARK-${suffix.toUpperCase()}`;
		created.parkCodes.push(parkCode);
		await sql`insert into market_entry.industrial_parks
			(code, name, province_code, partner_name, partner_url, is_demo, boundary, provenance)
			select ${parkCode}, 'Testing Park', province_code, 'Testing Partner', 'https://example.test/park', false,
				boundary, '{"approvalRef":"test-approval"}'::jsonb
			from market_entry.industrial_parks where code = 'PILOT_A'`;
		await sql`insert into market_entry.partner_park_access (org_id, park_id, granted_by)
			select ${orgId}, park_id, 'test' from market_entry.industrial_parks where code = ${parkCode}`;
		const code = `T-${suffix}`.slice(0, 40);
		created.parcelCodes.push(code);
		const ring = [
			[106.61, 11.021],
			[106.612, 11.021],
			[106.612, 11.023],
			[106.61, 11.023],
			[106.61, 11.021],
		] as [number, number][];
		const outside = ring.map(
			([lng, lat]) => [lng + 0.5, lat] as [number, number],
		);
		const bad = await submitPartnerUpdate(identity, {
			parkCode,
			parcels: [
				{
					code,
					kind: "land",
					areaM2: 4_800,
					leaseStatus: "available",
					expectedHandover: null,
					confirmedAt: "2026-11-30",
					boundary: { type: "MultiPolygon", coordinates: [[outside]] },
				},
			],
		});
		expect(bad).toMatchObject({ ok: false, status: 422 });
		const sub = await submitPartnerUpdate(identity, {
			parkCode,
			specs: {
				powerCapacityMva: 125,
				waterSupplyM3Day: 9000,
				wastewaterCapacityM3Day: 6000,
				confirmedAt: "2026-11-30",
			},
			parcels: [
				{
					code,
					kind: "factory",
					areaM2: 4800,
					leaseStatus: "available",
					expectedHandover: null,
					confirmedAt: "2026-11-30",
					boundary: { type: "MultiPolygon", coordinates: [[ring]] },
				},
			],
		});
		if (!sub.ok) throw new Error("submit failed");
		expect(
			await finalApprove(sub.submissionId, "steward-a", "approved", null),
		).toBe("wrong_state");
		expect(
			await firstReview(sub.submissionId, "steward-a", "reviewed", null),
		).toBe("ok");
		expect(
			await finalApprove(sub.submissionId, "steward-a", "approved", null),
		).toBe("same_reviewer");
		expect(
			await finalApprove(sub.submissionId, "steward-b", "approved", "ok"),
		).toBe("ok");
		const [parcel] = await sql<
			{ is_demo: boolean; lease_status: string }[]
		>`select is_demo, lease_status from market_entry.industrial_parcels where code = ${code}`;
		expect(parcel).toEqual({ is_demo: false, lease_status: "available" });
		const [park] = await sql<
			{ power_capacity_mva: string; partner_org_id: string }[]
		>`select power_capacity_mva, partner_org_id from market_entry.industrial_parks where code = ${parkCode}`;
		expect(Number(park.power_capacity_mva)).toBe(125);
		expect(park.partner_org_id).toBe(orgId);
	});

	test("field checklist and idempotent GPS photo upload", async () => {
		const project = await createProject("field-test", {
			name: "Field",
			sector: "manufacturing",
			criteria: {},
		});
		created.projects.push(project.id);
		const survey = await createSurvey(project.id, "field-test", {
			candidateId: null,
			scheduledFor: "2026-12-05T02:00:00Z",
			note: null,
		});
		expect(
			await saveChecklist(project.id, survey.id, "field-test", {
				container_access: { status: "issue", note: "cua hẹp" },
			}),
		).toBe(true);
		expect(
			(await getChecklist(project.id, survey.id))?.items.container_access
				?.status,
		).toBe("issue");
		const photo = {
			projectId: project.id,
			surveyId: survey.id,
			photoId: crypto.randomUUID(),
			actor: "field-test",
			takenAt: "2026-12-05T03:00:00Z",
			lat: 11.05,
			lng: 106.65,
			accuracyM: 6,
			caption: "cổng",
			mime: "image/jpeg" as const,
			bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
		};
		expect(await addPhoto(photo)).toBe("created");
		expect(await addPhoto(photo)).toBe("exists");
		expect(
			await addPhoto({
				...photo,
				photoId: crypto.randomUUID(),
				projectId: crypto.randomUUID(),
			}),
		).toBe("not_found");
		const photos = await listPhotos(project.id, survey.id);
		expect(photos?.[0]).toMatchObject({
			lat: 11.05,
			lng: 106.65,
			accuracyM: 6,
			caption: "cổng",
		});
	});
});
