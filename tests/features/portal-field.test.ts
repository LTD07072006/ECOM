import { expect, test } from "bun:test";
import {
	checklistProgress,
	checklistSchema,
	sniffImage,
} from "../../src/features/field/checklist";
import { normalizeEmail } from "../../src/features/portal/identity";
import {
	parcelsFromFeatureCollection,
	partnerUpdateSchema,
} from "../../src/features/portal/partner";

const square = (lng: number, lat: number) => [
	[lng, lat],
	[lng + 0.001, lat],
	[lng + 0.001, lat + 0.001],
	[lng, lat + 0.001],
	[lng, lat],
];

test("normalizes work emails and rejects junk", () => {
	expect(normalizeEmail("  An.Nguyen@VSIP.com.vn ")).toBe(
		"an.nguyen@vsip.com.vn",
	);
	expect(normalizeEmail("no-at-sign")).toBeNull();
	expect(normalizeEmail("a@b")).toBeNull();
});

test("partner GeoJSON (incl. Vietnamese property names) becomes a valid update", () => {
	const parcels = parcelsFromFeatureCollection({
		type: "FeatureCollection",
		features: [
			{
				type: "Feature",
				properties: {
					ma_lo: "C-01",
					loai: "factory",
					dien_tich: 12000,
					tinh_trang: "available",
					confirmed_at: "2026-11-30",
				},
				geometry: { type: "Polygon", coordinates: [square(106.6, 11.0)] },
			},
		],
	});
	const parsed = partnerUpdateSchema.safeParse({
		parkCode: "PILOT_A",
		parcels,
	});
	expect(parsed.success).toBe(true);
	expect(parsed.data?.parcels?.[0].boundary.type).toBe("MultiPolygon");
});

test("partner update rejects open rings, out-of-Vietnam coordinates and bad statuses", () => {
	const base = {
		code: "X",
		kind: "land",
		areaM2: 1,
		leaseStatus: "available",
		expectedHandover: null,
		confirmedAt: "2026-01-01",
	};
	const open = square(106.6, 11.0).slice(0, 4);
	expect(
		partnerUpdateSchema.safeParse({
			parkCode: "PILOT_A",
			parcels: [
				{ ...base, boundary: { type: "Polygon", coordinates: [open] } },
			],
		}).success,
	).toBe(false);
	expect(
		partnerUpdateSchema.safeParse({
			parkCode: "PILOT_A",
			parcels: [
				{
					...base,
					boundary: { type: "Polygon", coordinates: [square(2.35, 48.85)] },
				},
			],
		}).success,
	).toBe(false);
	expect(
		partnerUpdateSchema.safeParse({
			parkCode: "PILOT_A",
			parcels: [
				{
					...base,
					leaseStatus: "sold",
					boundary: { type: "Polygon", coordinates: [square(106.6, 11)] },
				},
			],
		}).success,
	).toBe(false);
	expect(partnerUpdateSchema.safeParse({ parkCode: "pilot a" }).success).toBe(
		false,
	);
});

test("field checklist validation and progress", () => {
	const items = checklistSchema.parse({
		container_access: { status: "ok" },
		ground_level: { status: "issue", value: -0.4, note: "thấp hơn mặt đường" },
	});
	expect(checklistProgress(items)).toEqual({ done: 2, total: 12, issues: 1 });
	expect(
		checklistSchema.safeParse({ unknown_item: { status: "ok" } }).success,
	).toBe(false);
});

test("image sniffing trusts bytes, not declared types", () => {
	expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0]))).toBe(
		"image/jpeg",
	);
	const webp = new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ");
	expect(sniffImage(webp)).toBe("image/webp");
	expect(
		sniffImage(new TextEncoder().encode("<svg onload=alert(1)>")),
	).toBeNull();
});
