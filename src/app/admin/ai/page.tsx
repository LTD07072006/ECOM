import type { Metadata } from "next";
import "../../styles/read.css";
import { AdminAi } from "@/app/admin/ai/AdminAi";

export const metadata: Metadata = {
	title: "Quản trị AI · ECOM",
	robots: { index: false, follow: false },
};

export default function AdminAiPage() {
	return (
		<main id="main-content" className="read-page" lang="vi" tabIndex={-1}>
			<div className="read-column">
				<h1>Quản trị AI</h1>
				<AdminAi />
			</div>
		</main>
	);
}
