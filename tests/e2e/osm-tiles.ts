import type { Page } from "@playwright/test";

// A decodable PNG keeps tests of a healthy raster fallback independent of DNS.
const tile = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGO49/YdAAVmArpd1dMlAAAAAElFTkSuQmCC",
	"base64",
);

export async function serveOsmTiles(page: Page) {
	await page.route("https://tile.openstreetmap.org/**", (route) =>
		route.fulfill({ contentType: "image/png", body: tile }),
	);
}
