import { expect, test } from "@playwright/test";
import profiles from "../../data/communes/profiles.json";
import administration from "../../data/sprint1/administration.json";
import type { ProvinceDistrictProfile } from "../../src/features/map/province-districts";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3147";

test("published province lists match the two-level administrative release", async ({
	request,
}) => {
	const res = await request.get(`${base}/api/map/provinces`);
	expect(res.ok()).toBe(true);
	const provinces = (await res.json()).data.features.map(
		(f: { properties: { id: string; code: string } }) => f.properties,
	);
	const codes = administration
		.filter((x) => x.parent === "VN")
		.map((x) => x.code);
	expect(provinces.map((p: { code: string }) => p.code).sort()).toEqual(
		codes.sort(),
	);
	for (const { code, id } of provinces) {
		const r = await request.get(`${base}/api/geographies/${id}/districts`);
		expect(r.ok()).toBe(true);
		const rows: ProvinceDistrictProfile[] = (await r.json()).data;
		const stats: Record<
			string,
			{ population: number; areaKm2: number; airport: string }
		> = profiles[code as keyof typeof profiles];
		expect(
			rows
				.map((x) => [
					x.code,
					x.demographics.population,
					x.reference?.areaKm2,
					x.demographics.density,
					x.reference?.airport,
				])
				.sort(),
		).toEqual(
			Object.entries(stats)
				.map(([key, v]) => [
					key,
					v.population,
					v.areaKm2,
					Math.round(v.population / v.areaKm2),
					v.airport,
				])
				.sort(),
		);
		const expected = administration
			.filter((x) => x.parent === code)
			.map((x) => [x.code, x.name, code, "current"]);
		expect(
			rows
				.map(
					(x: {
						code: string;
						name: { vi: string };
						provinceCode: string;
						scope: string;
					}) => [x.code, x.name.vi, x.provinceCode, x.scope],
				)
				.sort(),
		).toEqual(expected.sort());
	}
});
