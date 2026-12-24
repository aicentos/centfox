import { describe, expect, it } from "vitest";

import {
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
