import { expect, test } from "bun:test";
import { INQUIRY_NOTICE_VERSION } from "../../src/features/inquiries/privacy";
import { VIETNAM_REPORT_TIME_ZONE } from "../../src/features/inquiries/reporting";
import { inquirySubmissionSchema } from "../../src/features/inquiries/validation";
import { observeApi } from "../../src/lib/api-operations";

test("optionalText normalizes blank strings from FormData into undefined", () => {
	const parsed = inquirySubmissionSchema.parse({
		email: "investor@example.test",
		message: "Looking for industrial park context in Hai Phong.",
		name: "",
		organization: "   ",
		country: "",
		sector: "",
		geographyIds: [],
		consent: true,
		noticeVersion: INQUIRY_NOTICE_VERSION,
		honeypot: "",
	});
	expect(parsed.name).toBeUndefined();
	expect(parsed.organization).toBeUndefined();
	expect(parsed.country).toBeUndefined();
	expect(parsed.sector).toBeUndefined();
});

test("notifications flush uses advisory lock instead of holding a DB transaction across HTTP calls", async () => {
	const source = await Bun.file(
		"src/features/inquiries/notifications.ts",
	).text();
	expect(source).toContain("pg_try_advisory_lock");
	expect(source).toContain("pg_advisory_unlock");
	expect(source).not.toContain("sql.begin(");
});

test("snapshot creation defaults timeZone to Asia/Ho_Chi_Minh", async () => {
	const snapshotsSource = await Bun.file(
		"src/features/inquiries/snapshots.ts",
	).text();
	expect(VIETNAM_REPORT_TIME_ZONE).toBe("Asia/Ho_Chi_Minh");
	expect(snapshotsSource).toContain(
		"input.timeZone ?? VIETNAM_REPORT_TIME_ZONE",
	);
});

test("observeApi logs structured api_error with code and without message on 503 when NODE_ENV !== test", async () => {
	const env = process.env as Record<string, string | undefined>;
	const originalNodeEnv = env.NODE_ENV;
	const originalError = console.error;
	const originalInfo = console.info;
	const errorLogs: unknown[][] = [];
	try {
		console.error = (...args: unknown[]) => {
			errorLogs.push(args);
		};
		console.info = () => {};

		env.NODE_ENV = "development";
		const sqlError = Object.assign(
			new Error("duplicate key for investor@example.test"),
			{ code: "23505", detail: "Key (email)=(investor@example.test) exists." },
		);
		const sqlResponse = await observeApi(
			"health",
			new Request("http://localhost/api/health"),
			async () => {
				throw sqlError;
			},
		);
		expect(sqlResponse.status).toBe(503);
		expect(errorLogs).toHaveLength(1);
		const sqlLine = String(errorLogs[0][0]);
		expect(sqlLine).not.toContain("investor@example.test");
		expect(sqlLine).not.toContain("duplicate key");
		expect(JSON.parse(sqlLine)).toEqual({
			event: "api_error",
			route: "health",
			code: "23505",
		});

		errorLogs.length = 0;
		const plainResponse = await observeApi(
			"health",
			new Request("http://localhost/api/health"),
			async () => {
				throw new TypeError("sensitive PII detail");
			},
		);
		expect(plainResponse.status).toBe(503);
		expect(errorLogs).toHaveLength(1);
		const plainLine = String(errorLogs[0][0]);
		expect(plainLine).not.toContain("sensitive PII detail");
		expect(JSON.parse(plainLine)).toEqual({
			event: "api_error",
			route: "health",
			code: "TypeError",
		});

		errorLogs.length = 0;
		env.NODE_ENV = "test";
		const silentResponse = await observeApi(
			"health",
			new Request("http://localhost/api/health"),
			async () => {
				throw new Error("should not log in test env");
			},
		);
		expect(silentResponse.status).toBe(503);
		expect(errorLogs).toHaveLength(0);
	} finally {
		console.error = originalError;
		console.info = originalInfo;
		if (originalNodeEnv === undefined) delete env.NODE_ENV;
		else env.NODE_ENV = originalNodeEnv;
	}
});
