import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { gunzipSync } from "node:zlib";
import { z } from "zod";
import { safeSourceUrl } from "../lib/source-url";
import { dataset, requireCoverage } from "./release-data";

const maxManifestBytes = 1_000_000;
const maxPayloadBytes = 64 * 1024 * 1024;

const provinceCodeSchema = z.string().regex(/^[0-9]{2}$/);
const positionSchema = z.tuple([
	z.number().min(-180).max(180),
	z.number().min(-90).max(90),
]);
const ringSchema = z
	.array(positionSchema)
	.min(4)
	.refine((points) => {
		const [firstX, firstY] = points[0];
		const [lastX, lastY] = points[points.length - 1];
		return firstX === lastX && firstY === lastY;
	}, "Polygon rings must close");
const polygonSchema = z.array(ringSchema).min(1);

const boundaryFeatureSchema = z.object({
	type: z.literal("Feature"),
	properties: z.object({ code: provinceCodeSchema }),
	geometry: z.discriminatedUnion("type", [
		z.object({ type: z.literal("Polygon"), coordinates: polygonSchema }),
		z.object({
			type: z.literal("MultiPolygon"),
			coordinates: z.array(polygonSchema).min(1),
		}),
	]),
});

const boundaryCollectionSchema = z.object({
	type: z.literal("FeatureCollection"),
	features: z.array(boundaryFeatureSchema),
});

export const boundaryReleaseManifestSchema = z.strictObject({
	geographyCode: z.string().trim().min(1),
	dataset: dataset
		.refine(
			(entry) => entry.datasetCode === "VN_PROVINCE_BOUNDARIES",
			"Boundary release datasetCode must be VN_PROVINCE_BOUNDARIES.",
		)
		.refine(
			(entry) => Boolean(safeSourceUrl(entry.source.url)),
			"Dataset source URL must use HTTPS without embedded credentials.",
		)
		.refine((entry) => {
			try {
				return new URL(entry.source.url).hostname !== "example.com";
			} catch {
				return false;
			}
		}, "Boundary release cannot use an example.com placeholder URL."),
	provenance: z
		.strictObject({
			reviewedBy: z.string().trim().min(2).max(160),
			reviewedOn: z.iso.date(),
			approvalRef: z.string().trim().min(2).max(300),
			signoffRegisterRef: z.string().trim().min(2).max(300),
		})
		.refine(
			(entry) => entry.reviewedOn <= new Date().toISOString().slice(0, 10),
			"The approval date cannot be in the future.",
		),
});

export type BoundaryReleaseManifest = z.infer<
	typeof boundaryReleaseManifestSchema
>;
export type BoundaryFeature = z.infer<typeof boundaryFeatureSchema>;

export async function readBoundaryManifest(
	manifestPath: string,
): Promise<BoundaryReleaseManifest> {
	if ((await stat(manifestPath)).size > maxManifestBytes) {
		throw new Error("Boundary release manifest exceeds 1 MB.");
	}
	const raw = JSON.parse(await readFile(manifestPath, "utf8")) as unknown;
	const parsed = boundaryReleaseManifestSchema.safeParse(raw);
	if (!parsed.success) {
		throw new Error(
			`Invalid boundary release manifest: ${parsed.error.issues
				.map((issue) => `${issue.path.join(".") || "root"} (${issue.message})`)
				.join("; ")}`,
		);
	}
	return parsed.data;
}

export async function loadBoundaryRelease(
	manifestPath: string,
	expectedProvinceCodes: Set<string>,
) {
	const manifest = await readBoundaryManifest(manifestPath);
	const payloadPath = join(dirname(manifestPath), manifest.dataset.file);
	if ((await stat(payloadPath)).size > maxPayloadBytes) {
		throw new Error("Boundary payload exceeds 64 MiB.");
	}
	const bytes = await readFile(payloadPath);
	const digest = createHash("sha256").update(bytes).digest("hex");
	if (digest !== manifest.dataset.sha256) {
		throw new Error(`SHA-256 mismatch for ${manifest.dataset.file}.`);
	}
	const decoded = manifest.dataset.file.endsWith(".gz")
		? gunzipSync(bytes, { maxOutputLength: maxPayloadBytes })
		: bytes;
	const parsed = boundaryCollectionSchema.safeParse(
		JSON.parse(decoded.toString("utf8")) as unknown,
	);
	if (!parsed.success) {
		throw new Error(
			`Invalid boundary GeoJSON: ${parsed.error.issues
				.map((issue) => `${issue.path.join(".") || "root"} (${issue.message})`)
				.join("; ")}`,
		);
	}
	requireCoverage(
		"boundaries",
		parsed.data.features.map((feature) => feature.properties.code),
		expectedProvinceCodes,
	);
	return { manifest, features: parsed.data.features };
}
