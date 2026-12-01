import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import type { MemoPayload } from "../../../features/memo/build";
import {
	MemoToolbar,
	MemoUnlockForm,
} from "../../../features/memo/MemoUnlockForm";
import { MemoView } from "../../../features/memo/MemoView";
import {
	MEMO_SESSION_COOKIE,
	MEMO_TOKEN_PATTERN,
	memoShareExists,
	readMemoShare,
} from "../../../features/memo/shares";
import "./memo.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
	title: "Hồ sơ trình Hội đồng Đầu tư",
	robots: { index: false, follow: false },
	referrer: "no-referrer",
};

export default async function MemoPage({
	params,
	searchParams,
}: {
	params: Promise<{ token: string }>;
	searchParams: Promise<{ view?: string }>;
}) {
	const [{ token }, { view }] = await Promise.all([params, searchParams]);
	if (!MEMO_TOKEN_PATTERN.test(token) || !(await memoShareExists(token)))
		notFound();
	const session = (await cookies()).get(MEMO_SESSION_COOKIE)?.value ?? null;
	const share = await readMemoShare(token, session);
	if (!share)
		return (
			<main id="main-content" className="decision-page">
				<MemoUnlockForm token={token} />
			</main>
		);
	const slides = view === "slides";
	return (
		<main id="main-content" className="memo-page">
			<MemoToolbar token={token} slides={slides} />
			<MemoView
				payload={share.payload as MemoPayload}
				label={share.label}
				expiresAt={share.expiresAt}
				slides={slides}
			/>
		</main>
	);
}
