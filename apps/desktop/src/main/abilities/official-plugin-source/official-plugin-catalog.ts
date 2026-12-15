import { PLUGIN_PERMISSIONS, type PluginPermission } from "@centfox-org/plugin-sdk";
import type {
	OfficialPluginCatalog,
	OfficialPluginEntry,
	OfficialPluginVersion,
} from "../../../preload/api-types/abilities.js";

/**
 * 官方可选插件源三渠道：jsDelivr 主、raw 备、GitHub API 兜底。
 * API 渠道走 contents 接口 + raw Accept 头（见 service 的 headers），
 * 前两源被 CDN/域名层拦截时仍可达。
 */
export const OFFICIAL_PLUGIN_CATALOG_URLS = [
	"https://cdn.jsdelivr.net/gh/aicentos/centfox-plugins@main/catalog.json",
	"https://raw.githubusercontent.com/aicentos/centfox-plugins/main/catalog.json",
	"https://api.github.com/repos/aicentos/centfox-plugins/contents/catalog.json?ref=main",
] as const;

export const OFFICIAL_PLUGIN_SOURCE_ID = "centfox-plugins";

function isRecord(value: unknown): value is Record<string, unknown> {
	return value != null && typeof value === "object" && !Array.isArray(value);
}

function str(value: unknown): string {
	return typeof value === "string" ? value : "";
}

function strList(value: unknown): string[] {
	return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

function localized(value: unknown): { zh: string; en: string } {
	if (isRecord(value)) return { zh: str(value.zh) || str(value.en), en: str(value.en) || str(value.zh) };
	const text = str(value);
	return { zh: text, en: text };
}

const SHA256_PATTERN = /^[a-f0-9]{64}$/i;

function parseVersion(value: unknown): OfficialPluginVersion | null {
	if (!isRecord(value)) return null;
	const version = str(value.version);
	const sha256 = str(value.sha256).toLowerCase();
	const downloadRaw = isRecord(value.download) ? value.download : {};
	const download: OfficialPluginVersion["download"] = {};
	for (const key of ["jsdelivr", "raw", "githubApi", "release"] as const) {
		const url = str(downloadRaw[key]);
		if (url.startsWith("https://")) download[key] = url;
	}
	// 无版本、无校验和或无任何 https 下载源的条目不可安装，直接丢弃，避免引导装不存在/不可信的包。
	if (!version || !SHA256_PATTERN.test(sha256) || Object.keys(download).length === 0) return null;
	return {
		version,
		tag: str(value.tag),
		status: str(value.status),
		releasedAt: typeof value.releasedAt === "string" ? value.releasedAt : null,
		releaseUrl: str(value.releaseUrl),
		download,
		sha256,
		size: typeof value.size === "number" && value.size > 0 ? value.size : 0,
	};
}

function parseEntry(value: unknown): Omit<OfficialPluginEntry, "installedVersion" | "updateAvailable"> | null {
	if (!isRecord(value)) return null;
	const id = str(value.id);
	const latest = parseVersion(value.latest);
	if (!id || !latest) return null;
	const versions = (Array.isArray(value.versions) ? value.versions : [])
		.map(parseVersion)
		.filter((v): v is OfficialPluginVersion => v !== null);
	if (!versions.some((v) => v.version === latest.version)) versions.unshift(latest);
	const capabilities = isRecord(value.capabilities) ? value.capabilities : {};
	return {
		id,
		name: localized(value.name),
		description: localized(value.description),
		category: str(value.category),
		version: str(value.version) || latest.version,
		pluginApiVersion: str(value.pluginApiVersion),
		permissions: strList(value.permissions).filter((p): p is PluginPermission =>
			(PLUGIN_PERMISSIONS as readonly string[]).includes(p),
		),
		capabilities: {
			extensions: strList(capabilities.extensions).map((e) => e.toLowerCase().replace(/^\./, "")),
			mimeTypes: strList(capabilities.mimeTypes).map((m) => m.toLowerCase()),
			features: strList(capabilities.features),
		},
		...(str(value.icon) ? { icon: str(value.icon) } : {}),
		...(str(value.source) ? { source: str(value.source) } : {}),
		...(str(value.changelog) ? { changelog: str(value.changelog) } : {}),
		latest,
		versions,
	};
}

/** 解析并校验 catalog；结构不合法抛错，单个坏条目丢弃不拖垮整表。 */
export function parseOfficialPluginCatalog(
	raw: unknown,
	installed: ReadonlyMap<string, string>,
	fetchedFrom: string | null,
	stale: boolean,
): OfficialPluginCatalog {
	if (!isRecord(raw) || !Array.isArray(raw.plugins)) {
		throw new Error("official plugin catalog is malformed");
	}
	const plugins = raw.plugins
		.map(parseEntry)
		.filter((p): p is NonNullable<typeof p> => p !== null)
		.map((plugin) => {
			const installedVersion = installed.get(plugin.id) ?? null;
			return {
				...plugin,
				installedVersion,
				updateAvailable: installedVersion !== null && compareVersions(plugin.latest.version, installedVersion) > 0,
			};
		});
	return {
		name: str(raw.name) || OFFICIAL_PLUGIN_SOURCE_ID,
		updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : null,
		fetchedFrom,
		stale,
		plugins,
	};
}

/** semver 主干比较（忽略 prerelease/build 后缀的数值段差异按字符串兜底）。 */
export function compareVersions(a: string, b: string): number {
	const parse = (v: string) =>
		v
			.replace(/^v/i, "")
			.split("-")[0]
			.split(".")
			.map((part) => {
				const n = Number.parseInt(part, 10);
				return Number.isNaN(n) ? 0 : n;
			});
	const pa = parse(a);
	const pb = parse(b);
	for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
		const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
		if (diff !== 0) return diff > 0 ? 1 : -1;
	}
	const preA = a.includes("-");
	const preB = b.includes("-");
	if (preA !== preB) return preA ? -1 : 1;
	return a === b ? 0 : a > b ? 1 : -1;
}

/** 按扩展名/MIME 匹配官方源文件预览插件；必须声明 ui.slot.file-preview。 */
export function matchOfficialPreviewPlugin(
	plugins: OfficialPluginEntry[],
	extension: string,
	mime?: string,
): OfficialPluginEntry | null {
	const ext = extension.toLowerCase().replace(/^\./, "");
	const mimeLower = mime?.toLowerCase();
	return (
		plugins.find(
			(plugin) =>
				plugin.permissions.includes("ui.slot.file-preview") &&
				(plugin.capabilities.extensions.includes(ext) ||
					(mimeLower !== undefined && plugin.capabilities.mimeTypes.includes(mimeLower))),
		) ?? null
	);
}

/**
 * 从 jsDelivr / raw 的 centfox-plugins 包地址推导 GitHub contents API 地址。
 * 只认官方仓库且路径含 releases/<id>/<file> 的地址；其余（第三方仓库、
 * 非 releases 路径、坏 URL）返回 null，不臆造下载源。
 */
export function deriveGithubApiDownloadUrl(url: string | undefined): string | null {
	if (!url) return null;
	let parsed: URL;
	try {
		parsed = new URL(url);
	} catch {
		return null;
	}
	if (parsed.protocol !== "https:") return null;
	let segments: string[];
	try {
		segments = parsed.pathname.split("/").filter(Boolean).map(decodeURIComponent);
	} catch {
		return null;
	}
	let ref: string | null = null;
	let rest: string[] = [];
	if (parsed.hostname === "cdn.jsdelivr.net") {
		// /gh/aicentos/centfox-plugins@<ref>/releases/<id>/<file>
		const repoAtRef = segments[2] ?? "";
		const at = repoAtRef.lastIndexOf("@");
		if (segments[0] !== "gh" || segments[1] !== "aicentos" || at <= 0) return null;
		if (repoAtRef.slice(0, at) !== "centfox-plugins") return null;
		ref = repoAtRef.slice(at + 1);
		rest = segments.slice(3);
	} else if (parsed.hostname === "raw.githubusercontent.com") {
		// /aicentos/centfox-plugins/<ref>/releases/<id>/<file>
		if (segments[0] !== "aicentos" || segments[1] !== "centfox-plugins") return null;
		ref = segments[2] ?? null;
		rest = segments.slice(3);
	} else {
		return null;
	}
	if (!ref || rest[0] !== "releases" || rest.length < 3 || rest.some((s) => s === "." || s === "..")) {
		return null;
	}
	const path = rest.map(encodeURIComponent).join("/");
	return `https://api.github.com/repos/aicentos/centfox-plugins/contents/${path}?ref=${encodeURIComponent(ref)}`;
}

/**
 * 包下载顺序：jsDelivr → raw → GitHub API → GitHub Release。
 * catalog 未声明 githubApi 时从 jsDelivr/raw 地址推导兜底，
 * 这样旧 catalog 也能走第三渠道；显式声明优先且不重复。
 */
export function officialPluginDownloadUrls(version: OfficialPluginVersion): string[] {
	const { jsdelivr, raw, githubApi, release } = version.download;
	const apiUrl = githubApi ?? deriveGithubApiDownloadUrl(jsdelivr) ?? deriveGithubApiDownloadUrl(raw);
	const urls = [jsdelivr, raw, apiUrl ?? undefined, release].filter(
		(url): url is string => typeof url === "string" && url.length > 0,
	);
	return [...new Set(urls)];
}

export function resolveOfficialPluginVersion(
	plugin: OfficialPluginEntry,
	version?: string,
): OfficialPluginVersion | null {
	if (!version) return plugin.latest;
	return plugin.versions.find((v) => v.version === version) ?? null;
}
