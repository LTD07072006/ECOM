import { describe, expect, test } from "bun:test";
import { validateReleaseJunitReport } from "../../scripts/release-report";

describe("validateReleaseJunitReport", () => {
	test("passes with zero skipped tests on both linux and win32", () => {
		const xml = `<?xml version="1.0" encoding="UTF-8"?>
<testsuites name="bun test" tests="42" failures="0" skipped="0">
  <testsuite name="tests/api/health.test.ts" file="tests/api/health.test.ts" tests="42" failures="0" skipped="0">
    <testcase name="health" file="tests/api/health.test.ts" assertions="1" />
  </testsuite>
</testsuites>`;
		expect(validateReleaseJunitReport(xml, "linux")).toEqual({
			totalTests: 42,
			skippedTests: 0,
		});
		expect(validateReleaseJunitReport(xml, "win32")).toEqual({
			totalTests: 42,
			skippedTests: 0,
		});
	});

	test("fails when zero tests ran on either platform", () => {
		const xml = `<testsuites tests="0" failures="0" skipped="0"></testsuites>`;
		expect(() => validateReleaseJunitReport(xml, "linux")).toThrow();
		expect(() => validateReleaseJunitReport(xml, "win32")).toThrow();
	});

	test("fails when any failure occurred", () => {
		const xml = `<testsuites tests="10" failures="1" skipped="0"></testsuites>`;
		expect(() => validateReleaseJunitReport(xml, "linux")).toThrow();
		expect(() => validateReleaseJunitReport(xml, "win32")).toThrow();
	});

	test("allows schedulers.test.ts skips on win32 even after self-closing testcases while rejecting on linux", () => {
		const xml = `<?xml version="1.0" encoding="UTF-8"?>
<testsuites name="bun test" tests="378" failures="0" skipped="3">
  <testsuite name="tests\\api\\first.test.ts" file="tests\\api\\first.test.ts" tests="1" failures="0" skipped="0">
    <testcase name="self closing before skipped suite" file="tests\\api\\first.test.ts" />
  </testsuite>
  <testsuite name="tests\\features\\schedulers.test.ts" file="tests\\features\\schedulers.test.ts" tests="3" failures="0" skipped="3">
    <testcase name="retention-scheduler" file="tests\\features\\schedulers.test.ts" line="47"><skipped /></testcase>
    <testcase name="mail-scheduler" file="tests\\features\\schedulers.test.ts" line="47"><skipped /></testcase>
    <testcase name="forwards SIGTERM" file="tests\\features\\schedulers.test.ts" line="79"><skipped /></testcase>
  </testsuite>
  <testsuite name="tests\\api\\health.test.ts" file="tests\\api\\health.test.ts" tests="374" failures="0" skipped="0">
    <testcase name="health" file="tests\\api\\health.test.ts" />
  </testsuite>
</testsuites>`;
		expect(validateReleaseJunitReport(xml, "win32")).toEqual({
			totalTests: 378,
			skippedTests: 3,
		});
		expect(() => validateReleaseJunitReport(xml, "linux")).toThrow();
	});

	test("rejects skipped tests in any other file on both win32 and linux", () => {
		const xml = `<?xml version="1.0" encoding="UTF-8"?>
<testsuites name="bun test" tests="10" failures="0" skipped="1">
  <testsuite name="tests\\db\\database.integration.test.ts" file="tests\\db\\database.integration.test.ts" tests="1" failures="0" skipped="1">
    <testcase name="db check" file="tests\\db\\database.integration.test.ts"><skipped /></testcase>
  </testsuite>
</testsuites>`;
		expect(() => validateReleaseJunitReport(xml, "win32")).toThrow();
		expect(() => validateReleaseJunitReport(xml, "linux")).toThrow();
	});
});
