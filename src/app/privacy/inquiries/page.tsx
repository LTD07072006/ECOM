import "../../styles/read.css";
import Link from "next/link";
import {
	inquiryNoticeCopy,
	noticeVersionLine,
} from "../../../features/inquiries/notice-copy";
import { inquiryPrivacyContact } from "../../../features/inquiries/privacy";
import { getI18n } from "../../../lib/i18n/server";

export const dynamic = "force-dynamic";

const MISSING_CONTACT_OPTIONS_NOTE: Partial<
	Record<keyof typeof inquiryNoticeCopy, string>
> = {
	vi: "Hiện môi trường này chưa công bố đầu mối liên hệ về quyền riêng tư để tiếp nhận email trực tiếp. Nếu bạn đã gửi yêu cầu ở các trang khác, hãy lưu lại mã tham chiếu để đối chiếu khi đầu mối chính thức được công bố.",
	en: "No privacy contact has been published for this environment yet, so direct email requests are not available here. If you submitted an inquiry elsewhere on this site, keep your reference code for follow-up once a contact is published.",
};

export default async function InquiryPrivacyPage() {
	const [{ t, uiLocale }, contact] = await Promise.all([
		getI18n(),
		Promise.resolve(inquiryPrivacyContact()),
	]);
	const copy = inquiryNoticeCopy[uiLocale];
	const hasPublishedContact = Boolean(
		contact && !/\.(test|example|invalid|localhost)$/i.test(contact.email),
	);

	return (
		<main id="main-content" className="read-page" tabIndex={-1}>
			<article className="read-sheet">
				<div className="read-column">
					<p>
						<Link href="/hue" className="btn btn-quiet btn-sm">
							{t("common.returnToMap")}
						</Link>
					</p>
					<h1>{copy.title}</h1>
					<p className="read-meta-line">{noticeVersionLine(copy)}</p>
					{hasPublishedContact && contact ? (
						<p>
							{copy.contactLead.replace("{controller}", contact.controller)}{" "}
							<a href={`mailto:${contact.email}`}>{contact.email}</a>
						</p>
					) : (
						<p className="banner banner--info">{copy.contactMissing}</p>
					)}
					{copy.sections.map((section, sectionIndex) => (
						<section key={section.heading}>
							<h2>{section.heading}</h2>
							{section.body.map((paragraph, paragraphIndex) => {
								const text =
									!hasPublishedContact &&
									sectionIndex === copy.sections.length - 1 &&
									paragraphIndex === 0
										? (MISSING_CONTACT_OPTIONS_NOTE[uiLocale] ??
											copy.contactMissing)
										: paragraph;
								return <p key={text}>{text}</p>;
							})}
						</section>
					))}
				</div>
			</article>
		</main>
	);
}
