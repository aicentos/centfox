import { pageInfo, ROUTES, ROUTE_META, SITE_URL, type RoutePath } from "./src/app/pages";

const guides: Record<RoutePath, [string, string, string]> = {
	"/": [
		"getting-started/",
		"安装后填入 Aicentos Key，再选择工作区。Claude 格式使用 https://aicentos.com，OpenAI 格式使用 https://aicentos.com/v1。",
		"Enter your Aicentos Key and choose a workspace. Use https://aicentos.com for Claude and https://aicentos.com/v1 for OpenAI.",
	],
	"/features": [
		"examples/",
		"Work 可以整理会议纪要、分析表格。Coding 可以修改项目文件、运行测试并查看 Git 差异。",
		"Use Work to summarize meetings and analyze tables. Use Coding to edit files, run tests and review Git changes.",
	],
	"/download": [
		"getting-started/installation-and-updates/",
		"下载页根据设备推荐安装方式。Mac 可在「其他版本」中选择 Apple Silicon 或 Intel 安装包。",
		"The download page suggests an installer. Choose Apple Silicon or Intel under Other builds on Mac.",
	],
	"/about": [
		"reference/security-and-data/",
		"工作区保存在本机。使用在线模型时，提示词与任务相关的文件内容会发送给模型服务。",
		"Workspaces are local. Online models receive prompts and relevant file contents.",
	],
};

function guide(path: RoutePath) {
	const [slug, zh, en] = guides[path];
	return { zh, en, href: SITE_URL + "/docs/" + slug };
}

function escape(text: string) {
	return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
}

export function renderPage(template: string, path: RoutePath) {
	const page = pageInfo(path, "zh");
	const title = escape(page.title);
	const description = escape(page.description);
	// OG/Twitter 分享图用 1200×630 PNG（webp 部分平台不认）；hero.webp 仍作站内展示图。
	const image = SITE_URL + "/og.png";
	const metadata = [
		'<title>' + title + '</title>',
		'<meta name="description" content="' + description + '">',
		'<link rel="canonical" href="' + page.url + '">',
		'<link rel="alternate" hreflang="zh-CN" href="' + page.url + '?lang=zh">',
		'<link rel="alternate" hreflang="en" href="' + page.url + '?lang=en">',
		'<link rel="alternate" hreflang="x-default" href="' + page.url + '">',
		'<link rel="alternate" type="application/rss+xml" title="Centfox Changelog" href="' + SITE_URL + '/changelog/rss.xml">',
		'<link rel="alternate" type="text/markdown" href="' + page.markdown + '">',
		'<meta property="og:url" content="' + page.url + '">',
		'<meta property="og:type" content="website">',
		'<meta property="og:site_name" content="Centfox">',
		'<meta name="twitter:card" content="summary_large_image">',
		'<meta property="og:image:width" content="1200">',
		'<meta property="og:image:height" content="630">',
		'<meta property="og:image:type" content="image/png">',
		'<meta property="og:image:alt" content="Centfox — 一把 Key，跑遍所有大模型">',
		...Object.entries({ title, description, image }).flatMap(([key, value]) => [
			'<meta property="og:' + key + '" content="' + value + '">',
			'<meta name="twitter:' + key + '" content="' + value + '">',
		]),
		'<script type="application/ld+json" id="page-schema">' + page.schema + '</script>',
	];
	const links = ROUTES.map((route) => '<a href="' + route + '">' + escape(ROUTE_META[route].zh.title) + '</a>');
	const details = guide(path);
	const summary = [
		'<main><h1>' + title + '</h1>',
		'<p>' + description + '</p><p>' + escape(details.zh) + '</p>',
		'<nav>' + links.join(" · ") + ' · <a href="' + details.href + '">使用指南</a></nav></main>',
	];
	return template.replace("<!-- page-meta -->", () => metadata.join("\n"))
		.replace("<!-- page-summary -->", () => summary.join("\n"));
}

export interface ChangelogEntry {
	version: string;
	date: string;
	summary: string;
}

export function resources(changelog: ChangelogEntry[] = [], lastmod = new Date().toISOString().slice(0, 10)) {
	const docs = SITE_URL + "/docs";
	const files = new Map<string, string>();
	const index = ["# Centfox", "", "> Aicentos 桌面 AI Agent · Desktop AI agent by Aicentos", ""];
	const pages: string[] = [];
	for (const path of ROUTES) {
		const { title, description, url, markdown } = pageInfo(path, "zh");
		const en = ROUTE_META[path].en;
		const details = guide(path);
		const content = [
			"# " + title, description, details.zh, "## " + en.title, en.description, details.en,
			"[Centfox](" + url + ") · [使用指南 / Guide](" + details.href + ")", "",
		].join("\n\n");
		files.set(new URL(markdown).pathname, content);
		pages.push(content);
		index.push("- [" + title + "](" + markdown + "): " + description);
	}
	index.push("", "## 文档 / Documentation", "", "- [产品说明](" + SITE_URL + "/llms-full.txt)",
		"- [文档目录](" + docs + "/llms.txt)", "- [English docs](" + docs + "/llms.txt?lang=en)",
		"- [文档全文](" + docs + "/llms-full.txt)", "");
	files.set("/llms.txt", index.join("\n"));
	files.set("/llms-full.txt", pages.join("---\n\n"));
	files.set("/robots.txt", ["User-agent: *", "Allow: /", "Disallow: /docs/api/", "",
		"Sitemap: " + SITE_URL + "/sitemap.xml", "Sitemap: " + docs + "/sitemap.xml", ""].join("\n"));
	files.set("/sitemap.xml", [
		'<?xml version="1.0" encoding="UTF-8"?>',
		'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
		...ROUTES.map((route) =>
			"  <url><loc>" + SITE_URL + route + "</loc><lastmod>" + lastmod + "</lastmod>" +
			'<xhtml:link rel="alternate" hreflang="zh-CN" href="' + SITE_URL + route + '?lang=zh"/>' +
			'<xhtml:link rel="alternate" hreflang="en" href="' + SITE_URL + route + '?lang=en"/>' +
			'<xhtml:link rel="alternate" hreflang="x-default" href="' + SITE_URL + route + '"/></url>'),
		"</urlset>", "",
	].join("\n"));
	files.set("/changelog/rss.xml", [
		'<?xml version="1.0" encoding="UTF-8"?>',
		'<rss version="2.0"><channel>',
		"<title>Centfox Changelog</title>",
		"<link>" + SITE_URL + "/download</link>",
		"<description>Centfox 版本更新 / Release updates</description>",
		"<language>zh-CN</language>",
		...changelog.map((entry) =>
			"<item><title>Centfox " + escape(entry.version) + "</title>" +
			"<link>" + SITE_URL + "/download</link>" +
			"<guid isPermaLink=\"false\">centfox-" + escape(entry.version) + "</guid>" +
			"<pubDate>" + new Date(entry.date + "T00:00:00Z").toUTCString() + "</pubDate>" +
			"<description>" + escape(entry.summary) + "</description></item>"),
		"</channel></rss>", "",
	].join("\n"));
	return files;
}
