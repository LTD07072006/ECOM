import type { Metadata } from "next";
import { PartnerPortal } from "../../features/portal/PartnerPortal";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
	title: "Cổng đối tác KCN và IPA",
	robots: { index: false },
};

export default function PartnerPage() {
	return (
		<main id="main-content" className="internal-page" tabIndex={-1}>
			<header className="internal-page-header">
				<h1>Cổng đối tác: chủ đầu tư KCN và IPA tỉnh</h1>
				<p>
					Tự cập nhật quỹ đất trống, ranh giới lô và thông số điện, nước, nước
					thải; trả lời RFI từ nhà đầu tư. Mọi cập nhật được hai cán bộ ECOM
					duyệt độc lập trước khi công bố.
				</p>
			</header>
			<PartnerPortal />
		</main>
	);
}
