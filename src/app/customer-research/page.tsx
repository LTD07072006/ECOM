import { CustomerResearchStudio } from "../../features/customer-research/CustomerResearchStudio";

export const dynamic = "force-dynamic";

export default function CustomerResearchPage() {
	return (
		<main id="main-content" className="decision-page" tabIndex={-1}>
			<CustomerResearchStudio />
		</main>
	);
}
