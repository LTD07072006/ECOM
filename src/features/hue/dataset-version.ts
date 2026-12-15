import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { type DatasetKey, datasetOrder } from "./workspace-data";

export function datasetVersion(digests: Record<DatasetKey, string>): string {
	return createHash("sha256")
		.update(JSON.stringify(datasetOrder.map((key) => digests[key])))
		.digest("hex")
		.slice(0, 16);
}

let shared: { stamp: string; version: string } | undefined;

/** A missing file must not turn a recoverable layer error into an HTTP 500. */
export async function layerVersion(
	dir = join(process.cwd(), "public", "hue"),
): Promise<string> {
	const files = await Promise.all(
		datasetOrder.map(async (key) => {
			const path = join(dir, `${key}.geojson`);
			const info = await stat(path).catch(() => null);
			return {
				key,
				path,
				stamp: info && [info.size, info.mtimeMs, info.ctimeMs],
			};
		}),
	);
	const stamp = JSON.stringify(files);
	if (shared?.stamp === stamp) return shared.version;
	const digests = {} as Record<DatasetKey, string>;
	let complete = true;
	for (const file of files) {
		const bytes = await readFile(file.path).catch(() => null);
		if (!bytes) complete = false;
		digests[file.key] = bytes
			? createHash("sha256").update(bytes).digest("hex")
			: "unavailable";
	}
	const version = datasetVersion(digests);
	if (complete) shared = { stamp, version };
	return version;
}
