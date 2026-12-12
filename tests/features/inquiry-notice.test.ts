import { expect, test } from "bun:test";
import {
	INQUIRY_NOTICE_VERSION,
	inquiryPrivacyContact,
} from "../../src/features/inquiries/privacy";
import {
	RETENTION_MONTHS,
	RETENTION_MONTHS_CAP,
	inquiryNoticeCopy,
	noticeVersionLine,
} from "../../src/features/inquiries/notice-copy";
import { UI_LOCALES } from "../../src/lib/i18n/locale";

const copies = UI_LOCALES.map(
	(locale) => [locale, inquiryNoticeCopy[locale]] as const,
);

test("every interface locale carries the full notice", () => {
	for (const [locale, copy] of copies) {
		expect(copy.title.length, locale).toBeGreaterThan(0);
		expect(copy.contactLead, locale).toContain("{controller}");
		expect(copy.contactMissing.length, locale).toBeGreaterThan(0);
		expect(copy.consentLabel.length, locale).toBeGreaterThan(0);
		expect(copy.consentSummary.length, locale).toBeGreaterThan(0);
		expect(copy.consentLinkLabel.length, locale).toBeGreaterThan(0);
		expect(copy.sections.length, locale).toBe(5);
		for (const section of copy.sections) {
			expect(section.heading.length, locale).toBeGreaterThan(0);
			expect(section.body.length, locale).toBeGreaterThan(0);
			for (const paragraph of section.body)
				expect(paragraph.trim().length, locale).toBeGreaterThan(0);
		}
	}
});

test("notice sections keep the same shape in every locale", () => {
	const [firstLocale, first] = copies[0];
	expect(firstLocale).toBe("vi");
	for (const [locale, copy] of copies.slice(1)) {
		expect(
			copy.sections.map(({ body }) => body.length),
			locale,
		).toEqual(first.sections.map(({ body }) => body.length));
	}
});

test("retention copy states the limits the cleanup job enforces", () => {
	expect(RETENTION_MONTHS).toBe(12);
	expect(RETENTION_MONTHS_CAP).toBe(24);
	const expectations: Array<[string, string[]]> = [
		["en", ["12 months", "24 months"]],
		["vi", ["12 tháng", "24 tháng"]],
		["ja", ["12か月", "24か月"]],
		["ko", ["12개월", "24개월"]],
		["zh-Hans", ["12 个月", "24 个月"]],
		["zh-Hant", ["12 個月", "24 個月"]],
	];
	for (const [locale, phrases] of expectations) {
		const copy = inquiryNoticeCopy[locale as keyof typeof inquiryNoticeCopy];
		const retention = copy.sections[3].body.join(" ");
		for (const phrase of phrases) expect(retention, locale).toContain(phrase);
		// The anonymized record keeps the reference, status and places.
		expect(retention.toLowerCase(), locale).toMatch(
			/refer|mã|参照|접수|查询|查詢/,
		);
	}
});

test("the notice keeps the copy contract the browser suite checks", () => {
	expect(inquiryNoticeCopy.en.title).toBe("Inquiry privacy notice");
	expect(inquiryNoticeCopy.en.consentLabel.startsWith("I consent")).toBe(true);
	expect(inquiryNoticeCopy.en.consentLinkLabel).toContain(
		"inquiry privacy notice",
	);
	expect(noticeVersionLine(inquiryNoticeCopy.en)).toContain(
		INQUIRY_NOTICE_VERSION,
	);
	expect(noticeVersionLine(inquiryNoticeCopy.en)).not.toContain("{version}");
	for (const [locale, copy] of copies)
		expect(noticeVersionLine(copy), locale).not.toContain("{version}");
});

test("the current notice has a new version in the public contract", async () => {
	expect(INQUIRY_NOTICE_VERSION).toBe("inquiry-privacy-v3");
	expect(await Bun.file("docs/openapi.yaml").text()).toContain(
		`noticeVersion: {const: ${INQUIRY_NOTICE_VERSION}}`,
	);
});

test("the privacy contact comes only from valid configuration", () => {
	const previous = {
		controller: process.env.INQUIRY_PRIVACY_CONTROLLER,
		email: process.env.INQUIRY_PRIVACY_EMAIL,
	};
	delete process.env.INQUIRY_PRIVACY_CONTROLLER;
	delete process.env.INQUIRY_PRIVACY_EMAIL;
	try {
		expect(inquiryPrivacyContact()).toBeNull();
		process.env.INQUIRY_PRIVACY_CONTROLLER = "Market Entry Office";
		process.env.INQUIRY_PRIVACY_EMAIL = "not-an-email";
		expect(inquiryPrivacyContact()).toBeNull();
		process.env.INQUIRY_PRIVACY_EMAIL = " privacy@example.gov.vn ";
		expect(inquiryPrivacyContact()).toEqual({
			controller: "Market Entry Office",
			email: "privacy@example.gov.vn",
		});
	} finally {
		if (previous.controller === undefined)
			delete process.env.INQUIRY_PRIVACY_CONTROLLER;
		else process.env.INQUIRY_PRIVACY_CONTROLLER = previous.controller;
		if (previous.email === undefined) delete process.env.INQUIRY_PRIVACY_EMAIL;
		else process.env.INQUIRY_PRIVACY_EMAIL = previous.email;
	}
});

test("the dialog restores the light surface it is designed against", async () => {
	const globals = await Bun.file(
		new URL("../../src/app/globals.css", import.meta.url),
	).text();
	const surfaceRule = globals.match(/\.dialog-surface\s*\{[^}]*\}/)?.[0] ?? "";
	// The dialog mounts inside the ink header, which retints the focus ring and
	// text colour; the surface has to put the light values back.
	expect(surfaceRule).toContain("--focus-ring:");
	expect(surfaceRule).toContain("--focus-ring-halo:");
	expect(surfaceRule).toContain("color: var(--text-primary)");

	const shell = await Bun.file(
		new URL("../../src/app/styles/shell.css", import.meta.url),
	).text();
	// A bare descendant selector let the white header button style win over the
	// dialog's own primary action.
	expect(shell).not.toMatch(/\.site-header\s+\.btn-cta/);
	expect(shell).toMatch(/\.site-header-actions\s*>\s*\.btn-cta/);
});
