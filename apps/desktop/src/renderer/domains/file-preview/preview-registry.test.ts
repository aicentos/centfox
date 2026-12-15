import { describe, expect, it } from "vitest";
import {
	identifyFile,
	matchMarketplacePreviewPlugin,
	matchOfficialPreviewPlugin,
	PreviewContentCache,
	previewPluginDiscoveryFor,
	recommendedPluginFor,
	resolvePreviewRenderer,
} from "./preview-registry";

describe("identifyFile", () => {
	it("identifies by extension and mime", () => {
		expect(identifyFile("报告.PDF")).toMatchObject({ extension: "pdf", mime: "application/pdf", kind: "pdf" });
		expect(identifyFile("photo", "image/png")).toMatchObject({ kind: "image", mime: "image/png" });
		expect(identifyFile("Dockerfile")).toMatchObject({ extension: "dockerfile" });
		expect(identifyFile("model.glb").kind).toBe("model3d");
	});
});

describe("resolvePreviewRenderer", () => {
	const candidates = [
		{ pluginId: "a", extensions: ["csv"], priority: 0 },
		{ pluginId: "b", extensions: ["csv"], priority: 10 },
		{ pluginId: "c", extensions: [], mimeTypes: ["text/csv"], priority: 0 },
	];
	it("mime exact match beats priority, conflicts retained", () => {
		const result = resolvePreviewRenderer(candidates, "data.csv");
		expect(result.selected?.pluginId).toBe("c");
		expect(result.candidates.map((c) => c.pluginId)).toEqual(["c", "b", "a"]);
	});
	it("user preferred default wins over ranking", () => {
		const result = resolvePreviewRenderer(candidates, "data.csv", undefined, {
			preferredRendererId: "a",
		});
		expect(result.selected?.pluginId).toBe("a");
	});
	it("no candidate returns null for builtin/unsupported fallback", () => {
		expect(resolvePreviewRenderer(candidates, "x.dwg").selected).toBeNull();
	});
});

describe("recommendedPluginFor + dynamic marketplace matching", () => {
	it("catalog carries no hardcoded plugin ids", () => {
		expect(recommendedPluginFor("a.glb")?.kind).toBe("model3d");
		expect(recommendedPluginFor("a.dwg")?.kind).toBe("cad");
		// epub 已由官方预装 data-viewer 实现，不进推荐目录
		expect(recommendedPluginFor("a.epub")).toBeNull();
		expect(recommendedPluginFor("a.txt")).toBeNull();
		for (const entry of [recommendedPluginFor("a.glb"), recommendedPluginFor("a.psd")]) {
			expect(entry).not.toHaveProperty("pluginId");
		}
	});

	it("matches only listed file-preview plugins hitting extension/terms", () => {
		const recommended = recommendedPluginFor("a.glb");
		if (!recommended) throw new Error("expected recommendation");
		const abilities = [
			{
				slug: "skill-3d",
				type: "skill",
				name: "3D skill",
				description: "glb",
				tags: ["glb"],
				config: { permissions: ["ui.slot.file-preview"] },
			},
			{
				slug: "no-perm",
				type: "plugin",
				name: "GLB viewer",
				description: "glb",
				tags: ["glb"],
				config: { permissions: [] },
			},
			{
				slug: "unlisted",
				type: "plugin",
				name: "GLB viewer",
				description: "glb",
				tags: ["glb"],
				listed: false,
				config: { permissions: ["ui.slot.file-preview"] },
			},
			{
				slug: "model3d-viewer",
				type: "plugin",
				name: "3D Model Viewer",
				description: "Preview GLB models",
				tags: ["3d", "glb"],
				config: { permissions: ["ui.slot.file-preview"] },
				origin: { sourceId: "official" },
			},
		];
		expect(matchMarketplacePreviewPlugin(abilities, recommended, "glb")?.slug).toBe("model3d-viewer");
		expect(matchMarketplacePreviewPlugin([], recommended, "glb")).toBeNull();
		const cad = recommendedPluginFor("a.dwg");
		if (!cad) throw new Error("expected cad recommendation");
		expect(matchMarketplacePreviewPlugin(abilities, cad, "dwg")).toBeNull();
	});
});

describe("previewPluginDiscoveryFor 未知格式发现", () => {
	it("未知扩展名合成发现目标，不依赖预设列表", () => {
		const discovery = previewPluginDiscoveryFor("drawing.xyz123");
		expect(discovery).toMatchObject({
			extensions: ["xyz123"],
			labelZh: ".xyz123",
			labelEn: ".xyz123",
			kind: "unknown",
		});
		expect(discovery?.searchTerms).toContain("xyz123");
	});

	it("无扩展名但有 MIME 时按 MIME 发现", () => {
		const discovery = previewPluginDiscoveryFor("blob", "application/x-xyz123");
		expect(discovery?.extensions).toEqual([]);
		expect(discovery?.labelEn).toBe("application/x-xyz123");
		expect(discovery?.searchTerms).toContain("application/x-xyz123");
	});

	it("已知专业格式沿用预设标签与关键词", () => {
		expect(previewPluginDiscoveryFor("a.glb")).toBe(recommendedPluginFor("a.glb"));
		expect(previewPluginDiscoveryFor("a.dwg")?.labelZh).toBe("CAD 图纸预览");
	});

	it("无扩展名无有效 MIME / 目录 / 已知文本名不发起无意义查询", () => {
		expect(previewPluginDiscoveryFor("README")).toBeNull();
		expect(previewPluginDiscoveryFor("blob", "application/octet-stream")).toBeNull();
		expect(previewPluginDiscoveryFor("folder", "inode/directory")).toBeNull();
		expect(previewPluginDiscoveryFor("folder.xyz123", "inode/directory")).toBeNull();
		expect(previewPluginDiscoveryFor("Dockerfile")).toBeNull();
		expect(previewPluginDiscoveryFor("Makefile")).toBeNull();
		expect(previewPluginDiscoveryFor(".gitignore")).toBeNull();
	});

	it("未知格式可匹配官方源声明与市场标签，未匹配为 null", () => {
		const official = [
			{
				id: "xyz-viewer",
				name: { zh: "XYZ 预览", en: "XYZ Viewer" },
				permissions: ["ui.slot.file-preview"],
				capabilities: { extensions: ["xyz123"], mimeTypes: ["application/x-xyz123"] },
				installedVersion: null,
			},
		];
		expect(matchOfficialPreviewPlugin(official, "xyz123")?.id).toBe("xyz-viewer");
		expect(matchOfficialPreviewPlugin(official, "", "application/x-xyz123")?.id).toBe("xyz-viewer");
		expect(matchOfficialPreviewPlugin(official, "nope999")).toBeNull();

		const discovery = previewPluginDiscoveryFor("drawing.xyz123");
		if (!discovery) throw new Error("expected discovery");
		const abilities = [
			{
				slug: "xyz-viewer",
				type: "plugin",
				name: "XYZ Viewer",
				description: "Preview xyz123 files",
				tags: ["xyz123"],
				config: { permissions: ["ui.slot.file-preview"] },
			},
		];
		expect(matchMarketplacePreviewPlugin(abilities, discovery, "xyz123")?.slug).toBe("xyz-viewer");
		expect(matchMarketplacePreviewPlugin([], discovery, "xyz123")).toBeNull();
		// 仅 MIME 发现（空扩展名）不得因空字符串子串误报市场匹配。
		const mimeOnly = previewPluginDiscoveryFor("blob", "application/x-unknown999");
		if (!mimeOnly) throw new Error("expected mime discovery");
		expect(matchMarketplacePreviewPlugin(abilities, mimeOnly, "")).toBeNull();
	});
});

describe("PreviewContentCache", () => {
	it("evicts least recently used beyond byte budget", () => {
		const cache = new PreviewContentCache<string>(10);
		cache.set("a", "A", 6);
		cache.set("b", "B", 6);
		expect(cache.get("a")).toBeUndefined();
		expect(cache.get("b")).toBe("B");
		cache.set("huge", "H", 11);
		expect(cache.get("huge")).toBeUndefined();
	});

	it("supports delete/invalidate/stats/dispose", () => {
		const cache = new PreviewContentCache<string>(100);
		cache.set("path:/a@1:3#bytes", "A", 3);
		cache.set("path:/a@1:3#host-text", "A", 6);
		cache.set("path:/b@1:3#bytes", "B", 3);
		expect(cache.get("path:/a@1:3#bytes")).toBe("A");
		expect(cache.get("missing")).toBeUndefined();
		expect(cache.stats()).toMatchObject({ entries: 3, bytes: 12, hits: 1, misses: 1 });

		expect(cache.invalidate((key) => key.startsWith("path:/a@"))).toBe(2);
		expect(cache.has("path:/a@1:3#bytes")).toBe(false);
		expect(cache.delete("path:/b@1:3#bytes")).toBe(true);
		expect(cache.delete("path:/b@1:3#bytes")).toBe(false);
		expect(cache.stats()).toMatchObject({ entries: 0, bytes: 0 });

		cache.set("x", "X", 1);
		cache.dispose();
		expect(cache.disposed).toBe(true);
		expect(cache.get("x")).toBeUndefined();
		cache.set("y", "Y", 1);
		expect(cache.has("y")).toBe(false);
		expect(cache.stats()).toMatchObject({ entries: 0, disposed: true });
	});
});
