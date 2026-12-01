import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
	NEW_PROVINCES,
	OLD_PROVINCE_COUNT,
	newProvinceCode,
	oldProvinceKeys,
} from "../../src/features/admin/province-crosswalk-2025";

test("63 old provinces map onto exactly the 34 VN_ADMIN_2025_07 codes", () => {
	expect(oldProvinceKeys()).toHaveLength(OLD_PROVINCE_COUNT);
	const admin = JSON.parse(
		readFileSync("data/sprint1/administration.json", "utf8"),
	) as { code: string; parent: string | null }[];
	const official = admin.filter((a) => a.parent === "VN").map((a) => a.code);
	expect(Object.keys(NEW_PROVINCES).sort()).toEqual(official.sort());
	const targets = new Set(oldProvinceKeys().map((k) => newProvinceCode(k)));
	expect([...targets].sort()).toEqual(official.sort());
});

test("resolves NSO-style and prefixed names", () => {
	expect(newProvinceCode("Bình Dương")).toBe("79");
	expect(newProvinceCode("TP. Hồ Chí Minh")).toBe("79");
	expect(newProvinceCode("Thành phố Hồ Chí Minh")).toBe("79");
	expect(newProvinceCode("Bà Rịa - Vũng Tàu")).toBe("79");
	expect(newProvinceCode("Thừa Thiên Huế")).toBe("46");
	expect(newProvinceCode("Đắk Nông")).toBe("68");
	expect(newProvinceCode("Tỉnh Bắc Giang")).toBe("24");
	expect(newProvinceCode("CẢ NƯỚC")).toBeNull();
	expect(newProvinceCode("Đồng bằng sông Hồng")).toBeNull();
});
