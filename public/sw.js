// Field companion service worker: keeps the /field shell usable offline.
// API calls are never cached (auth + freshness); the page queues writes in IndexedDB.
const CACHE = "ecom-field-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
	event.waitUntil(
		caches
			.keys()
			.then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
			.then(() => self.clients.claim()),
	);
});

self.addEventListener("fetch", (event) => {
	const req = event.request;
	const url = new URL(req.url);
	if (req.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
	if (req.mode === "navigate" && url.pathname.startsWith("/field/")) {
		// Network first, fall back to the last good copy of the page.
		event.respondWith(
			fetch(req)
				.then((res) => {
					if (res.ok) caches.open(CACHE).then((c) => c.put(req, res.clone()));
					return res;
				})
				.catch(() => caches.match(req).then((hit) => hit || new Response("Ngoại tuyến", { status: 503 }))),
		);
		return;
	}
	if (url.pathname.startsWith("/_next/static/") || url.pathname === "/field.webmanifest") {
		// Immutable build assets: cache first.
		event.respondWith(
			caches.match(req).then(
				(hit) =>
					hit ||
					fetch(req).then((res) => {
						if (res.ok) caches.open(CACHE).then((c) => c.put(req, res.clone()));
						return res;
					}),
			),
		);
	}
});
