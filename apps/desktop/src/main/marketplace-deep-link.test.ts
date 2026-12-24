import { describe, expect, it } from "vitest";

import { parseMarketplaceDeepLink } from "./marketplace-deep-link.js";

describe("parseMarketplaceDeepLink", () => {
	it("解析官网安装深链", () => {
		expect(parseMarketplaceDeepLink("centfox://marketplace/plugin/feishu")).toEqual({
			type: "plugin",
			slug: "feishu",
			install: false,
		});
		expect(parseMarketplaceDeepLink("centfox://marketplace/skill/pump-shape?install=1")).toEqual({
			type: "skill",
			slug: "pump-shape",
			install: true,
		});
		expect(parseMarketplaceDeepLink("centfox://marketplace/theme/fox-dusk?install=yes")?.install).toBe(false);
	});

	it("拒绝非市场深链与非法 type/slug", () => {
		expect(parseMarketplaceDeepLink("centfox://oauth/callback?code=x")).toBeUndefined();
		expect(parseMarketplaceDeepLink("centfox://marketplace/unknown/feishu")).toBeUndefined();
		expect(parseMarketplaceDeepLink("centfox://marketplace/plugin/..%2Fetc")).toBeUndefined();
		expect(parseMarketplaceDeepLink("centfox://marketplace/plugin/")).toBeUndefined();
		expect(parseMarketplaceDeepLink("https://marketplace/plugin/feishu")).toBeUndefined();
		expect(parseMarketplaceDeepLink("not a url")).toBeUndefined();
	});
});
