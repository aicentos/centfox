import { useEffect, useState } from "react";

import { useLang } from "./lang";

import { ROUTES, pageInfo, type RoutePath } from "./pages";
export { ROUTES, ROUTE_META, type RoutePath } from "./pages";

export function normalizePath(pathname: string): RoutePath {
	const clean = pathname.replace(/\/+$/, "") || "/";
	return (ROUTES as readonly string[]).includes(clean) ? (clean as RoutePath) : "/";
}

const listeners = new Set<() => void>();

function emit() {
	for (const listener of listeners) listener();
}

/** 站内跳转：改历史记录但不刷新页面。 */
export function navigate(to: string, options: { replace?: boolean } = {}) {
	const path = normalizePath(new URL(to, window.location.origin).pathname);
	if (path === normalizePath(window.location.pathname) && !to.includes("#")) return;
	if (options.replace) window.history.replaceState(null, "", to);
	else window.history.pushState(null, "", to);
	emit();

	// 带锚点时滚动到目标，其余一律回到顶部——跨页时保留上一页滚动位置会很怪。
	const hash = to.split("#")[1];
	if (hash) {
		const target = document.getElementById(hash);
		target?.scrollIntoView({ behavior: "instant" as ScrollBehavior, block: "start" });
	} else {
		window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
	}
}

export function useRoutePath(): RoutePath {
	const [path, setPath] = useState<RoutePath>(() => normalizePath(window.location.pathname));

	useEffect(() => {
		const update = () => setPath(normalizePath(window.location.pathname));
		listeners.add(update);
		window.addEventListener("popstate", update);
		return () => {
			listeners.delete(update);
			window.removeEventListener("popstate", update);
		};
	}, []);

	return path;
}

/** 路由或语言变化时同步文档标题与描述，客户端渲染的页面靠这一步保住可读的标签页。 */
export function useDocumentMeta(path: RoutePath) {
	const { lang } = useLang();
	useEffect(() => {
		const meta = pageInfo(path, lang);
		document.querySelector('link[rel="canonical"]')?.setAttribute("href", meta.url);
		document.querySelector('link[type="text/markdown"]')?.setAttribute("href", meta.markdown);
		document.querySelector('meta[property="og:url"]')?.setAttribute("content", meta.url);
		const schema = document.getElementById("page-schema");
		if (schema) schema.textContent = meta.schema;
		document.title = meta.title;
		for (const selector of ['meta[name="description"]', 'meta[name="twitter:title"]', 'meta[name="twitter:description"]', 'meta[property="og:title"]', 'meta[property="og:description"]']) {
			const tag = document.querySelector<HTMLMetaElement>(selector);
			if (!tag) continue;
			tag.setAttribute("content", selector.includes("description") ? meta.description : meta.title);
		}
	}, [path, lang]);
}
