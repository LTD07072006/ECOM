import type { ChatContext } from "./investor-chat-intent";

export function planChat(context: ChatContext) {
	const q = context.latestUserQuery
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.replace(/[đĐ]/g, "d")
		.toLowerCase();
	const legal =
		context.intents.some((i) => i === "legal" || i === "incentives") ||
		/\b(luat|giay phep|thong tu|nghi quyet|van ban phap|phap luat|legislation|regulation|permit|licensing|taxation)\b/.test(
			q,
		);
	const complex =
		legal ||
		/\b(phan tich chuyen sau|tham dinh|mo hinh tai chinh|do nhay|dinh gia|dong tien|npv|irr|due diligence|sensitivity analysis|cash flow)\b/.test(
			q,
		);
	const rentalAdvice =
		/\b(hoi chu nha|hoi ben cho thue|khi thue|landlord|before renting)\b/.test(
			q,
		);
	const general =
		!complex &&
		(!context.provinceCodes.length ||
			(rentalAdvice && context.provinceCodes.length === 1)) &&
		!context.intents.some(
			(i) =>
				i === "competition" ||
				i === "flood" ||
				i === "compare" ||
				i === "survey_needs",
		) &&
		!/\b(grdp|fdi|dan so|population|lao dong|workforce|stats|so lieu|thong ke|chi so|kcn|lo dat|khu cong nghiep|warehouse|industrial park|uu dai|ngap lut|flood|doi thu|nha cung cap|bao cao|da xac minh|khao sat|survey|verified|published|competitor|statistics|thi phan|market share|gia thue|muc luong|ty gia|chinh sach|quy dinh|luong toi thieu)\b/.test(
			q,
		);
	const simple =
		context.provinceCodes.length === 1 &&
		!complex &&
		context.intents.length === 1 &&
		context.intents[0] === "province_stats" &&
		q.length <= 90 &&
		!/\b(va|and|or|hoac|vi sao|tai sao|why|the nao|so sanh|compare|phan tich|du bao|forecast|growth|tang truong|mat do|density|phuong|xa|huyen|quan|cap moi|luy ke|trieu|million)\b|[,;:\d]/.test(
			q,
		);
	const direct =
		simple && /\b(dan so|population)\b/.test(q) && !/\b(grdp|fdi)\b/.test(q)
			? "POP_AVG"
			: null;
	return {
		legal,
		general,
		complex,
		direct,
		model: "glm-5.3",
	};
}
