import { projectIdentity } from "../portal/identity";
import { resolveChatProvider } from "./client";
export async function chatPermissions(request: Request) {
	const identity = await projectIdentity(request);
	const publicGlm =
		!process.env.ECOM_AI_SETTINGS_DIR && resolveChatProvider() === "zai";
	return {
		identity,
		allowAi:
			publicGlm || identity !== null || process.env.ECOM_PUBLIC_AI_CHAT === "1",
	};
}
