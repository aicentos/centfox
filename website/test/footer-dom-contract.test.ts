// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { renderPage } from "./render";

/**
 * 页脚不再展示上游社群二维码（QQ / 微信官方群已移除，素材一并删除）；
 * 公开入口指向文档/Web/GitHub，不展示 Star 数。
 */
const home = renderPage("home");
const footer = home.slice(home.indexOf("<footer"), home.indexOf("</footer>"));

describe("页脚", () => {
	it("不出现社群二维码区块与素材引用", () => {
		expect(home).not.toContain("footer__community");
		expect(home).not.toContain("/community/");
		expect(footer).not.toContain("QQ 群");
		expect(footer).not.toContain("微信群");
	});

	it("文档入口指向文档站，不带 Star 展示", () => {
		expect(home).toContain('href="https://centfox.aicentos.com/docs"');
		expect(home).not.toContain("nav__gh-star");
		expect(home).not.toContain("nav__gh-count");
		expect(home).not.toContain("GitHub 星标数");
	});

	it("header 与 footer 带产品矩阵链接，外链带 noopener", () => {
		for (const href of [
			"https://app.centfox.aicentos.com",
			"https://github.com/aicentos/centfox",
			"https://github.com/aicentos/centfox/releases",
			"https://aicentos.com",
		]) {
			expect(home).toContain(`href="${href}"`);
		}
		expect(footer).toContain('href="/changelog/rss.xml"');
		expect(footer).toContain('href="/llms.txt"');
		expect(footer).toContain('href="/download"');
		expect(home).toContain('rel="noopener noreferrer"');
	});
});
