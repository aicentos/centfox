import { describe, expect, it } from "vitest";

import { buildZip, crc32 } from "../src/lib/marketplace-download";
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
		expect(marketInstallLink({ section: "plugins", id: "feishu" })).toBe("centfox://marketplace/plugin/feishu?install=1");
		expect(marketInstallLink({ section: "official", id: "model3d-viewer" })).toBe(
			"centfox://marketplace/plugin/model3d-viewer?install=1",
		);
		expect(marketInstallLink({ section: "themes", id: "fox-dusk" })).toBe(
			"centfox://marketplace/theme/fox-dusk?install=1",
		);
	});

	it("下载地址与源码坐标：插件 artifact 直链、技能走源码打包", () => {
		const data = parseMarketplaceIndex({
			abilities: [
				{
					type: "plugin",
					slug: "feishu",
					name: "Feishu",
					description: "x",
					source: { path: "abilities/plugins/feishu" },
					releases: [
						{
							permissions: [],
							artifact: {
								url: "https://github.com/aicentos/centfox-official-marketplace/releases/download/plugin-feishu/feishu-1.0.12.astraviapkg",
								sha256: "abc",
							},
						},
					],
				},
				{
					type: "skill",
					slug: "pump-shape",
					name: "pump-shape",
					description: "x",
					source: { path: "abilities/skills/pump-shape" },
				},
			],
		});
		expect(data.plugins?.[0].download?.filename).toBe("feishu-1.0.12.astraviapkg");
		expect(data.plugins?.[0].download?.sha256).toBe("abc");
		expect(data.skills?.[0].download).toBeUndefined();
		expect(data.skills?.[0].source).toEqual({
			repo: "centfox-official-marketplace",
			ref: "centfox",
			path: "abilities/skills/pump-shape",
		});
		const official = parsePluginsCatalog({
			plugins: [
				{
					id: "model3d-viewer",
					name: { zh: "3D", en: "3D" },
					description: { zh: "x", en: "x" },
					latest: {
						sha256: "def",
						download: { raw: "https://raw.githubusercontent.com/aicentos/centfox-plugins/main/releases/model3d-viewer/model3d-viewer-0.1.2.centfoxpkg" },
					},
				},
			],
		});
		expect(official[0].download?.filename).toBe("model3d-viewer-0.1.2.centfoxpkg");
	});

	it("源码 zip 打包：store 方式可被标准解压读回", async () => {
		const data = new TextEncoder().encode("---\nname: demo\n---\n");
		const blob = buildZip([{ name: "SKILL.md", data }]);
		const bytes = new Uint8Array(await blob.arrayBuffer());
		const view = new DataView(bytes.buffer);
		expect(view.getUint32(0, true)).toBe(0x04034b50);
		expect(view.getUint32(14, true)).toBe(crc32(data));
		expect(new TextDecoder().decode(bytes.slice(30, 30 + "SKILL.md".length))).toBe("SKILL.md");
		// 中央目录与结束记录在尾部
		expect(view.getUint32(bytes.length - 22, true)).toBe(0x06054b50);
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
