import type { UiLocale } from "../../lib/i18n/locale";
import { INQUIRY_NOTICE_VERSION } from "./privacy";

/** Months until the inquiry is anonymized after its last update. Matches the `retention_at` written on create and update. */
export const RETENTION_MONTHS = 12;
/** Hard cap counted from submission. Matches the `least(now + 1 year, created_at + 2 years)` clamp. */
export const RETENTION_MONTHS_CAP = 24;

export type NoticeSection = {
	heading: string;
	body: string[];
};

export type InquiryNoticeCopy = {
	title: string;
	/** Sentence that introduces the notice; carries the `{version}` placeholder. */
	versionLine: string;
	/** Carries the `{controller}` placeholder. */
	contactLead: string;
	contactMissing: string;
	sections: NoticeSection[];
	consentLabel: string;
	consentSummary: string;
	consentLinkLabel: string;
};

// Kept apart from the shared dictionaries, which other changes own. Every claim
// here is read off to the inquiry schema, repository and retention job.
const en: InquiryNoticeCopy = {
	title: "Inquiry privacy notice",
	versionLine:
		"Applies to inquiries sent from this website. Notice version {version}.",
	contactLead:
		"{controller} is responsible for the information you send with an inquiry.",
	contactMissing:
		"No privacy contact has been published for this environment yet.",
	sections: [
		{
			heading: "What we record",
			body: [
				"The form sends your email address and your message. Name, organization, country and sector are optional.",
				"If you select provinces before sending, the selected places are stored with the inquiry, along with the dataset version that was published at that time. If you attach a scenario snapshot, its settings are stored too.",
				"The website also records when you sent the inquiry and which notice version you agreed to, and returns a reference code to you.",
			],
		},
		{
			heading: "Why we use it",
			body: [
				"Staff read the inquiry and reply to you by email.",
				"When email confirmation is enabled, the acknowledgement goes out through the email provider the operator has configured.",
			],
		},
		{
			heading: "Who can read it",
			body: [
				"Reviewers and stewards with an operator account can open the inquiry and record a status change or an internal note.",
				"Each change is written to an audit trail with its time and actor. Internal notes are cleared if the inquiry is anonymized.",
			],
		},
		{
			heading: "How long we keep it",
			body: [
				"The inquiry is anonymized 12 months after the last team update, or 12 months after submission when nobody updates it. It is never kept longer than 24 months after submission.",
				"Anonymizing clears your email, message, name, organization, country, sector and any scenario snapshot. The reference code, status, selected places and timestamps stay for reporting and audit.",
				"Backup copies expire under the operator's backup schedule.",
			],
		},
		{
			heading: "Your options",
			body: [
				"Write to the privacy contact above to ask what is stored, to have it corrected or deleted, or to withdraw your consent. Include your reference code if you have it.",
				"On a deletion request or a withdrawal, staff can anonymize the inquiry and stop working on it.",
				"Please do not send identity documents, passwords or other sensitive material through the form.",
			],
		},
	],
	consentLabel:
		"I consent to the handling of my details described in the inquiry privacy notice.",
	consentSummary:
		"We use your email and message to reply to this inquiry, and keep the inquiry for 12 months after the last update, 24 months at most.",
	consentLinkLabel: "Read the inquiry privacy notice (opens in a new tab)",
};

const vi: InquiryNoticeCopy = {
	title: "Thông báo quyền riêng tư",
	versionLine:
		"Áp dụng cho yêu cầu gửi từ trang này. Phiên bản thông báo {version}.",
	contactLead:
		"{controller} chịu trách nhiệm về thông tin bạn gửi kèm yêu cầu.",
	contactMissing:
		"Môi trường này chưa công bố đầu mối liên hệ về quyền riêng tư.",
	sections: [
		{
			heading: "Chúng tôi ghi lại gì",
			body: [
				"Biểu mẫu gửi email và nội dung yêu cầu của bạn. Họ tên, tổ chức, quốc gia và lĩnh vực là tùy chọn.",
				"Nếu bạn chọn địa bàn trước khi gửi, các địa bàn đó được lưu cùng yêu cầu, kèm phiên bản bộ dữ liệu đang công bố tại thời điểm gửi. Nếu bạn đính kèm kịch bản, các thông số của kịch bản cũng được lưu.",
				"Trang cũng ghi thời điểm gửi và phiên bản thông báo bạn đã đồng ý, rồi trả lại mã tham chiếu.",
			],
		},
		{
			heading: "Mục đích sử dụng",
			body: [
				"Cán bộ đọc yêu cầu và phản hồi cho bạn qua email.",
				"Khi bật email xác nhận, thư xác nhận được gửi qua nhà cung cấp dịch vụ email mà đơn vị vận hành đã cấu hình.",
			],
		},
		{
			heading: "Ai có thể đọc",
			body: [
				"Cán bộ phụ trách và cán bộ thẩm định có tài khoản vận hành có thể mở yêu cầu, ghi nhận thay đổi trạng thái hoặc ghi chú nội bộ.",
				"Mỗi thay đổi được ghi vào nhật ký kiểm toán kèm thời điểm và người thực hiện. Ghi chú nội bộ được xóa khi yêu cầu được ẩn danh.",
			],
		},
		{
			heading: "Thời gian lưu",
			body: [
				"Yêu cầu được ẩn danh sau 12 tháng kể từ lần cập nhật cuối của nhóm xử lý, hoặc sau 12 tháng kể từ khi gửi nếu không ai cập nhật, và không quá 24 tháng kể từ khi gửi.",
				"Khi ẩn danh, email, nội dung, họ tên, tổ chức, quốc gia, lĩnh vực và kịch bản đính kèm bị xóa. Mã tham chiếu, trạng thái, địa bàn đã chọn và dấu thời gian được giữ để báo cáo và kiểm toán.",
				"Bản sao lưu hết hạn theo lịch sao lưu của đơn vị vận hành.",
			],
		},
		{
			heading: "Lựa chọn của bạn",
			body: [
				"Viết cho đầu mối quyền riêng tư ở trên để hỏi dữ liệu đang lưu, yêu cầu chỉnh sửa hoặc xóa, hoặc rút lại sự đồng ý. Gửi kèm mã tham chiếu nếu có.",
				"Khi bạn yêu cầu xóa hoặc rút lại sự đồng ý, cán bộ có thể ẩn danh yêu cầu và dừng xử lý.",
				"Vui lòng không gửi giấy tờ tùy thân, mật khẩu hay tài liệu nhạy cảm qua biểu mẫu.",
			],
		},
	],
	consentLabel:
		"Tôi đồng ý với cách xử lý thông tin được nêu trong thông báo quyền riêng tư.",
	consentSummary:
		"Chúng tôi dùng email và nội dung của bạn để phản hồi yêu cầu này, và lưu yêu cầu 12 tháng kể từ lần cập nhật cuối, tối đa 24 tháng.",
	consentLinkLabel: "Đọc thông báo quyền riêng tư (mở tab mới)",
};

const ja: InquiryNoticeCopy = {
	title: "お問い合わせのプライバシー通知",
	versionLine:
		"本サイトから送信されたお問い合わせに適用されます。通知バージョン {version}。",
	contactLead: "お問い合わせで送信された情報は {controller} が管理します。",
	contactMissing:
		"この環境ではプライバシーに関する連絡先がまだ公開されていません。",
	sections: [
		{
			heading: "記録する情報",
			body: [
				"フォームではメールアドレスとお問い合わせ内容を送信します。氏名、組織、国、業種は任意です。",
				"送信前に都道府県を選択した場合、選択した地域とその時点で公開されていたデータセットのバージョンがお問い合わせと一緒に保存されます。シナリオを添付した場合はその設定も保存されます。",
				"送信日時と同意した通知バージョンも記録し、参照コードを返します。",
			],
		},
		{
			heading: "利用目的",
			body: [
				"担当者がお問い合わせを読み、メールで返信します。",
				"メール確認が有効な場合、受付メールは運営者が設定したメール配信事業者を通じて送信されます。",
			],
		},
		{
			heading: "閲覧できる担当者",
			body: [
				"運営アカウントを持つ担当者と審査担当者がお問い合わせを開き、ステータスの変更や内部メモを記録できます。",
				"変更は日時と実行者とともに監査ログに記録されます。匿名化されたお問い合わせでは内部メモが削除されます。",
			],
		},
		{
			heading: "保存期間",
			body: [
				"お問い合わせは、担当者による最後の更新から12か月後、更新がない場合は送信から12か月後に匿名化されます。送信から24か月を超えて保存されることはありません。",
				"匿名化では、メールアドレス、本文、氏名、組織、国、業種、添付シナリオが削除されます。参照コード、ステータス、選択した地域、日時は報告と監査のために残ります。",
				"バックアップは運営者のバックアップ計画に従って失効します。",
			],
		},
		{
			heading: "ご自身の選択",
			body: [
				"上記の連絡先にご連絡いただければ、保存内容の確認、訂正、削除、同意の撤回を依頼できます。参照コードがあれば添えてください。",
				"削除の依頼または同意の撤回があった場合、担当者はお問い合わせを匿名化し、対応を終了できます。",
				"本人確認書類、パスワード、その他の機密情報はフォームから送信しないでください。",
			],
		},
	],
	consentLabel: "プライバシー通知に記載された取り扱いに同意します。",
	consentSummary:
		"メールアドレスと本文はお問い合わせへの返信に使用し、最後の更新から12か月、最長24か月保存します。",
	consentLinkLabel: "プライバシー通知を読む（新しいタブで開きます）",
};

const ko: InquiryNoticeCopy = {
	title: "문의 개인정보 처리 안내",
	versionLine: "이 사이트에서 보낸 문의에 적용됩니다. 안내 버전 {version}.",
	contactLead: "문의와 함께 보낸 정보는 {controller}가 관리합니다.",
	contactMissing: "이 환경에는 아직 개인정보 연락처가 공개되지 않았습니다.",
	sections: [
		{
			heading: "기록하는 정보",
			body: [
				"문의 양식은 이메일 주소와 문의 내용을 보냅니다. 이름, 소속, 국가, 업종은 선택 사항입니다.",
				"보내기 전에 지역을 선택하면 선택한 지역과 그 시점에 공개된 데이터셋 버전이 문의와 함께 저장됩니다. 시나리오를 첨부하면 그 설정도 저장됩니다.",
				"보낸 시각과 동의한 안내 버전도 기록하며, 접수 번호를 돌려드립니다.",
			],
		},
		{
			heading: "이용 목적",
			body: [
				"담당자가 문의를 읽고 이메일로 답변합니다.",
				"이메일 확인이 켜져 있으면 접수 안내 메일이 운영자가 설정한 이메일 발송 업체를 통해 나갑니다.",
			],
		},
		{
			heading: "열람할 수 있는 사람",
			body: [
				"운영 계정을 가진 담당자와 검토자는 문의를 열어 상태 변경이나 내부 메모를 기록할 수 있습니다.",
				"변경 사항은 시각과 처리자와 함께 감사 기록에 남습니다. 문의가 익명 처리되면 내부 메모는 삭제됩니다.",
			],
		},
		{
			heading: "보관 기간",
			body: [
				"문의는 담당자가 마지막으로 갱신한 때부터 12개월 뒤, 갱신이 없으면 접수한 때부터 12개월 뒤에 익명 처리됩니다. 접수 후 24개월을 넘겨 보관하지 않습니다.",
				"익명 처리 시 이메일, 문의 내용, 이름, 소속, 국가, 업종, 첨부한 시나리오가 삭제됩니다. 접수 번호, 상태, 선택한 지역과 시각은 보고와 감사를 위해 남습니다.",
				"백업은 운영자의 백업 일정에 따라 만료됩니다.",
			],
		},
		{
			heading: "선택할 수 있는 것",
			body: [
				"위 연락처로 저장된 내용의 확인, 정정, 삭제, 동의 철회를 요청할 수 있습니다. 접수 번호가 있으면 함께 보내 주세요.",
				"삭제 요청이나 동의 철회가 있으면 담당자는 문의를 익명 처리하고 처리를 멈출 수 있습니다.",
				"신분증, 비밀번호, 그 밖의 민감한 자료는 양식으로 보내지 마세요.",
			],
		},
	],
	consentLabel: "개인정보 처리 안내에 적힌 처리 방식에 동의합니다.",
	consentSummary:
		"이메일과 문의 내용은 답변에 사용하며, 문의는 마지막 갱신 후 12개월, 최대 24개월 보관합니다.",
	consentLinkLabel: "개인정보 처리 안내 보기(새 탭에서 열림)",
};

const zhHans: InquiryNoticeCopy = {
	title: "咨询隐私说明",
	versionLine: "适用于通过本网站提交的咨询。说明版本 {version}。",
	contactLead: "随咨询提交的信息由 {controller} 负责。",
	contactMissing: "此环境尚未公布隐私联系方式。",
	sections: [
		{
			heading: "我们记录什么",
			body: [
				"表单会发送您的电子邮箱和咨询内容。姓名、机构、国家和行业为选填。",
				"如果提交前选择了地区，所选地区会和提交时已发布的数据集版本一起保存。如附上情景设置，其参数也会保存。",
				"网站还会记录提交时间和您同意的说明版本，并向您返回查询编号。",
			],
		},
		{
			heading: "使用目的",
			body: [
				"工作人员阅读咨询并通过电子邮件回复您。",
				"开启邮件确认后，确认邮件通过运营方配置的邮件服务商发送。",
			],
		},
		{
			heading: "谁可以查看",
			body: [
				"拥有运营账号的工作人员和审核人员可以打开咨询，记录状态变更或内部备注。",
				"每次变更都会连同时间和操作人写入审计记录。咨询被匿名化后，内部备注会被清除。",
			],
		},
		{
			heading: "保存期限",
			body: [
				"咨询在团队最后一次更新后 12 个月被匿名化；若无人更新，则在提交后 12 个月匿名化，且不超过提交后 24 个月。",
				"匿名化会清除您的电子邮箱、咨询内容、姓名、机构、国家、行业和附上的情景设置。查询编号、状态、所选地区和时间的记录会保留，用于报告和审计。",
				"备份按运营方的备份计划到期。",
			],
		},
		{
			heading: "您的选择",
			body: [
				"请联系上方的隐私联系方式，查询已保存的内容、要求更正或删除，或撤回同意。如有查询编号请一并提供。",
				"收到删除请求或撤回同意后，工作人员可以匿名化该咨询并停止处理。",
				"请勿通过表单发送身份证件、密码或其他敏感资料。",
			],
		},
	],
	consentLabel: "我同意隐私说明所述的咨询信息处理方式。",
	consentSummary:
		"我们使用您的电子邮箱和咨询内容回复本次咨询，并在最后一次更新后保存 12 个月，最长 24 个月。",
	consentLinkLabel: "阅读咨询隐私说明（在新标签页打开）",
};

const zhHant: InquiryNoticeCopy = {
	title: "諮詢隱私權說明",
	versionLine: "適用於透過本網站送出的諮詢。說明版本 {version}。",
	contactLead: "隨諮詢送出的資料由 {controller} 負責。",
	contactMissing: "此環境尚未公布隱私聯絡方式。",
	sections: [
		{
			heading: "我們記錄什麼",
			body: [
				"表單會送出您的電子郵件和諮詢內容。姓名、機構、國家與產業為選填。",
				"若在送出前選擇地區，所選地區會連同送出當時已發布的資料集版本一併保存。若附上情境設定，其參數也會保存。",
				"網站也會記錄送出時間和您同意的說明版本，並回傳查詢編號。",
			],
		},
		{
			heading: "使用目的",
			body: [
				"工作人員閱讀諮詢並以電子郵件回覆您。",
				"開啟郵件確認後，確認信會透過營運方設定的郵件服務商寄出。",
			],
		},
		{
			heading: "誰可以查看",
			body: [
				"擁有營運帳號的工作人員與審查人員可以開啟諮詢，記錄狀態變更或內部備註。",
				"每次變更都會連同時間與操作者寫入稽核紀錄。諮詢經匿名化後，內部備註會被清除。",
			],
		},
		{
			heading: "保存期限",
			body: [
				"諮詢在團隊最後一次更新後 12 個月匿名化；若無人更新，則在送出後 12 個月匿名化，且不超過送出後 24 個月。",
				"匿名化會清除您的電子郵件、諮詢內容、姓名、機構、國家、產業與附上的情境設定。查詢編號、狀態、所選地區與時間紀錄會保留，用於報告與稽核。",
				"備份依營運方的備份排程到期。",
			],
		},
		{
			heading: "您的選擇",
			body: [
				"請聯絡上方的隱私聯絡方式，查詢已保存的資料、要求更正或刪除，或撤回同意。如有查詢編號請一併提供。",
				"收到刪除請求或撤回同意後，工作人員可以匿名化該諮詢並停止處理。",
				"請勿透過表單傳送身分證件、密碼或其他敏感資料。",
			],
		},
	],
	consentLabel: "我同意隱私權說明所述的諮詢資料處理方式。",
	consentSummary:
		"我們使用您的電子郵件和諮詢內容回覆本次諮詢，並在最後一次更新後保存 12 個月，最長 24 個月。",
	consentLinkLabel: "閱讀諮詢隱私權說明（在新分頁開啟）",
};

export const inquiryNoticeCopy: Record<UiLocale, InquiryNoticeCopy> = {
	vi,
	en,
	ja,
	ko,
	"zh-Hans": zhHans,
	"zh-Hant": zhHant,
};

export function noticeVersionLine(copy: InquiryNoticeCopy) {
	return copy.versionLine.replace("{version}", INQUIRY_NOTICE_VERSION);
}
