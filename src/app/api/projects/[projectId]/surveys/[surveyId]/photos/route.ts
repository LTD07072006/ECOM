import { z } from "zod";
import {
	MAX_PHOTO_BYTES,
	sniffImage,
} from "../../../../../../../features/field/checklist";
import {
	addPhoto,
	listPhotos,
} from "../../../../../../../features/field/repository";
import { requireProjectAccess } from "../../../../../../../features/projects/access";
import { observeApi } from "../../../../../../../lib/api-operations";
import { error, json } from "../../../../../../../lib/http";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ projectId: string; surveyId: string }> };
const ids = z.object({
	projectId: z.string().uuid(),
	surveyId: z.string().uuid(),
});
const metaSchema = z.object({
	photoId: z.string().uuid(),
	takenAt: z.iso.datetime({ offset: true }),
	lat: z.coerce.number().min(7).max(25).nullable(),
	lng: z.coerce.number().min(101).max(111).nullable(),
	accuracyM: z.coerce.number().min(0).max(100000).nullable(),
	caption: z.string().trim().max(500).nullable(),
});

export async function GET(request: Request, { params }: Params) {
	return observeApi(
		"internal",
		request,
		async () => {
			const p = ids.safeParse(await params);
			if (!p.success) return error("Invalid id.", 400);
			const access = await requireProjectAccess(
				request,
				p.data.projectId,
				"view",
			);
			if (!access.ok) return error(access.message, access.status);
			const photos = await listPhotos(p.data.projectId, p.data.surveyId);
			if (!photos) return error("Survey not found.", 404);
			return json({ data: photos });
		},
		true,
	);
}

// multipart/form-data: file + photoId (client uuid, idempotent retries) + takenAt + lat/lng/accuracyM + caption.
export async function POST(request: Request, { params }: Params) {
	return observeApi(
		"internal",
		request,
		async () => {
			const p = ids.safeParse(await params);
			if (!p.success) return error("Invalid id.", 400);
			const access = await requireProjectAccess(
				request,
				p.data.projectId,
				"edit",
			);
			if (!access.ok) return error(access.message, access.status);
			const declared = Number(request.headers.get("content-length") ?? "0");
			if (
				!request.headers.get("content-type")?.startsWith("multipart/form-data")
			)
				return error("multipart/form-data required.", 415);
			if (declared > MAX_PHOTO_BYTES + 64 * 1024)
				return error("Ảnh vượt quá 3 MB.", 413);
			const form = await request.formData();
			const file = form.get("file");
			if (
				!(file instanceof File) ||
				file.size === 0 ||
				file.size > MAX_PHOTO_BYTES
			)
				return error("Ảnh không hợp lệ hoặc quá 3 MB.", 413);
			const blank = (k: string) => {
				const v = form.get(k);
				return typeof v === "string" && v !== "" ? v : null;
			};
			const meta = metaSchema.safeParse({
				photoId: form.get("photoId"),
				takenAt: form.get("takenAt"),
				lat: blank("lat"),
				lng: blank("lng"),
				accuracyM: blank("accuracyM"),
				caption: blank("caption"),
			});
			if (
				!meta.success ||
				(meta.data.lat === null) !== (meta.data.lng === null)
			)
				return error("Invalid photo metadata.", 400);
			const bytes = new Uint8Array(await file.arrayBuffer());
			const mime = sniffImage(bytes);
			if (!mime) return error("Chỉ nhận ảnh JPEG hoặc WebP.", 415);
			const outcome = await addPhoto({
				...meta.data,
				projectId: p.data.projectId,
				surveyId: p.data.surveyId,
				actor: access.identity.actor,
				mime,
				bytes,
			});
			if (outcome === "not_found") return error("Survey not found.", 404);
			return json(
				{ data: { photoId: meta.data.photoId, outcome } },
				{ status: outcome === "created" ? 201 : 200 },
			);
		},
		true,
	);
}
