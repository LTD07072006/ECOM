import type { Metadata } from "next";
import { PortalVerify } from "../../../features/portal/PortalLogin";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
	title: "Xác nhận đăng nhập",
	robots: { index: false },
	referrer: "no-referrer",
};

export default function PortalVerifyPage() {
	return (
		<main id="main-content" className="internal-page" tabIndex={-1}>
			<PortalVerify />
		</main>
	);
}
