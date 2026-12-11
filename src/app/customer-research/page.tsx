import "../styles/decision.css";
import { headers } from "next/headers";
import { CustomerResearchStudio } from "../../features/customer-research/CustomerResearchStudio";
import { readInitialCustomerResearch } from "../../features/customer-research/initial-read";

export const dynamic = "force-dynamic";

export default async function CustomerResearchPage() {
	const initial = await readInitialCustomerResearch(await headers());
	return (
		<main id="main-content" className="decision-page" tabIndex={-1}>
			<CustomerResearchStudio
				initialMode={initial.mode}
				initialRecords={initial.records}
			/>
		</main>
	);
}
