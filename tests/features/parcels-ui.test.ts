import { expect, test } from "bun:test";
import {
	buildParcelQuery,
	formatArea,
	leaseStatusLabel,
} from "../../src/features/parcels/ui-helpers";

test("buildParcelQuery maps catalog filters to the parcels API", () => {
	expect(
		buildParcelQuery({
			province: "79",
			kind: "land",
			minArea: "5000",
			maxArea: 120000,
			status: "available",
			handoverBefore: "2027-06-30",
		}),
	).toBe(
		"province=79&kind=land&minArea=5000&maxArea=120000&status=available&handoverBefore=2027-06-30",
	);
});

test("buildParcelQuery omits empty values and supports multiple selections", () => {
	expect(
		buildParcelQuery({
			provinceCodes: ["79", "24"],
			kinds: ["factory", "warehouse"],
			leaseStatuses: ["reserved", "leased"],
			minAreaM2: "",
		}),
	).toBe("province=79%2C24&kind=factory%2Cwarehouse&status=reserved%2Cleased");
	expect(buildParcelQuery({})).toBe("");
});

test("parcel labels and areas use the requested locale", () => {
	expect(leaseStatusLabel("available", "vi")).toBe("Còn trống");
	expect(leaseStatusLabel("reserved", "en")).toBe("Reserved");
	expect(formatArea(12500, "vi")).toBe("12.500 m²");
	expect(formatArea(12500, "en")).toBe("12,500 m²");
});
