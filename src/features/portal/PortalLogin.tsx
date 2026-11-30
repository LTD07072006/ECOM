"use client";

import { type FormEvent, useEffect, useState } from "react";
import { useLocale } from "../../lib/i18n/provider";

const copy = {
	vi: {
		title: "Cổng nhà đầu tư và đối tác",
		lede: "Dành cho doanh nghiệp đầu tư, đơn vị tư vấn, chủ đầu tư KCN và IPA tỉnh. Nhập email công việc để nhận liên kết đăng nhập dùng một lần.",
		email: "Email công việc",
		send: "Gửi liên kết đăng nhập",
		sent: "Nếu email thuộc tổ chức đã đăng ký hoặc đã được mời, liên kết đăng nhập (hiệu lực 15 phút) đã được gửi.",
		dev: "Chế độ phát triển — liên kết:",
		signedIn: "Bạn đã đăng nhập",
		projects: "Mở dự án",
		partner: "Mở cổng đối tác",
		logout: "Đăng xuất",
		confirmTitle: "Xác nhận đăng nhập",
		confirm: "Đăng nhập",
		invalid: "Liên kết không hợp lệ.",
	},
	en: {
		title: "Investor and partner portal",
		lede: "For investors, advisors, industrial-park developers and provincial IPAs. Enter your work email to receive a single-use sign-in link.",
		email: "Work email",
		send: "Send sign-in link",
		sent: "If the address belongs to a registered organisation or was invited, a sign-in link (valid 15 minutes) has been sent.",
		dev: "Development mode — link:",
		signedIn: "You are signed in",
		projects: "Open projects",
		partner: "Open partner portal",
		logout: "Sign out",
		confirmTitle: "Confirm sign-in",
		confirm: "Sign in",
		invalid: "Invalid link.",
	},
} as const;

type Me = {
	kind: "operator" | "external";
	role: string;
	email?: string;
} | null;

export function PortalLogin() {
	const t = copy[useLocale()];
	const [email, setEmail] = useState("");
	const [sent, setSent] = useState(false);
	const [devLink, setDevLink] = useState<string | null>(null);
	const [me, setMe] = useState<Me>(null);

	useEffect(() => {
		fetch("/api/portal/me", { cache: "no-store" })
			.then((r) => (r.ok ? r.json() : null))
			.then((b) => setMe(b?.data ?? null))
			.catch(() => {});
	}, []);

	async function submit(e: FormEvent) {
		e.preventDefault();
		const r = await fetch("/api/portal/auth/request", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ email }),
		});
		const b = await r.json().catch(() => null);
		setSent(true);
		setDevLink(b?.data?.devLink ?? null);
	}

	async function logout() {
		await fetch("/api/portal/auth/logout", { method: "POST" });
		setMe(null);
	}

	if (me)
		return (
			<section className="panel">
				<h1>{t.signedIn}</h1>
				<p>{me.email ?? me.role}</p>
				<p>
					{me.role === "partner" ? (
						<a className="btn" href="/partner">
							{t.partner}
						</a>
					) : (
						<a className="btn" href="/projects">
							{t.projects}
						</a>
					)}{" "}
					{me.kind === "external" && (
						<button
							type="button"
							className="btn btn-quiet"
							onClick={() => void logout()}
						>
							{t.logout}
						</button>
					)}
				</p>
			</section>
		);

	return (
		<section className="panel">
			<h1>{t.title}</h1>
			<p>{t.lede}</p>
			<form onSubmit={submit}>
				<label>
					{t.email}{" "}
					<input
						type="email"
						required
						autoComplete="email"
						maxLength={254}
						value={email}
						onChange={(e) => setEmail(e.target.value)}
					/>
				</label>{" "}
				<button type="submit" className="btn">
					{t.send}
				</button>
			</form>
			{sent && <p role="status">{t.sent}</p>}
			{devLink && (
				<p>
					{t.dev} <a href={devLink}>{devLink}</a>
				</p>
			)}
		</section>
	);
}

/** Reads the single-use token from the URL fragment and exchanges it on explicit click. */
export function PortalVerify() {
	const t = copy[useLocale()];
	const [token, setToken] = useState<string | null>(null);
	const [error, setError] = useState("");
	useEffect(() => {
		const value = window.location.hash.slice(1);
		setToken(/^[A-Za-z0-9_-]{43}$/.test(value) ? value : "");
		history.replaceState(null, "", window.location.pathname);
	}, []);

	async function confirm() {
		const r = await fetch("/api/portal/auth/verify", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ token }),
		});
		if (r.ok) {
			const me = await fetch("/api/portal/me")
				.then((x) => x.json())
				.catch(() => null);
			window.location.assign(
				me?.data?.role === "partner" ? "/partner" : "/projects",
			);
			return;
		}
		const b = await r.json().catch(() => null);
		setError(typeof b?.error === "string" ? b.error : t.invalid);
	}

	return (
		<section className="panel">
			<h1>{t.confirmTitle}</h1>
			{token === "" ? (
				<p role="alert">{t.invalid}</p>
			) : (
				<button
					type="button"
					className="btn"
					disabled={!token}
					onClick={() => void confirm()}
				>
					{t.confirm}
				</button>
			)}
			{error && <p role="alert">{error}</p>}
		</section>
	);
}
