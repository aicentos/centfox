import { createHash } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
	compareVersions,
	deriveGithubApiDownloadUrl,
	matchOfficialPreviewPlugin,
	OFFICIAL_PLUGIN_CATALOG_URLS,
	officialPluginDownloadUrls,
	parseOfficialPluginCatalog,
} from "./official-plugin-catalog.js";
import { githubApiHeaders, OfficialPluginSourceService } from "./official-plugin-source-service.js";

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

	it("orders catalog sources jsDelivr, raw, then GitHub API", () => {
		expect(OFFICIAL_PLUGIN_CATALOG_URLS).toEqual([
			"https://cdn.jsdelivr.net/gh/aicentos/centfox-plugins@main/catalog.json",
			"https://raw.githubusercontent.com/aicentos/centfox-plugins/main/catalog.json",
			"https://api.github.com/repos/aicentos/centfox-plugins/contents/catalog.json?ref=main",
		]);
	});

	it("derives GitHub API package url from jsDelivr/raw releases paths only", () => {
		const expected =
			"https://api.github.com/repos/aicentos/centfox-plugins/contents/releases/model3d-viewer/model3d-viewer-0.2.0.centfoxpkg?ref=main";
		expect(
			deriveGithubApiDownloadUrl(
				"https://cdn.jsdelivr.net/gh/aicentos/centfox-plugins@main/releases/model3d-viewer/model3d-viewer-0.2.0.centfoxpkg",
			),
		).toBe(expected);
		expect(
			deriveGithubApiDownloadUrl(
				"https://raw.githubusercontent.com/aicentos/centfox-plugins/main/releases/model3d-viewer/model3d-viewer-0.2.0.centfoxpkg",
			),
		).toBe(expected);
		// 非官方仓库 / 非 releases 路径 / 坏 URL 不臆造第三渠道。
		expect(
			deriveGithubApiDownloadUrl("https://cdn.jsdelivr.net/gh/other/centfox-plugins@main/releases/x/x.centfoxpkg"),
		).toBeNull();
		expect(
			deriveGithubApiDownloadUrl("https://raw.githubusercontent.com/aicentos/centfox-plugins/main/catalog.json"),
		).toBeNull();
		expect(deriveGithubApiDownloadUrl("https://example.com/releases/x/x.centfoxpkg")).toBeNull();
		expect(deriveGithubApiDownloadUrl(undefined)).toBeNull();
	});

	it("orders package downloads with explicit or derived githubApi before release", () => {
		const catalog = parseOfficialPluginCatalog(catalogRaw(), new Map(), null, false);
		const latest = catalog.plugins[0].latest;
		// catalog 未声明 githubApi：从 jsDelivr 地址推导兜底。
		expect(officialPluginDownloadUrls(latest)).toEqual([
			latest.download.jsdelivr,
			latest.download.raw,
			"https://api.github.com/repos/aicentos/centfox-plugins/contents/releases/model3d-viewer/model3d-viewer-0.2.0.centfoxpkg?ref=main",
		]);
		// 显式声明 githubApi 时优先用声明值，顺序 jsDelivr→raw→githubApi→release。
		const explicit = {
			...latest,
			download: {
				...latest.download,
				githubApi:
					"https://api.github.com/repos/aicentos/centfox-plugins/contents/releases/custom/pkg.centfoxpkg?ref=main",
				release:
					"https://github.com/aicentos/centfox-plugins/releases/download/model3d-viewer-v0.2.0/pkg.centfoxpkg",
			},
		};
		expect(officialPluginDownloadUrls(explicit)).toEqual([
			latest.download.jsdelivr,
			latest.download.raw,
			explicit.download.githubApi,
			explicit.download.release,
		]);
	});

	it("parses explicit githubApi download key from catalog", () => {
		const raw = catalogRaw();
		const plugin = (raw.plugins as Record<string, unknown>[])[0];
		const latest = plugin.latest as Record<string, unknown>;
		latest.download = {
			...(latest.download as Record<string, string>),
			githubApi:
				"https://api.github.com/repos/aicentos/centfox-plugins/contents/releases/model3d-viewer/model3d-viewer-0.2.0.centfoxpkg?ref=main",
		};
		const catalog = parseOfficialPluginCatalog(raw, new Map(), null, false);
		expect(catalog.plugins[0].latest.download.githubApi).toContain("api.github.com");
	});

	it("adds GitHub API headers only for api.github.com", () => {
		expect(githubApiHeaders(OFFICIAL_PLUGIN_CATALOG_URLS[2])).toEqual({
			Accept: "application/vnd.github.raw+json",
			"X-GitHub-Api-Version": "2022-11-28",
		});
		expect(githubApiHeaders(OFFICIAL_PLUGIN_CATALOG_URLS[0])).toBeUndefined();
		expect(githubApiHeaders(OFFICIAL_PLUGIN_CATALOG_URLS[1])).toBeUndefined();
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

	it("falls back to GitHub API catalog when jsDelivr and raw fail, with API headers", async () => {
		const calls: { url: string; headers?: Record<string, string> }[] = [];
		const fetchFn = vi.fn(async (url: string, init?: RequestInit) => {
			calls.push({ url, headers: init?.headers as Record<string, string> | undefined });
			if (url !== OFFICIAL_PLUGIN_CATALOG_URLS[2]) return new Response("nope", { status: 503 });
			return Response.json(catalogRaw());
		});
		const service = new OfficialPluginSourceService({
			fetchFn: fetchFn as typeof fetch,
			cacheDir: await tempCache(),
			installedVersions: () => new Map(),
		});
		const catalog = await service.list();
		expect(catalog.fetchedFrom).toBe(OFFICIAL_PLUGIN_CATALOG_URLS[2]);
		expect(catalog.plugins[0].id).toBe("model3d-viewer");
		expect(calls.map((c) => c.url)).toEqual([...OFFICIAL_PLUGIN_CATALOG_URLS]);
		expect(calls[0].headers).toBeUndefined();
		expect(calls[1].headers).toBeUndefined();
		expect(calls[2].headers).toEqual({
			Accept: "application/vnd.github.raw+json",
			"X-GitHub-Api-Version": "2022-11-28",
		});
	});

	it("installs package from derived GitHub API url when jsDelivr and raw fail", async () => {
		const calls: { url: string; headers?: Record<string, string> }[] = [];
		const fetchFn = vi.fn(async (url: string, init?: RequestInit) => {
			calls.push({ url, headers: init?.headers as Record<string, string> | undefined });
			if (url === OFFICIAL_PLUGIN_CATALOG_URLS[0]) return Response.json(catalogRaw());
			if (url.startsWith("https://api.github.com/")) return new Response(pkgBytes);
			return new Response("nope", { status: 503 });
		});
		const service = new OfficialPluginSourceService({
			fetchFn: fetchFn as typeof fetch,
			cacheDir: await tempCache(),
			installedVersions: () => new Map(),
			installArchive: async (_buffer, options) => ({
				id: options.expectedId,
				activeVersion: options.expectedVersion,
			}),
		});
		expect(await service.install("model3d-viewer")).toEqual({ id: "model3d-viewer", version: "0.2.0" });
		const downloads = calls.slice(1);
		expect(downloads.map((c) => c.url)).toEqual([
			"https://cdn.jsdelivr.net/gh/aicentos/centfox-plugins@main/releases/model3d-viewer/model3d-viewer-0.2.0.centfoxpkg",
			"https://raw.githubusercontent.com/aicentos/centfox-plugins/main/releases/model3d-viewer/model3d-viewer-0.2.0.centfoxpkg",
			"https://api.github.com/repos/aicentos/centfox-plugins/contents/releases/model3d-viewer/model3d-viewer-0.2.0.centfoxpkg?ref=main",
		]);
		expect(downloads[0].headers).toBeUndefined();
		expect(downloads[1].headers).toBeUndefined();
		expect(downloads[2].headers).toEqual({
			Accept: "application/vnd.github.raw+json",
			"X-GitHub-Api-Version": "2022-11-28",
		});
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

	it("cachedOnly serves cache without network, empty catalog when no cache", async () => {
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
		expect((await service.list(false, true)).plugins).toHaveLength(0);
		await service.list();
		online = false;
		const cached = await service.list(false, true);
		expect(cached.plugins[0].id).toBe("model3d-viewer");
		expect(fetchFn).toHaveBeenCalledTimes(1);
	});

	it("force refresh bypasses TTL and cache-busts CDN/raw urls", async () => {
		const calls: string[] = [];
		const fetchFn = vi.fn(async (url: string) => {
			calls.push(url);
			return Response.json(catalogRaw());
		});
		const service = new OfficialPluginSourceService({
			fetchFn: fetchFn as typeof fetch,
			cacheDir: await tempCache(),
			now: () => 123456,
			installedVersions: () => new Map(),
		});
		await service.list();
		const forced = await service.list(true);
		expect(calls).toHaveLength(2);
		expect(calls[1]).toBe(`${OFFICIAL_PLUGIN_CATALOG_URLS[0]}?t=123456`);
		expect(forced.fetchedFrom).toBe(OFFICIAL_PLUGIN_CATALOG_URLS[0]);
	});

	it("drops unknown permissions from catalog entries", () => {
		const raw = catalogRaw();
		(raw.plugins[0] as Record<string, unknown>).permissions = ["ui.slot.file-preview", "evil.permission"];
		const catalog = parseOfficialPluginCatalog(raw, new Map(), null, false);
		expect(catalog.plugins[0].permissions).toEqual(["ui.slot.file-preview"]);
	});
});
