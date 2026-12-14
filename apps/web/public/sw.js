/*
 * Centfox Web 安装壳 service worker：只缓存应用壳（index + 带 hash 的
 * assets + 图标/manifest），不碰 relay 连接（WebSocket 不经 SW，跨域
 * 请求一律放行）。导航 network-first：在线永远拿新版 index，离线回落
 * 缓存壳；assets 文件名带 hash 且 _headers immutable，cache-first 安全。
 * 新版 SW 不自动接管：等页面提示用户刷新后发 SKIP_WAITING，避免
 * 会话中途被换版。
 */
const CACHE = "centfox-web-shell-v1";
const SHELL = [
	"/",
	"/index.html",
	"/manifest.webmanifest",
	"/favicon-32.png",
	"/apple-touch-icon.png",
	"/icon-192.png",
	"/icon-512.png",
	"/icon-maskable-192.png",
	"/icon-maskable-512.png",
];

self.addEventListener("install", (event) => {
	event.waitUntil(
		caches.open(CACHE).then((cache) => cache.addAll(SHELL)),
	);
});

self.addEventListener("activate", (event) => {
	event.waitUntil(
		caches
			.keys()
			.then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
			.then(() => self.clients.claim()),
	);
});

self.addEventListener("message", (event) => {
	if (event.data && event.data.type === "SKIP_WAITING") void self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
	const { request } = event;
	if (request.method !== "GET") return;
	const url = new URL(request.url);
	if (url.origin !== self.location.origin) return;

	if (request.mode === "navigate") {
		event.respondWith(
			fetch(request)
				.then((response) => {
					const copy = response.clone();
					void caches.open(CACHE).then((cache) => cache.put("/index.html", copy));
					return response;
				})
				.catch(() => caches.match("/index.html")),
		);
		return;
	}

	if (url.pathname.startsWith("/assets/") || SHELL.includes(url.pathname)) {
		event.respondWith(
			caches.match(request).then(
				(cached) =>
					cached ??
					fetch(request).then((response) => {
						if (response.ok) {
							const copy = response.clone();
							void caches.open(CACHE).then((cache) => cache.put(request, copy));
						}
						return response;
					}),
			),
		);
	}
});
