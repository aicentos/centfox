import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { INDEXNOW_KEY, INDEXNOW_KEY_LOCATION, LONG_GUIDES, longGuideUrl, renderPage, resources } from "../discovery";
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

describe("llms.txt 与 sitemap", () => {
	const files = resources([], "2026-12-15");

	it("llms.txt 索引增加三篇深度指南", () => {
		const llms = files.get("/llms.txt") ?? "";
		expect(llms).toContain("## 深度指南 / Guides");
		for (const guide of LONG_GUIDES) {
			expect(llms).toContain("[" + guide.zh + "](" + longGuideUrl(guide.slug) + ")");
			expect(llms).toContain("[" + guide.en + "](" + longGuideUrl(guide.slug) + ")");
		}
	});

	it("官网 sitemap 不收指南（docs sitemap 自动收），仍只有四路由", () => {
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
