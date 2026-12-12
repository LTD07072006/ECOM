import "../../styles/read.css";
import Link from "next/link";
import {
	inquiryNoticeCopy,
	noticeVersionLine,
} from "../../../features/inquiries/notice-copy";
import { inquiryPrivacyContact } from "../../../features/inquiries/privacy";
import { getI18n } from "../../../lib/i18n/server";

export const dynamic = "force-dynamic";

export default async function InquiryPrivacyPage() {
	const [{ t, uiLocale }, contact] = await Promise.all([
		getI18n(),
		Promise.resolve(inquiryPrivacyContact()),
	]);
	const copy = inquiryNoticeCopy[uiLocale];

	return (
		<main id="main-content" className="read-page" tabIndex={-1}>
			<article className="read-sheet">
				<div className="read-column">
					<p>
						<Link href="/" className="btn btn-quiet btn-sm">
							{t("common.returnToMap")}
						</Link>
					</p>
					<h1>{copy.title}</h1>
					<p className="read-meta-line">{noticeVersionLine(copy)}</p>
					{contact ? (
						<p>
							{copy.contactLead.replace("{controller}", contact.controller)}{" "}
							<a href={`mailto:${contact.email}`}>{contact.email}</a>
						</p>
					) : (
						<p className="banner banner--info">{copy.contactMissing}</p>
					)}
					{copy.sections.map((section) => (
						<section key={section.heading}>
							<h2>{section.heading}</h2>
							{section.body.map((paragraph) => (
								<p key={paragraph}>{paragraph}</p>
							))}
						</section>
					))}
				</div>
			</article>
		</main>
	);
}
