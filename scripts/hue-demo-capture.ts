#!/usr/bin/env bun
/**
 * Captures and checks the Huế demo page for the defence slides (HUE-22 flow).
 *
 * Read-only against the chosen host: it sets only the locale cookie, never signs
 * in, never posts, and sends no secret. Screenshots land in `dist/`
 * (gitignored). Runs against the local production build by default; the parent
 * adds `--base` after deploying.
 *
 *   bun run scripts/hue-demo-capture.ts
 *   bun run scripts/hue-demo-capture.ts --base https://ecommerce-int3506e.tretrauit.me
 *   bun run scripts/hue-demo-capture.ts --base http://127.0.0.1:3417 --out /tmp/shots
 */

import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const flags = new Map<string, string>();
for (let index = 2; index < process.argv.length; index += 1) {
	const value = process.argv[index + 1];
	if (!process.argv[index].startsWith("--") || !value || value.startsWith("--"))
		continue;
	flags.set(process.argv[index].slice(2), value);
	index += 1;
}

const root = join(import.meta.dir, "..");
const base = (
	flags.get("base") ??
	process.env.E2E_BASE_URL ??
	"http://127.0.0.1:3417"
).replace(/\/$/, "");
const executablePath =
	flags.get("chromium") ??
	process.env.E2E_CHROMIUM_PATH ??
	join(homedir(), ".cache/ms-playwright/chromium-1248/chrome-linux64/chrome");
const outDir = flags.get("out") ?? join(root, "dist/hue-demo-capture");

const survey = "107.5756567,16.4691946;107.5954703,16.4695871";
const task = `${base}/hue?industry=cafe&poimode=heat&survey=${survey}&radius=1`;

const failures: string[] = [];
const check = (ok: boolean, message: string) => {
	console.log(`  ${ok ? "ok  " : "FAIL"} ${message}`);
	if (!ok) failures.push(message);
};

mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({
	executablePath,
	args: [
		"--use-gl=angle",
		"--use-angle=swiftshader",
		"--enable-unsafe-swiftshader",
	],
});
try {
	const page = await browser.newPage({
		viewport: { width: 1280, height: 900 },
	});
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: "vi", url: base }]);

	console.log(`demo page ${task}`);
	await page.goto(task, { waitUntil: "domcontentloaded", timeout: 45_000 });
	// The layers are fetched after mount, so readiness is the figures arriving.
	await page.waitForFunction(
		() => {
			const row = document.querySelector(".hue-scope-stats")?.textContent ?? "";
			const market = document.querySelector(".hue-market")?.textContent ?? "";
			return (
				["30.444", "2.935", "968"].every((figure) => row.includes(figure)) &&
				market.includes("Đang vẽ 235 điểm")
			);
		},
		undefined,
		{ timeout: 90_000 },
	);
	const statsText = (
		await page.locator(".hue-scope-stats").innerText()
	).replace(/\s+/g, " ");
	for (const figure of ["30.444", "2.935", "968"])
		check(statsText.includes(figure), `the page shows ${figure}`);
	// The published layers are what the deck quotes; a blank map is a failed run.
	check(
		(await page.locator("#hue-mode").inputValue()) === "heat",
		"the heat mode from the URL is applied",
	);
	check(
		(await page.locator(".hue-market").innerText()).includes(
			"Đang vẽ 235 điểm",
		),
		"the café heat layer shows 235 named points",
	);
	const counts = await page
		.locator(".hue-market-center dl:first-of-type > div:first-child dd")
		.allInnerTexts();
	check(
		counts.slice(0, 2).join(",") === "56,96",
		`both survey centres count 56 and 96 cafés (read ${counts.slice(0, 2).join(",")})`,
	);
	await page.screenshot({
		path: join(outDir, "hue-demo.png"),
		fullPage: true,
	});

	console.log("slides");
	await page.goto(`file://${join(root, "docs/qa/hue-demo.html")}`, {
		waitUntil: "load",
	});
	const firstSlide = await page.locator("section.slide h1").first().innerText();
	check(
		(await page.title()).includes("Huế") &&
			firstSlide === "500 triệu đồng, một quán cà phê: sáu trang, bảy phút",
		`the deck renders its title (${firstSlide})`,
	);
	await page.screenshot({
		path: join(outDir, "hue-demo-slides.png"),
		fullPage: true,
	});
	console.log(`screenshots: ${outDir}`);
} finally {
	await browser.close();
}

if (failures.length) {
	console.error(`\nFAILED: ${failures.length} check(s)`);
	process.exit(1);
}
console.log("\nPASS: demo page and slides captured");
