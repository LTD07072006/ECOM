import { z } from "zod";
import { assessDriveTime } from "../../../../features/site-visit/drive-time-repository";
import {
	loadDriveTimeWithTraffic,
	ValhallaError,
	valhallaConfig,
} from "../../../../features/site-visit/valhalla";
import { observeApi } from "../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../lib/http";

export const dynamic = "force-dynamic";

const coordinates = z.strictObject({
	longitude: z.number().min(-180).max(180),
	latitude: z.number().min(-85).max(85),
});

export function POST(request: Request) {
	return observeApi(
		"site_drive_time",
		request,
		async () => {
			const body = await readBoundedJson(request, 256);
			if (!body.ok) return error(body.message, body.status);
			const origin = coordinates.safeParse(body.value);
			if (!origin.success) return error("Invalid origin coordinates.", 400);
			const config = valhallaConfig();
			if (!config) return error("Drive-time service is not configured.", 503);
			try {
				const { contours, traffic } = await loadDriveTimeWithTraffic(
					config,
					origin.data,
					request.signal,
				);
				const result = await assessDriveTime(contours);
				if (!result) return error("Incomplete road network contours.", 502);
				return json(
					{
						...result,
						traffic,
					},
					{ headers: { "X-Api-Provider": "valhalla" } },
				);
			} catch (cause) {
				if (request.signal.aborted) return new Response(null, { status: 499 });
				if (!(cause instanceof ValhallaError)) throw cause;
				return error(
					"Unable to calculate road network contours.",
					cause.status,
				);
			}
		},
		true,
	);
}
