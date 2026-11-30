"use client";

import { type FormEvent, useCallback, useEffect, useState } from "react";

type Park = { id: string; code: string; name: string; provinceCode: string };
type Submission = {
	submission_id: string;
	park_code: string;
	status: string;
	submitted_at: string;
	review_note: string | null;
	parcels: number;
	hasSpecs: boolean;
	hasBoundary: boolean;
};
type Question = {
	id: string;
	prompt: string;
	answerType: string;
	unit?: string;
};
type RfiRequest = {
	recipientId: string;
	title: string;
	candidateName: string;
	parkName: string;
	parcelCode: string;
	status: string;
	dueDate: string | null;
	closed: boolean;
	questions: Question[];
};

const STATUS: Record<string, string> = {
	pending: "Chờ duyệt bước 1",
	reviewed: "Đã kiểm tra, chờ steward phê duyệt",
	approved: "Đã phê duyệt và công bố",
	rejected: "Bị từ chối",
};

async function getJson(url: string) {
	const r = await fetch(url, { cache: "no-store" });
	if (r.status === 401) throw new Error("unauthorized");
	return (await r.json()).data;
}

export function PartnerPortal() {
	const [parks, setParks] = useState<Park[]>([]);
	const [subs, setSubs] = useState<Submission[]>([]);
	const [rfis, setRfis] = useState<RfiRequest[]>([]);
	const [unauthorized, setUnauthorized] = useState(false);
	const [form, setForm] = useState({
		parkCode: "",
		power: "",
		water: "",
		wastewater: "",
		confirmedAt: new Date().toISOString().slice(0, 10),
		note: "",
	});
	const [geojson, setGeojson] = useState<unknown>(null);
	const [message, setMessage] = useState("");
	const [issues, setIssues] = useState<string[]>([]);

	const load = useCallback(async () => {
		try {
			const [p, s, r] = await Promise.all([
				getJson("/api/partner/parks"),
				getJson("/api/partner/submissions"),
				getJson("/api/partner/rfis"),
			]);
			setParks(p);
			setSubs(s);
			setRfis(r);
			setForm((f) => ({ ...f, parkCode: f.parkCode || p[0]?.code || "" }));
		} catch {
			setUnauthorized(true);
		}
	}, []);
	useEffect(() => {
		void load();
	}, [load]);

	async function readFile(file: File | undefined) {
		setIssues([]);
		if (!file) return setGeojson(null);
		if (file.size > 4 * 1024 * 1024) return setIssues(["Tệp vượt quá 4 MB."]);
		try {
			setGeojson(JSON.parse(await file.text()));
		} catch {
			setIssues(["Không đọc được GeoJSON."]);
		}
	}

	async function submit(e: FormEvent) {
		e.preventDefault();
		setMessage("");
		setIssues([]);
		const num = (v: string) => (v === "" ? null : Number(v));
		const hasSpecs =
			form.power !== "" || form.water !== "" || form.wastewater !== "";
		const r = await fetch("/api/partner/submissions", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				parkCode: form.parkCode,
				note: form.note || undefined,
				specs: hasSpecs
					? {
							powerCapacityMva: num(form.power),
							waterSupplyM3Day: num(form.water),
							wastewaterCapacityM3Day: num(form.wastewater),
							confirmedAt: form.confirmedAt,
						}
					: undefined,
				parcelsGeoJson: geojson ?? undefined,
			}),
		});
		const b = await r.json().catch(() => null);
		if (!r.ok) {
			setMessage(b?.error ?? "Không gửi được.");
			setIssues(b?.issues ?? []);
			return;
		}
		setMessage(
			"Đã gửi. Cập nhật sẽ được công bố sau khi hai cán bộ duyệt (nguyên tắc bốn mắt).",
		);
		setGeojson(null);
		void load();
	}

	if (unauthorized)
		return (
			<p>
				Cần đăng nhập bằng tài khoản đối tác. <a href="/portal">Đăng nhập</a>
			</p>
		);

	return (
		<>
			<section className="panel">
				<h2>KCN được quản lý</h2>
				{parks.length === 0 ? (
					<p>Chưa được cấp quyền KCN nào. Liên hệ steward ECOM.</p>
				) : (
					<ul>
						{parks.map((p) => (
							<li key={p.id}>
								{p.name} ({p.code}, tỉnh {p.provinceCode})
							</li>
						))}
					</ul>
				)}
			</section>

			{parks.length > 0 && (
				<section className="panel">
					<h2>Cập nhật quỹ đất và thông số hạ tầng</h2>
					<form
						onSubmit={submit}
						style={{ display: "grid", gap: ".5rem", maxWidth: "40rem" }}
					>
						<label>
							KCN{" "}
							<select
								value={form.parkCode}
								onChange={(e) => setForm({ ...form, parkCode: e.target.value })}
							>
								{parks.map((p) => (
									<option key={p.code} value={p.code}>
										{p.name}
									</option>
								))}
							</select>
						</label>
						<fieldset>
							<legend>Thông số hạ tầng (để trống nếu không đổi)</legend>
							<label>
								Công suất điện sẵn có (MVA){" "}
								<input
									type="number"
									min={0}
									step="any"
									value={form.power}
									onChange={(e) => setForm({ ...form, power: e.target.value })}
								/>
							</label>{" "}
							<label>
								Cấp nước (m³/ngày){" "}
								<input
									type="number"
									min={0}
									step="any"
									value={form.water}
									onChange={(e) => setForm({ ...form, water: e.target.value })}
								/>
							</label>{" "}
							<label>
								Xử lý nước thải (m³/ngày){" "}
								<input
									type="number"
									min={0}
									step="any"
									value={form.wastewater}
									onChange={(e) =>
										setForm({ ...form, wastewater: e.target.value })
									}
								/>
							</label>{" "}
							<label>
								Ngày xác nhận{" "}
								<input
									type="date"
									required
									value={form.confirmedAt}
									onChange={(e) =>
										setForm({ ...form, confirmedAt: e.target.value })
									}
								/>
							</label>
						</fieldset>
						<label>
							Ranh giới và tình trạng lô (GeoJSON FeatureCollection, tối đa 4
							MB)
							<input
								type="file"
								accept=".geojson,.json,application/geo+json"
								onChange={(e) => void readFile(e.target.files?.[0])}
							/>
							<small>
								Mỗi feature là Polygon/MultiPolygon WGS84 với thuộc tính code,
								kind (land|factory|warehouse), areaM2, leaseStatus
								(available|reserved|leased|unknown), expectedHandover,
								confirmedAt. Shapefile: xuất sang GeoJSON bằng QGIS (Export →
								Save Features As → GeoJSON, CRS EPSG:4326).
							</small>
						</label>
						<label>
							Ghi chú cho người duyệt{" "}
							<textarea
								maxLength={2000}
								value={form.note}
								onChange={(e) => setForm({ ...form, note: e.target.value })}
							/>
						</label>
						<button type="submit" className="btn">
							Gửi để duyệt
						</button>
					</form>
					{message && <p role="status">{message}</p>}
					{issues.length > 0 && (
						<ul role="alert">
							{issues.map((i) => (
								<li key={i}>{i}</li>
							))}
						</ul>
					)}
				</section>
			)}

			<section className="panel">
				<h2>Lịch sử gửi cập nhật</h2>
				{subs.length === 0 ? (
					<p>Chưa có.</p>
				) : (
					<table>
						<thead>
							<tr>
								<th scope="col">Thời gian</th>
								<th scope="col">KCN</th>
								<th scope="col">Nội dung</th>
								<th scope="col">Trạng thái</th>
							</tr>
						</thead>
						<tbody>
							{subs.map((s) => (
								<tr key={s.submission_id}>
									<td>{new Date(s.submitted_at).toLocaleString("vi-VN")}</td>
									<td>{s.park_code}</td>
									<td>
										{[
											s.hasSpecs && "thông số",
											s.hasBoundary && "ranh giới KCN",
											s.parcels > 0 && `${s.parcels} lô`,
										]
											.filter(Boolean)
											.join(", ")}
									</td>
									<td>
										{STATUS[s.status] ?? s.status}
										{s.review_note ? ` — ${s.review_note}` : ""}
									</td>
								</tr>
							))}
						</tbody>
					</table>
				)}
			</section>

			<section className="panel">
				<h2>Yêu cầu thông tin (RFI) gửi tới KCN của bạn</h2>
				{rfis.length === 0 ? (
					<p>Chưa có yêu cầu.</p>
				) : (
					rfis.map((r) => (
						<RfiAnswer
							key={r.recipientId}
							request={r}
							onDone={() => void load()}
						/>
					))
				)}
			</section>
		</>
	);
}

function RfiAnswer({
	request,
	onDone,
}: {
	request: RfiRequest;
	onDone: () => void;
}) {
	const [answers, setAnswers] = useState<Record<string, string>>({});
	const [error, setError] = useState("");
	const open = request.status === "pending" && !request.closed;

	async function send(decline: boolean) {
		const r = await fetch(`/api/partner/rfis/${request.recipientId}`, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ answers: decline ? {} : answers, decline }),
		});
		if (r.ok) return onDone();
		const b = await r.json().catch(() => null);
		setError(b?.error ?? "Không gửi được.");
	}

	return (
		<details open={open}>
			<summary>
				{request.title} — {request.candidateName} ({request.parkName} ·{" "}
				{request.parcelCode}) ·{" "}
				{open
					? `chờ trả lời${request.dueDate ? `, hạn ${request.dueDate}` : ""}`
					: request.status}
			</summary>
			{open && (
				<form
					onSubmit={(e) => {
						e.preventDefault();
						void send(false);
					}}
					style={{ display: "grid", gap: ".4rem", maxWidth: "40rem" }}
				>
					{request.questions.map((q) => (
						<div key={q.id}>
							<label htmlFor={`answer-${q.id}`}>
								{q.prompt}
								{q.unit ? ` (${q.unit})` : ""}
							</label>
							{q.answerType === "yes_no" ? (
								<select
									id={`answer-${q.id}`}
									value={answers[q.id] ?? ""}
									onChange={(e) =>
										setAnswers({ ...answers, [q.id]: e.target.value })
									}
								>
									<option value="">—</option>
									<option value="yes">Có</option>
									<option value="no">Không</option>
								</select>
							) : (
								<input
									id={`answer-${q.id}`}
									type={
										q.answerType === "number"
											? "number"
											: q.answerType === "date"
												? "date"
												: "text"
									}
									step="any"
									value={answers[q.id] ?? ""}
									onChange={(e) =>
										setAnswers({ ...answers, [q.id]: e.target.value })
									}
								/>
							)}
						</div>
					))}
					<p>
						<button type="submit" className="btn">
							Gửi trả lời
						</button>{" "}
						<button
							type="button"
							className="btn btn-quiet"
							onClick={() => void send(true)}
						>
							Từ chối
						</button>
					</p>
					{error && <p role="alert">{error}</p>}
				</form>
			)}
		</details>
	);
}
