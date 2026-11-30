"use client";

import { type FormEvent, useCallback, useEffect, useState } from "react";

type Org = {
	org_id: string;
	name: string;
	kind: string;
	email_domains: string[];
	province_code: string | null;
	status: string;
	users: number;
};
type Submission = {
	submission_id: string;
	org_name: string;
	park_code: string;
	status: string;
	submitted_at: string;
	submitted_email: string;
	first_reviewer: string | null;
	payload: {
		note?: string;
		specs?: Record<string, unknown>;
		parcels?: { code: string; leaseStatus: string; areaM2: number }[];
		boundary?: unknown;
	};
};
const KIND: Record<string, string> = {
	investor: "Nhà đầu tư",
	advisor: "Tư vấn",
	park_developer: "Chủ đầu tư KCN",
	ipa: "IPA tỉnh",
};

export function PortalAdmin() {
	const [orgs, setOrgs] = useState<Org[]>([]);
	const [subs, setSubs] = useState<Submission[]>([]);
	const [unauth, setUnauth] = useState(false);
	const [msg, setMsg] = useState("");
	const [org, setOrg] = useState({
		name: "",
		kind: "investor",
		domains: "",
		province: "",
	});
	const [grant, setGrant] = useState({ orgId: "", parkCode: "" });

	const load = useCallback(async () => {
		const [o, s] = await Promise.all([
			fetch("/api/internal/portal/orgs"),
			fetch("/api/internal/portal/submissions?status=pending,reviewed"),
		]);
		if (o.status === 401) return setUnauth(true);
		setOrgs((await o.json()).data ?? []);
		setSubs((await s.json()).data ?? []);
	}, []);
	useEffect(() => {
		void load();
	}, [load]);

	async function send(url: string, method: string, body: unknown) {
		const r = await fetch(url, {
			method,
			headers: { "content-type": "application/json" },
			body: JSON.stringify(body),
		});
		const b = await r.json().catch(() => null);
		setMsg(r.ok ? "Đã lưu." : (b?.error ?? "Lỗi."));
		if (r.ok) void load();
	}

	function createOrg(e: FormEvent) {
		e.preventDefault();
		void send("/api/internal/portal/orgs", "POST", {
			name: org.name,
			kind: org.kind,
			emailDomains: org.domains.split(/[,\s]+/).filter(Boolean),
			provinceCode: org.province || null,
		});
	}

	if (unauth) return <p>Cần đăng nhập vận hành (reviewer/steward).</p>;
	return (
		<>
			{msg && <p role="status">{msg}</p>}
			<section className="panel">
				<h2>Hàng đợi duyệt cập nhật của đối tác (bốn mắt)</h2>
				<p>
					Bước 1: reviewer hoặc steward kiểm tra. Bước 2: một steward khác phê
					duyệt thì dữ liệu mới được áp dụng.
				</p>
				{subs.length === 0 ? (
					<p>Không có hồ sơ chờ.</p>
				) : (
					<table>
						<thead>
							<tr>
								<th scope="col">Đối tác</th>
								<th scope="col">KCN</th>
								<th scope="col">Nội dung</th>
								<th scope="col">Trạng thái</th>
								<th scope="col">Thao tác</th>
							</tr>
						</thead>
						<tbody>
							{subs.map((s) => (
								<tr key={s.submission_id}>
									<td>
										{s.org_name}
										<br />
										<small>{s.submitted_email}</small>
									</td>
									<td>{s.park_code}</td>
									<td>
										{s.payload.specs && (
											<div>Thông số: {JSON.stringify(s.payload.specs)}</div>
										)}
										{s.payload.boundary ? (
											<div>Có ranh giới KCN mới</div>
										) : null}
										{s.payload.parcels && (
											<div>
												{s.payload.parcels.length} lô:{" "}
												{s.payload.parcels
													.slice(0, 5)
													.map((p) => `${p.code} ${p.leaseStatus}`)
													.join(", ")}
												{s.payload.parcels.length > 5 ? "…" : ""}
											</div>
										)}
										{s.payload.note && <div>Ghi chú: {s.payload.note}</div>}
									</td>
									<td>
										{s.status === "pending"
											? "Chờ bước 1"
											: `Bước 1 bởi ${s.first_reviewer}`}
									</td>
									<td>
										<button
											type="button"
											className="btn btn-sm"
											onClick={() =>
												void send("/api/internal/portal/submissions", "PATCH", {
													submissionId: s.submission_id,
													step: s.status === "pending" ? "first" : "final",
													decision: "approve",
												})
											}
										>
											{s.status === "pending"
												? "Đã kiểm tra"
												: "Phê duyệt & công bố"}
										</button>{" "}
										<button
											type="button"
											className="btn btn-quiet btn-sm"
											onClick={() =>
												void send("/api/internal/portal/submissions", "PATCH", {
													submissionId: s.submission_id,
													step: s.status === "pending" ? "first" : "final",
													decision: "reject",
												})
											}
										>
											Từ chối
										</button>
									</td>
								</tr>
							))}
						</tbody>
					</table>
				)}
			</section>
			<section className="panel">
				<h2>Tổ chức trên cổng</h2>
				<table>
					<thead>
						<tr>
							<th scope="col">Tên</th>
							<th scope="col">Loại</th>
							<th scope="col">Tên miền email</th>
							<th scope="col">Tỉnh</th>
							<th scope="col">Người dùng</th>
						</tr>
					</thead>
					<tbody>
						{orgs.map((o) => (
							<tr key={o.org_id}>
								<td>{o.name}</td>
								<td>{KIND[o.kind]}</td>
								<td>{o.email_domains.join(", ")}</td>
								<td>{o.province_code ?? "—"}</td>
								<td>{o.users}</td>
							</tr>
						))}
					</tbody>
				</table>
				<form onSubmit={createOrg}>
					<h3>Đăng ký tổ chức (steward)</h3>
					<label>
						Tên{" "}
						<input
							required
							minLength={2}
							value={org.name}
							onChange={(e) => setOrg({ ...org, name: e.target.value })}
						/>
					</label>{" "}
					<label>
						Loại{" "}
						<select
							value={org.kind}
							onChange={(e) => setOrg({ ...org, kind: e.target.value })}
						>
							{Object.entries(KIND).map(([k, v]) => (
								<option key={k} value={k}>
									{v}
								</option>
							))}
						</select>
					</label>{" "}
					<label>
						Tên miền email (cách nhau bởi dấu phẩy){" "}
						<input
							value={org.domains}
							onChange={(e) => setOrg({ ...org, domains: e.target.value })}
						/>
					</label>{" "}
					<label>
						Mã tỉnh (IPA){" "}
						<input
							pattern="\d{2}"
							value={org.province}
							onChange={(e) => setOrg({ ...org, province: e.target.value })}
						/>
					</label>{" "}
					<button type="submit" className="btn">
						Tạo
					</button>
				</form>
				<form
					onSubmit={(e) => {
						e.preventDefault();
						void send(
							`/api/internal/portal/orgs/${grant.orgId}/parks`,
							"POST",
							{ parkCode: grant.parkCode },
						);
					}}
				>
					<h3>Cấp quyền cập nhật KCN cho chủ đầu tư</h3>
					<label>
						Tổ chức{" "}
						<select
							required
							value={grant.orgId}
							onChange={(e) => setGrant({ ...grant, orgId: e.target.value })}
						>
							<option value="">—</option>
							{orgs
								.filter((o) => o.kind === "park_developer")
								.map((o) => (
									<option key={o.org_id} value={o.org_id}>
										{o.name}
									</option>
								))}
						</select>
					</label>{" "}
					<label>
						Mã KCN{" "}
						<input
							required
							value={grant.parkCode}
							onChange={(e) =>
								setGrant({ ...grant, parkCode: e.target.value.toUpperCase() })
							}
						/>
					</label>{" "}
					<button type="submit" className="btn">
						Cấp quyền
					</button>
				</form>
			</section>
		</>
	);
}
