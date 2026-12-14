// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { renderPage } from "./render";

/**
 * 页脚不再展示上游社群二维码（QQ / 微信官方群已移除，素材一并删除）；
 * GitHub 入口统一指向 aicentos/centfox，且不展示 Star 数（仓库私有）。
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

	it("GitHub 入口指向 aicentos/centfox，不带 Star 展示", () => {
		expect(home).toContain('href="https://github.com/aicentos/centfox"');
		expect(home).not.toContain("nav__gh-star");
		expect(home).not.toContain("nav__gh-count");
		expect(home).not.toContain("GitHub 星标数");
	});
});
