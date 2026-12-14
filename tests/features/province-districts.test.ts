import { expect, test } from "bun:test";
import type { Polygon } from "geojson";
import administration from "../../data/sprint1/administration.json";
import { canonicalInvestmentOpportunities } from "../../src/features/decision/investment-opportunities";
import { canonicalIpaContacts } from "../../src/features/inquiries/ipa-directory";
import { curatedProvinceMicroLocations } from "../../src/features/map/province-detail-locations";
import {
	classifyDistrict,
	getInvestmentAreas,
	getProvinceDistricts,
	toDistrictBoundaryGeoJson,
} from "../../src/features/map/province-districts";
import { canonicalInfrastructurePois } from "../../src/features/map/proximity";

const province = { id: "province", code: "01", name: "Hà Nội" };

test("published province codes and curated district links agree", () => {
	const provinces = administration.filter((unit) => unit.parent === "VN");
	const codes = new Set(provinces.map((unit) => unit.code));
	const locations = new Map(
		curatedProvinceMicroLocations.map((item) => [item.id, item]),
	);
	expect(codes.size).toBe(34);
	for (const item of [
		...canonicalInfrastructurePois,
		...canonicalInvestmentOpportunities,
		...canonicalIpaContacts,
	]) {
		if (item.provinceCode !== null)
			expect(codes.has(item.provinceCode)).toBeTrue();
	}
	for (const location of locations.values())
		expect(codes.has(location.provinceCode)).toBeTrue();
	const districts = provinces.flatMap((unit) => {
		const list = getInvestmentAreas({ ...unit, id: unit.code });
		expect(list.length).toBeGreaterThanOrEqual(3);
		return list;
	});
	expect(districts.length).toBeGreaterThanOrEqual(102);
	for (const district of districts) {
		expect(district.scope).toBe("advisory");
		expect(district.name.vi).not.toMatch(/^(Quận|Huyện) /);
		expect(district.name.en).not.toMatch(/\bdistrict\b/i);
		expect(district.economicRole).not.toBeNull();
		expect(district.demographics.purchasingPower).not.toBeNull();
		expect(district.realEstateAndUtilities.connections).not.toBeNull();
		expect(district.recommendedSectors.length).toBeGreaterThanOrEqual(2);
		for (const id of district.linkedMicroLocationIds)
			expect(locations.get(id)?.provinceCode).toBe(district.provinceCode);
	}
});
const ward = {
	id: "ward",
	code: "001",
	parentId: province.id,
	name: "Cầu Giấy",
	displayName: "Phường Cầu Giấy",
	longitude: 105.8,
	latitude: 21,
};

test("distinguishes official communes from advisory investment areas", () => {
	expect(classifyDistrict("current", "manufacturing")).toBe("ward_cluster");
	expect(classifyDistrict("advisory", "manufacturing")).toBe("industrial");
	expect(classifyDistrict("advisory", "logistics")).toBe("gateway");
});

test("scopes catalogue children and curated profiles to one province", () => {
	const profiles = getProvinceDistricts(province, [
		ward,
		{ ...ward, id: "other", parentId: "elsewhere" },
	]);
	expect(profiles.map((item) => item.id)).toEqual(["ward"]);
	expect(
		profiles.every((item) => item.provinceCode === province.code),
	).toBeTrue();
	expect(
		profiles.find((item) => item.id === "ward")?.demographics.population,
	).toBeNull();
});

test("emits only sourced polygon geometry, never a synthetic boundary", () => {
	const geometry: Polygon = {
		type: "Polygon",
		coordinates: [
			[
				[105, 21],
				[106, 21],
				[106, 22],
				[105, 21],
			],
		],
	};
	const wardProfile = getProvinceDistricts(province, [ward]).find(
		(item) => item.id === "ward",
	);
	const advisory = getInvestmentAreas(province).at(0);
	expect(
		toDistrictBoundaryGeoJson(wardProfile, geometry).features[0]?.geometry,
	).toEqual(geometry);
	expect(toDistrictBoundaryGeoJson(advisory, geometry).features).toEqual([]);
	expect(toDistrictBoundaryGeoJson(wardProfile, null).features).toEqual([]);
});

test("the two-level catalogue lists each published unit exactly once, including special zones", () => {
	const provinces = administration.filter((unit) => unit.parent === "VN");
	const all = provinces.flatMap((province) => {
		const children = administration
			.filter((unit) => unit.parent === province.code)
			.map((unit) => ({
				...unit,
				id: unit.code,
				parentId: province.code,
				displayName: unit.name,
				latitude: null,
				longitude: null,
			}));
		const rows = getProvinceDistricts(
			{ ...province, id: province.code },
			children,
		);
		expect(rows.map((row) => row.code)).toEqual(
			children.map((unit) => unit.code),
		);
		expect(rows.every((row) => row.scope === "current")).toBeTrue();
		return rows;
	});
	expect(new Set(all.map((row) => row.code)).size).toBe(3321);
	expect(all.filter((row) => row.name.vi.startsWith("Đặc khu "))).toHaveLength(
		13,
	);
});
