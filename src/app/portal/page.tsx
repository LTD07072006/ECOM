import type { Metadata } from "next";
import { PortalLogin } from "../../features/portal/PortalLogin";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
	title: "Cổng nhà đầu tư và đối tác",
	robots: { index: false },
};

export default function PortalPage() {
	return (
		<main id="main-content" className="decision-page" tabIndex={-1}>
			<PortalLogin />
		</main>
	);
}
