import "dotenv/config";
import { readFile, stat } from "node:fs/promises";
import { z } from "zod";
import { resolveProvinceLocations } from "../features/geography/database-repository";
import { parkBoundarySchema } from "../features/portal/partner";
import { safeSourceUrl } from "../lib/source-url";
import { databasePool } from "./pool";

const registrationSchema = z.strictObject({
	code: z.string().regex(/^[A-Z0-9_-]{2,40}$/),
	name: z.string().trim().min(3).max(200),
	provinceCode: z.string().regex(/^\d{2}$/),
	partnerName: z.string().trim().min(3).max(200),
	partnerUrl: z
		.string()
		.trim()
		.max(300)
		.refine((url) => Boolean(safeSourceUrl(url))),
	partnerOrgId: z.uuid(),
	boundary: parkBoundarySchema,
	provenance: z.strictObject({
		license: z.string().trim().min(2).max(300),
		reviewedBy: z.string().trim().min(2).max(160),
		reviewedOn: z.iso.date(),
		approvalRef: z.string().trim().min(2).max(300),
	}),
});

async function register() {
	const [fileArg, mode, ...rest] = process.argv.slice(2);
	const file = fileArg?.startsWith("--file=") ? fileArg.slice(7) : "";
	if (!file || (mode && mode !== "--apply") || rest.length)
		throw new Error(
			"Usage: bun run db:register:park --file=approved-park.json [--apply]",
		);
	if ((await stat(file)).size > 1_000_000)
		throw new Error("Park registration exceeds 1 MB.");
	const parsed = registrationSchema.safeParse(
		JSON.parse(await readFile(file, "utf8")),
	);
	if (!parsed.success)
		throw new Error(
			`Invalid park registration fields: ${parsed.error.issues.map((issue) => issue.path.join(".")).join(", ")}`,
		);
	const park = parsed.data;
	if (park.provenance.reviewedOn > new Date().toISOString().slice(0, 10))
		throw new Error("The approval date cannot be in the future.");

	const db = databasePool();
	await db.begin("isolation level repeatable read", async (tx) => {
		const geom = JSON.stringify(park.boundary);
		const [validation] = await tx<{ valid: boolean }[]>`
			select ST_IsValid(geom) and not ST_IsEmpty(geom) and ST_SRID(geom) = 4326 as valid
			from (select ST_GeomFromGeoJSON(${geom}) as geom) as shape`;
		if (!validation.valid)
			throw new Error("Park boundary geometry is invalid.");
		const provinces = await resolveProvinceLocations(
			tx,
			tx`
			select 1 as point_id, ST_X(point) as lng, ST_Y(point) as lat
			from (select ST_PointOnSurface(ST_GeomFromGeoJSON(${geom})) as point) as shape`,
		);
		if (provinces.length !== 1 || provinces[0].admin_code !== park.provinceCode)
			throw new Error(
				"The park and published province do not match unambiguously.",
			);

		const [org] = await tx`
			select org_id from market_entry.portal_organizations
			where org_id = ${park.partnerOrgId} and status = 'active'
				and (kind = 'park_developer' or (kind = 'ipa' and province_code = ${park.provinceCode}))
			for share`;
		if (!org)
			throw new Error(
				"An active park developer or the matching provincial IPA is required.",
			);
		const [existing] = await tx`
			select park_id from market_entry.industrial_parks where code = ${park.code}`;
		if (existing)
			throw new Error(
				"The park code already exists. Use the partner review flow to update a registered park.",
			);
		if (!mode) return;
		const [created] = await tx<{ park_id: string }[]>`
			insert into market_entry.industrial_parks
				(code, name, province_code, partner_name, partner_url, partner_org_id, boundary, is_demo, provenance)
			values (${park.code}, ${park.name}, ${park.provinceCode}, ${park.partnerName}, ${park.partnerUrl},
				${park.partnerOrgId}, ST_GeomFromGeoJSON(${geom}), false, ${tx.json(park.provenance)})
			returning park_id`;
		await tx`
			insert into market_entry.partner_park_access (org_id, park_id, granted_by)
			values (${park.partnerOrgId}, ${created.park_id}, ${park.provenance.reviewedBy})`;
	});
	console.log(
		JSON.stringify({
			mode: mode ? "registered" : "validated",
			code: park.code,
		}),
	);
}

register()
	.catch((error: unknown) => {
		console.error(
			error instanceof Error ? error.message : "Could not register the park.",
		);
		process.exitCode = 1;
	})
	.finally(() => databasePool().end());
