"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useI18n } from "../lib/i18n/provider";

const HUE_NAV_ITEMS = [
	["/hue/atlas", "Địa bàn", "Areas"],
	["/hue", "Bản đồ Huế", "Huế map"],
	["/hue/customers", "Khách hàng", "Customers"],
	["/hue/compare", "Mặt bằng", "Sites"],
	["/hue/fieldwork", "Thực địa", "Fieldwork"],
	["/hue/heritage", "Bản sắc Huế", "Huế heritage"],
	["/hue/guide", "Hướng dẫn", "Guide"],
] as const;

export function SiteFooter() {
	const pathname = usePathname();
	const { t, locale } = useI18n();
	const vi = locale === "vi";

	if (pathname === "/hue/heritage" || pathname === "/hue/heritage/") {
		return (
			<footer className="site-footer site-footer--compact">
				<nav
					className="site-footer-compact-bar"
					aria-label={vi ? "Nguồn và pháp lý" : "Provenance and legal"}
				>
					<Link href="/credits" prefetch={false}>
						{vi ? "Nguồn dữ liệu & giấy phép" : "Data credits & licences"}
					</Link>
					<Link href="/privacy/inquiries" prefetch={false}>
						{vi ? "Quyền riêng tư" : "Privacy"}
					</Link>
					<Link href="/inquiries/status" prefetch={false}>
						{vi ? "Tra cứu yêu cầu hỗ trợ" : "Track a support request"}
					</Link>
				</nav>
			</footer>
		);
	}

	return (
		<footer className="site-footer">
			<div className="site-footer-inner">
				<div className="site-footer-grid">
					<div className="site-footer-brand-col">
						<Link href="/hue" prefetch={false} className="site-footer-brand">
							{t("home.title")}
						</Link>
						<p className="site-footer-tagline">
							{vi
								? "Dữ liệu không gian và phân tích thị trường thành phố Huế trên 40 phường, xã."
								: "Spatial data and market intelligence for Huế City across 40 wards and communes."}
						</p>
					</div>

					<nav
						className="site-footer-col"
						aria-label={vi ? "Điều hướng bản đồ Huế" : "Huế workspace"}
					>
						<h2 className="site-footer-heading">
							{vi ? "Chuyên mục" : "Sections"}
						</h2>
						<ul className="site-footer-links">
							{HUE_NAV_ITEMS.map(([href, viLabel, enLabel]) => (
								<li key={href}>
									<Link href={href} prefetch={false}>
										{vi ? viLabel : enLabel}
									</Link>
								</li>
							))}
						</ul>
					</nav>

					<nav
						className="site-footer-col"
						aria-label={
							vi ? "Pháp lý và nguồn dữ liệu" : "Provenance and legal"
						}
					>
						<h2 className="site-footer-heading">
							{vi ? "Nguồn & pháp lý" : "Provenance & legal"}
						</h2>
						<ul className="site-footer-links">
							<li>
								<Link href="/credits" prefetch={false}>
									{vi ? "Nguồn dữ liệu & giấy phép" : "Data credits & licences"}
								</Link>
							</li>
							<li>
								<Link href="/inquiries/status" prefetch={false}>
									{vi ? "Tra cứu yêu cầu hỗ trợ" : "Track a support request"}
								</Link>
							</li>
							<li>
								<Link href="/privacy/inquiries" prefetch={false}>
									{vi ? "Quyền riêng tư" : "Privacy"}
								</Link>
							</li>
						</ul>
					</nav>
				</div>

				<div className="site-footer-note">
					<p>
						{vi
							? "Toàn bộ giấy phép bản đồ nền, địa giới hành chính, bộ dữ liệu và hình ảnh được tổng hợp tại trang Nguồn dữ liệu & giấy phép. Dữ liệu chỉ phục vụ tham khảo và sàng lọc ban đầu; không thay thế khảo sát thực địa hoặc tư vấn pháp lý."
							: "All basemap, boundary, dataset and media licences are consolidated on the Data credits & licences page. Figures support initial screening only and do not replace field verification or legal advice."}
					</p>
				</div>
			</div>
		</footer>
	);
}
