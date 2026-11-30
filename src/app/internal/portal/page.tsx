import { AiDraftsAdmin } from "../../../features/ai/AiDraftsAdmin";
import { PartnerApiAdmin } from "../../../features/partner-api/PartnerApiAdmin";
import { PortalAdmin } from "../../../features/portal/PortalAdmin";

export const dynamic = "force-dynamic";

export default function InternalPortalPage() {
	return (
		<main id="main-content" className="decision-page" tabIndex={-1}>
			<a href="/internal/inquiries">← Quản trị</a>
			<h1>Quản trị cổng đối tác và nhà đầu tư</h1>
			<PortalAdmin />
			<PartnerApiAdmin />
			<AiDraftsAdmin />
		</main>
	);
}
