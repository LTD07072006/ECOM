import { expect, test } from "@playwright/test";
import atlas from "../../src/features/hue/demo-cases/atlas-cases.json";
import compare from "../../src/features/hue/demo-cases/compare-cases.json";
import customers from "../../src/features/hue/demo-cases/customers-cases.json";
import fieldwork from "../../src/features/hue/demo-cases/fieldwork-cases.json";
import hue from "../../src/features/hue/demo-cases/hue-cases.json";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
for (const [name, bundle] of Object.entries({
	hue,
	atlas,
	customers,
	compare,
	fieldwork,
})) {
	test(`Guided UX · ${name} presets and master`, async ({ page }) => {
		const errors: string[] = [];
		page.on("pageerror", (error) => errors.push(error.message));
		await page.emulateMedia({ reducedMotion: "reduce" });
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto(`${base}/${name}?lang=vi`);
		const bar = page.locator(`[data-demo-page="${name}"]`);
		const trigger = bar.locator(".hue-demo-bar-trigger");
		await trigger.click();
		const master = bar.locator('[data-master="true"]');
		await expect(master).toBeFocused();
		await page.keyboard.press("Escape");
		await expect(trigger).toBeFocused();
		expect(bundle.cases).toHaveLength(4);
		for (const item of bundle.cases) {
			await trigger.click();
			const choice = bar.locator(`[data-case-id="${item.id}"]`);
			await expect(choice).toContainText(item.title.vi);
			await choice.click();
			await expect(trigger).toHaveAttribute("aria-expanded", "false");
			await expect(trigger).toHaveAttribute("title", item.title.vi);
			if ("scrollToSection" in item.state && item.state.scrollToSection) {
				const target = page.locator(`#${item.state.scrollToSection}`);
				await expect(target).toBeVisible();
				if (name === "atlas")
					await expect(target.locator("..")).toHaveJSProperty("open", true);
				if (item.id.startsWith("fieldwork-f05"))
					await expect(target).toHaveJSProperty("open", true);
			}
			if ("sectionFilter" in item.state && item.state.sectionFilter)
				await expect(page.locator("#hue-section-filter")).toHaveValue(
					item.state.sectionFilter,
				);
			await trigger.click();
			await expect(choice).toHaveAttribute("aria-pressed", "true");
			await page.keyboard.press("Escape");
		}
		await trigger.click();
		await master.click();
		await expect(trigger).toHaveAttribute("aria-expanded", "false");
		await page.goto(
			`${base}/${name === "customers" ? "compare" : "customers"}?lang=vi`,
		);
		await page.locator(".hue-demo-bar-trigger").click();
		await expect(page.locator('[data-master="true"]')).toHaveAttribute(
			"aria-pressed",
			"true",
		);
		expect(errors).toEqual([]);
	});
}
