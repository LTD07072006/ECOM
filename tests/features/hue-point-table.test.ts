import { describe, expect, test } from "bun:test";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HuePointTable } from "../../src/features/hue/HuePointTable";
import type { Data, Selection } from "../../src/features/hue/model";

const point = (
	id: string,
	name: string,
	lon: number,
	lat: number,
	props: Record<string, unknown> = {},
): GeoJSON.Feature => ({
	type: "Feature",
	geometry: { type: "Point", coordinates: [lon, lat] },
	properties: { id, name, kind: "cafe", ward: "19753", ...props },
});

const collection = (
	features: GeoJSON.Feature[],
): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features });

const data: Data = {
	wards: collection([
		{
			type: "Feature",
			geometry: { type: "Polygon", coordinates: [] },
			properties: { id: "19753", code: "19753", name: "Phường Phú Xuân" },
		},
	]),
	pois: collection([
		point("node/cafe", "Quán Cà Phê", 107.5752501, 16.4641901),
		point("node/far", "Xa Trung Tâm", 107.61, 16.41),
	]),
	companies: collection([
		point("overture/bank", "Ngân Hàng", 107.5759, 16.4649, {
			kind: "bank_or_credit_union",
			address: "12 Lê Lợi",
			source: "overture",
			sourceDate: "2026-11-18",
			confidence: 0.9994,
			siteType: "overture-establishment",
			sample: true,
		}),
	]),
};

const center = { lon: 107.57525, lat: 16.46419 };

const render = (element: ReactElement): string => renderToStaticMarkup(element);

describe("HuePointTable", () => {
	test("a drawn radius opens the radius list with distances and both copy buttons", () => {
		const selected: Selection[] = [];
		const markup = render(
			createElement(HuePointTable, {
				data,
				centers: [center],
				radiusKm: 0.2,
				locale: "vi",
				onSelect: (selection: Selection) => selected.push(selection),
			}),
		);
		expect(markup).toContain("Danh sách điểm &amp; tọa độ");
		// The scope defaults to the ring: two of three points are inside 0.2 km.
		expect(markup).toContain("Trong bán kính 0,2 km · 2");
		expect(markup).toContain("Toàn bộ · 3");
		expect(markup).toContain("Tọa độ (Lat, Lng)");
		expect(markup).toContain("Cách tâm");
		expect(markup).toContain("<code>16.4641901, 107.5752501</code>");
		expect(markup).toContain("Sao chép tọa độ Quán Cà Phê");
		expect(markup).toContain("Sao chép tọa độ Ngân Hàng");
		expect(markup).toContain("Xuất CSV kèm tọa độ");
		expect(markup).not.toContain("Xa Trung Tâm");
		expect(selected).toHaveLength(0);
	});

	test("without a circle it lists every point and drops the distance column", () => {
		const markup = render(createElement(HuePointTable, { data, locale: "vi" }));
		expect(markup).toContain("Toàn bộ · 3");
		expect(markup).not.toContain("Trong bán kính");
		expect(markup).not.toContain("Cách tâm");
		expect(markup).toContain("Phường Phú Xuân");
		expect(markup).toContain("12 Lê Lợi");
		// A row jumps back to the map only when the page gives it a handler.
		expect(markup).not.toContain("Định vị Quán Cà Phê trên bản đồ");
	});

	test("the English copy names the same columns", () => {
		const markup = render(createElement(HuePointTable, { data, locale: "en" }));
		expect(markup).toContain("Points &amp; coordinates");
		expect(markup).toContain("Coordinates (Lat, Lng)");
		expect(markup).toContain("Export CSV with coordinates");
	});

	test("one copy button per visible row, addressed by its own name", () => {
		const markup = render(createElement(HuePointTable, { data, locale: "vi" }));
		const copies = markup.match(/class="hue-point-table-copy"/g) ?? [];
		expect(copies).toHaveLength(3);
	});
});
