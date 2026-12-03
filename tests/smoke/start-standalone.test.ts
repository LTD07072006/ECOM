import { describe, expect, test } from "bun:test";
import { parseStartArgs } from "../../scripts/start-standalone";

describe("parseStartArgs", () => {
	test("uses default host and port when flags and env are absent", () => {
		expect(parseStartArgs([], {})).toEqual({
			hostname: "0.0.0.0",
			port: "3000",
		});
	});

	test("falls back to HOSTNAME and PORT from env", () => {
		expect(parseStartArgs([], { HOSTNAME: "127.0.0.1", PORT: "3200" })).toEqual(
			{
				hostname: "127.0.0.1",
				port: "3200",
			},
		);
	});

	test("parses --hostname/-H and --port/-p flag forms", () => {
		expect(
			parseStartArgs(["--hostname", "127.0.0.1", "--port", "3100"], {}),
		).toEqual({
			hostname: "127.0.0.1",
			port: "3100",
		});
		expect(parseStartArgs(["-H", "localhost", "-p", "4000"], {})).toEqual({
			hostname: "localhost",
			port: "4000",
		});
		expect(parseStartArgs(["--hostname=127.0.0.1", "--port=3300"], {})).toEqual(
			{
				hostname: "127.0.0.1",
				port: "3300",
			},
		);
	});
});
