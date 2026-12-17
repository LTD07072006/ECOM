import { describe, expect, test } from "bun:test";
import { hueMapNotice } from "../../src/features/hue/wemap-map";

/**
 * Critique 4.4: the WebGL message and "loading the WeMap basemap" were shown at
 * the same time, and neither offered a retry. The notice is one state line, and
 * a canvas that cannot draw points at the table instead of a load that never ends.
 */
describe("the degraded canvas shows one notice", () => {
	test("a browser without WebGL never also says a basemap is loading", () => {
		const notice = hueMapNotice({
			status: "unsupported",
			basemap: "wemap",
			basemapStatus: "loading",
			fellBack: false,
		});
		expect(notice.canvas).toBe("unsupported");
		expect(notice.basemap).toBeNull();
		expect(notice.retry).toBe(true);
		expect(notice.table).toBe(true);
	});

	test("a failed canvas reports the failure with the same two ways out", () => {
		expect(
			hueMapNotice({
				status: "error",
				basemap: "wemap",
				basemapStatus: "failed",
				fellBack: false,
			}),
		).toEqual({ canvas: "error", basemap: null, retry: true, table: true });
	});

	test("the first paint still says the map is being built, and does not retry itself", () => {
		expect(
			hueMapNotice({
				status: "loading",
				basemap: "wemap",
				basemapStatus: "loading",
				fellBack: false,
			}),
		).toEqual({ canvas: "loading", basemap: null, retry: false, table: false });
	});

	test("a drawing canvas keeps its basemap line, load then failure", () => {
		const at = (basemapStatus: "idle" | "loading" | "failed") =>
			hueMapNotice({
				status: "ready",
				basemap: "wemap",
				basemapStatus,
				fellBack: false,
			});
		expect(at("idle").basemap).toBeNull();
		expect(at("loading").basemap).toBe("loading");
		expect(at("failed").basemap).toBe("failed");
		// The local basemap needs no line at all.
		expect(
			hueMapNotice({
				status: "ready",
				basemap: "local",
				basemapStatus: "failed",
				fellBack: false,
			}).basemap,
		).toBeNull();
	});

	test("a canvas handed to MapLibre reports the fallback, not a WeMap load", () => {
		const notice = hueMapNotice({
			status: "ready",
			basemap: "local",
			basemapStatus: "loading",
			fellBack: true,
		});
		expect(notice.basemap).toBe("fallback");
		expect(notice.canvas).toBeNull();
		expect(notice.retry).toBe(false);
		expect(notice.table).toBe(false);
	});
});
