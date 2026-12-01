import { matchesCriteria } from "../parcels/criteria";
import type {
	LeaseStatus,
	Parcel,
	ParcelSearchCriteria,
} from "../parcels/types";

export type MonitorEvent = {
	kind: "new_matching_parcel" | "lease_status_changed" | "data_release";
	title: string;
	body: string;
	refId: string | null;
	dedupeKey: string;
};

type Search = {
	searchId: string;
	label: string;
	criteria: ParcelSearchCriteria;
};

type ParcelEvent = {
	eventId: string;
	parcelId: string;
	field: string;
	oldValue: string | null;
	newValue: string | null;
};

type Release = {
	releaseId: string;
	label: string;
	affectedProvinceCodes: string[];
};

const leaseStatusLabels: Record<LeaseStatus, string> = {
	available: "Còn trống",
	reserved: "Đã giữ chỗ",
	leased: "Đã cho thuê",
	unknown: "Chưa rõ",
};

function leaseStatus(value: string | null): LeaseStatus {
	switch (value) {
		case "available":
		case "reserved":
		case "leased":
			return value;
		default:
			return "unknown";
	}
}

function parcelLabel(parcel: Parcel): string {
	return `${parcel.parkName} · ${parcel.code}${parcel.isDemo ? " (Dữ liệu thí điểm / mô phỏng)" : ""}`;
}

/** Evaluate monitoring inputs without reading from, or writing to, a database. */
export function evaluateMonitors(input: {
	searches: Search[];
	savedParcelIds: string[];
	parcelEvents: ParcelEvent[];
	parcels: Record<string, Parcel>;
	releases: Release[];
	candidateProvinceCodes: string[];
}): MonitorEvent[] {
	const output: MonitorEvent[] = [];
	const emitted = new Set<string>();
	const savedParcelIds = new Set(input.savedParcelIds);

	const emit = (event: MonitorEvent) => {
		if (emitted.has(event.dedupeKey)) return;
		emitted.add(event.dedupeKey);
		output.push(event);
	};

	for (const event of input.parcelEvents) {
		const parcel = input.parcels[event.parcelId];
		if (!parcel) continue;

		if (event.field === "created") {
			for (const search of input.searches) {
				if (!matchesCriteria(parcel, search.criteria)) continue;
				const label = parcelLabel(parcel);
				emit({
					kind: "new_matching_parcel",
					title: `Lô mới đạt điều kiện: ${label}`,
					body: `Lô ${label} phù hợp với tìm kiếm "${search.label}".`,
					refId: event.parcelId,
					dedupeKey: `new:${search.searchId}:${event.parcelId}`,
				});
			}
			continue;
		}

		if (event.field !== "lease_status") continue;
		const oldStatus = leaseStatus(event.oldValue);
		const newStatus = leaseStatus(event.newValue);
		if (oldStatus === newStatus) continue;

		if (savedParcelIds.has(event.parcelId)) {
			emit({
				kind: "lease_status_changed",
				title: `Tình trạng cho thuê thay đổi: ${leaseStatusLabels[oldStatus]} → ${leaseStatusLabels[newStatus]}`,
				body: `Lô ${parcelLabel(parcel)} đã thay đổi tình trạng cho thuê.`,
				refId: event.parcelId,
				dedupeKey: `lease:${event.eventId}`,
			});
		}

		const oldParcel = { ...parcel, leaseStatus: oldStatus };
		const newParcel = { ...parcel, leaseStatus: newStatus };
		for (const search of input.searches) {
			if (
				matchesCriteria(oldParcel, search.criteria) ||
				!matchesCriteria(newParcel, search.criteria) ||
				!matchesCriteria(parcel, search.criteria)
			)
				continue;
			const label = parcelLabel(parcel);
			emit({
				kind: "new_matching_parcel",
				title: `Lô mới đạt điều kiện: ${label}`,
				body: `Lô ${label} hiện phù hợp với tìm kiếm "${search.label}".`,
				refId: event.parcelId,
				dedupeKey: `new:${search.searchId}:${event.parcelId}`,
			});
		}
	}

	const candidateProvinces = new Set(input.candidateProvinceCodes);
	for (const release of input.releases) {
		const nationwide = release.affectedProvinceCodes.length === 0;
		const affectsCandidate =
			nationwide ||
			release.affectedProvinceCodes.some((code) =>
				candidateProvinces.has(code),
			);
		if (!affectsCandidate) continue;
		emit({
			kind: "data_release",
			title: "Bản phát hành dữ liệu mới ảnh hưởng địa điểm đã lưu",
			body: release.label,
			refId: release.releaseId,
			dedupeKey: `release:${release.releaseId}`,
		});
	}

	return output;
}
