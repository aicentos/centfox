import type { Lang } from "./lang";

export const SITE_URL = "https://centfox.aicentos.com";
export const ROUTES = [
	"/",
	"/features",
	"/marketplace",
	"/pricing",
	"/download",
	"/about",
	"/compare",
	"/session-migration",
	"/worktree",
	"/remote-control",
] as const;
export type RoutePath = (typeof ROUTES)[number];

type Meta = { title: string; description: string };

/** 每个路由的两套标题与描述：切语言时一并换掉，否则标签页还停在旧语言。 */
export const ROUTE_META: Record<RoutePath, Record<Lang, Meta>> = {
	"/": {
		zh: {
			title: "Centfox：Aicentos 的桌面 Agent，编码与内容创作全在桌面跑完",
			description:
				"Centfox 是 Aicentos 的桌面 AI Agent 客户端，支持 macOS、Windows 和 Linux。粘贴 Aicentos Key 即用，双协议接入并自动拉取模型；统一文件预览与动态插件推荐、五家会话迁移、Git worktree 隔离、Web 远程控制、Codemode、Goal 与更新中心都在一个工作台里。",
		},
		en: {
			title: "Centfox: the Aicentos desktop agent — coding and content creation",
			description:
				"Centfox is the Aicentos desktop AI agent client for macOS, Windows and Linux. Paste your Aicentos key and go — both protocols, models loaded automatically. Unified file preview with dynamic plugin recommendations, session migration from five tools, Git worktree isolation, web remote control, Codemode, Goal mode and an Update Center, all in one workbench.",
		},
	},
	"/features": {
		zh: {
			title: "功能 · Centfox",
			description:
				"日常事务、编程协作、多形态回答、批量任务与能力广场，加上统一文件预览、会话迁移、Git worktree 隔离、Web 远程控制、Codemode、声明式主题、自动化预检、Goal、更新中心与视频生成。",
		},
		en: {
			title: "Features · Centfox",
			description:
				"Daily work, coding collaboration, rich answers, batch tasks and a capability marketplace, plus unified file preview, session migration, Git worktree isolation, web remote control, Codemode, declarative themes, automation prechecks, Goal mode, an Update Center and video generation.",
		},
	},
	"/marketplace": {
		zh: {
			title: "能力市场 · Centfox",
			description:
				"Centfox 能力市场：插件、Skills、MCP 服务、组合包、官方可选插件与主题，条目实时来自官方索引，不用登录就能逛，在客户端里一键安装。",
		},
		en: {
			title: "Marketplace · Centfox",
			description:
				"The Centfox marketplace: plugins, Skills, MCP servers, bundles, official optional plugins and themes, loaded live from the official index. Browse without signing in, install in one click in the app.",
		},
	},
	"/pricing": {
		zh: {
			title: "定价与边界 · Centfox",
			description:
				"Centfox 客户端免费、免账号、遥测硬关；模型按 Aicentos 额度按量计费，Key 保存在本机，也可以连接自己的模型与端点，不用 Aicentos 也能用。收费、账号、数据与锁定边界一页讲清。",
		},
		en: {
			title: "Pricing & boundaries · Centfox",
			description:
				"The Centfox client is free, needs no account and has telemetry hard-off. Models are billed by Aicentos usage, your key stays on your machine, and you can connect your own models and endpoints instead. Pricing, accounts, data and lock-in boundaries on one page.",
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
			description: "了解 Aicentos 打造的 Centfox、工作区扩展、在线模型的数据访问范围和项目来源。",
		},
		en: {
			title: "About · Centfox",
			description: "Learn about Centfox by Aicentos, workspace extensions, data sent to online models and project origins.",
		},
	},
	"/compare": {
		zh: {
			title: "Centfox vs Cursor / Claude Code / Codex 对比 · Centfox",
			description:
				"IDE 内嵌、终端 CLI 与桌面 Agent 三种形态对比：模型选择自由度、一把 Aicentos Key 双协议接入、本地文件执行、Git worktree 隔离、会话迁移与 Web 远程控制，帮你选对工具。",
		},
		en: {
			title: "Centfox vs Cursor, Claude Code and Codex · Centfox",
			description:
				"IDE-embedded, terminal CLI and desktop agent compared: model choice, one Aicentos key over both protocols, local file execution, Git worktree isolation, session migration and web remote control.",
		},
	},
	"/session-migration": {
		zh: {
			title: "会话迁移：Claude Code / Codex 等五家旧会话导入 · Centfox",
			description:
				"并行扫描 Claude Code、Codex、Gemini、OpenCode、OpenClaw 的本机会话，筛选预览后选择导入，导入后可继续对话；Centfox 自有会话可导出 Markdown/JSON 批量搬家。",
		},
		en: {
			title: "Session migration from Claude Code, Codex and more · Centfox",
			description:
				"Scan local sessions from Claude Code, Codex, Gemini, OpenCode and OpenClaw in parallel, preview and import selectively into continuable Centfox sessions; export your own as Markdown or JSON.",
		},
	},
	"/worktree": {
		zh: {
			title: "Git Worktree 会话隔离、快照恢复与自动清理 · Centfox",
			description:
				"Centfox 会话可在独立 Git worktree 里运行：从新 worktree 或 PR 开始、AI 起分支名、应用回项目可撤销、冲突交 Agent、删除留快照可恢复、按闲置自动清理。",
		},
		en: {
			title: "Git worktree session isolation, snapshots and cleanup · Centfox",
			description:
				"Run Centfox sessions in isolated Git worktrees: start fresh or from a PR, AI-named branches, apply back with one undo, conflicts to the agent, snapshot restore and idle auto-cleanup.",
		},
	},
	"/remote-control": {
		zh: {
			title: "Web 版远程控制桌面 Agent · Centfox",
			description:
				"浏览器打开 Web 版，连接码、配对链接或扫码配对桌面 Centfox：查看会话、新建任务、附件与离线排队、文件只读预览与远程桌面，任务仍跑在自己的机器上。",
		},
		en: {
			title: "Web remote control for your desktop agent · Centfox",
			description:
				"Pair the web app with desktop Centfox by connection code, link or QR: check sessions, start tasks, attachments with offline queue, read-only file preview and remote desktop — tasks stay on your machine.",
		},
	},
};

export function pageInfo(path: RoutePath, lang: Lang) {
	const meta = ROUTE_META[path][lang];
	const url = SITE_URL + path;
	const markdown = SITE_URL + (path === "/" ? "/index.md" : path + ".md");
	const app = SITE_URL + "/#software";
	const publisher = SITE_URL + "/#organization";
	const schema = JSON.stringify({
		"@context": "https://schema.org",
		"@graph": [
			{ "@type": "Organization", "@id": publisher, name: "Aicentos", url: "https://aicentos.com" },
			{
				"@type": "SoftwareApplication", "@id": app, name: "Centfox", url: SITE_URL,
				applicationCategory: "DeveloperApplication", operatingSystem: "Windows, macOS, Linux",
				downloadUrl: SITE_URL + "/download", publisher: { "@id": publisher },
			},
			{
				"@type": path === "/about" ? "AboutPage" : "WebPage",
				"@id": url + "#page", url, name: meta.title, description: meta.description,
				inLanguage: lang, about: { "@id": app },
			},
		],
	}).replaceAll("<", "\\u003c");
	return { ...meta, url, markdown, schema };
}

/** 每版本独立页 /download/<version>/：构建时从发布说明生成，客户端路由同样识别。 */
export type VersionPath = `/download/${string}`;
export type MarketDetailPath = `/marketplace/${string}/${string}`;
export type AppPath = RoutePath | VersionPath | MarketDetailPath;

const MARKET_DETAIL_PATTERN = /^\/marketplace\/(plugins|skills|mcp|bundles|official|themes)\/([^/]+)$/;

/** 能力详情页 /marketplace/<分区>/<id>：条目运行时拉索引，路由只认形状。 */
export function marketDetailFromPath(path: string): { section: string; id: string } | undefined {
	const match = MARKET_DETAIL_PATTERN.exec(path.replace(/\/+$/, ""));
	if (!match) return undefined;
	try {
		return { section: match[1], id: decodeURIComponent(match[2]) };
	} catch {
		return undefined;
	}
}

export function marketDetailPageInfo(section: string, id: string, lang: Lang) {
	const title = lang === "zh" ? `${id} · 能力市场 · Centfox` : `${id} · Marketplace · Centfox`;
	const description =
		lang === "zh"
			? `在 Centfox 能力市场查看 ${id} 的版本、作者与声明权限，点安装唤起客户端确认后一键装上。`
			: `See ${id} in the Centfox marketplace — version, author and declared permissions — then install it in the app with one click.`;
	const url = `${SITE_URL}/marketplace/${section}/${encodeURIComponent(id)}/`;
	const schema = JSON.stringify({
		"@context": "https://schema.org",
		"@type": "WebPage",
		"@id": url + "#page",
		url,
		name: title,
		description,
		inLanguage: lang,
		isPartOf: { "@type": "WebSite", url: SITE_URL },
	}).replaceAll("<", "\\u003c");
	return { title, description, url, markdown: SITE_URL + "/marketplace.md", schema };
}

const VERSION_PATH_PATTERN = /^\/download\/(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/;

export function versionFromPath(path: string): string | undefined {
	return VERSION_PATH_PATTERN.exec(path.replace(/\/+$/, ""))?.[1];
}

export function versionPath(version: string): VersionPath {
	return `/download/${version}`;
}

export function versionPageInfo(version: string, lang: Lang, summary?: string) {
	const title =
		lang === "zh" ? `Centfox v${version} 更新内容与下载 · Centfox` : `Centfox v${version} release notes & downloads · Centfox`;
	const description =
		summary ??
		(lang === "zh"
			? `Centfox v${version} 的更新内容与 macOS、Windows、Linux 安装包下载。`
			: `What's new in Centfox v${version}, with macOS, Windows and Linux installer downloads.`);
	const url = SITE_URL + versionPath(version) + "/";
	const app = SITE_URL + "/#software";
	const publisher = SITE_URL + "/#organization";
	const schema = JSON.stringify({
		"@context": "https://schema.org",
		"@graph": [
			{ "@type": "Organization", "@id": publisher, name: "Aicentos", url: "https://aicentos.com" },
			{
				"@type": "SoftwareApplication",
				"@id": app,
				name: "Centfox",
				url: SITE_URL,
				applicationCategory: "DeveloperApplication",
				operatingSystem: "Windows, macOS, Linux",
				softwareVersion: version,
				releaseNotes: url,
				downloadUrl: url,
				publisher: { "@id": publisher },
			},
			{
				"@type": "WebPage",
				"@id": url + "#page",
				url,
				name: title,
				description,
				inLanguage: lang,
				about: { "@id": app },
				isPartOf: { "@type": "WebSite", url: SITE_URL },
				breadcrumb: {
					"@type": "BreadcrumbList",
					itemListElement: [
						{ "@type": "ListItem", position: 1, name: lang === "zh" ? "下载" : "Download", item: SITE_URL + "/download" },
						{ "@type": "ListItem", position: 2, name: `v${version}`, item: url },
					],
				},
			},
		],
	}).replaceAll("<", "\\u003c");
	return { title, description, url, markdown: SITE_URL + "/llms.txt", schema };
}
