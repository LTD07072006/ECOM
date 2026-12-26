import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Data } from "../../src/features/hue/model";
import type { Coordinates } from "../../src/features/hue/points";
import {
	Customers,
	selectedWardLabels,
} from "../../src/features/hue/studies/Customers";
import type { StudyScope } from "../../src/features/hue/studies/study";

const publishedWards = JSON.parse(
	readFileSync(join(import.meta.dir, "../../public/hue/wards.geojson"), "utf8"),
) as GeoJSON.FeatureCollection;

const A: Coordinates = { lon: 107.5616013, lat: 16.4539007 };
const B: Coordinates = { lon: 107.5983449, lat: 16.4695754 };

function emptyCollection(): GeoJSON.FeatureCollection {
	return { type: "FeatureCollection", features: [] };
}

function renderCustomers({
	locale,
	wards,
	centers = [],
	wardCollection = publishedWards,
	update = () => {},
}: {
	locale: "vi" | "en";
	wards: string[];
	centers?: Coordinates[];
	wardCollection?: GeoJSON.FeatureCollection | null;
	update?: (patch: Partial<StudyScope>) => void;
}): string {
	const data: Data = {
		pois: emptyCollection(),
		wards: wardCollection ?? undefined,
		city: emptyCollection(),
	};
	const scope: StudyScope = {
		wards,
		centers,
		industry: "cafe",
		radiusKm: 0.5,
	};
	return renderToStaticMarkup(
		createElement(Customers, {
			locale,
			onlineBasemap: false,
			data,
			scope,
			update,
			loadRoads: () => {},
		}),
	);
}

describe("AT-02 · selectedWardLabels helper", () => {
	test("resolves published ward codes without double admin prefix", () => {
		const labels = selectedWardLabels(["19753", "19789"], publishedWards);
		expect(labels).toEqual(["Phường Phú Xuân", "Phường Thuận Hóa"]);
		for (const label of labels) {
			expect(label).not.toContain("Phường Phường");
			expect(label).not.toContain("Xã Xã");
		}
	});

	test("uses properties.id when properties.code is absent and falls back to raw code", () => {
		const fixture: GeoJSON.FeatureCollection = {
			type: "FeatureCollection",
			features: [
				{
					type: "Feature",
					geometry: { type: "Point", coordinates: [107.59, 16.46] },
					properties: { id: "19753", name: "Phường Phú Xuân" },
				},
			],
		};
		expect(selectedWardLabels(["19753", "19789"], fixture)).toEqual([
			"Phường Phú Xuân",
			"19789",
		]);
		expect(selectedWardLabels(["19789"], undefined)).toEqual(["19789"]);
		expect(selectedWardLabels(["19789"], emptyCollection())).toEqual(["19789"]);
		expect(selectedWardLabels([], publishedWards)).toEqual([]);
	});
});

describe("AT-02 · prominent ward display on /hue/customers", () => {
	test("single ward renders prominently first in intro-actions in both VI and EN with no double prefix", () => {
		const vi = renderCustomers({
			locale: "vi",
			wards: ["19753"],
			centers: [A],
		});
		expect(vi).toContain(
			'<div class="hue-customers-intro-actions"><span class="hue-customers-scope-badge" data-testid="customers-ward-scope">Địa bàn: Phường Phú Xuân</span>',
		);
		expect(vi).toMatch(/<strong>Quán cà phê · [^<]+<\/strong>/);
		expect(vi).not.toContain("Phường Phường");

		const en = renderCustomers({
			locale: "en",
			wards: ["19753"],
			centers: [A],
		});
		expect(en).toContain(
			'<div class="hue-customers-intro-actions"><span class="hue-customers-scope-badge" data-testid="customers-ward-scope">Area: Phường Phú Xuân</span>',
		);
		expect(en).toMatch(/<strong>Cafés · [^<]+<\/strong>/);
		expect(en).not.toContain("Phường Phường");
	});

	test("multi-ward selection displays count and all resolved ward names in VI and EN", () => {
		const twoVi = renderCustomers({
			locale: "vi",
			wards: ["19753", "19789"],
			centers: [A, B],
		});
		expect(twoVi).toContain(
			'data-testid="customers-ward-scope">Địa bàn (2): Phường Phú Xuân, Phường Thuận Hóa</span>',
		);

		const threeEn = renderCustomers({
			locale: "en",
			wards: ["19753", "19774", "19789"],
			centers: [A, B],
		});
		expect(threeEn).toContain(
			'data-testid="customers-ward-scope">Areas (3): Phường Phú Xuân, Phường Kim Long, Phường Thuận Hóa</span>',
		);
	});

	test("empty scope.wards omits the scope badge and empty-map ward line cleanly", () => {
		const vi = renderCustomers({ locale: "vi", wards: [], centers: [] });
		expect(vi).not.toContain("hue-customers-scope-badge");
		expect(vi).not.toContain('data-testid="customers-ward-scope"');
		expect(vi).not.toContain("hue-customers-empty-ward");

		const en = renderCustomers({ locale: "en", wards: [], centers: [] });
		expect(en).not.toContain("hue-customers-scope-badge");
		expect(en).not.toContain('data-testid="customers-ward-scope"');
		expect(en).not.toContain("hue-customers-empty-ward");
	});

	test("missing data.wards falls back gracefully to raw ward code", () => {
		const viMissing = renderCustomers({
			locale: "vi",
			wards: ["19789"],
			centers: [],
			wardCollection: null,
		});
		expect(viMissing).toContain(
			'data-testid="customers-ward-scope">Địa bàn: 19789</span>',
		);
		expect(viMissing).toContain(
			'<p class="hue-customers-empty-ward">Địa bàn đang chọn: 19789</p>',
		);

		const enEmpty = renderCustomers({
			locale: "en",
			wards: ["19789"],
			centers: [],
			wardCollection: emptyCollection(),
		});
		expect(enEmpty).toContain(
			'data-testid="customers-ward-scope">Area: 19789</span>',
		);
		expect(enEmpty).toContain(
			'<p class="hue-customers-empty-ward">Selected area: 19789</p>',
		);
	});

	test("empty-map overlay shows ward context line and never auto-creates a center (D19)", () => {
		const patches: Partial<StudyScope>[] = [];
		const vi = renderCustomers({
			locale: "vi",
			wards: ["19753"],
			centers: [],
			update: (patch) => patches.push(patch),
		});
		expect(vi).toContain("hue-customers-empty-map");
		expect(vi).toContain(
			'<p class="hue-customers-empty-ward">Địa bàn đang chọn: Phường Phú Xuân</p>',
		);
		expect(vi).toContain("Đặt tâm A trên bản đồ");
		expect(vi).toContain("Tải hai tâm ví dụ công khai");
		expect(vi).not.toContain('data-center="A"');
		expect(patches).toEqual([]);

		const en = renderCustomers({
			locale: "en",
			wards: ["19753", "19789"],
			centers: [],
			update: (patch) => patches.push(patch),
		});
		expect(en).toContain(
			'<p class="hue-customers-empty-ward">Selected area: Phường Phú Xuân, Phường Thuận Hóa</p>',
		);
		expect(en).toContain("Place centre A on the map");
		expect(en).toContain("Load the two public example centres");
		expect(en).not.toContain('data-center="A"');
		expect(patches).toEqual([]);
	});

	test("customers.css styles scope badge and empty-ward line with wrapping and high-contrast teal tokens", () => {
		const css = readFileSync(
			join(import.meta.dir, "../../src/features/hue/studies/customers.css"),
			"utf8",
		);
		const badgeStart = css.indexOf(
			".hue-customers-intro-actions > .hue-customers-scope-badge {",
		);
		expect(badgeStart).toBeGreaterThan(-1);
		const badgeRule = css.slice(badgeStart, css.indexOf("}", badgeStart));
		expect(badgeRule).toContain("background: var(--lane-teal-tint);");
		expect(badgeRule).toContain("border-color: var(--accent-teal-deep);");
		expect(badgeRule).toContain("color: var(--accent-teal-deep);");
		expect(badgeRule).toContain("font-weight: 650;");
		expect(badgeRule).toContain("max-inline-size: 100%;");
		expect(badgeRule).toContain("overflow-wrap: anywhere;");

		const emptyWardStart = css.indexOf(
			".hue-customers-empty-map .hue-customers-empty-ward {",
		);
		expect(emptyWardStart).toBeGreaterThan(-1);
		const emptyWardRule = css.slice(
			emptyWardStart,
			css.indexOf("}", emptyWardStart),
		);
		expect(emptyWardRule).toContain("max-inline-size: 100%;");
		expect(emptyWardRule).toContain("overflow-wrap: anywhere;");
	});
});
