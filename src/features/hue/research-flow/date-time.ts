/**
 * Shared Hue (Asia/Ho_Chi_Minh) calendar and observation-time rules.
 *
 * Pure module: no DOM, no storage, no network, no machine-timezone reliance.
 * Convention:
 * - `YYYY-MM-DD` is a Hue calendar date and stays that date everywhere.
 * - Datetimes with an explicit offset (`Z`, `+07:00`, ...) convert to Hue time.
 * - Datetimes without an offset are Hue local wall-clock time (UTC+07:00).
 */

export const VN_TIME_ZONE = "Asia/Ho_Chi_Minh";
export const VN_UTC_OFFSET_MINUTES = 7 * 60;

const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATETIME_RE =
	/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|z|[+-]\d{2}:?\d{2})?$/;

export type ParsedHueTimestamp = {
	kind: "date_only" | "datetime";
	/** Calendar date in Asia/Ho_Chi_Minh. */
	date: string;
	hasExplicitTime: boolean;
	instantMs: number | null;
	hasExplicitOffset: boolean;
};

function pad(value: number, length = 2): string {
	return String(value).padStart(length, "0");
}

export function isValidCalendarDate(
	year: number,
	month: number,
	day: number,
): boolean {
	if (
		!Number.isInteger(year) ||
		!Number.isInteger(month) ||
		!Number.isInteger(day)
	) {
		return false;
	}
	if (month < 1 || month > 12 || day < 1 || day > 31) return false;
	const check = new Date(Date.UTC(year, month - 1, day));
	return (
		check.getUTCFullYear() === year &&
		check.getUTCMonth() === month - 1 &&
		check.getUTCDate() === day
	);
}

function parseDateParts(
	yearRaw: string,
	monthRaw: string,
	dayRaw: string,
): { year: number; month: number; day: number; date: string } | null {
	const year = Number(yearRaw);
	const month = Number(monthRaw);
	const day = Number(dayRaw);
	if (!isValidCalendarDate(year, month, day)) return null;
	return { year, month, day, date: `${yearRaw}-${monthRaw}-${dayRaw}` };
}

function parseDateString(date: string) {
	const match = DATE_ONLY_RE.exec(date);
	if (!match) return null;
	return parseDateParts(match[1], match[2], match[3]);
}

function parseClockParts(
	hourRaw: string,
	minuteRaw: string,
	secondRaw?: string,
): { hour: number; minute: number; second: number } | null {
	const hour = Number(hourRaw);
	const minute = Number(minuteRaw);
	const second = secondRaw === undefined ? 0 : Number(secondRaw);
	if (
		!Number.isInteger(hour) ||
		!Number.isInteger(minute) ||
		!Number.isInteger(second) ||
		hour < 0 ||
		hour > 23 ||
		minute < 0 ||
		minute > 59 ||
		second < 0 ||
		second > 59
	) {
		return null;
	}
	return { hour, minute, second };
}

function formatDateFromMs(instantMs: number): string {
	// Vietnam has observed UTC+07:00 without DST since 1975.
	const shifted = new Date(instantMs + VN_UTC_OFFSET_MINUTES * 60_000);
	return `${pad(shifted.getUTCFullYear(), 4)}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`;
}

function parseOffsetMinutes(offsetRaw: string): number | null {
	if (offsetRaw === "Z" || offsetRaw === "z") return 0;
	const match = /^([+-])(\d{2}):?(\d{2})$/.exec(offsetRaw);
	if (!match) return null;
	const hours = Number(match[2]);
	const minutes = Number(match[3]);
	if (hours > 23 || minutes > 59) return null;
	const sign = match[1] === "-" ? -1 : 1;
	return sign * (hours * 60 + minutes);
}

export function parseHueObservedAt(
	raw: string | null | undefined,
): ParsedHueTimestamp | null {
	if (typeof raw !== "string") return null;
	const trimmed = raw.trim();
	if (!trimmed) return null;

	const dateOnly = DATE_ONLY_RE.exec(trimmed);
	if (dateOnly) {
		const parts = parseDateParts(dateOnly[1], dateOnly[2], dateOnly[3]);
		if (!parts) return null;
		return {
			kind: "date_only",
			date: parts.date,
			hasExplicitTime: false,
			instantMs: null,
			hasExplicitOffset: false,
		};
	}

	const match = DATETIME_RE.exec(trimmed);
	if (!match) return null;
	const parts = parseDateParts(match[1], match[2], match[3]);
	if (!parts) return null;
	const clock = parseClockParts(match[4], match[5], match[6]);
	if (!clock) return null;
	const fraction = match[7] ? Number(`0.${match[7]}`) * 1000 : 0;
	const offsetRaw = match[8];
	const hasExplicitOffset = offsetRaw !== undefined;
	const offsetMinutes = hasExplicitOffset
		? parseOffsetMinutes(offsetRaw as string)
		: VN_UTC_OFFSET_MINUTES;
	if (offsetMinutes === null) return null;

	const localAsUtc = Date.UTC(
		parts.year,
		parts.month - 1,
		parts.day,
		clock.hour,
		clock.minute,
		clock.second,
		Math.floor(fraction),
	);
	const instantMs = localAsUtc - offsetMinutes * 60_000;
	return {
		kind: "datetime",
		date: formatDateFromMs(instantMs),
		hasExplicitTime: true,
		instantMs,
		hasExplicitOffset,
	};
}

export function parseHueCalendarDate(
	raw: string | null | undefined,
): string | null {
	if (typeof raw !== "string") return null;
	const match = DATE_ONLY_RE.exec(raw.trim());
	if (!match) return null;
	return parseDateParts(match[1], match[2], match[3])?.date ?? null;
}

export function isValidHueObservedAt(raw: string | null | undefined): boolean {
	return parseHueObservedAt(raw) !== null;
}

export function toVnDateOnly(raw: string | null | undefined): string | null {
	const parsed = parseHueObservedAt(raw);
	return parsed ? parsed.date : null;
}

/** Current calendar date (YYYY-MM-DD) in Asia/Ho_Chi_Minh timezone. */
export function todayVnIsoDate(now: Date = new Date()): string {
	return formatDateFromMs(now.getTime());
}

export function calendarDaysBetweenVn(
	fromIso: string,
	toIso: string,
): number | null {
	const fromDate = toVnDateOnly(fromIso);
	const toDate = toVnDateOnly(toIso);
	if (!fromDate || !toDate) return null;
	const fromMs = Date.UTC(
		Number(fromDate.slice(0, 4)),
		Number(fromDate.slice(5, 7)) - 1,
		Number(fromDate.slice(8, 10)),
	);
	const toMs = Date.UTC(
		Number(toDate.slice(0, 4)),
		Number(toDate.slice(5, 7)) - 1,
		Number(toDate.slice(8, 10)),
	);
	return Math.round((toMs - fromMs) / 86_400_000);
}

export function vnDayType(
	raw: string | null | undefined,
): "weekday" | "weekend" | null {
	const date = toVnDateOnly(raw);
	if (!date) return null;
	const day = new Date(
		Date.UTC(
			Number(date.slice(0, 4)),
			Number(date.slice(5, 7)) - 1,
			Number(date.slice(8, 10)),
		),
	).getUTCDay();
	return day === 0 || day === 6 ? "weekend" : "weekday";
}

export type HueTimeWindowReason =
	| "none"
	| "missing_time_window"
	| "invalid_time"
	| "invalid_date"
	| "start_date_mismatch"
	| "cross_midnight_ambiguous"
	| "zero_length_window"
	| "end_before_start"
	| "legacy_single_time"
	| "legacy_text_label";

export type ParsedHueTimeWindow = {
	kind: "range" | "single_time" | "text_label" | "invalid" | "empty";
	validRange: boolean;
	startMs: number | null;
	endMs: number | null;
	startDate: string | null;
	endDate: string | null;
	startTime: string | null;
	endTime: string | null;
	durationMinutes: number | null;
	hasExplicitDate: boolean;
	crossesMidnight: boolean;
	reason: HueTimeWindowReason;
	display: string;
};

function hueLocalMs(date: string, hour: number, minute: number): number | null {
	const parts = DATE_ONLY_RE.exec(date);
	if (!parts) return null;
	const parsedDate = parseDateParts(parts[1], parts[2], parts[3]);
	if (!parsedDate) return null;
	return (
		Date.UTC(
			parsedDate.year,
			parsedDate.month - 1,
			parsedDate.day,
			hour,
			minute,
		) -
		VN_UTC_OFFSET_MINUTES * 60_000
	);
}

function addDaysToDate(date: string, days: number): string | null {
	const parts = DATE_ONLY_RE.exec(date);
	if (!parts) return null;
	const parsedDate = parseDateParts(parts[1], parts[2], parts[3]);
	if (!parsedDate) return null;
	const shifted = new Date(
		Date.UTC(parsedDate.year, parsedDate.month - 1, parsedDate.day + days),
	);
	return `${pad(shifted.getUTCFullYear(), 4)}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`;
}

function normalizeWindowText(raw: string): string {
	return raw
		.trim()
		.replace(/[\u2010-\u2015\u2212]/g, "-")
		.replace(/\s+/g, " ");
}

function emptyWindow(raw: string): ParsedHueTimeWindow {
	return {
		kind: "empty",
		validRange: false,
		startMs: null,
		endMs: null,
		startDate: null,
		endDate: null,
		startTime: null,
		endTime: null,
		durationMinutes: null,
		hasExplicitDate: false,
		crossesMidnight: false,
		reason: "missing_time_window",
		display: raw.trim(),
	};
}

function invalidWindow(
	raw: string,
	reason: HueTimeWindowReason,
): ParsedHueTimeWindow {
	return {
		kind: "invalid",
		validRange: false,
		startMs: null,
		endMs: null,
		startDate: null,
		endDate: null,
		startTime: null,
		endTime: null,
		durationMinutes: null,
		hasExplicitDate: false,
		crossesMidnight: false,
		reason,
		display: raw.trim(),
	};
}

export function parseHueTimeWindow(
	raw: string | null | undefined,
	observedDate?: string | null,
): ParsedHueTimeWindow {
	if (typeof raw !== "string" || raw.trim().length === 0) {
		return emptyWindow(raw ?? "");
	}
	const text = normalizeWindowText(raw);
	const observed =
		observedDate === null || observedDate === undefined
			? null
			: (parseHueCalendarDate(observedDate) ?? toVnDateOnly(observedDate));

	const explicitRange =
		/^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?\s*(?:-|\/|to|đến)\s*(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/i.exec(
			text,
		);
	if (explicitRange) {
		const startDay = parseDateString(explicitRange[1]);
		const endDay = parseDateString(explicitRange[5]);
		const startClock = parseClockParts(
			explicitRange[2],
			explicitRange[3],
			explicitRange[4],
		);
		const endClock = parseClockParts(
			explicitRange[6],
			explicitRange[7],
			explicitRange[8],
		);
		if (!startDay || !endDay) return invalidWindow(raw, "invalid_date");
		if (!startClock || !endClock) return invalidWindow(raw, "invalid_time");
		if (observed && observed !== startDay.date) {
			return invalidWindow(raw, "start_date_mismatch");
		}
		const startMs = hueLocalMs(
			startDay.date,
			startClock.hour,
			startClock.minute,
		);
		const endMs = hueLocalMs(endDay.date, endClock.hour, endClock.minute);
		if (startMs === null || endMs === null) {
			return invalidWindow(raw, "invalid_date");
		}
		if (endMs <= startMs) {
			return {
				...invalidWindow(raw, "end_before_start"),
				startDate: startDay.date,
				endDate: endDay.date,
				startTime: `${pad(startClock.hour)}:${pad(startClock.minute)}`,
				endTime: `${pad(endClock.hour)}:${pad(endClock.minute)}`,
			};
		}
		const durationMinutes = Math.round((endMs - startMs) / 60_000);
		return {
			kind: "range",
			validRange: true,
			startMs,
			endMs,
			startDate: startDay.date,
			endDate: endDay.date,
			startTime: `${pad(startClock.hour)}:${pad(startClock.minute)}`,
			endTime: `${pad(endClock.hour)}:${pad(endClock.minute)}`,
			durationMinutes,
			hasExplicitDate: true,
			crossesMidnight: startDay.date !== endDay.date,
			reason: "none",
			display: text,
		};
	}

	const nextDayRange =
		/^(\d{2}):(\d{2})\s*-\s*(\d{2}):(\d{2})\s*\(\+\s*1\s*(?:d|day|ngày)\s*\)$/i.exec(
			text,
		) ?? /^(\d{2}):(\d{2})\s*-\s*(\d{2}):(\d{2})\s*\+1d?$/i.exec(text);
	if (nextDayRange) {
		const startClock = parseClockParts(nextDayRange[1], nextDayRange[2]);
		const endClock = parseClockParts(nextDayRange[3], nextDayRange[4]);
		if (!startClock || !endClock) return invalidWindow(raw, "invalid_time");
		if (!observed) {
			return {
				...invalidWindow(raw, "invalid_date"),
				startTime: `${pad(startClock.hour)}:${pad(startClock.minute)}`,
				endTime: `${pad(endClock.hour)}:${pad(endClock.minute)}`,
				durationMinutes:
					(endClock.hour * 60 +
						endClock.minute +
						24 * 60 -
						(startClock.hour * 60 + startClock.minute)) %
					(24 * 60),
				crossesMidnight: true,
			};
		}
		const endDate = addDaysToDate(observed, 1);
		if (!endDate) return invalidWindow(raw, "invalid_date");
		const startMs = hueLocalMs(observed, startClock.hour, startClock.minute);
		const endMs = hueLocalMs(endDate, endClock.hour, endClock.minute);
		if (startMs === null || endMs === null) {
			return invalidWindow(raw, "invalid_date");
		}
		if (endMs <= startMs) {
			return invalidWindow(raw, "zero_length_window");
		}
		return {
			kind: "range",
			validRange: true,
			startMs,
			endMs,
			startDate: observed,
			endDate,
			startTime: `${pad(startClock.hour)}:${pad(startClock.minute)}`,
			endTime: `${pad(endClock.hour)}:${pad(endClock.minute)}`,
			durationMinutes: Math.round((endMs - startMs) / 60_000),
			hasExplicitDate: true,
			crossesMidnight: true,
			reason: "none",
			display: text,
		};
	}

	const sameDayRange =
		/^(\d{2}):(\d{2})\s*(?:-|to|đến)\s*(\d{2}):(\d{2})$/.exec(text);
	if (sameDayRange) {
		const startClock = parseClockParts(sameDayRange[1], sameDayRange[2]);
		const endClock = parseClockParts(sameDayRange[3], sameDayRange[4]);
		if (!startClock || !endClock) return invalidWindow(raw, "invalid_time");
		const startMinutes = startClock.hour * 60 + startClock.minute;
		const endMinutes = endClock.hour * 60 + endClock.minute;
		if (endMinutes === startMinutes) {
			return {
				...invalidWindow(raw, "zero_length_window"),
				startTime: `${pad(startClock.hour)}:${pad(startClock.minute)}`,
				endTime: `${pad(endClock.hour)}:${pad(endClock.minute)}`,
			};
		}
		if (endMinutes < startMinutes) {
			return {
				...invalidWindow(raw, "cross_midnight_ambiguous"),
				startTime: `${pad(startClock.hour)}:${pad(startClock.minute)}`,
				endTime: `${pad(endClock.hour)}:${pad(endClock.minute)}`,
				crossesMidnight: true,
			};
		}
		const durationMinutes = endMinutes - startMinutes;
		const startMs = observed
			? hueLocalMs(observed, startClock.hour, startClock.minute)
			: null;
		const endMs = observed
			? hueLocalMs(observed, endClock.hour, endClock.minute)
			: null;
		return {
			kind: "range",
			validRange: true,
			startMs,
			endMs,
			startDate: observed,
			endDate: observed,
			startTime: `${pad(startClock.hour)}:${pad(startClock.minute)}`,
			endTime: `${pad(endClock.hour)}:${pad(endClock.minute)}`,
			durationMinutes,
			hasExplicitDate: false,
			crossesMidnight: false,
			reason: "none",
			display: text,
		};
	}

	const singleTime = /^(\d{2}):(\d{2})$/.exec(text);
	if (singleTime) {
		const clock = parseClockParts(singleTime[1], singleTime[2]);
		if (!clock) return invalidWindow(raw, "invalid_time");
		const startMs = observed
			? hueLocalMs(observed, clock.hour, clock.minute)
			: null;
		return {
			kind: "single_time",
			validRange: false,
			startMs,
			endMs: null,
			startDate: observed,
			endDate: null,
			startTime: `${pad(clock.hour)}:${pad(clock.minute)}`,
			endTime: null,
			durationMinutes: null,
			hasExplicitDate: false,
			crossesMidnight: false,
			reason: "legacy_single_time",
			display: text,
		};
	}

	// Reject malformed clock-like strings (e.g. 24:61-25:00) instead of
	// misclassifying them as legacy text labels.
	if (
		/\d/.test(text) &&
		/^\s*[\d:\s-]+(?:\+1\s*(?:d|day|ngày))?\s*$/i.test(text)
	) {
		return invalidWindow(raw, "invalid_time");
	}

	return {
		kind: "text_label",
		validRange: false,
		startMs: null,
		endMs: null,
		startDate: null,
		endDate: null,
		startTime: null,
		endTime: null,
		durationMinutes: null,
		hasExplicitDate: false,
		crossesMidnight: false,
		reason: "legacy_text_label",
		display: text,
	};
}

export type ObservationTimeInfo = {
	date: string | null;
	instantMs: number | null;
	precision: "instant" | "date" | "invalid";
	basis:
		| "observed_timestamp"
		| "measurement_window_start"
		| "date_only"
		| "invalid";
	window: ParsedHueTimeWindow;
};

export function getObservationTimeInfo(record: {
	observedAt: string;
	timeWindow?: string | null;
}): ObservationTimeInfo {
	const observed = parseHueObservedAt(record.observedAt);
	const window = parseHueTimeWindow(
		record.timeWindow ?? "",
		observed?.date ?? null,
	);
	if (!observed) {
		return {
			date: null,
			instantMs: null,
			precision: "invalid",
			basis: "invalid",
			window,
		};
	}
	if (observed.kind === "datetime" && observed.instantMs !== null) {
		return {
			date: observed.date,
			instantMs: observed.instantMs,
			precision: "instant",
			basis: "observed_timestamp",
			window,
		};
	}
	if (
		record.timeWindow !== undefined &&
		record.timeWindow !== null &&
		(window.kind === "range" || window.kind === "single_time") &&
		window.startMs !== null
	) {
		return {
			date: window.startDate ?? observed.date,
			instantMs: window.startMs,
			precision: "instant",
			basis: "measurement_window_start",
			window,
		};
	}
	return {
		date: observed.date,
		instantMs: null,
		precision: "date",
		basis: "date_only",
		window,
	};
}

/**
 * Negative when `a` is older, positive when `a` is newer, 0 when identical.
 * Primary ordering is the actual Hue observation time; exact ties fall back to
 * stable ID only. Date-only values never pretend to be 00:00.
 */
export function compareObservationOrder(
	a: { id: string; observedAt: string; timeWindow?: string | null },
	b: { id: string; observedAt: string; timeWindow?: string | null },
): number {
	const ai = getObservationTimeInfo(a);
	const bi = getObservationTimeInfo(b);
	if (ai.date !== bi.date) {
		if (ai.date === null) return -1;
		if (bi.date === null) return 1;
		const byDate = ai.date.localeCompare(bi.date);
		if (byDate !== 0) return byDate;
	}
	if (ai.instantMs !== null && bi.instantMs !== null) {
		if (ai.instantMs !== bi.instantMs) return ai.instantMs - bi.instantMs;
	}
	// Prefer the last *known* time on a mixed day; callers flag uncertainty.
	if (ai.instantMs === null && bi.instantMs !== null) return -1;
	if (ai.instantMs !== null && bi.instantMs === null) return 1;
	return a.id.localeCompare(b.id);
}

export function compareHueObservationTimestamps(
	a: string | null | undefined,
	b: string | null | undefined,
): number {
	const ai = parseHueObservedAt(a);
	const bi = parseHueObservedAt(b);
	if (!ai && !bi) return 0;
	if (!ai) return -1;
	if (!bi) return 1;
	if (ai.date !== bi.date) return ai.date.localeCompare(bi.date);
	if (ai.instantMs !== null && bi.instantMs !== null) {
		return ai.instantMs - bi.instantMs;
	}
	if (ai.instantMs !== null) return 1;
	if (bi.instantMs !== null) return -1;
	return 0;
}
