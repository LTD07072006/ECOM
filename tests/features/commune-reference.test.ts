import { expect, test } from "bun:test";
import profiles from "../../data/communes/profiles.json";
import administration from "../../data/sprint1/administration.json";
import { withCommuneReference } from "../../src/features/geography/commune-reference";
import {
	communeAtPoint,
	getInvestmentAreas,
	getProvinceDistricts,
} from "../../src/features/map/province-districts";

const provinces = administration
	.filter((x) => x.parent === "VN")
	.map((x) => ({ ...x, id: x.code }));
const units = provinces.flatMap((p) =>
	getProvinceDistricts(
		p,
		administration
			.filter((x) => x.parent === p.code)
			.map((x) => ({
				...x,
				id: x.code,
				parentId: p.id,
				displayName: x.name,
				latitude: null,
				longitude: null,
			})),
	).map(withCommuneReference),
);
test("every current code has an individual source and consistent statistics", () => {
	expect(provinces.length).toBe(34);
	expect(new Set(units.map((x) => x.code)).size).toBe(3321);
	expect(new Set(units.map((x) => x.reference?.sourceCode)).size).toBe(3321);
	for (const u of units) {
		const ref = u.reference;
		if (!ref) throw Error(u.code);
		expect(ref.areaKm2).toBeGreaterThan(0);
		expect(ref.distanceKm).toBeGreaterThanOrEqual(0);
		expect(u.demographics.population).toBeGreaterThanOrEqual(0);
		expect(u.demographics.density).toBe(
			Math.round(Number(u.demographics.population) / ref.areaKm2),
		);
		if (["20333", "22736"].includes(u.code))
			expect(u.demographics.urbanization).toBeNull();
		else {
			expect(u.demographics.urbanization).toBeGreaterThanOrEqual(0);
			expect(u.demographics.urbanization).toBeLessThanOrEqual(100);
		}
		for (const link of ref.sources)
			expect(new URL(link.url).protocol).toBe("https:");
		expect(u.demographics.purchasingPower).toBeNull();
		if (u.realEstateAndUtilities.rent)
			expect(
				ref.sources.some(
					(s) =>
						s.url.includes("haiphong.gov.vn") || s.url.includes("hanoi.gov.vn"),
				),
			).toBeTrue();
	}
});
test("official codes, exceptions and point matching stay distinct", () => {
	const find = (code: string) => units.find((u) => u.code === code);
	expect(find("07147")?.reference?.sourceCode).toBe("00071");
	expect(find("06970")?.reference?.sourceCode).toBe("06978");
	expect(find("01147")?.demographics.population).toBe(8016);
	expect(find("30823")?.demographics.population).toBe(18541);
	expect(find("30823")?.reference?.areaKm2).toBe(183.56);
	expect(find("30823")?.demographics.population).not.toBe(
		find("30817")?.demographics.population,
	);
	expect(find("00145")?.demographics.urbanization).toBe(100);
	expect(find("00145")?.economicRole?.vi).toContain("5 chợ");
	expect(find("00145")?.realEstateAndUtilities.rent?.vi).toContain("Bãi đỗ xe");
	expect(find("10804")?.realEstateAndUtilities.rent?.vi).toContain("TPHP017");
	expect(find("10804")?.realEstateAndUtilities.rent?.vi).toContain(
		"đ/m² đất/năm",
	);
	expect(find("10525")?.reference?.demandNote?.vi).toContain("Tết");
	expect(find("21349")?.reference?.demandNote?.vi).toContain("Tết");
	expect(find("00166")?.realEstateAndUtilities.rent).toBeNull();
	expect(units.filter((u) => u.realEstateAndUtilities.rent)).toHaveLength(35);
	const ward = find("00166");
	if (!ward) throw Error("Cầu Giấy");
	expect(ward.demographics).toMatchObject({
		population: 74516,
		density: 19924,
	});
	const wrong = { ...ward, provinceCode: "22", reference: undefined };
	expect(withCommuneReference(wrong)).toBe(wrong);
	const area = getInvestmentAreas({
		name: "Hà Nội",
		id: "01",
		code: "01",
	}).find((u) => u.name.vi === "Khu vực Cầu Giấy");
	if (!area) throw Error("Missing area");
	expect(communeAtPoint(units, area)).toBe(ward);
	expect(communeAtPoint(units, { ...area, id: "GEN-1" })).toBeUndefined();
	expect(
		communeAtPoint(units, { ...area, provinceCode: "22" }),
	).toBeUndefined();
	expect(withCommuneReference(area)).toBe(area);
});

test("unavailable airport keys and zero area do not invalidate the province response", () => {
	const unit = units.find((x) => x.code === "00145");
	if (!unit) throw Error("Missing fixture");
	const row = profiles["01"]["00145"];
	const old = { ...row };
	try {
		Object.assign(row, {
			areaKm2: 0,
			airport: "UNKNOWN",
			airportInside: "UNKNOWN",
		});
		const result = withCommuneReference(unit);
		expect(result.reference?.airportName).toBeNull();
		expect(result.demographics.density).toBeNull();
		expect(result.demographics.population).toBe(old.population);
		expect(result.realEstateAndUtilities.connections).toBeNull();
		expect(JSON.stringify(result)).not.toContain("undefined");
	} finally {
		Reflect.deleteProperty(row, "airportInside");
		Object.assign(row, old);
	}
});
