import { describe, expect, it } from "vitest";
import {
	PreviewContentCache,
	identifyFile,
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

describe("recommendedPluginFor", () => {
	it("recommends professional plugins without builtin implementation", () => {
		expect(recommendedPluginFor("a.dwg")?.pluginId).toBe("cad-viewer");
		expect(recommendedPluginFor("a.psd")?.pluginId).toBe("psd-viewer");
		expect(recommendedPluginFor("a.txt")).toBeNull();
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
});
