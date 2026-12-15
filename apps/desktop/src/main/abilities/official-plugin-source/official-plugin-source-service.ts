import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { OfficialPluginCatalog } from "../../../preload/api-types/abilities.js";
import { getApplicationCacheService } from "../../cache/application-cache-service.js";
import { readAbilityLedger } from "../ability-ledger.js";
import {
	OFFICIAL_PLUGIN_CATALOG_URLS,
	officialPluginDownloadUrls,
	parseOfficialPluginCatalog,
	resolveOfficialPluginVersion,
} from "./official-plugin-catalog.js";

const CATALOG_TTL_MS = 6 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 15_000;
const MAX_PACKAGE_BYTES = 512 * 1024 * 1024;

/**
 * GitHub API 渠道专用头：contents 接口默认返回 base64 JSON，
 * raw Accept 头让它直接返回文件字节（catalog JSON 与 .centfoxpkg 通用）。
 * 非 api.github.com 地址不加，避免把 API 头漏给 CDN/raw/Release。
 */
export function githubApiHeaders(url: string): Record<string, string> | undefined {
	let hostname: string;
	try {
		hostname = new URL(url).hostname;
	} catch {
		return undefined;
	}
	if (hostname !== "api.github.com") return undefined;
	return {
		Accept: "application/vnd.github.raw+json",
		"X-GitHub-Api-Version": "2022-11-28",
	};
}

export interface OfficialPluginSourceDeps {
	fetchFn?: typeof fetch;
	cacheDir?: string;
	now?: () => number;
	installedVersions?: () => ReadonlyMap<string, string>;
	installArchive?: (
		buffer: Buffer,
		options: { expectedSha256: string; expectedId: string; expectedVersion: string },
	) => Promise<{ id: string; activeVersion: string }>;
}

interface CachedCatalog {
	fetchedAt: number;
	fetchedFrom: string;
	raw: unknown;
}

/**
 * 官方可选插件源（centfox-plugins）：catalog 三渠道拉取（jsDelivr 主、raw 备、GitHub API 兜底）、
 * 本地缓存降级；包下载多源 + sha256 校验后走既有插件安装管线。
 * 缓存只存可重建的 catalog 快照（ApplicationCacheService 独立 namespace）。
 */
export class OfficialPluginSourceService {
	private readonly fetchFn: typeof fetch;
	private readonly cacheDir: string | null;
	private readonly now: () => number;
	private readonly installedVersions: () => ReadonlyMap<string, string>;
	private readonly installArchive: NonNullable<OfficialPluginSourceDeps["installArchive"]>;
	private memoryCache: CachedCatalog | null = null;

	constructor(deps: OfficialPluginSourceDeps = {}) {
		this.fetchFn = deps.fetchFn ?? fetch;
		this.cacheDir = deps.cacheDir ?? null;
		this.now = deps.now ?? Date.now;
		this.installedVersions =
			deps.installedVersions ??
			(() => {
				const ledger = readAbilityLedger();
				const installed = new Map<string, string>();
				for (const [key, entry] of Object.entries(ledger)) {
					if (key.startsWith("plugin:")) installed.set(key.slice("plugin:".length), entry.version);
				}
				return installed;
			});
		this.installArchive =
			deps.installArchive ??
			(async (buffer, options) => {
				// 动态导入：plugin-catalog 顶层触 Electron app，静态导入会让纯逻辑测试无法加载本模块。
				const { installPluginFromArchive } = await import("../../plugins/plugin-catalog.js");
				const installed = await installPluginFromArchive(buffer, {
					source: "remote",
					expectedSha256: options.expectedSha256,
					expectedId: options.expectedId,
					expectedVersion: options.expectedVersion,
				});
				return { id: installed.id, activeVersion: installed.activeVersion };
			});
	}

	private async resolveCacheDir(): Promise<string> {
		if (this.cacheDir) return this.cacheDir;
		const namespace = getApplicationCacheService().namespace("official-plugins");
		await namespace.ensure();
		return namespace.rootDir;
	}

	private async readCache(): Promise<CachedCatalog | null> {
		if (this.memoryCache) return this.memoryCache;
		try {
			const dir = await this.resolveCacheDir();
			const parsed: unknown = JSON.parse(await readFile(join(dir, "catalog.json"), "utf8"));
			if (
				parsed != null &&
				typeof parsed === "object" &&
				typeof (parsed as CachedCatalog).fetchedAt === "number" &&
				typeof (parsed as CachedCatalog).fetchedFrom === "string"
			) {
				this.memoryCache = parsed as CachedCatalog;
				return this.memoryCache;
			}
		} catch {
			// 无缓存或缓存损坏：当作未缓存，继续走网络。
		}
		return null;
	}

	private async writeCache(cache: CachedCatalog): Promise<void> {
		this.memoryCache = cache;
		try {
			const dir = await this.resolveCacheDir();
			await writeFile(join(dir, "catalog.json"), JSON.stringify(cache), "utf8");
		} catch {
			// 缓存写失败不影响本次结果。
		}
	}

	private async fetchJson(url: string): Promise<unknown> {
		const response = await this.fetchFn(url, {
			signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
			headers: githubApiHeaders(url),
		});
		if (!response.ok) throw new Error(`catalog fetch failed: ${response.status} ${url}`);
		return response.json();
	}

	/**
	 * 三渠道依次拉取 catalog；TTL 内用缓存，网络全失败时降级到过期缓存，无缓存才抛错。
	 * force 绕过本地 TTL 并给 CDN/raw 加 cache-bust，避免 jsDelivr 边缘缓存喂旧目录；
	 * cachedOnly 只读缓存（先展示、后台再 force 刷新），无缓存返回空目录不抛错。
	 */
	async list(force = false, cachedOnly = false): Promise<OfficialPluginCatalog> {
		const cached = await this.readCache();
		if (cachedOnly) {
			if (!cached) {
				return { name: "centfox-plugins", updatedAt: null, fetchedFrom: null, stale: true, plugins: [] };
			}
			return parseOfficialPluginCatalog(
				cached.raw,
				this.installedVersions(),
				cached.fetchedFrom,
				this.now() - cached.fetchedAt >= CATALOG_TTL_MS,
			);
		}
		if (!force && cached && this.now() - cached.fetchedAt < CATALOG_TTL_MS) {
			return parseOfficialPluginCatalog(cached.raw, this.installedVersions(), cached.fetchedFrom, false);
		}
		let lastError: unknown = null;
		for (const baseUrl of OFFICIAL_PLUGIN_CATALOG_URLS) {
			const url =
				force && !baseUrl.startsWith("https://api.github.com/")
					? `${baseUrl}${baseUrl.includes("?") ? "&" : "?"}t=${this.now()}`
					: baseUrl;
			try {
				const raw = await this.fetchJson(url);
				// 先校验再缓存，避免坏数据毒化缓存。
				const catalog = parseOfficialPluginCatalog(raw, this.installedVersions(), baseUrl, false);
				await this.writeCache({ fetchedAt: this.now(), fetchedFrom: baseUrl, raw });
				return catalog;
			} catch (error) {
				lastError = error;
			}
		}
		if (cached) {
			return parseOfficialPluginCatalog(cached.raw, this.installedVersions(), cached.fetchedFrom, true);
		}
		throw lastError instanceof Error ? lastError : new Error("official plugin catalog unavailable");
	}

	/** 下载（多源依次尝试）+ sha256 校验 + 安装；version 缺省 latest，可传历史版本回滚。 */
	async install(id: string, version?: string): Promise<{ id: string; version: string }> {
		const catalog = await this.list(false);
		const plugin = catalog.plugins.find((p) => p.id === id);
		if (!plugin) throw new Error(`official plugin not found: ${id}`);
		const target = resolveOfficialPluginVersion(plugin, version);
		if (!target) throw new Error(`official plugin version not found: ${id}@${version}`);
		let lastError: unknown = null;
		for (const url of officialPluginDownloadUrls(target)) {
			try {
				const response = await this.fetchFn(url, {
					signal: AbortSignal.timeout(120_000),
					headers: githubApiHeaders(url),
				});
				if (!response.ok) throw new Error(`download failed: ${response.status} ${url}`);
				const buffer = Buffer.from(await response.arrayBuffer());
				if (buffer.length > MAX_PACKAGE_BYTES) throw new Error("plugin package exceeds size limit");
				const actual = createHash("sha256").update(buffer).digest("hex");
				if (actual !== target.sha256) {
					throw new Error(`sha256 mismatch for ${id}@${target.version} from ${url}`);
				}
				const installed = await this.installArchive(buffer, {
					expectedSha256: target.sha256,
					expectedId: id,
					expectedVersion: target.version,
				});
				return { id: installed.id, version: installed.activeVersion };
			} catch (error) {
				lastError = error;
			}
		}
		throw lastError instanceof Error ? lastError : new Error(`official plugin install failed: ${id}`);
	}
}

let shared: OfficialPluginSourceService | undefined;

export function getOfficialPluginSourceService(): OfficialPluginSourceService {
	shared ??= new OfficialPluginSourceService();
	return shared;
}
