import { type NextRequest, NextResponse } from "next/server";
import {
	googleMapsAllowedPath,
	googleMapsConfig,
	googleMapsCsp,
} from "./features/hue/google-maps";
import {
	buildEmbedFrameAncestors,
	parseAllowedOriginsEnv,
	verifyEmbedToken,
} from "./features/partner-api/origins";
import {
	DEFAULT_PUBLIC_LOCALE,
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

/**
 * The Google Maps directives a policy may name, each one spelled out. A list is
 * empty unless the operator configured the provider on an offered route.
 */
const googleMapsSources = (enabled: boolean) => ({
	script: enabled ? googleMapsCsp.script.join(" ") : "",
	style: enabled ? googleMapsCsp.style.join(" ") : "",
	font: enabled ? googleMapsCsp.font.join(" ") : "",
	image: enabled ? googleMapsCsp.image.join(" ") : "",
	connect: enabled ? googleMapsCsp.connect.join(" ") : "",
});

/**
 * `googleMaps` names the hosts and the `'unsafe-eval'` the Maps JavaScript API
 * documents, and is passed only where the provider is configured *and* offered.
 * It costs script permissions, so it is never the default.
 */
export function buildContentSecurityPolicy(
	nonce: string,
	frameAncestors = "frame-ancestors 'none'",
	{ googleMaps = false }: { googleMaps?: boolean } = {},
) {
	// No 'strict-dynamic': it makes browsers ignore 'self', and Next.js emits
	// <link rel="preload" as="script"> for lazy chunks without a nonce, so those
	// same-origin chunks were blocked. 'self' plus the nonce still forbids
	// third-party and un-nonced inline script.
	const google = googleMapsSources(googleMaps);
	const scriptSources = [
		"'self'",
		`'nonce-${nonce}'`,
		...(process.env.NODE_ENV === "development" ? ["'unsafe-eval'"] : []),
		...(googleMaps ? ["blob:", "'unsafe-eval'", google.script] : []),
	]
		.filter(Boolean)
		.join(" ");
	return [
		"default-src 'self'",
		`script-src ${scriptSources}`,
		`style-src 'self' 'unsafe-inline' ${google.style}`.trim(),
		`img-src 'self' data: blob: https://tiles.openfreemap.org https://tile.openstreetmap.org https://a.tile.openstreetmap.org https://b.tile.openstreetmap.org https://c.tile.openstreetmap.org https://tile.openstreetmap.de https://server.arcgisonline.com https://services.arcgisonline.com https://upload.wikimedia.org https://apis.wemap.asia https://alpha-api.wemap.asia ${google.image}`.trim(),
		`font-src 'self' data: https://tiles.openfreemap.org https://apis.wemap.asia https://alpha-api.wemap.asia ${google.font}`.trim(),
		`connect-src 'self' https://tiles.openfreemap.org https://tile.openstreetmap.org https://a.tile.openstreetmap.org https://b.tile.openstreetmap.org https://c.tile.openstreetmap.org https://tile.openstreetmap.de https://server.arcgisonline.com https://services.arcgisonline.com https://apis.wemap.asia https://alpha-api.wemap.asia ${google.connect}`.trim(),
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
	const defaultLocale = defaultLocaleForPath(request.nextUrl.pathname);
	const locale = isUiLocale(requested)
		? requested
		: isUiLocale(cookie)
			? cookie
			: defaultLocale;

	const nonce = btoa(crypto.randomUUID());
	const frameAncestors = await resolveFrameAncestors(request);
	// Only the two map routes, and only while the operator has the provider on.
	const googleMaps =
		googleMapsAllowedPath(request.nextUrl.pathname) &&
		googleMapsConfig().available;
	const csp = buildContentSecurityPolicy(nonce, frameAncestors, { googleMaps });

	const headers = new Headers(request.headers);
	headers.set(LOCALE_HEADER, locale);
	headers.set("x-nonce", nonce);
	headers.set("Content-Security-Policy", csp);
	const response = NextResponse.next({ request: { headers } });
	response.headers.set("Content-Security-Policy", csp);

	const shouldPersistRequested = isUiLocale(requested) && requested !== cookie;
	const shouldPersistRouteDefault =
		!isUiLocale(cookie) && defaultLocale !== DEFAULT_PUBLIC_LOCALE;
	if (shouldPersistRequested || shouldPersistRouteDefault) {
		const isHttps =
			request.nextUrl.protocol === "https:" ||
			request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ===
				"https";
		response.cookies.set(LOCALE_COOKIE, locale, {
			path: "/",
			maxAge: 60 * 60 * 24 * 365,
			sameSite: "lax",
			secure: isHttps,
		});
	}
	return response;
}

export const config = {
	matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
};
