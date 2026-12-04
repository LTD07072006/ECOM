import Link from "next/link";
import { NaturalLanguageScreening } from "../../features/ai/NaturalLanguageScreening";
import { ParcelCatalog } from "../../features/parcels/ParcelCatalog";

export const dynamic = "force-dynamic";

export default async function ParcelsPage({
	searchParams,
}: {
	searchParams?: Promise<{ q?: string }>;
}) {
	const params = searchParams ? await searchParams : undefined;
	const initialQuery =
		typeof params?.q === "string" ? params.q.slice(0, 1000) : "";
	return (
		<main id="main-content" className="decision-page" tabIndex={-1}>
			<header className="decision-page-header decision-page-header--single">
				<div className="decision-page-intro">
					<h1>Lô đất, nhà xưởng và kho khả dụng</h1>
					<p>
						Tra cứu dữ liệu đối tác thí điểm về các lô đất, nhà xưởng và kho
						công nghiệp; hãy xác nhận lại thông tin với đối tác trước khi ra
						quyết định.
					</p>
				</div>
				<div className="decision-page-actions">
					<Link href="/" className="btn btn-secondary btn-sm">
						Quay lại bản đồ
					</Link>
				</div>
			</header>
			<NaturalLanguageScreening initialQuery={initialQuery} />
			<ParcelCatalog />
		</main>
	);
}
