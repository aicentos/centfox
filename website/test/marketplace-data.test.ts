import { describe, expect, it } from "vitest";

import { detailColumns, permissionBadges } from "../src/lib/marketplace-permissions";
import {
	MARKET_SOURCES,
	marketDetailPath,
	marketInstallLink,
	parseMarketplaceIndex,
	parsePluginsCatalog,
	parseSkillsCatalog,
	parseThemePack,
} from "../src/lib/marketplace-data";

describe("能力市场数据源解析", () => {
	it("官方索引按 type 分区，zh 文案优先、缺了回落英文", () => {
		const data = parseMarketplaceIndex({
			abilities: [
				{
					type: "plugin",
					slug: "feishu",
					name: "Feishu",
					description: "Feishu tools",
					version: "1.0.12",
					author: "Centfox",
					categoryI18n: { zh: "效率", en: "Productivity" },
					detail: { i18n: { zh: { name: "飞书", description: "飞书工具" } } },
					source: { path: "abilities/plugins/feishu" },
				},
				{ type: "mcp", slug: "notion", name: "Notion", description: "Notion MCP" },
				{ type: "skill", slug: "pdf", name: "PDF", description: "PDF skill" },
				{ type: "bundle", slug: "shimo", name: "Shimo", description: "Reading" },
				{ type: "unknown", slug: "x", name: "X" },
				{ slug: "no-name" },
			],
		});
		expect(data.plugins).toHaveLength(1);
		expect(data.plugins?.[0].name.zh).toBe("飞书");
		expect(data.plugins?.[0].category?.zh).toBe("效率");
		expect(data.plugins?.[0].href).toContain("abilities/plugins/feishu");
		expect(data.mcp?.[0].name.zh).toBe("Notion");
		expect(data.skills).toHaveLength(1);
		expect(data.bundles).toHaveLength(1);
	});

	it("centfox-plugins / skills / themes catalog 解析", () => {
		expect(
			parsePluginsCatalog({
				plugins: [
					{
						id: "model3d-viewer",
						name: { zh: "3D 模型预览", en: "3D Model Viewer" },
						description: { zh: "预览三维模型", en: "Preview 3D models" },
						version: "0.1.2",
					},
				],
			})[0].name.zh,
		).toBe("3D 模型预览");
		expect(parseSkillsCatalog({ skills: [{ id: "code-review-checklist", description: "Review" }] })).toHaveLength(1);
		expect(parseThemePack({ id: "fox-dusk", displayName: "Fox Dusk", version: "0.1.0" })).toHaveLength(1);
		expect(parseMarketplaceIndex(null).plugins).toEqual([]);
		expect(parsePluginsCatalog("nope")).toEqual([]);
	});
});

describe("能力详情与安装深链", () => {
	it("数据源 raw 为主、jsDelivr 为备，避免分支缓存遮住新条目", () => {
		for (const urls of Object.values(MARKET_SOURCES)) {
			expect(urls[0]).toContain("raw.githubusercontent.com");
			expect(urls[1]).toContain("cdn.jsdelivr.net");
		}
	});

	it("详情路径带分区、深链映射客户端 type", () => {
		expect(marketDetailPath({ section: "plugins", id: "feishu" })).toBe("/marketplace/plugins/feishu");
		expect(marketInstallLink({ section: "plugins", id: "feishu" })).toBe("centfox://marketplace/plugin/feishu");
		expect(marketInstallLink({ section: "official", id: "model3d-viewer" })).toBe(
			"centfox://marketplace/plugin/model3d-viewer",
		);
		expect(marketInstallLink({ section: "themes", id: "fox-dusk" })).toBe("centfox://marketplace/theme/fox-dusk");
	});

	it("权限徽标敏感优先、界面插槽合并；三栏只说未声明", () => {
		const badges = permissionBadges(["ui.slot.workspace-view", "ui.slot.activity-tab", "network.fetch"]);
		expect(badges.map((b) => b.permission)).toEqual(["network.fetch", "ui.slot.*"]);
		expect(badges[0].sensitive).toBe(true);
		const item = parseMarketplaceIndex({
			abilities: [
				{
					type: "plugin",
					slug: "feishu",
					name: "Feishu",
					description: "Feishu tools",
					releases: [{ permissions: ["network.fetch"] }],
				},
			],
		}).plugins?.[0];
		expect(item?.permissions).toEqual(["network.fetch"]);
		const columns = detailColumns(item!);
		expect(columns.wont.zh.some((line) => line.includes("未声明「写文件」"))).toBe(true);
		expect(columns.wont.zh.some((line) => line.includes("未声明「联网」"))).toBe(false);
	});
});
