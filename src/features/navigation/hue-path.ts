export const shortStudyPaths = [
	"/atlas",
	"/customers",
	"/compare",
	"/fieldwork",
	"/heritage",
];

export function isShortHuePath(pathname: string) {
	return pathname === "/" || shortStudyPaths.includes(pathname);
}

export function hueNavHref(pathname: string, href: string) {
	if (!isShortHuePath(pathname)) return href;
	if (href === "/hue") return "/";
	const short = href.slice(4);
	return href.startsWith("/hue/") && shortStudyPaths.includes(short)
		? short
		: href;
}
