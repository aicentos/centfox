import { DESKTOP_DOWNLOAD_BASE } from "./download-target";

/**
 * 下载页的版本信息来源，优先级：GitHub Releases 最新版 > 更新源 latest 清单
 * > 构建时版本。GitHub API 带 CORS 且资产带直链，是浏览器里最可靠的主源；
 * dl 域名当前无 CORS 头，清单只能作备源。官网是静态站，构建时写死的版本号
 * 在发版后必然过期，只作离线/失败回退。
 */

export const LATEST_RELEASE_API_URL = "https://api.github.com/repos/aicentos/centfox/releases/latest";
export const RELEASES_API_URL = "https://api.github.com/repos/aicentos/centfox/releases?per_page=30";
export const RELEASES_PAGE_URL = "https://github.com/aicentos/centfox/releases";

const LATEST_MANIFESTS = ["latest.yml", "latest-mac.yml", "latest-linux.yml"] as const;
const VERSION_PATTERN = /^v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?)$/;

/** GitHub API 不可用时仍能下载的已知正式版本（新到旧）。 */
const KNOWN_VERSIONS = ["0.1.6", "0.1.5", "0.1.4", "0.1.3", "0.1.2", "0.1.1", "0.1.0"] as const;

export interface ReleaseAsset {
	readonly name: string;
	readonly url: string;
	readonly size?: number;
}

export interface ReleaseInfo {
	readonly version: string;
	readonly tag: string;
	readonly name: string;
	readonly publishedAt?: string;
	readonly htmlUrl: string;
	readonly assets: readonly ReleaseAsset[];
	/** GitHub Release 正文（Markdown，中英双语）；静态回退没有，页面给 GitHub 链接。 */
	readonly body?: string;
}

export interface ReleaseNoteItem {
	/** 条目开头加粗的短标题（如「冷启动更快。」），没有则整条都在 text。 */
	readonly lead?: string;
	readonly text: string;
}

export interface ReleaseNoteSection {
	readonly title: string;
	readonly items: readonly ReleaseNoteItem[];
}

const MAX_BODY_LENGTH = 64_000;

/** 去掉行内 Markdown，只留可读文本：链接留文字、图片丢弃、代码与强调去标记。 */
function stripInlineMarkdown(text: string): string {
	return text
		.replace(/!\[[^\]]*\]\([^)]*\)/g, "")
		.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
		.replace(/`([^`]+)`/g, "$1")
		.replace(/\*\*([^*]+)\*\*/g, "$1")
		.replace(/(?<!\w)\*([^*\n]+)\*(?!\w)/g, "$1")
		.replace(/\s+/g, " ")
		.trim();
}

function toNoteItem(raw: string): ReleaseNoteItem | undefined {
	const leadMatch = /^\*\*([^*]+)\*\*\s*/.exec(raw.trim());
	if (leadMatch) {
		const lead = stripInlineMarkdown(leadMatch[1]);
		const text = stripInlineMarkdown(raw.trim().slice(leadMatch[0].length));
		if (lead && text) return { lead, text };
		if (lead) return { text: lead };
	}
	const text = stripInlineMarkdown(raw);
	return text ? { text } : undefined;
}

/**
 * 解析 Release 正文里对应语言的更新条目。正文格式是仓库发布说明的约定：
 * `# Centfox x.y.z` + `## English` / `## 中文` 双语分节，节内 `### 改进`
 * 等分类标题与 `- **短标题。** 说明` 条目。没有语言分节时整篇按一节解析；
 * 目标语言缺失时回退另一语言，不让用户看到空白。解析不出条目返回空数组，
 * 页面据此给 GitHub 链接而不是硬凑内容。
 */
export function parseReleaseNotes(body: string | undefined, lang: "zh" | "en"): ReleaseNoteSection[] {
	if (!body?.trim()) return [];
	const lines = body.replace(/\r\n?/g, "\n").split("\n");

	// 先按 ## 语言标题切块；## 不是语言标题时（如旧版只有分类）整篇算一块。
	const chunks: { lang?: "zh" | "en"; lines: string[] }[] = [{ lines: [] }];
	for (const line of lines) {
		const heading = /^##\s+(.+?)\s*$/.exec(line);
		if (heading) {
			const title = heading[1].toLowerCase();
			const chunkLang = title.includes("中文") || title === "zh" ? "zh" : title.includes("english") || title === "en" ? "en" : undefined;
			if (chunkLang) {
				chunks.push({ lang: chunkLang, lines: [] });
				continue;
			}
		}
		chunks.at(-1)?.lines.push(line);
	}
	const preferred =
		chunks.find((chunk) => chunk.lang === lang) ??
		chunks.find((chunk) => chunk.lang !== undefined) ??
		chunks[0];
	if (!preferred) return [];

	const sections: ReleaseNoteSection[] = [];
	let current: { title: string; items: ReleaseNoteItem[] } | undefined;
	let pending: string | undefined;
	const flushItem = () => {
		if (pending === undefined) return;
		const item = toNoteItem(pending);
		if (item) {
			current ??= { title: "", items: [] };
			current.items.push(item);
		}
		pending = undefined;
	};
	const flushSection = () => {
		flushItem();
		if (current && current.items.length > 0) sections.push(current);
		current = undefined;
	};

	for (const line of preferred.lines) {
		if (/^#\s+/.test(line)) continue; // 版本大标题，页面自己展示版本号
		const sectionHeading = /^#{2,3}\s+(.+?)\s*$/.exec(line);
		if (sectionHeading) {
			flushSection();
			current = { title: stripInlineMarkdown(sectionHeading[1]), items: [] };
			continue;
		}
		const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
		if (bullet) {
			flushItem();
			pending = bullet[1];
			continue;
		}
		if (pending !== undefined && /^\s+\S/.test(line)) {
			pending += ` ${line.trim()}`; // 条目续行
			continue;
		}
		flushItem();
		// 无条目的纯段落也收，旧版正文不至于整段消失。
		const paragraph = line.trim();
		if (paragraph && !paragraph.startsWith(">") && !paragraph.startsWith("|")) pending = paragraph;
	}
	flushSection();
	return sections;
}

type FetchFn = typeof fetch;

interface FetchOptions {
	readonly fetchFn?: FetchFn;
	readonly signal?: AbortSignal;
}

function normalizeVersion(value: unknown): string | undefined {
	if (typeof value !== "string") return undefined;
	return VERSION_PATTERN.exec(value.trim())?.[1];
}

function versionParts(version: string): { core: number[]; prerelease: string[] } {
	const [withoutBuild] = version.split("+", 1);
	const [coreText, prereleaseText] = withoutBuild.split("-", 2);
	return {
		core: coreText.split(".").map((part) => Number.parseInt(part, 10)),
		prerelease: prereleaseText ? prereleaseText.split(".") : [],
	};
}

/** 只比较官网会遇到的 semver；正式版高于同核心版本的预发布版。 */
export function compareVersions(a: string, b: string): number {
	const left = versionParts(a);
	const right = versionParts(b);
	for (let index = 0; index < 3; index += 1) {
		const diff = (left.core[index] ?? 0) - (right.core[index] ?? 0);
		if (diff !== 0) return diff;
	}
	if (left.prerelease.length === 0 && right.prerelease.length > 0) return 1;
	if (left.prerelease.length > 0 && right.prerelease.length === 0) return -1;
	for (let index = 0; index < Math.max(left.prerelease.length, right.prerelease.length); index += 1) {
		const l = left.prerelease[index];
		const r = right.prerelease[index];
		if (l === undefined) return -1;
		if (r === undefined) return 1;
		const lNumber = /^\d+$/.test(l) ? Number(l) : undefined;
		const rNumber = /^\d+$/.test(r) ? Number(r) : undefined;
		if (lNumber !== undefined && rNumber !== undefined && lNumber !== rNumber) return lNumber - rNumber;
		if (lNumber !== undefined && rNumber === undefined) return -1;
		if (lNumber === undefined && rNumber !== undefined) return 1;
		const diff = l.localeCompare(r);
		if (diff !== 0) return diff;
	}
	return 0;
}

/** electron-builder 的 latest*.yml 顶层带 `version:`，不需要为一行引入 YAML 解析器。 */
export function parseLatestManifestVersion(text: string): string | undefined {
	for (const line of text.split(/\r?\n/)) {
		const match = /^version:\s*["']?([^"'\s]+)["']?\s*$/.exec(line.trim());
		if (match) return normalizeVersion(match[1]);
	}
	return undefined;
}

/**
 * 备源：三个平台清单并行读取并取最高版本。某个平台产物晚到时仍能跟上
 * 已发布的版本；全部失败或内容异常返回 undefined，交给构建时版本回退。
 */
async function fetchManifestLatestVersion(options: FetchOptions = {}): Promise<string | undefined> {
	const fetchFn = options.fetchFn ?? fetch;
	const results = await Promise.allSettled(
		LATEST_MANIFESTS.map(async (manifest) => {
			const response = await fetchFn(`${DESKTOP_DOWNLOAD_BASE}/${manifest}`, {
				cache: "no-store",
				signal: options.signal,
			});
			if (!response.ok) throw new Error(`latest manifest ${response.status}`);
			return parseLatestManifestVersion(await response.text());
		}),
	);
	const versions = results
		.filter((result): result is PromiseFulfilledResult<string | undefined> => result.status === "fulfilled")
		.map((result) => result.value)
		.filter((version): version is string => version !== undefined)
		.sort(compareVersions);
	return versions.at(-1);
}

export interface LatestReleaseResult {
	readonly version: string;
	/** GitHub 主源命中时带资产直链；备源/回退时为空，下载链接按更新源拼。 */
	readonly release?: ReleaseInfo;
	readonly source: "github" | "manifest" | "fallback";
}

/**
 * 最新版以 GitHub Releases 为准：tag 定版本、资产 browser_download_url 作
 * 下载直链。GitHub 不可用（限流/离线/坏数据）才降级读更新源清单，最后
 * 回退构建时版本。
 */
export async function fetchLatestRelease(
	fallbackVersion: string,
	options: FetchOptions = {},
): Promise<LatestReleaseResult> {
	const fetchFn = options.fetchFn ?? fetch;
	try {
		const response = await fetchFn(LATEST_RELEASE_API_URL, {
			cache: "no-store",
			headers: { Accept: "application/vnd.github+json" },
			signal: options.signal,
		});
		if (!response.ok) throw new Error(`latest release ${response.status}`);
		const release = parseGitHubReleases([await response.json()])[0];
		if (release) return { version: release.version, release, source: "github" };
	} catch {
		// 落到备源，不向页面抛错。
	}
	const manifestVersion = await fetchManifestLatestVersion(options).catch(() => undefined);
	if (manifestVersion) return { version: manifestVersion, source: "manifest" };
	return { version: fallbackVersion, source: "fallback" };
}

export async function fetchLatestVersion(fallbackVersion: string, options: FetchOptions = {}): Promise<string> {
	return (await fetchLatestRelease(fallbackVersion, options)).version;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseReleaseAsset(value: unknown): ReleaseAsset | undefined {
	if (!isRecord(value)) return undefined;
	const name = typeof value.name === "string" ? value.name.trim() : "";
	const url = typeof value.browser_download_url === "string" ? value.browser_download_url.trim() : "";
	if (!name || !url.startsWith("https://")) return undefined;
	const size = typeof value.size === "number" && Number.isFinite(value.size) && value.size >= 0 ? value.size : undefined;
	return { name, url, ...(size === undefined ? {} : { size }) };
}

/** GitHub 返回值是外部输入：逐项收窄，草稿与坏条目不进页面。 */
export function parseGitHubReleases(value: unknown): ReleaseInfo[] {
	if (!Array.isArray(value)) return [];
	const byVersion = new Map<string, ReleaseInfo>();
	for (const item of value) {
		if (!isRecord(item) || item.draft === true) continue;
		const version = normalizeVersion(item.tag_name);
		if (!version || byVersion.has(version)) continue;
		const tag = typeof item.tag_name === "string" ? item.tag_name.trim() : `v${version}`;
		const name = typeof item.name === "string" && item.name.trim() ? item.name.trim() : `Centfox v${version}`;
		const publishedAt =
			typeof item.published_at === "string" && !Number.isNaN(Date.parse(item.published_at))
				? item.published_at
				: undefined;
		const htmlUrl =
			typeof item.html_url === "string" && item.html_url.startsWith("https://github.com/")
				? item.html_url
				: `${RELEASES_PAGE_URL}/tag/${encodeURIComponent(tag)}`;
		const assets = Array.isArray(item.assets)
			? item.assets.map(parseReleaseAsset).filter((asset): asset is ReleaseAsset => asset !== undefined)
			: [];
		const body =
			typeof item.body === "string" && item.body.trim() ? item.body.slice(0, MAX_BODY_LENGTH) : undefined;
		byVersion.set(version, {
			version,
			tag,
			name,
			...(publishedAt ? { publishedAt } : {}),
			htmlUrl,
			assets,
			...(body ? { body } : {}),
		});
	}
	return [...byVersion.values()].sort((a, b) => {
		const byDate = Date.parse(b.publishedAt ?? "") - Date.parse(a.publishedAt ?? "");
		return Number.isNaN(byDate) || byDate === 0 ? compareVersions(b.version, a.version) : byDate;
	});
}

function fallbackAssets(version: string, baseUrl = `${RELEASES_PAGE_URL}/download/v${version}`): ReleaseAsset[] {
	const names = [
		`Centfox-${version}-arm64.dmg`,
		`Centfox-${version}-arm64-mac.zip`,
		`Centfox-${version}.dmg`,
		`Centfox-${version}-mac.zip`,
		`Centfox-${version}-win-x64.exe`,
		`Centfox-${version}-win-x64.msi`,
		`Centfox-${version}-win-x64.zip`,
		`Centfox-${version}.AppImage`,
		`centfox_${version}_amd64.deb`,
		`centfox-${version}.x86_64.rpm`,
	];
	return names.map((name) => ({
		name,
		url: `${baseUrl}/${encodeURIComponent(name)}`,
	}));
}

/** 某版在 GitHub Release 上的标准安装包直链（版本页与静态回退共用命名约定）。 */
export function githubReleaseAssets(version: string): ReleaseAsset[] {
	return fallbackAssets(version);
}

/** 静态回退包含运行时已确认的当前版本，避免新版发布后历史区反而缺最新版。 */
export function fallbackReleases(currentVersion: string): ReleaseInfo[] {
	const versions = [...new Set([currentVersion, ...KNOWN_VERSIONS])]
		.filter((version) => normalizeVersion(version) === version)
		.sort((a, b) => compareVersions(b, a));
	return versions.map((version) => ({
		version,
		tag: `v${version}`,
		name: `Centfox v${version}`,
		htmlUrl: `${RELEASES_PAGE_URL}/tag/v${version}`,
		// 当前版本优先走更新源，GitHub Release 尚未可见时也能下载；旧版走 Release 资产。
		assets: fallbackAssets(version, version === currentVersion ? DESKTOP_DOWNLOAD_BASE : undefined),
	}));
}

export interface ReleaseHistoryResult {
	readonly releases: ReleaseInfo[];
	readonly remote: boolean;
}

export async function fetchReleaseHistoryResult(
	currentVersion: string,
	options: FetchOptions = {},
): Promise<ReleaseHistoryResult> {
	const fetchFn = options.fetchFn ?? fetch;
	try {
		const response = await fetchFn(RELEASES_API_URL, {
			cache: "no-store",
			headers: { Accept: "application/vnd.github+json" },
			signal: options.signal,
		});
		if (!response.ok) throw new Error(`releases ${response.status}`);
		const releases = parseGitHubReleases(await response.json());
		if (releases.length === 0) return { releases: fallbackReleases(currentVersion), remote: false };
		// 更新源可能先于 GitHub Release 可见；当前版本不能在历史区缺席。
		if (!releases.some((release) => release.version === currentVersion)) {
			const insertAt = releases.findIndex((release) => compareVersions(release.version, currentVersion) < 0);
			const current = fallbackReleases(currentVersion).find((release) => release.version === currentVersion);
			if (current) releases.splice(insertAt === -1 ? releases.length : insertAt, 0, current);
		}
		return { releases, remote: true };
	} catch {
		return { releases: fallbackReleases(currentVersion), remote: false };
	}
}

export async function fetchReleaseHistory(
	currentVersion: string,
	options: FetchOptions = {},
): Promise<ReleaseInfo[]> {
	return (await fetchReleaseHistoryResult(currentVersion, options)).releases;
}
