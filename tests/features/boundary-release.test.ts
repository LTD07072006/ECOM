import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { loadBoundaryRelease } from "../../src/db/boundary-release";

function squarePolygon(index: number) {
	const lng = 105 + (index % 6) * 0.2;
	const lat = 10 + Math.floor(index / 6) * 0.2;
	return {
		type: "Polygon" as const,
		coordinates: [
			[
				[lng, lat],
				[lng + 0.1, lat],
				[lng + 0.1, lat + 0.1],
				[lng, lat + 0.1],
				[lng, lat],
			],
		],
	};
}

const sampleCodes = Array.from({ length: 34 }, (_, i) =>
	String(i + 1).padStart(2, "0"),
);
const expectedCodes = new Set(sampleCodes);

function buildPayload(codes = sampleCodes) {
	return JSON.stringify({
		type: "FeatureCollection",
		features: codes.map((code, index) => ({
			type: "Feature",
			properties: { code },
			geometry: squarePolygon(index),
		})),
	});
}

function buildManifest(
	file: string,
	sha256: string,
	overrides?: Partial<{
		datasetCode: string;
		url: string;
		reviewedOn: string;
	}>,
) {
	return {
		geographyCode: "VN_ADMIN_2025_07",
		dataset: {
			file,
			sha256,
			datasetCode: overrides?.datasetCode ?? "VN_PROVINCE_BOUNDARIES",
			version: "COD-AB v02-clean-test",
			owner: "Market Intelligence Data Steward",
			dataAsOf: "2025-07-01",
			reviewedOn: "2026-12-01",
			reviewIntervalDays: 90,
			source: {
				id: "58e3cc6e-0ec8-48f8-8707-5a9c256c1aea",
				publisher: "Cục Thống kê / OCHA HDX",
				title: "Clean provincial boundaries",
				url:
					overrides?.url ??
					"https://data.humdata.org/dataset/3cb544a9-9d04-4f54-94e2-93230efd8ceb",
				license: "CC BY 3.0 IGO",
				citation: "Verified non-overlapping clean release",
			},
		},
		provenance: {
			reviewedBy: "Independent GIS Reviewer",
			reviewedOn: overrides?.reviewedOn ?? "2026-12-01",
			approvalRef: "GIS-SIGNOFF-2026-001",
			signoffRegisterRef: "docs/uat/phase3-pilot/boundary-overlap-signoff.csv",
		},
	};
}

test("loads clean boundary release from plain JSON and gzip payloads", async () => {
	const dir = await mkdtemp(join(tmpdir(), "ecom-boundary-release-"));
	try {
		const rawPayload = Buffer.from(buildPayload(), "utf8");
		const rawSha = createHash("sha256").update(rawPayload).digest("hex");
		await writeFile(join(dir, "boundaries.json"), rawPayload);
		await writeFile(
			join(dir, "manifest.json"),
			JSON.stringify(buildManifest("boundaries.json", rawSha)),
		);

		const plain = await loadBoundaryRelease(
			join(dir, "manifest.json"),
			expectedCodes,
		);
		expect(plain.features).toHaveLength(34);
		expect(plain.manifest.geographyCode).toBe("VN_ADMIN_2025_07");

		const gzPayload = gzipSync(rawPayload);
		const gzSha = createHash("sha256").update(gzPayload).digest("hex");
		await writeFile(join(dir, "boundaries.json.gz"), gzPayload);
		await writeFile(
			join(dir, "manifest-gz.json"),
			JSON.stringify(buildManifest("boundaries.json.gz", gzSha)),
		);

		const compressed = await loadBoundaryRelease(
			join(dir, "manifest-gz.json"),
			expectedCodes,
		);
		expect(compressed.features).toHaveLength(34);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test("rejects checksum mismatch, future approval, placeholder URLs, bad datasetCode, missing codes, and unclosed rings", async () => {
	const dir = await mkdtemp(join(tmpdir(), "ecom-boundary-invalid-"));
	try {
		const rawPayload = Buffer.from(buildPayload(), "utf8");
		const rawSha = createHash("sha256").update(rawPayload).digest("hex");
		await writeFile(join(dir, "boundaries.json"), rawPayload);

		await writeFile(
			join(dir, "bad-sha.json"),
			JSON.stringify(buildManifest("boundaries.json", "0".repeat(64))),
		);
		await expect(
			loadBoundaryRelease(join(dir, "bad-sha.json"), expectedCodes),
		).rejects.toThrow(/SHA-256 mismatch/);

		await writeFile(
			join(dir, "future-date.json"),
			JSON.stringify(
				buildManifest("boundaries.json", rawSha, { reviewedOn: "2099-01-01" }),
			),
		);
		await expect(
			loadBoundaryRelease(join(dir, "future-date.json"), expectedCodes),
		).rejects.toThrow(/future/i);

		await writeFile(
			join(dir, "example-url.json"),
			JSON.stringify(
				buildManifest("boundaries.json", rawSha, {
					url: "https://example.com/clean.geojson",
				}),
			),
		);
		await expect(
			loadBoundaryRelease(join(dir, "example-url.json"), expectedCodes),
		).rejects.toThrow(/example\.com/i);

		await writeFile(
			join(dir, "wrong-code.json"),
			JSON.stringify(
				buildManifest("boundaries.json", rawSha, {
					datasetCode: "OTHER_BOUNDARIES",
				}),
			),
		);
		await expect(
			loadBoundaryRelease(join(dir, "wrong-code.json"), expectedCodes),
		).rejects.toThrow(/VN_PROVINCE_BOUNDARIES/);

		const missingPayload = Buffer.from(
			buildPayload(sampleCodes.slice(0, 33)),
			"utf8",
		);
		const missingSha = createHash("sha256")
			.update(missingPayload)
			.digest("hex");
		await writeFile(join(dir, "missing.json"), missingPayload);
		await writeFile(
			join(dir, "missing-manifest.json"),
			JSON.stringify(buildManifest("missing.json", missingSha)),
		);
		await expect(
			loadBoundaryRelease(join(dir, "missing-manifest.json"), expectedCodes),
		).rejects.toThrow(/missing|unexpected/i);

		const unclosedFeatureCollection = JSON.parse(
			rawPayload.toString("utf8"),
		) as {
			type: "FeatureCollection";
			features: {
				type: "Feature";
				properties: { code: string };
				geometry: { type: "Polygon"; coordinates: number[][][] };
			}[];
		};
		unclosedFeatureCollection.features[0].geometry.coordinates[0][4] = [
			105.05, 10.05,
		];
		const unclosedPayload = Buffer.from(
			JSON.stringify(unclosedFeatureCollection),
			"utf8",
		);
		const unclosedSha = createHash("sha256")
			.update(unclosedPayload)
			.digest("hex");
		await writeFile(join(dir, "unclosed.json"), unclosedPayload);
		await writeFile(
			join(dir, "unclosed-manifest.json"),
			JSON.stringify(buildManifest("unclosed.json", unclosedSha)),
		);
		await expect(
			loadBoundaryRelease(join(dir, "unclosed-manifest.json"), expectedCodes),
		).rejects.toThrow(/rings must close/i);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});
