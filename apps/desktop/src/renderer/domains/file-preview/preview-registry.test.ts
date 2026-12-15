import { describe, expect, it } from "vitest";
import {
	identifyFile,
	matchMarketplacePreviewPlugin,
	PreviewContentCache,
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
