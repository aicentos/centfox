import { useEffect, useState } from "react";

import { type Lang, useLang } from "./lang";

/**
 * 极简客户端路由：只支持站内固定路径。
 * 不用第三方路由库——页面就四个，History API 加一个订阅足够。
 */

export const ROUTES = ["/", "/features", "/download", "/about"] as const;
export type RoutePath = (typeof ROUTES)[number];

type Meta = { title: string; description: string };

/** 每个路由的两套标题与描述：切语言时一并换掉，否则标签页还停在旧语言。 */
export const ROUTE_META: Record<RoutePath, Record<Lang, Meta>> = {
	"/": {
		zh: {
			title: "Centfox：Aicentos 桌面 AI Agent，写代码、做设计、处理文档",
			description:
				"Centfox 是 Aicentos 的桌面 AI Agent 客户端，支持 macOS、Windows 和 Linux。粘贴 Aicentos Key 即用，双协议接入并自动拉取模型；它能读代码、跑命令、审阅改动、用 Git 提交，还能设计真实的 React 页面，并处理文档、表格与演示文稿。",
		},
		en: {
			title: "Centfox: the Aicentos desktop AI agent for code, design and documents",
			description:
				"Centfox is the Aicentos desktop AI agent client for macOS, Windows and Linux. Paste your Aicentos key and go — both protocols, models loaded automatically. It reads code, runs commands, reviews diffs, commits with Git, designs real React pages, and works through documents, spreadsheets and decks.",
		},
	},
	"/features": {
		zh: {
			title: "功能 · Centfox",
			description: "日常事务、编程协作、多形态回答、批量任务、能力广场、并行工作流与主动澄清。",
		},
		en: {
			title: "Features · Centfox",
			description:
				"Daily work, coding collaboration, rich answers, batch tasks, a capability marketplace, parallel workflows and proactive clarification.",
		},
	},
	"/download": {
		zh: {
			title: "下载 · Centfox",
			description: "macOS、Windows、Linux 桌面客户端与手机端，填入 Aicentos Key 即可使用。",
		},
		en: {
			title: "Download · Centfox",
			description: "Desktop clients for macOS, Windows and Linux, plus mobile. Get started with an Aicentos key.",
		},
	},
	"/about": {
		zh: {
			title: "关于 · Centfox",
			description: "Centfox 从哪里开始、是什么、如何扩展工作台，以及我们要去的地方。",
		},
		en: {
			title: "About · Centfox",
			description: "Where Centfox started, what it is, how to extend it, and where we are going.",
		},
	},
};

/** 把地址栏路径归一化成已知路由；未知路径回落到首页。 */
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
		const meta = ROUTE_META[path][lang];
		document.title = meta.title;
		for (const selector of ['meta[name="description"]', 'meta[property="og:title"]', 'meta[property="og:description"]']) {
			const tag = document.querySelector<HTMLMetaElement>(selector);
			if (!tag) continue;
			tag.setAttribute("content", selector.includes("description") ? meta.description : meta.title);
		}
	}, [path, lang]);
}
