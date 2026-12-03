"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useLocale } from "../../lib/i18n/provider";
import type { ParcelSearchCriteria } from "../parcels/types";
import { describeCriteria } from "./ui-helpers";

type Notification = {
	id: string;
	kind: string;
	title: string;
	body: string;
	refId: string | null;
	createdAt: string;
	readAt: string | null;
};
type SavedSearch = {
	id: string;
	label: string;
	criteria: ParcelSearchCriteria;
	lastEvaluatedAt: string | null;
};
type FormState = {
	label: string;
	provinceCodes: string;
	kind: string;
	minAreaM2: string;
	maxAreaM2: string;
	leaseStatus: string;
	handoverBefore: string;
};
const initialForm: FormState = {
	label: "",
	provinceCodes: "",
	kind: "",
	minAreaM2: "",
	maxAreaM2: "",
	leaseStatus: "",
	handoverBefore: "",
};
const copy = {
	vi: {
		title: "Thông báo dự án",
		note: "Theo dõi thay đổi về lô đất và dữ liệu trong dự án.",
		email: "Nhận thông báo qua email tài khoản",
		emailOffline: "Nơi triển khai này chưa cấu hình dịch vụ gửi email.",
		emailError: "Không lưu được tùy chọn email.",
		loading: "Đang tải…",
		error: "Không thể tải thông báo.",
		empty: "Chưa có thông báo.",
		unread: "chưa đọc",
		markRead: "Đánh dấu đã đọc",
		markAll: "Đánh dấu tất cả đã đọc",
		check: "Kiểm tra ngay",
		checking: "Đang kiểm tra…",
		created: "thông báo mới",
		saved: "Tìm kiếm đã lưu",
		noSaved: "Chưa có tìm kiếm đã lưu.",
		remove: "Xóa",
		newSearch: "Lưu tìm kiếm",
		label: "Tên tìm kiếm",
		province: "Mã tỉnh (cách nhau bằng dấu phẩy)",
		kind: "Loại lô",
		areaMin: "Diện tích tối thiểu (m²)",
		areaMax: "Diện tích tối đa (m²)",
		status: "Tình trạng",
		handover: "Bàn giao trước",
		all: "Tất cả",
		land: "Đất",
		factory: "Nhà xưởng",
		warehouse: "Kho",
		available: "Còn trống",
		reserved: "Đã giữ chỗ",
		leased: "Đã cho thuê",
		unknown: "Chưa rõ",
		save: "Lưu",
		invalid: "Vui lòng kiểm tra thông tin tìm kiếm.",
		saveError: "Không thể lưu tìm kiếm.",
	},
	en: {
		title: "Project notifications",
		note: "Follow parcel and data changes in this project.",
		email: "Email updates to my account",
		emailOffline: "This deployment has not configured email delivery.",
		emailError: "Could not save your email preference.",
		loading: "Loading…",
		error: "Could not load notifications.",
		empty: "No notifications yet.",
		unread: "unread",
		markRead: "Mark as read",
		markAll: "Mark all as read",
		check: "Check now",
		checking: "Checking…",
		created: "new notifications",
		saved: "Saved searches",
		noSaved: "No saved searches yet.",
		remove: "Delete",
		newSearch: "Save a search",
		label: "Search name",
		province: "Province codes (comma separated)",
		kind: "Parcel type",
		areaMin: "Minimum area (m²)",
		areaMax: "Maximum area (m²)",
		status: "Lease status",
		handover: "Handover before",
		all: "All",
		land: "Land",
		factory: "Factory",
		warehouse: "Warehouse",
		available: "Available",
		reserved: "Reserved",
		leased: "Leased",
		unknown: "Unknown",
		save: "Save",
		invalid: "Please check the search criteria.",
		saveError: "Could not save the search.",
	},
} as const;
function kindLabel(kind: string, locale: "vi" | "en") {
	const labels = {
		vi: {
			new_matching_parcel: "Lô mới đạt điều kiện",
			lease_status_changed: "Thay đổi tình trạng cho thuê",
			data_release: "Bản phát hành dữ liệu mới",
		},
		en: {
			new_matching_parcel: "New matching parcel",
			lease_status_changed: "Lease status changed",
			data_release: "New data release",
		},
	};
	return labels[locale][kind as keyof typeof labels.vi] ?? kind;
}
async function responseError(response: Response, fallback: string) {
	try {
		const value = (await response.json()) as { error?: unknown };
		return typeof value.error === "string" ? value.error : fallback;
	} catch {
		return fallback;
	}
}

export function NotificationsPanel({
	projectId,
	canEdit,
}: {
	projectId: string;
	canEdit: boolean;
}) {
	const locale = useLocale();
	const t = copy[locale];
	const [notifications, setNotifications] = useState<Notification[]>([]);
	const [searches, setSearches] = useState<SavedSearch[]>([]);
	const [form, setForm] = useState(initialForm);
	const [loading, setLoading] = useState(true);
	const [checking, setChecking] = useState(false);
	const [message, setMessage] = useState<string | null>(null);
	const [email, setEmail] = useState<{
		enabled: boolean;
		configured: boolean;
	} | null>(null);
	const [savingEmail, setSavingEmail] = useState(false);
	const [emailError, setEmailError] = useState(false);
	const load = useCallback(async () => {
		setLoading(true);
		try {
			const [n, s] = await Promise.all([
				fetch(`/api/projects/${projectId}/notifications`),
				fetch(`/api/projects/${projectId}/saved-searches`),
			]);
			if (!n.ok || !s.ok) throw new Error(t.error);
			const np = (await n.json()) as {
				data: Notification[];
				meta?: { email?: { enabled: boolean; configured: boolean } | null };
			};
			const sp = (await s.json()) as { data: SavedSearch[] };
			setNotifications(np.data);
			setEmail(np.meta?.email ?? null);
			setSearches(sp.data);
			setMessage(null);
		} catch {
			setMessage(t.error);
		} finally {
			setLoading(false);
		}
	}, [projectId, t.error]);
	useEffect(() => {
		void load();
	}, [load]);
	async function changeEmail(enabled: boolean) {
		setSavingEmail(true);
		setEmailError(false);
		try {
			const response = await fetch(`/api/projects/${projectId}/notifications`, {
				method: "PUT",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ enabled }),
			});
			if (!response.ok) throw new Error(t.emailError);
			const payload = (await response.json()) as {
				data: { enabled: boolean; configured: boolean };
			};
			setEmail(payload.data);
		} catch {
			setEmailError(true);
		} finally {
			setSavingEmail(false);
		}
	}
	const markRead = async (ids: string[]) => {
		if (!ids.length) return;
		const response = await fetch(`/api/projects/${projectId}/notifications`, {
			method: "PATCH",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ ids }),
		});
		if (!response.ok) return;
		const selected = new Set(ids);
		setNotifications((items) =>
			items.map((item) =>
				selected.has(item.id)
					? { ...item, readAt: new Date().toISOString() }
					: item,
			),
		);
	};
	const checkNow = async () => {
		setChecking(true);
		try {
			const response = await fetch(`/api/projects/${projectId}/notifications`, {
				method: "POST",
			});
			if (!response.ok) throw new Error(await responseError(response, t.error));
			const payload = (await response.json()) as { data: { created: number } };
			setMessage(`${payload.data.created} ${t.created}`);
			await load();
		} catch (error) {
			setMessage(error instanceof Error ? error.message : t.error);
		} finally {
			setChecking(false);
		}
	};
	const submit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const min = form.minAreaM2 ? Number(form.minAreaM2) : undefined;
		const max = form.maxAreaM2 ? Number(form.maxAreaM2) : undefined;
		if (
			!form.label.trim() ||
			(min !== undefined && !Number.isFinite(min)) ||
			(max !== undefined && !Number.isFinite(max))
		) {
			setMessage(t.invalid);
			return;
		}
		const criteria: ParcelSearchCriteria = {
			provinceCodes: form.provinceCodes
				.split(",")
				.map((value) => value.trim())
				.filter(Boolean),
			kinds: form.kind
				? [form.kind as "land" | "factory" | "warehouse"]
				: undefined,
			minAreaM2: min,
			maxAreaM2: max,
			leaseStatuses: form.leaseStatus
				? [form.leaseStatus as "available" | "reserved" | "leased" | "unknown"]
				: undefined,
			handoverBefore: form.handoverBefore || undefined,
		};
		const response = await fetch(`/api/projects/${projectId}/saved-searches`, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ label: form.label.trim(), criteria }),
		});
		if (!response.ok) {
			setMessage(await responseError(response, t.saveError));
			return;
		}
		setForm(initialForm);
		await load();
	};
	const remove = async (id: string) => {
		const response = await fetch(
			`/api/projects/${projectId}/saved-searches?searchId=${encodeURIComponent(id)}`,
			{ method: "DELETE" },
		);
		if (response.ok)
			setSearches((items) => items.filter((item) => item.id !== id));
	};
	const unread = notifications.filter((item) => !item.readAt);
	return (
		<section className="panel" aria-labelledby="notifications-title">
			<div className="panel-header">
				<div>
					<h2 id="notifications-title">{t.title}</h2>
					<p>{t.note}</p>
					{email && (
						<div>
							<label>
								<input
									type="checkbox"
									checked={email.enabled}
									disabled={savingEmail}
									onChange={(event) =>
										void changeEmail(event.currentTarget.checked)
									}
								/>{" "}
								{t.email}
							</label>
							{!email.configured && <p className="muted">{t.emailOffline}</p>}
							{emailError && <p role="alert">{t.emailError}</p>}
						</div>
					)}
				</div>
				{canEdit && (
					<button
						type="button"
						className="button"
						onClick={() => void checkNow()}
						disabled={checking}
					>
						{checking ? t.checking : t.check}
					</button>
				)}
			</div>
			{message && <p role="status">{message}</p>}
			{loading ? (
				<p aria-live="polite">{t.loading}</p>
			) : (
				<>
					<div className="panel-header">
						<strong>
							{unread.length} {t.unread}
						</strong>
						{unread.length > 0 && (
							<button
								type="button"
								className="button"
								onClick={() => void markRead(unread.map((item) => item.id))}
							>
								{t.markAll}
							</button>
						)}
					</div>
					{notifications.length === 0 ? (
						<p>{t.empty}</p>
					) : (
						<ul aria-label={t.title}>
							{notifications.map((item) => (
								<li
									key={item.id}
									className={item.readAt ? "" : "notification-unread"}
								>
									<strong>{kindLabel(item.kind, locale)}</strong>
									<h3>{item.title}</h3>
									<p>{item.body}</p>
									{!item.readAt && (
										<button
											type="button"
											className="button"
											onClick={() => void markRead([item.id])}
										>
											{t.markRead}
										</button>
									)}
								</li>
							))}
						</ul>
					)}
				</>
			)}
			<h3>{t.saved}</h3>
			{searches.length === 0 ? (
				<p>{t.noSaved}</p>
			) : (
				<ul aria-label={t.saved}>
					{searches.map((search) => (
						<li key={search.id}>
							<strong>{search.label}</strong>
							<p>{describeCriteria(search.criteria, locale)}</p>
							{canEdit && (
								<button
									type="button"
									className="button"
									onClick={() => void remove(search.id)}
								>
									{t.remove}
								</button>
							)}
						</li>
					))}
				</ul>
			)}
			{canEdit && (
				<form onSubmit={(event) => void submit(event)}>
					<h3>{t.newSearch}</h3>
					<label>
						{t.label}
						<input
							required
							maxLength={120}
							value={form.label}
							onChange={(event) =>
								setForm({ ...form, label: event.target.value })
							}
						/>
					</label>
					<label>
						{t.province}
						<input
							inputMode="numeric"
							value={form.provinceCodes}
							onChange={(event) =>
								setForm({ ...form, provinceCodes: event.target.value })
							}
						/>
					</label>
					<label>
						{t.kind}
						<select
							value={form.kind}
							onChange={(event) =>
								setForm({ ...form, kind: event.target.value })
							}
						>
							<option value="">{t.all}</option>
							<option value="land">{t.land}</option>
							<option value="factory">{t.factory}</option>
							<option value="warehouse">{t.warehouse}</option>
						</select>
					</label>
					<label>
						{t.areaMin}
						<input
							type="number"
							min="0"
							value={form.minAreaM2}
							onChange={(event) =>
								setForm({ ...form, minAreaM2: event.target.value })
							}
						/>
					</label>
					<label>
						{t.areaMax}
						<input
							type="number"
							min="0"
							value={form.maxAreaM2}
							onChange={(event) =>
								setForm({ ...form, maxAreaM2: event.target.value })
							}
						/>
					</label>
					<label>
						{t.status}
						<select
							value={form.leaseStatus}
							onChange={(event) =>
								setForm({ ...form, leaseStatus: event.target.value })
							}
						>
							<option value="">{t.all}</option>
							<option value="available">{t.available}</option>
							<option value="reserved">{t.reserved}</option>
							<option value="leased">{t.leased}</option>
							<option value="unknown">{t.unknown}</option>
						</select>
					</label>
					<label>
						{t.handover}
						<input
							type="date"
							value={form.handoverBefore}
							onChange={(event) =>
								setForm({ ...form, handoverBefore: event.target.value })
							}
						/>
					</label>
					<button type="submit" className="button">
						{t.save}
					</button>
				</form>
			)}
		</section>
	);
}
