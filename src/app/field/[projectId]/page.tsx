import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { FieldCompanion } from "../../../features/field/FieldCompanion";
import "./field.css";

export const metadata: Metadata = {
	title: "Khảo sát thực địa",
	manifest: "/field.webmanifest",
	robots: { index: false },
};
export const viewport: Viewport = {
	themeColor: "#142d43",
	width: "device-width",
	initialScale: 1,
};

export default async function FieldPage({
	params,
}: {
	params: Promise<{ projectId: string }>;
}) {
	const { projectId } = await params;
	if (!/^[0-9a-f-]{36}$/i.test(projectId)) notFound();
	return (
		<main id="main-content" className="field-page" tabIndex={-1}>
			<h1>Khảo sát thực địa</h1>
			<FieldCompanion projectId={projectId} />
		</main>
	);
}
