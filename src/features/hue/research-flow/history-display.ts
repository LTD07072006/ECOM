import type {
	OutcomeMetricKey,
	OutcomeStatus,
	ShortlistAction,
} from "./decision-log";
import { type FeasibilityStatus, STATUS_LABELS } from "./evaluation";
import type { Locale } from "./types";

type HistoryCode =
	| FeasibilityStatus
	| ShortlistAction
	| OutcomeStatus
	| OutcomeMetricKey;
const labels: Record<Locale, Record<HistoryCode, string>> = {
	vi: {
		...STATUS_LABELS,
		keep: "Giữ",
		defer: "Hoãn",
		reject: "Loại",
		not_opened: "Chưa mở cửa",
		surveyed: "Đã khảo sát",
		operating: "Đang vận hành",
		orders: "Số đơn",
		revenueVnd: "Doanh thu (đ)",
		rentVnd: "Giá thuê (đ)",
		costVnd: "Chi phí (đ)",
	},
	en: {
		unranked_missing_data: "Required data missing",
		priority_survey: "Survey first",
		deferred_capacity: "Deferred due to capacity",
		deferred_constraint: "Deferred due to a constraint",
		shortlisted: "Shortlisted",
		undetermined: "Undetermined",
		keep: "Keep",
		defer: "Defer",
		reject: "Reject",
		not_opened: "Not opened",
		surveyed: "Surveyed",
		operating: "Operating",
		orders: "Orders",
		revenueVnd: "Revenue (VND)",
		rentVnd: "Rent (VND)",
		costVnd: "Cost (VND)",
	},
};

export function historyLabel(code: HistoryCode | null, locale: Locale) {
	return code ? (labels[locale][code] ?? "—") : "—";
}

export function formatHistoryNumber(value: number | null, locale: Locale) {
	return value != null && Number.isFinite(value)
		? value.toLocaleString(locale === "vi" ? "vi-VN" : "en-US", {
				maximumFractionDigits: 2,
			})
		: "—";
}
