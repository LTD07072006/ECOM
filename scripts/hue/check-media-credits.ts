/**
 * Licence and byte check for the two Huế photo shelves.
 *
 *   bun run scripts/hue/check-media-credits.ts
 *
 * `public/hue/sights/credits.json` and `public/hue/media/credits.json` are the
 * published records of every photograph the page can show. A row is only
 * accepted when it names a local `/hue/<shelf>/…webp`, states the author, the
 * licence with its URL, and the Commons file page, and when it matches the file
 * on disk byte for byte: length, SHA-256, and the pixel size in the WebP header
 * itself. An image with no such row would be an unattributed photograph on
 * screen, so any problem exits non-zero for the release pipeline.
 *
 * The media shelf is also held to the two promises its cards make: nothing was
 * upscaled, and every dish or product photo is marked as an illustration that
 * is not the venue.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const shelves = ["sights", "media"] as const;
export type Shelf = (typeof shelves)[number];

/** The spec allows 12–16 new photographs; more than this is a second shelf. */
export const maxMediaAssets = 16;

export const mediaGroupNames = [
	"landmark",
	"food",
	"craft",
	"river",
	"festival",
] as const;

export type CreditsRow = {
	file: string;
	commons: string;
	page: string;
	author: string;
	license: string;
	licenseUrl: string;
	width: number;
	height: number;
	bytes: number;
	sha256: string;
	subject: Record<string, string>;
	change: Record<string, string>;
	group?: string;
	capturedAt?: string | null;
	location?: Record<string, string>;
	illustration?: boolean;
	anchorId?: string | null;
	sourceWidth?: number;
	sourceHeight?: number;
};

/**
 * Licence name → the URL a reader must land on. Compared after normalisation,
 * because the file pages mix `http`/`https`, a trailing slash and `/deed.en`.
 */
const licenceUrls: Record<string, string> = {
	CC0: "creativecommons.org/publicdomain/zero/1.0",
	"CC BY 2.0": "creativecommons.org/licenses/by/2.0",
	"CC BY 3.0": "creativecommons.org/licenses/by/3.0",
	"CC BY 4.0": "creativecommons.org/licenses/by/4.0",
	"CC BY-SA 2.0": "creativecommons.org/licenses/by-sa/2.0",
	"CC BY-SA 3.0": "creativecommons.org/licenses/by-sa/3.0",
	"CC BY-SA 4.0": "creativecommons.org/licenses/by-sa/4.0",
	"Public domain (PD-self)": "commons.wikimedia.org/wiki/template:pd-self",
};

function normalizeUrl(url: string): string {
	return url
		.trim()
		.toLowerCase()
		.replace(/^https?:\/\//, "")
		.replace(/\/deed\.en\/?$/, "")
		.replace(/\/+$/, "");
}

/** 24-bit canvas size from the WebP header, no decoder needed. */
export function webpSize(bytes: Uint8Array): { width: number; height: number } {
	const view = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const ascii = (from: number, to: number) => view.toString("ascii", from, to);
	if (ascii(0, 4) !== "RIFF") throw new Error("not a RIFF container");
	if (ascii(8, 12) !== "WEBP") throw new Error("not a WebP file");
	const chunk = ascii(12, 16);
	if (chunk === "VP8 ") {
		return {
			width: view.readUInt16LE(26) & 0x3fff,
			height: view.readUInt16LE(28) & 0x3fff,
		};
	}
	if (chunk === "VP8L") {
		const bits = view.readUInt32LE(21);
		return {
			width: (bits & 0x3fff) + 1,
			height: ((bits >> 14) & 0x3fff) + 1,
		};
	}
	if (chunk === "VP8X") {
		return {
			width: view.readUIntLE(24, 3) + 1,
			height: view.readUIntLE(27, 3) + 1,
		};
	}
	throw new Error(`unhandled WebP chunk ${chunk}`);
}

const publicDir = join(import.meta.dir, "..", "..", "public");

export function readCredits(shelf: Shelf): CreditsRow[] {
	const path = join(publicDir, "hue", shelf, "credits.json");
	const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
	if (!Array.isArray(parsed)) throw new Error(`${path} is not an array`);
	return parsed as CreditsRow[];
}

function text(
	row: CreditsRow,
	field: "subject" | "change",
	locale: string,
): boolean {
	const value = row[field]?.[locale];
	return typeof value === "string" && value.trim() !== "";
}

/** Problems for one shelf; an empty list means every photograph is attributable. */
export function shelfProblems(shelf: Shelf, rows: CreditsRow[]): string[] {
	const problems: string[] = [];
	const seen = new Map<string, string>();
	const hashes = new Map<string, string>();

	for (const row of rows) {
		const where = `${shelf} ${row.file ?? "(no file)"}`;
		const fail = (message: string) => problems.push(`${where}: ${message}`);

		for (const field of [
			"file",
			"commons",
			"page",
			"author",
			"license",
			"licenseUrl",
			"sha256",
		] as const) {
			if (typeof row[field] !== "string" || row[field].trim() === "")
				fail(`${field} is missing`);
		}

		const file = typeof row.file === "string" ? row.file : "";
		if (
			!/^\/hue\/(sights|media)\/[a-z0-9-]+\.webp$/.test(file) ||
			!file.startsWith(`/hue/${shelf}/`)
		)
			fail(`file must be a local /hue/${shelf}/<key>.webp path`);
		else if (seen.has(file)) fail(`also credited by ${seen.get(file)}`);
		else seen.set(file, where);

		if (typeof row.commons === "string") {
			if (!row.commons.startsWith("File:"))
				fail("commons must name the Commons file, starting with File:");
			if (/^https?:/i.test(row.commons))
				fail("commons must not be a URL; the page field holds the URL");
			const expectedPage = `https://commons.wikimedia.org/wiki/${row.commons.replaceAll(" ", "_")}`;
			if (row.page !== expectedPage) fail(`page must read ${expectedPage}`);
		}

		if (typeof row.license === "string") {
			const expectedUrl = licenceUrls[row.license];
			if (!expectedUrl)
				fail(`licence ${row.license} is not a known free licence`);
			else if (normalizeUrl(row.licenseUrl ?? "") !== expectedUrl)
				fail(`licenceUrl must point at ${expectedUrl}`);
		}

		if (typeof row.author === "string") {
			if (row.author.trim() === "" || /^https?:/i.test(row.author))
				fail("author must be the credited name, not a URL");
		}

		for (const field of ["subject", "change"] as const) {
			for (const locale of ["vi", "en"])
				if (!text(row, field, locale)) fail(`${field}.${locale} is empty`);
		}
		if (typeof row.change?.vi === "string" && !row.change.vi.includes("WebP"))
			fail("change must state the WebP conversion");

		for (const field of ["width", "height", "bytes"] as const) {
			if (!Number.isInteger(row[field]) || row[field] <= 0)
				fail(`${field} must be a positive integer`);
		}

		if (typeof row.sha256 === "string") {
			if (!/^[0-9a-f]{64}$/.test(row.sha256))
				fail("sha256 must be 64 lowercase hex characters");
			else if (hashes.has(row.sha256))
				fail(`same bytes as ${hashes.get(row.sha256)}`);
			else hashes.set(row.sha256, where);
		}

		if (!file.startsWith(`/hue/${shelf}/`)) continue;
		const path = join(publicDir, file);
		let bytes: Buffer;
		try {
			bytes = readFileSync(path);
		} catch {
			fail(`no file at public${file}`);
			continue;
		}
		if (bytes.length !== row.bytes)
			fail(`${bytes.length} bytes on disk, ${row.bytes} credited`);
		if (createHash("sha256").update(bytes).digest("hex") !== row.sha256)
			fail("sha256 does not match the file");
		let size: { width: number; height: number };
		try {
			size = webpSize(bytes);
		} catch (error) {
			fail(String(error));
			continue;
		}
		if (size.width !== row.width || size.height !== row.height)
			fail(
				`header says ${size.width}×${size.height}, credits say ${row.width}×${row.height}`,
			);

		if (shelf !== "media") continue;
		if (!mediaGroupNames.includes(row.group as never))
			fail(`group must be one of ${mediaGroupNames.join(", ")}`);
		if (typeof row.illustration !== "boolean")
			fail("illustration must say whether this is a dish/product photo");
		if (typeof row.anchorId !== "string" && row.anchorId !== null)
			fail("anchorId must be a catalogue id or null");
		for (const locale of ["vi", "en"]) {
			const value = row.location?.[locale];
			if (typeof value !== "string" || value.trim() === "")
				fail(`location.${locale} must say where the photo was taken`);
		}
		if (row.capturedAt !== null && typeof row.capturedAt === "string") {
			if (!/^\d{4}-\d{2}-\d{2}$/.test(row.capturedAt))
				fail("capturedAt must be YYYY-MM-DD or null");
		} else if (row.capturedAt !== null) {
			fail("capturedAt must be YYYY-MM-DD or null");
		}
		for (const field of ["sourceWidth", "sourceHeight"] as const) {
			if (!Number.isInteger(row[field]) || (row[field] ?? 0) <= 0)
				fail(`${field} must record the Commons original's size`);
		}
		const sourceWidth = row.sourceWidth ?? 0;
		const sourceHeight = row.sourceHeight ?? 0;
		if (row.width > sourceWidth || row.height > sourceHeight)
			fail("the derivative is larger than the Commons original");
		if (row.width !== 800 && sourceWidth >= 800)
			fail("an 800 px source or wider must be shipped at 800 px");
	}

	if (shelf === "media" && rows.length > maxMediaAssets)
		problems.push(`media: ${rows.length} rows, at most ${maxMediaAssets}`);
	if (rows.length === 0) problems.push(`${shelf}: no rows`);

	return problems;
}

/** Files in the folder that no credit row names, or that are not WebP. */
export function strayMediaFiles(rows: CreditsRow[]): string[] {
	const dir = join(publicDir, "hue", "media");
	const named = new Set(rows.map((row) => row.file.replace("/hue/media/", "")));
	return readdirSync(dir)
		.filter((name) => name !== "credits.json")
		.filter((name) => !name.endsWith(".webp") || !named.has(name));
}

function main(): number {
	let rows: CreditsRow[] = [];
	const problems: string[] = [];
	for (const shelf of shelves) {
		let shelfRows: CreditsRow[] = [];
		try {
			shelfRows = readCredits(shelf);
		} catch (error) {
			problems.push(`${shelf}: ${String(error)}`);
			continue;
		}
		rows = rows.concat(shelfRows);
		problems.push(...shelfProblems(shelf, shelfRows));

		const bytes = shelfRows.reduce((sum, row) => sum + (row.bytes ?? 0), 0);
		console.log(
			`${shelf.padEnd(6)} ${String(shelfRows.length).padStart(2)} photos · ${(bytes / 1024).toFixed(0)} KiB · ${new Set(shelfRows.map((row) => row.license)).size} licences`,
		);
	}

	const media = rows.filter((row) => row.file.startsWith("/hue/media/"));
	problems.push(
		...strayMediaFiles(media).map((name) => `media ${name}: not credited`),
	);

	for (const group of mediaGroupNames) {
		const names = media
			.filter((row) => row.group === group)
			.map((row) => row.file.replace("/hue/media/", "").replace(".webp", ""));
		console.log(`${group.padEnd(9)} ${names.join(", ") || "(none)"}`);
	}
	const illustrations = media.filter((row) => row.illustration);
	console.log(
		`illustration: true on ${illustrations.length} dishes: ${illustrations
			.map((row) => row.file.replace("/hue/media/", "").replace(".webp", ""))
			.join(", ")}`,
	);
	console.log(
		`${media.length} new photos, ${(media.reduce((sum, row) => sum + row.bytes, 0) / 1024) | 0} KiB, plus ${rows.length - media.length} shipped sights`,
	);

	if (problems.length === 0) {
		console.log("ok — every photograph is local, credited and byte-exact");
		return 0;
	}
	for (const problem of problems) console.error(`✗ ${problem}`);
	console.error(`${problems.length} problem(s)`);
	return 1;
}

if (import.meta.main) process.exit(main());
