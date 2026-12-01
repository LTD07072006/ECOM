import { z } from "zod";
import { getPhoto } from "../../../../../../features/field/repository";
import { requireProjectAccess } from "../../../../../../features/projects/access";
import { boundedQuery, observeApi } from "../../../../../../lib/api-operations";
import { error } from "../../../../../../lib/http";

export const dynamic = "force-dynamic";

const ids = z.object({
	projectId: z.string().uuid(),
	photoId: z.string().uuid(),
});

export async function GET(
	request: Request,
	{ params }: { params: Promise<{ projectId: string; photoId: string }> },
) {
	return observeApi(
		"internal",
		request,
		async () => {
			if (!boundedQuery(request))
				return error("Invalid query parameters.", 400);
			const p = ids.safeParse(await params);
			if (!p.success) return error("Invalid id.", 400);
			const access = await requireProjectAccess(
				request,
				p.data.projectId,
				"view",
			);
			if (!access.ok) return error(access.message, access.status);
			const photo = await getPhoto(p.data.projectId, p.data.photoId);
			if (!photo) return error("Photo not found.", 404);
			return new Response(new Uint8Array(photo.bytes), {
				headers: {
					"Content-Type": photo.mime,
					"Content-Disposition": "inline",
					ETag: `"${photo.sha256}"`,
					"Content-Security-Policy": "default-src 'none'",
				},
			});
		},
		true,
	);
}
