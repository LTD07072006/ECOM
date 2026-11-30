import { z } from "zod";
import { databasePool } from "../../../../../db/pool";
import {
	deliverInquiryNotifications,
	parseRequestLocale,
} from "../../../../../features/inquiries/notifications";
import {
	INQUIRY_NOTICE_VERSION,
	inquiryPrivacyContact,
} from "../../../../../features/inquiries/privacy";
import {
	createInquiry,
	InquiryError,
	makeInquiryReference,
} from "../../../../../features/inquiries/repository";
import { inquirySubmissionSchema } from "../../../../../features/inquiries/validation";
import { requireProjectAccess } from "../../../../../features/projects/access";
import {
	getProject,
	listCandidates,
} from "../../../../../features/projects/repository";
import { observeApi } from "../../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../../lib/http";

export const dynamic = "force-dynamic";

const uuid = z.string().uuid();
const bodySchema = z.object({
	message: z.string().trim().min(10).max(4000),
	email: z.string().max(254).optional(),
	name: z.string().trim().max(160).optional(),
	organization: z.string().trim().max(200).optional(),
	consent: z.literal(true),
});

// Province geo ids (published release) that contain the project's candidates.
async function candidateProvinceIds(points: { lat: number; lng: number }[]) {
	if (points.length === 0) return [];
	const rows = await databasePool()<{ geo_id: string }[]>`
		select distinct geo.geo_id
		from jsonb_to_recordset(${databasePool().json(points)}) as p(lat float8, lng float8)
		join market_entry.geo_boundaries b on ST_Covers(b.geom, ST_SetSRID(ST_MakePoint(p.lng, p.lat), 4326))
		join market_entry.geo_units geo on geo.geo_id = b.geo_id and geo.level = 'province'
		join market_entry.geography_versions v on v.geography_version_id = geo.geography_version_id and v.status = 'active'
		join market_entry.dataset_versions d on d.dataset_version_id = b.dataset_version_id and d.publication_status = 'published'
		limit 20`;
	return rows.map((r) => r.geo_id);
}

/** Turn a ready project into an inquiry routed to the provincial IPAs of its candidates. */
export async function POST(
	request: Request,
	{ params }: { params: Promise<{ projectId: string }> },
) {
	return observeApi("inquiries", request, async () => {
		const parsedId = uuid.safeParse((await params).projectId);
		if (!parsedId.success) return error("Invalid project id.", 400);
		const access = await requireProjectAccess(request, parsedId.data, "edit");
		if (!access.ok) return error(access.message, access.status);
		const body = await readBoundedJson(request, 16 * 1024);
		if (!body.ok) return error(body.message, body.status);
		const input = bodySchema.safeParse(body.value);
		if (!input.success)
			return error(
				"Nội dung 10–4000 ký tự và cần đồng ý thông báo bảo mật.",
				400,
			);
		if (process.env.NODE_ENV === "production" && !inquiryPrivacyContact())
			return error("Inquiry submission is temporarily unavailable.", 503);

		const project = await getProject(parsedId.data, access.identity.actor);
		if (!project) return error("Project not found.", 404);
		const candidates = await listCandidates(parsedId.data);
		const email =
			access.identity.kind === "external"
				? access.identity.email
				: input.data.email;
		const summary = candidates
			.slice(0, 20)
			.map(
				(c, i) =>
					`${i + 1}. ${c.name} (${c.lat.toFixed(5)}, ${c.lng.toFixed(5)})`,
			)
			.join("\n");
		const submission = inquirySubmissionSchema.safeParse({
			email,
			message:
				`${input.data.message}\n\nDự án chọn địa điểm: ${project.name}\nỨng viên:\n${summary}`.slice(
					0,
					5000,
				),
			name: input.data.name,
			organization: input.data.organization,
			sector: project.sector,
			geographyIds: await candidateProvinceIds(candidates),
			consent: true,
			noticeVersion: INQUIRY_NOTICE_VERSION,
		});
		if (!submission.success) return error("Cần email liên hệ hợp lệ.", 400);
		try {
			const result = await createInquiry(
				submission.data,
				new Date(),
				makeInquiryReference,
				parseRequestLocale(request),
			);
			await databasePool()`
				insert into market_entry.project_inquiries (project_id, inquiry_id, reference_code, created_by)
				values (${parsedId.data}, ${result.inquiryId}, ${result.referenceCode}, ${access.identity.actor})`;
			await deliverInquiryNotifications(result.inquiryId).catch(() => {});
			return json(
				{ data: { referenceCode: result.referenceCode } },
				{ status: 201 },
			);
		} catch (cause) {
			if (cause instanceof InquiryError)
				return error(cause.message, cause.status);
			throw cause;
		}
	});
}

export async function GET(
	request: Request,
	{ params }: { params: Promise<{ projectId: string }> },
) {
	return observeApi(
		"internal",
		request,
		async () => {
			const parsedId = uuid.safeParse((await params).projectId);
			if (!parsedId.success) return error("Invalid project id.", 400);
			const access = await requireProjectAccess(request, parsedId.data, "view");
			if (!access.ok) return error(access.message, access.status);
			const rows = await databasePool()<
				{ reference_code: string; created_at: Date; created_by: string }[]
			>`
				select reference_code, created_at, created_by from market_entry.project_inquiries
				where project_id = ${parsedId.data} order by created_at desc`;
			return json({
				data: rows.map((r) => ({
					referenceCode: r.reference_code,
					createdAt: new Date(r.created_at).toISOString(),
					createdBy: r.created_by,
				})),
			});
		},
		true,
	);
}
