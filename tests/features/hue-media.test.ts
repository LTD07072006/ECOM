/**
 * `/hue/media` — the sixteen photographs added for the /hue visual upgrade.
 *
 * The point of this suite is attribution: a dish photo may not be sold as the
 * restaurant, a pagoda photo may not be the look-alike pagoda across town, and
 * no file may ship without the author, licence and Commons page that back it.
 * The directory, the JSON record and the encoded bytes are all checked against
 * each other, and the checker is also shown to reject planted defects so a
 * passing run means something.
 */

import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { crafts, places } from "../../src/features/hue/craft-atlas";
import { dishes } from "../../src/features/hue/food-survey";
import {
	illustrationLabel,
	mediaCreditLine,
	mediaCredits,
	mediaGroups,
	mediaKey,
	mediaKeys,
	mediaOfGroup,
	mediaPhoto,
	mediaYear,
} from "../../src/features/hue/media";
import { sightById } from "../../src/features/hue/sights-data";
import {
	type CreditsRow,
	readCredits,
	shelfProblems,
	strayMediaFiles,
	webpSize,
} from "../../scripts/hue/check-media-credits";

const hueDir = join(import.meta.dir, "../../public/hue");
const mediaDir = join(hueDir, "media");

const mediaRows = readCredits("media");
const sightRows = readCredits("sights");

const pois: GeoJSON.FeatureCollection = JSON.parse(
	readFileSync(join(hueDir, "pois.geojson"), "utf8"),
);
const poiIds = new Set(
	pois.features.map((feature) => String(feature.properties?.id)),
);
const dishIds = new Set(dishes.map((dish) => dish.id));
const craftIds = new Set([
	...crafts.map((craft) => craft.id),
	...places.map((place) => place.id),
]);

const byKey = (key: string) => {
	const photo = mediaPhoto(key);
	if (!photo) throw new Error(`no media photo ${key}`);
	return photo;
};

describe("hue media · the shelf", () => {
	test("sixteen files, each with a stable unique key", () => {
		expect(mediaCredits.length).toBe(16);
		expect(new Set(mediaKeys).size).toBe(16);
		expect(mediaKeys).toEqual(mediaCredits.map((photo) => mediaKey(photo)));
		for (const key of mediaKeys) {
			expect(key).toMatch(/^[a-z0-9-]+$/);
			expect(mediaPhoto(key)).toBeDefined();
		}
		expect(mediaPhoto("ngo-mon")).toBeUndefined();
	});

	test("the groups cover the tabs that had no photograph", () => {
		const counts = mediaGroups.map((group) => mediaOfGroup(group).length);
		expect(counts).toEqual([5, 5, 4, 1, 1]);
		expect(new Set(mediaGroups).size).toBe(mediaGroups.length);
	});

	test("every file is the WebP that ships, at the credited size", () => {
		for (const photo of mediaCredits) {
			const bytes = readFileSync(join(mediaDir, photoKeyFile(photo)));
			expect(bytes.length).toBe(photo.bytes);
			expect(createHash("sha256").update(bytes).digest("hex")).toBe(
				photo.sha256,
			);
			expect(webpSize(bytes)).toEqual({
				width: photo.width,
				height: photo.height,
			});
			expect(bytes.length).toBeLessThan(200_000);
		}
	});

	test("nothing on disk is uncredited, and nothing else sits in the folder", () => {
		expect(strayMediaFiles(mediaRows)).toEqual([]);
	});
});

function photoKeyFile(photo: { file: string }): string {
	return photo.file.replace("/hue/media/", "");
}

describe("hue media · attribution", () => {
	test("both shelves pass the released credit check, sights included", () => {
		expect(shelfProblems("sights", sightRows)).toEqual([]);
		expect(shelfProblems("media", mediaRows)).toEqual([]);
	});

	test("a planted defect is caught, so a passing run means something", () => {
		const good = mediaRows[0];
		const broken = (patch: Partial<CreditsRow>): string[] =>
			shelfProblems("media", [{ ...good, ...patch }]);
		const cases: [string, string[]][] = [
			["missing author", broken({ author: " " })],
			["remote file", broken({ file: "https://example.com/x.webp" })],
			["unknown licence", broken({ license: "Fair use" })],
			[
				"licence URL that goes nowhere",
				broken({ licenseUrl: "https://example.com/licence" }),
			],
			["wrong byte count", broken({ bytes: good.bytes + 1 })],
			["wrong hash", broken({ sha256: "0".repeat(64) })],
			["wrong pixel size", broken({ width: good.width + 8 })],
			["page that is not the file page", broken({ page: good.commons })],
			["no illustration flag", broken({ illustration: undefined })],
			["unstated location", broken({ location: { vi: "Huế", en: " " } })],
			["upscaled", broken({ width: 900 })],
			["small source shipped at 800", broken({ sourceWidth: 500 })],
			["impossible date", broken({ capturedAt: "July 2024" })],
			["duplicate row", shelfProblems("media", [good, { ...good }])],
		];
		for (const [name, problems] of cases)
			expect(problems.length, name).toBeGreaterThan(0);
	});
});

describe("hue media · honest labels", () => {
	test("a dish photo is never presented as the venue", () => {
		for (const photo of mediaOfGroup("food"))
			expect(photo.illustration, photo.file).toBe(true);
		for (const photo of mediaCredits)
			if (photo.group !== "food") expect(photo.illustration).toBe(false);
		expect(illustrationLabel.vi).toContain("không phải");
		expect(illustrationLabel.en).toContain("not a photo of the venue");
	});

	test("the three out-of-town dishes say where they were really shot", () => {
		const banhBeo = byKey("banh-beo");
		expect(banhBeo.location.vi).toContain("Không rõ");
		expect(banhBeo.location.en).toContain("Unknown");
		const che = byKey("che-hue");
		expect(che.location.vi).toContain("Quảng Trị");
		expect(che.location.en).toContain("Quảng Trị");
		const coffee = byKey("ca-phe-muoi");
		expect(coffee.location.vi).toContain("Brighton");
		expect(coffee.location.en).toContain("Brighton");
		for (const key of ["banh-beo", "che-hue", "ca-phe-muoi"]) {
			expect(byKey(key).illustration).toBe(true);
			expect(byKey(key).location.vi).not.toBe(byKey(key).location.en);
		}
	});

	test("the 1992 Đồi Vọng Cảnh frame keeps its 500 px width and its year", () => {
		const photo = byKey("doi-vong-canh");
		expect(photo.width).toBe(500);
		expect(photo.height).toBe(389);
		expect(photo.sourceWidth).toBe(500);
		expect(photo.capturedAt).toBe("1992-07-23");
		expect(mediaYear(photo)).toBe("1992");
		expect(photo.change.vi).toContain("không phóng to");
	});

	test("no photograph was upscaled, and 800 px is the shelf width", () => {
		for (const photo of mediaCredits) {
			expect(photo.width).toBeLessThanOrEqual(photo.sourceWidth);
			expect(photo.height).toBeLessThanOrEqual(photo.sourceHeight);
			if (photo.sourceWidth >= 800) expect(photo.width).toBe(800);
		}
	});

	test("a watermark or a mislabelled landmark never ships", () => {
		const names = mediaCredits.map((photo) => photo.commons).join(" ");
		// Bánh lọc's only free file carries a blog watermark; it is not shipped.
		expect(names).not.toContain("Banh bot loc hue");
		expect(names).not.toContain("Tranh lang sinh");
		// The in-town look-alike, the Đà Nẵng cave and the wrong hotel.
		expect(names.toLowerCase()).not.toContain("huyen khong son ha");
		expect(names.toLowerCase()).not.toContain("ngu hanh son");
		const anchors = mediaCredits.map((photo) => photo.anchorId);
		expect(anchors).not.toContain("way/632173201");
		expect(anchors).not.toContain("node/4247558393");
	});
});

describe("hue media · anchors resolve in their own catalogue", () => {
	test("a landmark anchor is a published POI, and a missing POI is null", () => {
		const landmarks = mediaOfGroup("landmark");
		for (const photo of landmarks) {
			if (photo.anchorId === null) continue;
			expect(poiIds.has(photo.anchorId), photo.file).toBe(true);
		}
		expect(byKey("huyen-khong-son-thuong").anchorId).toBe("node/5614454822");
		expect(byKey("ga-hue").anchorId).toBeNull();
		expect(byKey("doi-vong-canh").anchorId).toBeNull();
	});

	test("a dish anchor is a dish in the survey catalogue", () => {
		for (const photo of mediaOfGroup("food"))
			expect(dishIds.has(photo.anchorId ?? ""), photo.file).toBe(true);
	});

	test("a craft anchor is a craft or place in the atlas", () => {
		for (const photo of mediaOfGroup("craft"))
			if (photo.anchorId !== null)
				expect(craftIds.has(photo.anchorId), photo.file).toBe(true);
	});

	test("the day bridge is a sight, so it decorates that sight and no other", () => {
		const photo = byKey("cau-truong-tien-ngay");
		expect(photo.group).toBe("river");
		const sight = sightById(photo.anchorId ?? "");
		expect(sight?.id).toBe("truong-tien");
		expect(sight?.photo.file).toBe("/hue/sights/truong-tien.webp");
		expect(photo.file).not.toBe(sight?.photo.file);
	});

	test("the festival frame carries its year, and the undated file says so", () => {
		expect(byKey("festival-hue").capturedAt).toBe("2007-08-20");
		expect(mediaYear(byKey("festival-hue"))).toBe("2007");
		expect(byKey("huyen-khong-son-thuong").capturedAt).toBeNull();
		expect(mediaYear(byKey("huyen-khong-son-thuong"))).toBeNull();
	});

	test("Thủy Xuân incense and nón lá are the ordinary village crafts", () => {
		const incense = byKey("lang-huong-thuy-xuan");
		expect(incense.anchorId).toBe("huong-thuy-xuan");
		expect(incense.location.vi).toContain("Thủy Xuân");
		const hat = byKey("non-la-hue");
		expect(hat.subject.en).toContain("not a nón bài thơ");
		expect(hat.anchorId).toBeNull();
	});
});

describe("hue media · display helpers", () => {
	test("the credit line names author, licence and the Commons source", () => {
		const photo = byKey("phu-cam");
		expect(mediaCreditLine(photo, "vi")).toBe(
			"Ảnh: Chainwit. · CC BY 4.0 · Wikimedia Commons",
		);
		expect(mediaCreditLine(photo, "en").startsWith("Photo: Chainwit.")).toBe(
			true,
		);
	});

	test("a subject and a change are stated in both content locales", () => {
		for (const photo of mediaCredits) {
			for (const locale of ["vi", "en"] as const) {
				expect(photo.subject[locale].trim()).not.toBe("");
				expect(photo.change[locale].trim()).not.toBe("");
			}
		}
	});
});
