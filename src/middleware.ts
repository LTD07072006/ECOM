import { type NextRequest, NextResponse } from "next/server";
import {
	buildEmbedFrameAncestors,
	parseAllowedOriginsEnv,
	verifyEmbedToken,
} from "./features/partner-api/origins";
import {
	defaultLocaleForPath,
	isUiLocale,
	LOCALE_COOKIE,
	LOCALE_HEADER,
} from "./lib/i18n/locale";

/**
 * Public national routes retired in favour of the Huế tabs. Exact paths only:
 * API routes such as `/api/decision` are backend and stay reachable.
 */
const RETIRED_ROUTE_TARGETS: Readonly<Record<string, string>> = {
	"/": "/hue",
	"/customer-research": "/hue/customers",
	"/decision": "/hue/compare",
	"/investor-guide": "/hue/atlas",
	"/site-visit": "/hue/fieldwork",
};

export function retiredRouteTarget(pathname: string): string | null {
	return RETIRED_ROUTE_TARGETS[pathname] ?? null;
}

export function buildContentSecurityPolicy(
	nonce: string,
	frameAncestors = "frame-ancestors 'none'",
) {
	// No 'strict-dynamic': it makes browsers ignore 'self', and Next.js emits
	// <link rel="preload" as="script"> for lazy chunks without a nonce, so those
	// same-origin chunks were blocked. 'self' plus the nonce still forbids
	// third-party and un-nonced inline script.
	const scriptSources = [
		"'self'",
		`'nonce-${nonce}'`,
		...(process.env.NODE_ENV === "development" ? ["'unsafe-eval'"] : []),
	].join(" ");
	return [
		"default-src 'self'",
		`script-src ${scriptSources}`,
		"style-src 'self' 'unsafe-inline'",
		"img-src 'self' data: blob: https://tiles.openfreemap.org https://tile.openstreetmap.org https://apis.wemap.asia https://alpha-api.wemap.asia",
		"font-src 'self' data: https://tiles.openfreemap.org https://apis.wemap.asia https://alpha-api.wemap.asia",
		"connect-src 'self' https://tiles.openfreemap.org https://tile.openstreetmap.org https://apis.wemap.asia https://alpha-api.wemap.asia",
		"worker-src 'self' blob:",
		"object-src 'none'",
		"base-uri 'self'",
		"form-action 'self'",
		frameAncestors,
	].join("; ");
}

async function resolveFrameAncestors(request: NextRequest): Promise<string> {
	const pathname = request.nextUrl.pathname;
	const isEmbed = pathname === "/embed" || pathname.startsWith("/embed/");
	if (!isEmbed) return "frame-ancestors 'none'";

	const embedToken = request.nextUrl.searchParams.get("embedToken");
	if (embedToken) {
		const secret = process.env.ECOM_EMBED_SECRET ?? "";
		const verified = await verifyEmbedToken(embedToken, secret);
		return buildEmbedFrameAncestors(verified ? verified.origins : []);
	}
	const envOrigins = parseAllowedOriginsEnv(
		process.env.ECOM_EMBED_ALLOWED_ORIGINS,
	);
	return buildEmbedFrameAncestors(envOrigins);
}

export async function middleware(request: NextRequest) {
	const retired = retiredRouteTarget(request.nextUrl.pathname);
	if (retired) {
		// Permanent, and rebuilt from pathname alone so client queries never ride along.
		const url = request.nextUrl.clone();
		url.pathname = retired;
		url.search = "";
		return NextResponse.redirect(url, 308);
	}

	const requested = request.nextUrl.searchParams.get("lang");
	const cookie = request.cookies.get(LOCALE_COOKIE)?.value;
	const locale = isUiLocale(requested)
		? requested
		: isUiLocale(cookie)
			? cookie
			: defaultLocaleForPath(request.nextUrl.pathname);

	const nonce = btoa(crypto.randomUUID());
	const frameAncestors = await resolveFrameAncestors(request);
	const csp = buildContentSecurityPolicy(nonce, frameAncestors);

	const headers = new Headers(request.headers);
	headers.set(LOCALE_HEADER, locale);
	headers.set("x-nonce", nonce);
	headers.set("Content-Security-Policy", csp);
	const response = NextResponse.next({ request: { headers } });
	response.headers.set("Content-Security-Policy", csp);

	if (isUiLocale(requested) && requested !== cookie) {
		response.cookies.set(LOCALE_COOKIE, requested, {
			path: "/",
			maxAge: 60 * 60 * 24 * 365,
			sameSite: "lax",
			secure: process.env.NODE_ENV === "production",
		});
	}
	return response;
}

export const config = {
	matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
};
