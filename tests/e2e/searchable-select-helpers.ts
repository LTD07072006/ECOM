import { expect, type Locator, type Page } from "@playwright/test";

type Scope = Page | Locator;

async function press(scope: Scope, key: string) {
	const page = "keyboard" in scope ? scope : scope.page();
	await page.keyboard.press(key);
}

/** Reads the committed value of a searchable select without opening it. */
export function searchable(scope: Scope, name: string | RegExp) {
	return scope.getByRole("combobox", { name });
}

export async function searchableValue(
	scope: Scope,
	name: string | RegExp,
): Promise<string> {
	return (await searchable(scope, name).getAttribute("data-value")) ?? "";
}

/** Opens the list and returns every option's value and label, in list order. */
export async function searchableOptions(
	scope: Scope,
	name: string | RegExp,
): Promise<{ value: string; label: string }[]> {
	const control = searchable(scope, name);
	await control.click();
	const listbox = scope.getByRole("listbox", { name });
	await expect(listbox).toBeVisible();
	const rows = await listbox.getByRole("option").evaluateAll((elements) =>
		elements.map((element) => ({
			value: element.getAttribute("data-value") ?? "",
			label: (element.textContent ?? "").trim(),
		})),
	);
	await press(scope, "Escape");
	return rows;
}

/** Commits an option by its stable value, or by its visible label. */
export async function selectSearchable(
	scope: Scope,
	name: string | RegExp,
	target: { value: string } | { label: string | RegExp },
) {
	const control = searchable(scope, name);
	await control.click();
	const listbox = scope.getByRole("listbox", { name });
	await expect(listbox).toBeVisible();
	if ("value" in target) {
		const index = await listbox
			.getByRole("option")
			.evaluateAll(
				(elements, wanted) =>
					elements.findIndex(
						(element) => element.getAttribute("data-value") === wanted,
					),
				target.value,
			);
		expect(index, `option ${target.value} is offered`).toBeGreaterThanOrEqual(
			0,
		);
		await listbox.getByRole("option").nth(index).click();
	} else {
		await listbox.getByRole("option", { name: target.label }).first().click();
	}
	await expect(scope.getByRole("listbox", { name })).toHaveCount(0);
}
