import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import type { Metadata } from "next";
import "../styles/hue-workspace.css";
import { datasetVersion } from "../../features/hue/dataset-loading";
import { HueWorkspace } from "../../features/hue/HueWorkspace";
import {
	type DatasetKey,
	datasetOrder,
} from "../../features/hue/workspace-data";

import { getLocale } from "../../lib/i18n/server";
export async function generateMetadata(): Promise<Metadata> {
	if ((await getLocale()) === "en")
		return {
			title: "Huế · Ward and commune map",
			description:
				"Explore 40 wards and communes in Huế, with 2025 population profiles, OpenStreetMap roads, services and sample company locations.",
		};
	return {
		title: "Huế · Bản đồ địa bàn phường, xã",
		description:
			"Bản đồ tra cứu 40 phường, xã của thành phố Huế: dân số theo hồ sơ sắp xếp 2025, đường và kiệt OpenStreetMap, điểm dịch vụ và mẫu điểm công ty.",
	};
}

/**
 * One version for the five published layers, taken from their bytes. The
 * digests are recomputed only when a file's size or mtime moves, so replacing
 * the data updates every `?v=` URL together at the next request (EC-35).
 */
let shared: { stamp: string; version: string } | null = null;

async function layerVersion(): Promise<string> {
	const dir = join(process.cwd(), "public", "hue");
	const files = await Promise.all(
		datasetOrder.map(async (key) => {
			const path = join(dir, `${key}.geojson`);
			const info = await stat(path);
			return { key, path, stamp: `${info.size}:${info.mtimeMs}` };
		}),
	);
	const stamp = files.map((file) => `${file.key}=${file.stamp}`).join("|");
	if (shared?.stamp === stamp) return shared.version;

	const digests = {} as Record<DatasetKey, string>;
	for (const file of files) {
		digests[file.key] = createHash("sha256")
			.update(await readFile(file.path))
			.digest("hex");
	}
	shared = { stamp, version: datasetVersion(digests) };
	return shared.version;
}

export default async function HuePage() {
	return <HueWorkspace version={await layerVersion()} />;
}
