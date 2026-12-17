import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
	INDEXNOW_KEY,
	INDEXNOW_KEY_LOCATION,
	LONG_GUIDES,
	longGuideUrl,
	renderPage,
	renderVersionPage,
	resources,
	type ReleasePageEntry,
} from "../discovery";
import { ROUTES } from "../src/app/pages";

/**
 * 预渲染快照、llms.txt 与 IndexNow 是给爬虫和 AI 读的合同：
 * 正文扩充、指南内链、key 文件与推送脚本任何一处漂移都要在这里失败，
 * 而不是等搜索引擎抓到空壳或拒绝提交才发现。
 */
const WEBSITE = fileURLToPath(new URL("..", import.meta.url));
const TEMPLATE = "<head><!-- page-meta --></head><body><div id=\"root\"><!-- page-summary --></div></body>";

describe("预渲染正文快照", () => {
	it.each(ROUTES)("%s 含中英正文、功能要点与指南/下载/文档/Web 版链接", (route) => {
		const html = renderPage(TEMPLATE, route);
		expect(html).not.toContain("<!-- page-");
		// 中英各至少 3 段正文（含描述与原有指南提示），且有要点列表。
		expect(html.match(/<p>/g)?.length ?? 0).toBeGreaterThanOrEqual(8);
		expect(html).toContain('<section lang="zh-CN">');
		expect(html).toContain('<section lang="en">');
		expect(html).toContain("<h2>功能要点</h2>");
		expect(html).toContain("<h3>Highlights</h3>");
		expect(html.match(/<li>/g)?.length ?? 0).toBeGreaterThanOrEqual(12);
		expect(html).toContain("Aicentos");
		// 三篇长尾指南内链（中英标题各一份）。
		for (const guide of LONG_GUIDES) {
			expect(html).toContain('href="' + longGuideUrl(guide.slug) + '"');
			expect(html).toContain(guide.zh);
			expect(html).toContain(guide.en);
		}
		expect(html).toContain('href="/download"');
		expect(html).toContain('href="https://centfox.aicentos.com/docs"');
		expect(html).toContain('href="https://app.centfox.aicentos.com"');
		// 快照不隐藏：JS 挂载时整体替换，隐藏文本会被搜索引擎判为作弊。
		expect(html).not.toMatch(/display:\s*none|visibility:\s*hidden|hidden[ >]/);
	});
});

describe("主页与功能页快照同步最近更新", () => {
	it.each(["/", "/features"] as const)("%s 快照含 近几个版本新特性与真实口径", (route) => {
		const html = renderPage(TEMPLATE, route);
		for (const text of ["会话迁移", "Git worktree", "Codemode", "自动化预检", "Goal", "更新中心", "首启向导", "视频生成", "尚未发布到 npm", "未签名"]) {
			expect(html).toContain(text);
		}
		expect(html).not.toContain("magpie plugin add");
	});

	it("会话迁移与 worktree 指南链到新文档页", () => {
		expect(renderPage(TEMPLATE, "/session-migration")).toContain(
			'href="https://centfox.aicentos.com/docs/product/session-migration/"',
		);
		expect(renderPage(TEMPLATE, "/worktree")).toContain('href="https://centfox.aicentos.com/docs/product/worktree/"');
	});
});

describe("llms.txt 与 sitemap", () => {
	const files = resources([], "2026-12-15");

	it("sitemap 与 llms.txt 同步四个专题页", () => {
		const sitemap = files.get("/sitemap.xml") ?? "";
		const llms = files.get("/llms.txt") ?? "";
		for (const topic of ["/compare", "/session-migration", "/worktree", "/remote-control"]) {
			expect(sitemap).toContain("<loc>https://centfox.aicentos.com" + topic + "</loc>");
			expect(llms).toContain("https://centfox.aicentos.com" + topic + ".md");
			expect(files.get(topic + ".md")).toContain("Centfox");
		}
	});

	it("llms.txt 索引增加三篇深度指南", () => {
		const llms = files.get("/llms.txt") ?? "";
		expect(llms).toContain("## 深度指南 / Guides");
		for (const guide of LONG_GUIDES) {
			expect(llms).toContain("[" + guide.zh + "](" + longGuideUrl(guide.slug) + ")");
			expect(llms).toContain("[" + guide.en + "](" + longGuideUrl(guide.slug) + ")");
		}
	});

	it("官网 sitemap 不收指南（docs sitemap 自动收），无版本数据时只有登记路由（含专题页）", () => {
		const sitemap = files.get("/sitemap.xml") ?? "";
		expect(sitemap).not.toContain("/docs/guides/");
		expect(sitemap.match(/<url>/g)).toHaveLength(ROUTES.length);
	});
});

describe("IndexNow", () => {
	it("key 是 32 位十六进制，public 验证文件内容即 key 本身", () => {
		expect(INDEXNOW_KEY).toMatch(/^[0-9a-f]{32}$/);
		const onDisk = readFileSync(join(WEBSITE, "public", INDEXNOW_KEY + ".txt"), "utf8");
		expect(onDisk.trim()).toBe(INDEXNOW_KEY);
		expect(INDEXNOW_KEY_LOCATION).toBe("https://centfox.aicentos.com/" + INDEXNOW_KEY + ".txt");
	});

	it("推送脚本与 discovery 共用同一 key，含官网路由、三篇指南与 dry-run", () => {
		const script = readFileSync(join(WEBSITE, "..", "scripts", "ops", "indexnow-ping.mjs"), "utf8");
		expect(script).toContain('"' + INDEXNOW_KEY + '"');
		expect(script).toContain("https://api.indexnow.org/indexnow");
		expect(script).toContain('"centfox.aicentos.com"');
		expect(script).toContain("--dry-run");
		for (const route of ROUTES) {
			expect(script).toContain(route === "/" ? "`https://${HOST}/`" : "`https://${HOST}" + route + "`");
		}
		for (const guide of LONG_GUIDES) {
			expect(script).toContain("/docs/guides/" + guide.slug + "/");
		}
	});
});


describe("每版本独立页与 GEO 同步", () => {
	const releases: ReleasePageEntry[] = [
		{
			version: "0.1.6",
			date: "2026-12-16",
			body: "# Centfox 0.1.6\n\n## English\n\n### Improvements\n\n- **Faster.** Cold start improved.\n\n## 中文\n\n### 改进\n\n- **更快。** 冷启动优化。",
		},
		{
			version: "0.1.5",
			date: "2026-12-15",
			body: "# Centfox 0.1.5\n\n## 中文\n\n### 改进\n\n- **预览。** 统一文件预览。",
		},
	];
	const files = resources([], "2026-12-16", releases);

	it("版本页带 canonical/hreflang/OG/Twitter 与 SoftwareApplication JSON-LD", () => {
		const html = renderVersionPage(TEMPLATE, releases[0], { older: "0.1.5" });
		expect(html).toContain("<title>Centfox v0.1.6 更新内容与下载 · Centfox</title>");
		expect(html).toContain('<link rel="canonical" href="https://centfox.aicentos.com/download/0.1.6/">');
		expect(html).toContain('hreflang="zh-CN" href="https://centfox.aicentos.com/download/0.1.6/?lang=zh"');
		expect(html).toContain('hreflang="en" href="https://centfox.aicentos.com/download/0.1.6/?lang=en"');
		expect(html).toContain('<meta property="og:title"');
		expect(html).toContain('<meta name="twitter:description"');
		expect(html).toContain('"@type":"SoftwareApplication"');
		expect(html).toContain('"softwareVersion":"0.1.6"');
		expect(html).toContain('"releaseNotes":"https://centfox.aicentos.com/download/0.1.6/"');
	});

	it("版本页正文含中英更新日志、平台下载与上下版导航", () => {
		const html = renderVersionPage(TEMPLATE, releases[0], { older: "0.1.5" });
		expect(html).toContain("<strong>更快。</strong> 冷启动优化。");
		expect(html).toContain("<strong>Faster.</strong> Cold start improved.");
		expect(html).toContain(
			"https://github.com/aicentos/centfox/releases/download/v0.1.6/Centfox-0.1.6-arm64.dmg",
		);
		expect(html).toContain('href="/download/0.1.5/"');
		expect(html).toContain('href="/download"');
		const older = renderVersionPage(TEMPLATE, releases[1], { newer: "0.1.6" });
		expect(older).toContain('href="/download/0.1.6/"');
	});

	it("sitemap、RSS、llms 与 releases.json 同步全部版本页", () => {
		const sitemap = files.get("/sitemap.xml") ?? "";
		expect(sitemap.match(/<url>/g)).toHaveLength(ROUTES.length + releases.length);
		expect(sitemap).toContain("<loc>https://centfox.aicentos.com/download/0.1.6/</loc>");
		expect(sitemap).toContain("<lastmod>2026-12-16</lastmod>");

		const rss = files.get("/changelog/rss.xml") ?? "";
		expect(rss).toContain("<title>Centfox v0.1.6 更新</title>");
		expect(rss).toContain("<link>https://centfox.aicentos.com/download/0.1.6/</link>");
		expect(rss).toContain("更快。 冷启动优化。");

		const llms = files.get("/llms.txt") ?? "";
		expect(llms).toContain("## 版本与更新 / Versions & changes");
		expect(llms).toContain("[Centfox v0.1.5](https://centfox.aicentos.com/download/0.1.5/)");
		expect(files.get("/llms-full.txt")).toContain("# Centfox v0.1.6");
		expect(JSON.parse(files.get("/download/releases.json") ?? "[]")).toHaveLength(2);
	});
});
