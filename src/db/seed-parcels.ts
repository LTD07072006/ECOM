import "dotenv/config";
import { readFile } from "node:fs/promises";
import { z } from "zod";
import {
	type PilotParkData,
	upsertPilotParks,
} from "../features/parcels/repository";
import { databasePool } from "./pool";

const coordinate = z.number().finite();
const position = z.array(coordinate).length(2);
const polygon = z.array(z.array(position).min(4));
const multiPolygon = z.object({
	type: z.literal("MultiPolygon"),
	coordinates: z.array(polygon).min(1),
});

const parcelSchema = z.object({
	code: z.string().trim().min(1),
	kind: z.enum(["land", "factory", "warehouse"]),
	areaM2: z.number().positive(),
	leaseStatus: z.enum(["available", "reserved", "leased", "unknown"]),
	expectedHandover: z
		.string()
		.regex(/^\d{4}-\d{2}-\d{2}$/)
		.nullable(),
	confirmedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
	boundary: multiPolygon,
});

const parkSchema = z.object({
	code: z.string().trim().min(1),
	name: z.string().trim().min(1),
	provinceCode: z.string().trim().min(1),
	partnerName: z.string().trim().min(1),
	partnerUrl: z
		.string()
		.url()
		.refine((url) => url.startsWith("https://"), "HTTPS URL required"),
	boundary: multiPolygon,
	parcels: z.array(parcelSchema),
});

const dataSchema = z.object({ parks: z.array(parkSchema) });

async function seed() {
	const path = new URL(
		"../../data/pilot/industrial-parcels.demo.json",
		import.meta.url,
	);
	const raw = JSON.parse(await readFile(path, "utf8")) as unknown;
	const parsed = dataSchema.safeParse(raw);
	if (!parsed.success) {
		console.error(parsed.error.issues);
		throw new Error("Invalid industrial parcel demo data.");
	}
	const data = parsed.data as PilotParkData;
	const counts = await upsertPilotParks(data);
	console.log(
		`Seeded ${counts.parks} industrial parks and ${counts.parcels} parcels (demo).`,
	);
}

seed()
	.catch((cause) => {
		console.error(
			cause instanceof Error ? cause.message : "Parcel seed failed.",
		);
		process.exitCode = 1;
	})
	.finally(() => databasePool().end());
