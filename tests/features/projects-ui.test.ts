import { expect, test } from "bun:test";
import {
	canEdit,
	canSendRfi,
	criteriaFromForm,
} from "../../src/features/projects/ui-helpers";

test("criteriaFromForm creates numeric and province criteria", () => {
	expect(
		criteriaFromForm({
			minAreaM2: "1200",
			maxBudget: "500000",
			targetProvinces: "Bình Dương, Đồng Nai",
		}),
	).toEqual({
		minAreaM2: 1200,
		maxBudget: 500000,
		targetProvinces: ["Bình Dương", "Đồng Nai"],
	});
});

test("criteriaFromForm omits blank and invalid values", () => {
	expect(
		criteriaFromForm({
			minAreaM2: "-1",
			maxBudget: "",
			targetProvinces: " , ",
		}),
	).toEqual({});
});

test("viewers cannot edit while editors and owners can", () => {
	expect(canEdit("viewer")).toBe(false);
	expect(canEdit("editor")).toBe(true);
	expect(canEdit("owner")).toBe(true);
});

test("only steward editors can send RFIs", () => {
	expect(canSendRfi("owner", "steward")).toBe(true);
	expect(canSendRfi("editor", "steward")).toBe(true);
	expect(canSendRfi("viewer", "steward")).toBe(false);
	expect(canSendRfi("owner", "reviewer")).toBe(false);
	expect(canSendRfi("owner", undefined)).toBe(false);
});

test("portal investors who edit a project can send RFIs; partners cannot", () => {
	expect(canSendRfi("editor", "investor")).toBe(true);
	expect(canSendRfi("viewer", "investor")).toBe(false);
	expect(canSendRfi("owner", "partner")).toBe(false);
});
