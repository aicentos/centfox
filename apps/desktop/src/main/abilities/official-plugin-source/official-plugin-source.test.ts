import { createHash } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
	compareVersions,
	matchOfficialPreviewPlugin,
	OFFICIAL_PLUGIN_CATALOG_URLS,
	parseOfficialPluginCatalog,
} from "./official-plugin-catalog.js";
import { OfficialPluginSourceService } from "./official-plugin-source-service.js";

const pkgBytes = Buffer.from("fake-centfoxpkg");
const pkgSha = createHash("sha256").update(pkgBytes).digest("hex");

function catalogRaw(overrides: Record<string, unknown> = {}) {
	return {
		schemaVersion: 1,
		name: "centfox-plugins",
		updatedAt: "2026-12-15",
		plugins: [
			{
				id: "model3d-viewer",
				name: { zh: "3D 模型预览", en: "3D Model Viewer" },
				description: { zh: "预览三维模型", en: "Preview 3D models" },
				category: "file-preview",
				version: "0.2.0",
				pluginApiVersion: "^2.0.0",
				permissions: ["ui.slot.file-preview"],
				capabilities: { extensions: ["glb", "gltf"], mimeTypes: ["model/gltf-binary"], features: ["orbit"] },
				latest: {
					version: "0.2.0",
					tag: "model3d-viewer-v0.2.0",
					status: "released",
					releasedAt: "2026-12-15",
					releaseUrl: "https://github.com/aicentos/centfox-plugins/releases/tag/model3d-viewer-v0.2.0",
					download: {
						jsdelivr:
							"https://cdn.jsdelivr.net/gh/aicentos/centfox-plugins@main/releases/model3d-viewer/model3d-viewer-0.2.0.centfoxpkg",
						raw: "https://raw.githubusercontent.com/aicentos/centfox-plugins/main/releases/model3d-viewer/model3d-viewer-0.2.0.centfoxpkg",
					},
					sha256: pkgSha,
					size: pkgBytes.length,
				},
				versions: [
					{
						version: "0.1.0",
						tag: "model3d-viewer-v0.1.0",
						status: "released",
						releasedAt: "2026-12-14",
						releaseUrl: "",
						download: { raw: "https://raw.githubusercontent.com/x/0.1.0.centfoxpkg" },
						sha256: pkgSha,
						size: pkgBytes.length,
					},
				],
			},
			// 坏条目：无 sha256 必须被丢弃，不得引导安装。
			{ id: "ghost-viewer", latest: { version: "9.9.9", download: { raw: "https://example.com/g.centfoxpkg" } } },
		],
		...overrides,
	};
}

describe("official plugin catalog", () => {
	it("parses entries, drops unverifiable ones, computes update state", () => {
		const catalog = parseOfficialPluginCatalog(catalogRaw(), new Map([["model3d-viewer", "0.1.0"]]), "url", false);
		expect(catalog.plugins).toHaveLength(1);
		expect(catalog.plugins[0].installedVersion).toBe("0.1.0");
		expect(catalog.plugins[0].updateAvailable).toBe(true);
		expect(catalog.plugins[0].versions.map((v) => v.version)).toEqual(["0.2.0", "0.1.0"]);
	});

	it("matches preview plugins by extension and mime only with permission", () => {
		const catalog = parseOfficialPluginCatalog(catalogRaw(), new Map(), null, false);
		expect(matchOfficialPreviewPlugin(catalog.plugins, "GLB")?.id).toBe("model3d-viewer");
		expect(matchOfficialPreviewPlugin(catalog.plugins, "bin", "model/gltf-binary")?.id).toBe("model3d-viewer");
		expect(matchOfficialPreviewPlugin(catalog.plugins, "dwg")).toBeNull();
	});

	it("compares versions", () => {
		expect(compareVersions("0.2.0", "0.1.9")).toBe(1);
		expect(compareVersions("1.0.0", "1.0.0")).toBe(0);
		expect(compareVersions("0.1.0", "0.2.0")).toBe(-1);
		expect(compareVersions("1.0.0-beta", "1.0.0")).toBe(-1);
	});

	it("rejects malformed catalog", () => {
		expect(() => parseOfficialPluginCatalog({ plugins: "nope" }, new Map(), null, false)).toThrow();
	});
});

describe("official plugin source service", () => {
	async function tempCache() {
		return mkdtemp(join(tmpdir(), "official-plugins-"));
	}

	it("falls back to raw when jsDelivr fails, then serves cache", async () => {
		const calls: string[] = [];
		const fetchFn = vi.fn(async (url: string) => {
			calls.push(url);
			if (url === OFFICIAL_PLUGIN_CATALOG_URLS[0]) return new Response("nope", { status: 503 });
			return Response.json(catalogRaw());
		});
		const service = new OfficialPluginSourceService({
			fetchFn: fetchFn as typeof fetch,
			cacheDir: await tempCache(),
			installedVersions: () => new Map(),
		});
		const catalog = await service.list();
		expect(catalog.fetchedFrom).toBe(OFFICIAL_PLUGIN_CATALOG_URLS[1]);
		expect(catalog.plugins[0].id).toBe("model3d-viewer");
		const again = await service.list();
		expect(again.plugins).toHaveLength(1);
		expect(calls).toHaveLength(2); // TTL 内命中缓存，不再请求
	});

	it("serves stale cache when network is down", async () => {
		let online = true;
		const fetchFn = vi.fn(async () => {
			if (!online) throw new Error("offline");
			return Response.json(catalogRaw());
		});
		const service = new OfficialPluginSourceService({
			fetchFn: fetchFn as typeof fetch,
			cacheDir: await tempCache(),
			installedVersions: () => new Map(),
		});
		await service.list();
		online = false;
		const stale = await service.list(true);
		expect(stale.stale).toBe(true);
		expect(stale.plugins[0].id).toBe("model3d-viewer");
	});

	it("installs after sha256 verification and supports rollback version", async () => {
		const installed: string[] = [];
		const fetchFn = vi.fn(async (url: string) => {
			if (url.endsWith("catalog.json")) return Response.json(catalogRaw());
			return new Response(pkgBytes);
		});
		const service = new OfficialPluginSourceService({
			fetchFn: fetchFn as typeof fetch,
			cacheDir: await tempCache(),
			installedVersions: () => new Map([["model3d-viewer", "0.2.0"]]),
			installArchive: async (_buffer, options) => {
				installed.push(`${options.expectedId}@${options.expectedVersion}`);
				return { id: options.expectedId, activeVersion: options.expectedVersion };
			},
		});
		expect(await service.install("model3d-viewer")).toEqual({ id: "model3d-viewer", version: "0.2.0" });
		expect(await service.install("model3d-viewer", "0.1.0")).toEqual({ id: "model3d-viewer", version: "0.1.0" });
		expect(installed).toEqual(["model3d-viewer@0.2.0", "model3d-viewer@0.1.0"]);
	});

	it("refuses install when every source fails sha256", async () => {
		const fetchFn = vi.fn(async (url: string) => {
			if (url.endsWith("catalog.json")) return Response.json(catalogRaw());
			return new Response(Buffer.from("tampered"));
		});
		const installArchive = vi.fn(async () => ({ id: "x", activeVersion: "0" }));
		const service = new OfficialPluginSourceService({
			fetchFn: fetchFn as typeof fetch,
			cacheDir: await tempCache(),
			installedVersions: () => new Map(),
			installArchive,
		});
		await expect(service.install("model3d-viewer")).rejects.toThrow(/sha256 mismatch/);
		expect(installArchive).not.toHaveBeenCalled();
	});
});
