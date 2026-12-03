export const WINDOWS_POSIX_ONLY_SKIP_FILES = new Set([
	"tests/features/schedulers.test.ts",
]);

const RELEASE_REPORT_ERROR =
	"Release suite ran no tests or skipped required tests.";

function readAttr(attrs: string, name: string): string | null {
	const match = new RegExp(`\\b${name}=["']([^"']*)["']`).exec(attrs);
	return match ? match[1] : null;
}

function readIntAttr(attrs: string, name: string): number {
	const raw = readAttr(attrs, name);
	if (raw === null) return 0;
	const parsed = Number.parseInt(raw, 10);
	return Number.isFinite(parsed) ? parsed : 0;
}

function normalizeReportPath(path: string | null): string {
	return path?.replaceAll("\\", "/").replace(/^\.\//, "") ?? "";
}

/**
 * Validates Bun JUnit output for `test:release db` and `test:release workflow`.
 * Non-Windows runs reject any skip; Windows runs only allow POSIX signal tests in schedulers.test.ts.
 */
export function validateReleaseJunitReport(
	xml: string,
	platform: NodeJS.Platform = process.platform,
): { totalTests: number; skippedTests: number } {
	let totalTests = 0;
	let failures = 0;
	let errors = 0;
	let skippedTests = 0;

	const rootMatch = /<testsuites\b([^>]*)>/.exec(xml);
	if (rootMatch) {
		totalTests = readIntAttr(rootMatch[1], "tests");
		failures = readIntAttr(rootMatch[1], "failures");
		errors = readIntAttr(rootMatch[1], "errors");
		skippedTests = readIntAttr(rootMatch[1], "skipped");
	} else {
		for (const match of xml.matchAll(/<testsuite\b([^>]*)>/g)) {
			totalTests += readIntAttr(match[1], "tests");
			failures += readIntAttr(match[1], "failures");
			errors += readIntAttr(match[1], "errors");
			skippedTests += readIntAttr(match[1], "skipped");
		}
	}

	if (totalTests <= 0 || failures > 0 || errors > 0) {
		throw new Error(RELEASE_REPORT_ERROR);
	}

	const hasSkippedTag = /<skipped\b/.test(xml);
	if (platform !== "win32") {
		if (skippedTests > 0 || hasSkippedTag) {
			throw new Error(RELEASE_REPORT_ERROR);
		}
		return { totalTests, skippedTests: 0 };
	}

	if (skippedTests === 0 && !hasSkippedTag) {
		return { totalTests, skippedTests: 0 };
	}

	if (totalTests <= skippedTests) {
		throw new Error(RELEASE_REPORT_ERROR);
	}

	let countedSkipped = 0;
	for (const suite of xml.matchAll(
		/<testsuite\b([^>]*?)(?<!\/)>([\s\S]*?)<\/testsuite>/g,
	)) {
		const suiteAttrs = suite[1];
		const suiteBody = suite[2];
		const suiteSkippedTags = [...suiteBody.matchAll(/<skipped\b/g)].length;
		const suiteSkippedAttr = readIntAttr(suiteAttrs, "skipped");
		if (suiteSkippedTags === 0 && suiteSkippedAttr === 0) continue;

		const suiteFile = normalizeReportPath(
			readAttr(suiteAttrs, "file") ?? readAttr(suiteAttrs, "name"),
		);
		if (
			!WINDOWS_POSIX_ONLY_SKIP_FILES.has(suiteFile) ||
			suiteSkippedTags !== suiteSkippedAttr
		) {
			throw new Error(RELEASE_REPORT_ERROR);
		}
		for (const tc of suiteBody.matchAll(
			/<testcase\b((?:[^>"']|"[^"]*"|'[^']*')*?(?<!\/))>([\s\S]*?)<\/testcase>/g,
		)) {
			if (!/<skipped\b/.test(tc[2])) continue;
			const tcFile = normalizeReportPath(readAttr(tc[1], "file"));
			if (tcFile && !WINDOWS_POSIX_ONLY_SKIP_FILES.has(tcFile)) {
				throw new Error(RELEASE_REPORT_ERROR);
			}
		}
		countedSkipped += suiteSkippedTags;
	}

	const totalSkippedTags = [...xml.matchAll(/<skipped\b/g)].length;
	if (
		countedSkipped === 0 ||
		countedSkipped !== skippedTests ||
		countedSkipped !== totalSkippedTags
	) {
		throw new Error(RELEASE_REPORT_ERROR);
	}

	return { totalTests, skippedTests };
}
