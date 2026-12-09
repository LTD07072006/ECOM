import { AiDraftsAdmin } from "../../../features/ai/AiDraftsAdmin";
import { PartnerApiAdmin } from "../../../features/partner-api/PartnerApiAdmin";
import { PortalAdmin } from "../../../features/portal/PortalAdmin";

export const dynamic = "force-dynamic";

export default function InternalPortalPage() {
	return (
		<main id="main-content" className="internal-page" tabIndex={-1}>
			<header className="internal-page-header">
				<h1>Quản trị cổng đối tác và nhà đầu tư</h1>
				<p>
					Tài khoản đối tác, khoá API và bản nháp AI chờ duyệt bốn mắt trước khi
					công bố.
				</p>
			</header>
			<PortalAdmin />
			<PartnerApiAdmin />
			<AiDraftsAdmin />
		</main>
	);
}
