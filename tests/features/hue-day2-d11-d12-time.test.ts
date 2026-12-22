import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import {
	compareHueObservationTimestamps,
	parseHueObservedAt,
	parseHueTimeWindow,
	todayVnIsoDate,
	toVnDateOnly,
	vnDayType,
} from "../../src/features/hue/research-flow/date-time";
import { buildVerificationReconciliation } from "../../src/features/hue/research-flow/evaluation";
import { selectObservationMetrics } from "../../src/features/hue/research-flow/evidence-selector";
import {
	loadSurveysFromStorage,
	newerObservation,
	type PrimaryObservation,
	previewSurveysImport,
	primarySurveyStorageKey,
	SURVEY_STORAGE_VERSION,
	saveSurveysToStorage,
	type TrafficCountRecord,
	upsertObservation,
	validateObservation,
} from "../../src/features/hue/research-flow/surveys";

function traffic(
	overrides: Partial<TrafficCountRecord> = {},
): TrafficCountRecord {
	return {
		kind: "traffic",
		id: "t-default",
		researchId: "r-1",
		siteId: "site-a",
		observedAt: "2026-12-22",
		sourceType: "field",
		consentSaved: true,
		timeWindow: "08:00-08:15",
		durationMinutes: 15,
		direction: "Bắc -> Nam",
		standPoint: "Mốc A",
		weather: "Nắng",
		peopleCount: 30,
		...overrides,
	};
}

function customer(overrides: Record<string, unknown> = {}): PrimaryObservation {
	return {
		kind: "customer",
		id: "c-1",
		researchId: "r-1",
		siteId: "site-a",
		observedAt: "2026-12-22",
		sourceType: "field",
		consentSaved: true,
		purpose: "Đi làm",
		weeklyFrequency: 2,
		recentSpendVnd: 35000,
		channel: "in_store",
		tradeoffChoice: "near_35k",
		validCount: 1,
		askedCount: 1,
		samplingMethod: "thuận tiện",
		...overrides,
	} as PrimaryObservation;
}

function makeStorage(initial?: Record<string, string>, throwOnSet?: Error) {
	const store = new Map(Object.entries(initial ?? {}));
	return {
		getItem: (key: string) => store.get(key) ?? null,
		setItem: (key: string, value: string) => {
			if (throwOnSet) throw throwOnSet;
			store.set(key, value);
		},
		peek: (key: string) => store.get(key) ?? null,
	};
}

describe("D11 traffic session ordering and validation", () => {
	test("same-day sessions order by Hue measurement window regardless of input array or IDs", () => {
		const evening = traffic({
			id: "a-evening",
			timeWindow: "18:00–18:15",
			peopleCount: 90,
		});
		const morning = traffic({
			id: "z-morning",
			timeWindow: "08:00–08:15",
			peopleCount: 30,
		});
		expect(newerObservation(evening, morning)).toBe(true);
		expect(newerObservation(morning, evening)).toBe(false);

		for (const rows of [
			[evening, morning],
			[morning, evening],
		]) {
			const summary = selectObservationMetrics(rows, {
				minSample: 5,
			}).trafficSummary;
			expect(summary.sessionCount).toBe(2);
			expect(summary.latestPeopleCount).toBe(90);
			expect(summary.latestDurationMinutes).toBe(15);
			expect(summary.latestRatePerHour).toBe(360);
			expect(summary.latestTimeWindow).toBe("18:00–18:15");
			expect(summary.latestObservedAt).toBe("2026-12-22");
			expect(summary.combinedRatePerHour).toBe(240);
			expect(summary.combinedSessionCount).toBe(2);
			expect(summary.sessions.map((s) => s.id)).toEqual([
				"a-evening",
				"z-morning",
			]);
			expect(summary.sessions[0]?.ratePerHour).toBe(360);
			expect(summary.sessions[1]?.ratePerHour).toBe(120);
		}
	});

	test("editing notes/weather never reorders sessions; 0 people is a measured value", () => {
		const morning = traffic({
			id: "t-early",
			timeWindow: "08:00-08:15",
			peopleCount: 30,
		});
		const evening = traffic({
			id: "t-late",
			timeWindow: "18:00-18:15",
			peopleCount: 0,
			anomalyNote: "Mưa",
		});
		expect(newerObservation(evening, morning)).toBe(true);
		const edited = {
			...evening,
			anomalyNote: "Đã sửa ghi chú",
			weather: "Mát",
		};
		expect(newerObservation(edited, morning)).toBe(true);
		const summary = selectObservationMetrics([edited, morning], {
			minSample: 5,
		}).trafficSummary;
		expect(summary.latestPeopleCount).toBe(0);
		expect(summary.latestRatePerHour).toBe(0);
		expect(summary.latestOrderingAmbiguous).toBe(false);
	});

	test("deleting the evening session restores the morning rate; stable after save/load", () => {
		const morning = traffic({
			id: "m",
			timeWindow: "08:00-08:15",
			peopleCount: 30,
		});
		const evening = traffic({
			id: "e",
			timeWindow: "18:00-18:15",
			peopleCount: 90,
		});
		const storage = makeStorage();
		expect(saveSurveysToStorage([evening, morning], true, storage)).toEqual({
			saved: true,
			count: 2,
		});
		const loaded = loadSurveysFromStorage(storage);
		expect(loaded.status).toBe("ok");
		expect(loaded.records).toHaveLength(2);
		expect(
			selectObservationMetrics(loaded.records, { minSample: 5 }).trafficSummary
				.latestRatePerHour,
		).toBe(360);
		const afterDelete = loaded.records.filter((r) => r.id !== "e");
		const summary = selectObservationMetrics(afterDelete, {
			minSample: 5,
		}).trafficSummary;
		expect(summary.latestPeopleCount).toBe(30);
		expect(summary.latestRatePerHour).toBe(120);
		expect(summary.sessionCount).toBe(1);
	});

	test("undated shifts cannot displace a measured window or make sorting cyclic", () => {
		const am = traffic({ id: "z", peopleCount: 30 });
		const pm = traffic({ id: "a", timeWindow: "18:00-18:15", peopleCount: 90 });
		const unknown = traffic({ id: "m", timeWindow: "sáng" });
		for (const rows of [
			[am, pm, unknown],
			[unknown, pm, am],
			[pm, unknown, am],
		]) {
			const summary = selectObservationMetrics(rows, {
				minSample: 5,
			}).trafficSummary;
			expect(summary.latestOrderingAmbiguous).toBe(true);
			expect(summary.latestRatePerHour).toBe(360);
		}
	});
	test("legacy text time labels and missing durations stay untouched and flagged", () => {
		const payload = JSON.stringify({
			version: SURVEY_STORAGE_VERSION,
			records: [
				{
					kind: "traffic",
					id: "old-morning",
					researchId: "r-1",
					siteId: "site-a",
					observedAt: "2026-11-01",
					sourceType: "field",
					consentSaved: true,
					timeWindow: "buổi sáng",
					direction: "Đông",
					standPoint: "Mốc cũ",
					weather: "Râm",
					peopleCount: 40,
				},
			],
		});
		const storage = makeStorage({ [primarySurveyStorageKey]: payload });
		const loaded = loadSurveysFromStorage(storage);
		expect(loaded.status).toBe("ok");
		expect(loaded.legacyNullDurationCount).toBe(1);
		const row = loaded.records[0] as TrafficCountRecord;
		expect(row.timeWindow).toBe("buổi sáng");
		expect(row.durationMinutes).toBeNull();
		const summary = selectObservationMetrics(loaded.records, {
			minSample: 5,
		}).trafficSummary;
		expect(summary.latestTimeWindow).toBe("buổi sáng");
		expect(summary.latestRatePerHour).toBeNull();
		expect(summary.legacyNullDurationCount).toBe(1);
		expect(summary.latestOrderingAmbiguous).toBe(true);
		expect(storage.peek(primarySurveyStorageKey)).toBe(payload);
	});

	test("new traffic validation enforces valid time, positive matching duration and cross-midnight guidance", () => {
		expect(validateObservation(traffic({ timeWindow: "24:61" })).valid).toBe(
			false,
		);
		const mismatch = validateObservation(
			traffic({ timeWindow: "08:00-08:30", durationMinutes: 15 }),
		);
		expect(mismatch.valid).toBe(false);
		expect(mismatch.errors.join(" ")).toMatch(/duration|durationMinutes/i);

		const ambiguousMidnight = validateObservation(
			traffic({ timeWindow: "22:00-01:00", durationMinutes: 180 }),
		);
		expect(ambiguousMidnight.valid).toBe(false);
		expect(ambiguousMidnight.errors.join(" ")).toMatch(/midnight|nửa đêm/i);

		const explicitMidnight = traffic({
			observedAt: "2026-12-22",
			timeWindow: "2026-12-22 22:00–2026-12-23 00:15",
			durationMinutes: 135,
			peopleCount: 0,
		});
		expect(validateObservation(explicitMidnight).valid).toBe(true);
		const parsed = parseHueTimeWindow(
			explicitMidnight.timeWindow,
			"2026-12-22",
		);
		expect(parsed.validRange).toBe(true);
		expect(parsed.durationMinutes).toBe(135);
		expect(parsed.startDate).toBe("2026-12-22");
		expect(parsed.endDate).toBe("2026-12-23");

		const zeroPeople = upsertObservation(
			[],
			traffic({ id: "zero", peopleCount: 0 }),
		);
		expect(zeroPeople.ok).toBe(true);
		expect(
			upsertObservation([], traffic({ id: "no-dur", durationMinutes: null }))
				.ok,
		).toBe(false);
	});

	test("S1→S2→S3 same record edit uses 360 then 300 without counting as a second session", () => {
		let rows: PrimaryObservation[] = [];
		const s1 = selectObservationMetrics(rows, { minSample: 5 }).trafficSummary;
		expect(s1.latestRatePerHour).toBeNull();
		expect(s1.sessionCount).toBe(0);

		const first = upsertObservation(
			rows,
			traffic({
				id: "a1",
				observedAt: "2026-12-22",
				timeWindow: "08:00-08:15",
				peopleCount: 90,
			}),
		);
		if (!first.ok) throw new Error(first.error);
		rows = first.records;
		const s2 = selectObservationMetrics(rows, { minSample: 5 }).trafficSummary;
		expect(s2.latestRatePerHour).toBe(360);
		expect(s2.sessionCount).toBe(1);

		const second = upsertObservation(
			rows,
			traffic({
				id: "a1",
				observedAt: "2026-12-22",
				timeWindow: "08:00-08:15",
				peopleCount: 75,
			}),
		);
		if (!second.ok) throw new Error(second.error);
		rows = second.records;
		const s3 = selectObservationMetrics(rows, { minSample: 5 }).trafficSummary;
		expect(s3.latestRatePerHour).toBe(300);
		expect(s3.sessionCount).toBe(1);
	});
});

describe("D12 shared Hue date/time rule", () => {
	test("strict calendar and time validation rejects rollover and invalid values", () => {
		expect(parseHueObservedAt("2026-02-30")).toBeNull();
		expect(parseHueObservedAt("2026-02-30T20:30:00+07:00")).toBeNull();
		expect(parseHueObservedAt("2025-02-29")).toBeNull();
		expect(parseHueObservedAt("24:61")).toBeNull();
		expect(parseHueObservedAt("")).toBeNull();
		expect(parseHueObservedAt("2024-02-29")?.date).toBe("2024-02-29");
		expect(toVnDateOnly("2026-02-30")).toBeNull();
		expect(toVnDateOnly("2026-02-30T20:30:00+07:00")).toBeNull();
		expect(toVnDateOnly("2025-02-29")).toBeNull();
		expect(toVnDateOnly("2024-02-29")).toBe("2024-02-29");
		expect(toVnDateOnly("2026-12-22T20:30")).toBe("2026-12-22");
		expect(toVnDateOnly("2026-12-22T18:30:00Z")).toBe("2026-12-23");
		expect(parseHueObservedAt("2026-12-22T20:30")?.instantMs).toBe(
			Date.UTC(2026, 11, 22, 13, 30),
		);
		expect(parseHueObservedAt("2026-12-22T18:30:00Z")?.instantMs).toBe(
			Date.UTC(2026, 11, 22, 18, 30),
		);
		expect(parseHueTimeWindow("24:61").kind).toBe("invalid");
		expect(parseHueTimeWindow("", "2026-12-22").kind).toBe("empty");
		expect(
			validateObservation(customer({ observedAt: "2026-02-30" })).valid,
		).toBe(false);
		expect(
			validateObservation(customer({ observedAt: "2024-02-29" })).valid,
		).toBe(true);
		expect(
			validateObservation(customer({ observedAt: "" })).errors.join(" "),
		).toMatch(/observedAt/i);
	});

	test("same fixture produces identical results in TZ=UTC and TZ=Asia/Ho_Chi_Minh child processes", () => {
		const moduleUrl = pathToFileURL(
			join(
				import.meta.dir,
				"../../src/features/hue/research-flow/date-time.ts",
			),
		).href;
		const script = `
			const m = await import(${JSON.stringify(moduleUrl)});
			const rows = [
				{ id: "b", observedAt: "2026-12-22T20:30", timeWindow: "" },
				{ id: "a", observedAt: "2026-12-22T18:30:00Z", timeWindow: "" },
				{ id: "c", observedAt: "2026-12-23", timeWindow: "18:00-18:15" },
			];
			console.log(JSON.stringify({
				dates: rows.map(r => m.toVnDateOnly(r.observedAt)),
				compare: m.compareHueObservationTimestamps(rows[0].observedAt, rows[1].observedAt),
				today: m.todayVnIsoDate(new Date("2026-12-25T17:00:00Z")),
				dayType: [m.vnDayType("2026-12-25"), m.vnDayType("2026-12-26")],
				window: m.parseHueTimeWindow("18:00-18:15", "2026-12-22").startMs,
				duration: m.calendarDaysBetweenVn("2026-12-22", "2026-12-22T18:30:00Z"),
			}));
		`;
		const outputs = ["UTC", "Asia/Ho_Chi_Minh"].map((tz) => {
			const result = Bun.spawnSync([process.execPath, "-e", script], {
				env: { ...process.env, TZ: tz },
				stdout: "pipe",
				stderr: "pipe",
			});
			if (result.exitCode !== 0) {
				throw new Error(result.stderr.toString());
			}
			return JSON.parse(result.stdout.toString().trim()) as Record<
				string,
				unknown
			>;
		});
		expect(outputs[0]).toEqual(outputs[1]);
		expect(outputs[0]?.dates).toEqual([
			"2026-12-22",
			"2026-12-23",
			"2026-12-23",
		]);
		expect(outputs[0]?.compare).toBe(-1);
		expect(outputs[0]?.today).toBe("2026-12-26");
		expect(outputs[0]?.dayType).toEqual(["weekday", "weekend"]);
		expect(outputs[0]?.duration).toBe(1);
	});

	test("weekday/weekend boundaries and recency use fixed Hue clock, not machine TZ", () => {
		expect(vnDayType("2026-12-25")).toBe("weekday");
		expect(vnDayType("2026-12-26")).toBe("weekend");
		expect(vnDayType("2026-12-27")).toBe("weekend");
		expect(vnDayType("2026-12-25T23:59:59+07:00")).toBe("weekday");
		expect(vnDayType("2026-12-26T00:00:00+07:00")).toBe("weekend");
		expect(vnDayType("2026-12-25T17:00:00Z")).toBe("weekend");
		expect(todayVnIsoDate(new Date("2026-12-25T16:59:59Z"))).toBe("2026-12-25");
		expect(todayVnIsoDate(new Date("2026-12-25T17:00:00Z"))).toBe("2026-12-26");
		const metrics = selectObservationMetrics([traffic({ peopleCount: 30 })], {
			minSample: 5,
			now: new Date("2026-12-25T17:00:00Z"),
		});
		expect(metrics.latestObservedAt).toBe("2026-12-22");
		expect(metrics.recencyDays).toBe(4);
		expect(metrics.trafficSummary.latestObservedAt).toBe("2026-12-22");
	});

	test("storage/import reject invalid dates with reason while preserving raw legacy and unknown version", () => {
		const invalidRaw = JSON.stringify({
			version: SURVEY_STORAGE_VERSION,
			records: [
				traffic({ id: "bad-date", observedAt: "2026-02-30" }),
				customer({ id: "ok", observedAt: "2024-02-29" }),
			],
		});
		const storage = makeStorage({ [primarySurveyStorageKey]: invalidRaw });
		const loaded = loadSurveysFromStorage(storage);
		expect(loaded.status).toBe("ok");
		expect(loaded.records.map((r) => r.id)).toEqual(["ok"]);
		expect(loaded.rejected).toHaveLength(1);
		expect(loaded.rejected[0]?.detail).toMatch(/observedAt/i);
		expect(storage.peek(primarySurveyStorageKey)).toBe(invalidRaw);

		const denied = saveSurveysToStorage([customer()], false, storage);
		expect(denied).toEqual({ saved: false, reason: "no_consent" });
		const quota = saveSurveysToStorage(
			[customer()],
			true,
			makeStorage(
				{
					[primarySurveyStorageKey]: JSON.stringify({
						version: SURVEY_STORAGE_VERSION,
						records: [],
					}),
				},
				new Error("QuotaExceededError"),
			),
		);
		expect(quota).toEqual({ saved: false, reason: "storage_error" });

		const futureRaw = JSON.stringify({ version: 99, records: [] });
		const future = makeStorage({ [primarySurveyStorageKey]: futureRaw });
		expect(loadSurveysFromStorage(future).status).toBe("unknown_version");
		expect(saveSurveysToStorage([customer()], true, future)).toMatchObject({
			saved: false,
			reason: "unknown_version_preserved",
			rawVersion: 99,
		});
		expect(future.peek(primarySurveyStorageKey)).toBe(futureRaw);

		const preview = previewSurveysImport(
			JSON.stringify({
				version: SURVEY_STORAGE_VERSION,
				records: [
					customer({ id: "bad", observedAt: "2025-02-29" }),
					customer({ id: "good", observedAt: "2026-12-22T18:30:00Z" }),
				],
			}),
			[],
		);
		expect(preview.ok).toBe(true);
		expect(preview.toAdd.map((r) => r.id)).toEqual(["good"]);
		expect(preview.rejected).toHaveLength(1);
		expect(preview.rejected[0]?.detail).toMatch(/observedAt/i);
	});

	test("evaluation reconciliation orders observations by shared Hue timestamp rule", () => {
		const rows = buildVerificationReconciliation([
			{
				id: "naive-hue",
				claim: "Quán X",
				mapBasis: "Bản đồ",
				fieldObservation: "Mở",
				observedAt: "2026-12-22T20:30",
				status: "match",
			},
			{
				id: "utc-later",
				claim: "Quán X",
				mapBasis: "Bản đồ",
				fieldObservation: "Đóng",
				observedAt: "2026-12-22T14:00:00Z",
				status: "conflict",
			},
		]);
		expect(rows).toHaveLength(1);
		expect(rows[0]?.id).toBe("utc-later");
		expect(
			compareHueObservationTimestamps(
				"2026-12-22T20:30",
				"2026-12-22T14:00:00Z",
			),
		).toBeLessThan(0);
	});
});
