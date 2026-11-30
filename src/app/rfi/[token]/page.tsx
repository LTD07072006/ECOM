import type { Metadata } from "next";
import { RfiResponseForm } from "../../../features/rfi/RfiResponseForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function RfiResponsePage({
	params,
}: {
	params: Promise<{ token: string }>;
}) {
	const { token } = await params;
	return <RfiResponseForm token={token} />;
}
