/**
 * 统一文件预览注册表（纯逻辑，可单测）。
 *
 * 所有入口（AI 对话附件、Agent 产物、文件管理器、活动面板文件页、插件
 * previewFile）最终都经 PreviewBody 分发；分发规则集中在这里：
 * 文件识别（扩展名 + MIME）→ 候选渲染器排序（用户默认 > MIME 精确匹配 >
 * priority > 注册顺序）→ 冲突时保留候选列表供「打开方式」切换。
 * 不支持的格式给出推荐插件（专业格式只声明，不内置实现）。
 */

export interface PreviewRendererCandidate {
	pluginId: string;
	/** 贡献 id，缺省用 pluginId。 */
	id?: string;
	label?: string;
	extensions: string[];
	mimeTypes?: string[];
	/** 越大越优先，缺省 0。官方预装插件用 10，用户插件默认 0 即可覆盖需更高值。 */
	priority?: number;
}

export interface IdentifiedFile {
	name: string;
	extension: string;
	mime: string;
	kind: PreviewFileKind;
}

export type PreviewFileKind =
	| "text"
	| "code"
	| "markdown"
	| "json"
	| "image"
	| "audio"
	| "video"
	| "document"
	| "spreadsheet"
	| "presentation"
	| "pdf"
	| "archive"
	| "data"
	| "notebook"
	| "model3d"
	| "cad"
	| "design"
	| "database"
	| "ebook"
	| "unknown";

const MIME_BY_EXTENSION: Record<string, string> = {
	png: "image/png",
	jpg: "image/jpeg",
	jpeg: "image/jpeg",
	gif: "image/gif",
	webp: "image/webp",
	ico: "image/x-icon",
	svg: "image/svg+xml",
	bmp: "image/bmp",
	avif: "image/avif",
	jfif: "image/jpeg",
	apng: "image/apng",
	tif: "image/tiff",
	tiff: "image/tiff",
	mp3: "audio/mpeg",
	wav: "audio/wav",
	ogg: "audio/ogg",
	flac: "audio/flac",
	m4a: "audio/mp4",
	aac: "audio/aac",
	opus: "audio/ogg",
	weba: "audio/webm",
	m4b: "audio/mp4",
	mp4: "video/mp4",
	webm: "video/webm",
	mov: "video/quicktime",
	m4v: "video/x-m4v",
	ogv: "video/ogg",
	mkv: "video/x-matroska",
	pdf: "application/pdf",
	doc: "application/msword",
	docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
	xls: "application/vnd.ms-excel",
	xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
	xlsm: "application/vnd.ms-excel.sheet.macroEnabled.12",
	xlsb: "application/vnd.ms-excel.sheet.binary.macroEnabled.12",
	ods: "application/vnd.oasis.opendocument.spreadsheet",
	ppt: "application/vnd.ms-powerpoint",
	pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
	csv: "text/csv",
	tsv: "text/tab-separated-values",
	html: "text/html",
	htm: "text/html",
	xml: "application/xml",
	json: "application/json",
	jsonc: "application/json",
	md: "text/markdown",
	md_x: "text/markdown",
	mdx: "text/markdown",
	txt: "text/plain",
	log: "text/plain",
	zip: "application/zip",
	jar: "application/java-archive",
	apk: "application/vnd.android.package-archive",
	tar: "application/x-tar",
	gz: "application/gzip",
	"7z": "application/x-7z-compressed",
	rar: "application/vnd.rar",
	ipynb: "application/x-ipynb+json",
	epub: "application/epub+zip",
	sqlite: "application/vnd.sqlite3",
	db: "application/vnd.sqlite3",
	psd: "image/vnd.adobe.photoshop",
	glb: "model/gltf-binary",
	gltf: "model/gltf+json",
	obj: "model/obj",
	stl: "model/stl",
	dwg: "image/vnd.dwg",
	dxf: "image/vnd.dxf",
	step: "model/step",
	stp: "model/step",
	mermaid: "text/vnd.mermaid",
	mmd: "text/vnd.mermaid",
};

const KIND_BY_EXTENSION: Record<string, PreviewFileKind> = {};
function declareKind(kind: PreviewFileKind, extensions: string[]): void {
	for (const ext of extensions) KIND_BY_EXTENSION[ext] = kind;
}
declareKind("markdown", ["md", "mdx", "markdown"]);
declareKind("json", ["json", "jsonc", "json5"]);
declareKind("image", [
	"png",
	"jpg",
	"jpeg",
	"jfif",
	"gif",
	"webp",
	"ico",
	"svg",
	"bmp",
	"avif",
	"apng",
	"tif",
	"tiff",
	"heic",
	"heif",
]);
declareKind("audio", [
	"mp3",
	"wav",
	"ogg",
	"flac",
	"m4a",
	"m4b",
	"aac",
	"opus",
	"weba",
	"aif",
	"aiff",
	"wma",
	"amr",
	"mid",
	"midi",
]);
declareKind("video", ["mp4", "webm", "mov", "m4v", "ogv", "mkv", "avi", "wmv", "mpeg", "mpg", "3gp", "ts"]);
declareKind("pdf", ["pdf"]);
declareKind("document", ["doc", "docx", "odt", "rtf"]);
declareKind("spreadsheet", ["xls", "xlsx", "xlsm", "xlsb", "ods", "csv", "tsv", "psv", "ssv"]);
declareKind("presentation", ["ppt", "pptx", "odp"]);
declareKind("archive", [
	"zip",
	"jar",
	"war",
	"ear",
	"apk",
	"ipa",
	"vsix",
	"nupkg",
	"whl",
	"crx",
	"tar",
	"gz",
	"tgz",
	"7z",
	"rar",
	"bz2",
	"xz",
]);
declareKind("notebook", ["ipynb"]);
declareKind("ebook", ["epub", "mobi"]);
declareKind("database", ["sqlite", "sqlite3", "db"]);
declareKind("design", ["psd", "ai", "sketch", "fig"]);
declareKind("model3d", ["glb", "gltf", "obj", "stl", "fbx", "ply"]);
declareKind("cad", ["dwg", "dxf", "step", "stp", "iges", "igs"]);
declareKind("data", ["parquet", "avro", "proto"]);

export function extensionOf(name: string): string {
	const base = name.split(/[\\/]/).pop() ?? name;
	const dot = base.lastIndexOf(".");
	if (dot <= 0) {
		// 无扩展名/点文件的知名文本文件（与 theme-ui getExtension 同口径）
		const lower = base.toLowerCase();
		const known = [
			"dockerfile",
			"makefile",
			"license",
			"licence",
			"notice",
			"readme",
			"changelog",
			"authors",
			"copying",
			"gemfile",
			"rakefile",
			"podfile",
			"brewfile",
			"vagrantfile",
			"justfile",
			"taskfile",
		];
		if (known.includes(lower)) return lower;
		if (lower.startsWith(".") && lower.length > 1) return lower.slice(1);
		return "";
	}
	return base.slice(dot + 1).toLowerCase();
}

export function mimeForExtension(extension: string): string {
	return MIME_BY_EXTENSION[extension.toLowerCase()] ?? "application/octet-stream";
}

export function identifyFile(name: string, mime?: string): IdentifiedFile {
	const extension = extensionOf(name);
	const resolvedMime = mime?.split(";")[0]?.trim().toLowerCase() || mimeForExtension(extension);
	let kind = KIND_BY_EXTENSION[extension] ?? "unknown";
	if (kind === "unknown") {
		if (resolvedMime.startsWith("image/")) kind = "image";
		else if (resolvedMime.startsWith("audio/")) kind = "audio";
		else if (resolvedMime.startsWith("video/")) kind = "video";
		else if (resolvedMime === "application/pdf") kind = "pdf";
		else if (resolvedMime === "application/json") kind = "json";
		else if (resolvedMime.startsWith("text/")) kind = "text";
	}
	return { name, extension, mime: resolvedMime, kind };
}

function mimeMatches(pattern: string, mime: string): boolean {
	const p = pattern.toLowerCase();
	if (p === mime) return true;
	if (p.endsWith("/*")) return mime.startsWith(p.slice(0, -1));
	return false;
}

export interface ResolveOptions {
	/** 用户为该扩展名选定的默认渲染器 id（pluginId 或贡献 id）。 */
	preferredRendererId?: string;
}

export interface ResolveResult<T extends PreviewRendererCandidate> {
	/** 选中的渲染器；无候选为 null（走内置文本/不支持降级）。 */
	selected: T | null;
	/** 全部候选（已排序），>1 即存在冲突，可供「打开方式」切换。 */
	candidates: T[];
	identified: IdentifiedFile;
}

export function resolvePreviewRenderer<T extends PreviewRendererCandidate>(
	candidates: readonly T[],
	name: string,
	mime?: string,
	options: ResolveOptions = {},
): ResolveResult<T> {
	const identified = identifyFile(name, mime);
	const matched = candidates
		.map((candidate, index) => {
			const byExtension = candidate.extensions.some(
				(ext) => ext.trim().toLowerCase().replace(/^\./, "") === identified.extension,
			);
			const byMime = (candidate.mimeTypes ?? []).some((pattern) => mimeMatches(pattern, identified.mime));
			if (!byExtension && !byMime) return null;
			return { candidate, index, byMime, priority: candidate.priority ?? 0 };
		})
		.filter((entry): entry is NonNullable<typeof entry> => entry !== null)
		.sort((a, b) => {
			if (a.byMime !== b.byMime) return a.byMime ? -1 : 1;
			if (a.priority !== b.priority) return b.priority - a.priority;
			return a.index - b.index;
		})
		.map((entry) => entry.candidate);

	const preferred = options.preferredRendererId
		? matched.find((c) => c.pluginId === options.preferredRendererId || c.id === options.preferredRendererId)
		: undefined;
	return { selected: preferred ?? matched[0] ?? null, candidates: matched, identified };
}

/**
 * 专业格式预览目录（审计口径）：只描述「这类格式可由插件预览」与市场
 * 匹配关键词，**不硬编码任何插件 ID**——旧目录里的 cad-viewer /
 * psd-viewer / sqlite-viewer / epub-viewer / dataframe-viewer /
 * archive-viewer 均无真实实现或上架记录，已全部移除；epub 实际由
 * 官方预装 data-viewer 实现，不进此目录。
 *
 * 动态推荐流程（宿主实现）：本地已装插件注册了渲染器 → 直接预览；
 * 未装 → 查能力市场目录，用 {@link matchMarketplacePreviewPlugin} 按
 * 文件预览权限 + 扩展名/关键词匹配真实上架插件 → 找到才出「安装并
 * 打开」；市场没有 → 诚实提示暂不支持。
 */
export interface RecommendedPreviewPlugin {
	extensions: string[];
	labelZh: string;
	labelEn: string;
	kind: PreviewFileKind;
	/** 市场匹配关键词（扩展名之外），小写。 */
	searchTerms: string[];
}

export const RECOMMENDED_PREVIEW_PLUGINS: RecommendedPreviewPlugin[] = [
	{
		extensions: ["dwg", "dxf"],
		labelZh: "CAD 图纸预览",
		labelEn: "CAD viewer",
		kind: "cad",
		searchTerms: ["cad", "dwg", "dxf"],
	},
	{
		extensions: ["step", "stp", "iges", "igs"],
		labelZh: "CAD 模型预览",
		labelEn: "CAD model viewer",
		kind: "cad",
		searchTerms: ["cad", "step", "iges"],
	},
	{
		extensions: ["glb", "gltf", "obj", "stl", "fbx", "ply"],
		labelZh: "3D 模型预览",
		labelEn: "3D model viewer",
		kind: "model3d",
		searchTerms: ["3d", "model", "glb", "gltf", "obj", "stl", "fbx", "ply"],
	},
	{
		extensions: ["psd"],
		labelZh: "PSD 预览",
		labelEn: "PSD viewer",
		kind: "design",
		searchTerms: ["psd", "photoshop"],
	},
	{
		extensions: ["sqlite", "sqlite3", "db"],
		labelZh: "SQLite 数据库预览",
		labelEn: "SQLite viewer",
		kind: "database",
		searchTerms: ["sqlite", "database"],
	},
	{
		extensions: ["mobi"],
		labelZh: "电子书预览",
		labelEn: "E-book viewer",
		kind: "ebook",
		searchTerms: ["mobi", "ebook", "e-book"],
	},
	{
		extensions: ["parquet", "avro"],
		labelZh: "数据文件预览",
		labelEn: "Data file viewer",
		kind: "data",
		searchTerms: ["parquet", "avro", "dataframe"],
	},
	{
		extensions: ["tar", "tgz", "gz", "7z", "rar", "bz2", "xz"],
		labelZh: "压缩包预览",
		labelEn: "Archive viewer",
		kind: "archive",
		searchTerms: ["archive", "tar", "7z", "rar"],
	},
];

export function recommendedPluginFor(name: string, mime?: string): RecommendedPreviewPlugin | null {
	const { extension } = identifyFile(name, mime);
	return RECOMMENDED_PREVIEW_PLUGINS.find((p) => p.extensions.includes(extension)) ?? null;
}

/** 无信息量的 MIME：查了也匹配不到声明，不值得发起动态查询。 */
const GENERIC_MIME_TYPES = new Set([
	"application/octet-stream",
	"application/x-directory",
	"inode/directory",
	"text/directory",
]);

function meaningfulMime(mime?: string): string | null {
	const normalized = mime?.split(";")[0]?.trim().toLowerCase() ?? "";
	if (!/^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/.test(normalized)) return null;
	return GENERIC_MIME_TYPES.has(normalized) ? null : normalized;
}

/**
 * 动态插件发现目标：取消对预设推荐列表的依赖。
 * 已知专业格式沿用预设（标签 + 市场关键词）；任意未知格式只要有
 * 有意义的扩展名或 MIME，就合成发现目标去查官方源声明匹配 + 市场；
 * 无扩展名且无有效 MIME、目录、Dockerfile/Makefile 等已知文本名
 * 返回 null，避免无意义查询。本地已装分发与内置支持格式的拦截
 * 由调用方（PreviewContent）先行处理。
 */
export function previewPluginDiscoveryFor(name: string, mime?: string): RecommendedPreviewPlugin | null {
	const base = name.split(/[\\/]/).pop() ?? name;
	if (!base || /[\\/]$/.test(name)) return null;
	const lowerBase = base.toLowerCase();
	const knownTextNames = [
		"dockerfile",
		"makefile",
		"license",
		"licence",
		"notice",
		"readme",
		"changelog",
		"authors",
		"copying",
		"gemfile",
		"rakefile",
		"podfile",
		"brewfile",
		"vagrantfile",
		"justfile",
		"taskfile",
	];
	if (knownTextNames.includes(lowerBase)) return null;
	// 点文件（.gitignore/.env 等）按文本预览，不查插件。
	if (lowerBase.startsWith(".") && !lowerBase.slice(1).includes(".")) return null;
	const rawMime = mime?.split(";")[0]?.trim().toLowerCase() ?? "";
	// 明确是目录：即便名字带扩展名也不查；通用二进制则仍可按扩展名查。
	if (rawMime !== "application/octet-stream" && GENERIC_MIME_TYPES.has(rawMime)) return null;
	const mimeType = meaningfulMime(mime);
	const recommended = recommendedPluginFor(name, mime);
	if (recommended) return recommended;
	const extension = extensionOf(name);
	const meaningfulExtension = /^[a-z0-9][a-z0-9+-]*$/.test(extension) ? extension : "";
	if (!meaningfulExtension && !mimeType) return null;
	const label = meaningfulExtension ? `.${meaningfulExtension}` : (mimeType as string);
	return {
		extensions: meaningfulExtension ? [meaningfulExtension] : [],
		labelZh: label,
		labelEn: label,
		kind: "unknown",
		searchTerms: [meaningfulExtension, mimeType ?? ""].filter(Boolean),
	};
}

/** 能力市场目录条目的最小形状（与 preload OpenMarketplaceAbility 对齐）。 */
export interface MarketplacePreviewCandidate {
	slug: string;
	type: string;
	name: string;
	description: string;
	tags?: string[];
	listed?: boolean;
	config?: { permissions?: string[] };
	origin?: { sourceId?: string };
}

/**
 * 在市场目录里为某扩展名匹配真实上架的文件预览插件：必须是 plugin、
 * 已上架、声明了 `ui.slot.file-preview` 权限，且 tags/name/description
 * 命中扩展名或目录关键词。无匹配返回 null（宿主据此诚实提示暂不支持，
 * 不得臆造插件 ID 引导安装）。
 */
export function matchMarketplacePreviewPlugin(
	abilities: MarketplacePreviewCandidate[],
	recommended: RecommendedPreviewPlugin,
	extension: string,
): MarketplacePreviewCandidate | null {
	// 空扩展名（仅 MIME 发现）不能进 terms："" 是任何字符串的子串，会误报匹配。
	const terms = new Set([extension.toLowerCase(), ...recommended.searchTerms].filter((term) => term.length > 0));
	const scored = abilities
		.filter(
			(a) =>
				a.type === "plugin" && a.listed !== false && (a.config?.permissions ?? []).includes("ui.slot.file-preview"),
		)
		.map((a) => {
			const tags = (a.tags ?? []).map((t) => t.toLowerCase());
			const haystack = `${a.slug} ${a.name} ${a.description}`.toLowerCase();
			let score = 0;
			for (const term of terms) {
				if (tags.includes(term)) score += 3;
				else if (haystack.includes(term)) score += 1;
			}
			return { a, score };
		})
		.filter((entry) => entry.score > 0)
		.sort((x, y) => y.score - x.score);
	return scored[0]?.a ?? null;
}

/** 官方可选插件源条目的最小形状（与 preload OfficialPluginEntry 对齐）。 */
export interface OfficialPreviewCandidate {
	id: string;
	name: { zh: string; en: string };
	permissions: string[];
	capabilities: { extensions: string[]; mimeTypes: string[] };
	installedVersion: string | null;
}

/** 官方源开关的 localStorage 约定（能力来源对话框与推荐条共用）。 */
export const OFFICIAL_PLUGIN_SOURCE_ENABLED_KEY = "centfox.officialPluginSource.enabled";

export function isOfficialPluginSourceEnabled(): boolean {
	try {
		return localStorage.getItem(OFFICIAL_PLUGIN_SOURCE_ENABLED_KEY) !== "false";
	} catch {
		return true;
	}
}

/** 在官方源 catalog 里按扩展名/MIME 精确匹配文件预览插件（声明驱动，不靠关键词猜）。 */
export function matchOfficialPreviewPlugin<T extends OfficialPreviewCandidate>(
	plugins: T[],
	extension: string,
	mime?: string,
): T | null {
	const ext = extension.toLowerCase().replace(/^\./, "");
	const mimeLower = mime?.split(";")[0]?.trim().toLowerCase();
	return (
		plugins.find(
			(plugin) =>
				plugin.permissions.includes("ui.slot.file-preview") &&
				((ext.length > 0 && plugin.capabilities.extensions.includes(ext)) ||
					(mimeLower !== undefined && mimeLower.length > 0 && plugin.capabilities.mimeTypes.includes(mimeLower))),
		) ?? null
	);
}

export interface PreviewContentCacheStats {
	entries: number;
	bytes: number;
	maxBytes: number;
	hits: number;
	misses: number;
	evictions: number;
	disposed: boolean;
}

/**
 * 预览内容缓存（LRU，字节上限）：大文件分段/重复打开不重复读盘。
 * 仅缓存宿主已读入的文本/字节引用，释放时不持有外部资源。
 * key 由调用方带上版本信息（path/url + mtime/size），文件变更时用
 * delete/invalidate 主动失效；dispose 后 get 恒 miss、set 为 no-op。
 */
export class PreviewContentCache<V> {
	private readonly entries = new Map<string, { value: V; bytes: number }>();
	private totalBytes = 0;
	private hits = 0;
	private misses = 0;
	private evictions = 0;
	private disposedFlag = false;

	constructor(private readonly maxBytes = 64 * 1024 * 1024) {}

	get(key: string): V | undefined {
		const entry = this.disposedFlag ? undefined : this.entries.get(key);
		if (!entry) {
			this.misses++;
			return undefined;
		}
		this.hits++;
		this.entries.delete(key);
		this.entries.set(key, entry);
		return entry.value;
	}

	/** 只看不刷新 LRU 顺序，也不计 hit/miss。 */
	peek(key: string): V | undefined {
		return this.disposedFlag ? undefined : this.entries.get(key)?.value;
	}

	has(key: string): boolean {
		return !this.disposedFlag && this.entries.has(key);
	}

	set(key: string, value: V, bytes: number): void {
		if (this.disposedFlag || bytes > this.maxBytes) return;
		const existing = this.entries.get(key);
		if (existing) {
			this.totalBytes -= existing.bytes;
			this.entries.delete(key);
		}
		while (this.totalBytes + bytes > this.maxBytes && this.entries.size > 0) {
			const oldest = this.entries.keys().next().value as string;
			const evicted = this.entries.get(oldest);
			if (evicted) this.totalBytes -= evicted.bytes;
			this.entries.delete(oldest);
			this.evictions++;
		}
		this.entries.set(key, { value, bytes });
		this.totalBytes += bytes;
	}

	delete(key: string): boolean {
		const existing = this.entries.get(key);
		if (!existing) return false;
		this.totalBytes -= existing.bytes;
		this.entries.delete(key);
		return true;
	}

	/** 删除所有 key 命中谓词的条目，返回删除数（文件变更失效用）。 */
	invalidate(predicate: (key: string) => boolean): number {
		let removed = 0;
		for (const key of [...this.entries.keys()]) {
			if (predicate(key) && this.delete(key)) removed++;
		}
		return removed;
	}

	clear(): void {
		this.entries.clear();
		this.totalBytes = 0;
	}

	/** 释放全部条目并停用：之后 get 恒 miss、set 不再写入。 */
	dispose(): void {
		this.clear();
		this.disposedFlag = true;
	}

	get disposed(): boolean {
		return this.disposedFlag;
	}

	stats(): PreviewContentCacheStats {
		return {
			entries: this.entries.size,
			bytes: this.totalBytes,
			maxBytes: this.maxBytes,
			hits: this.hits,
			misses: this.misses,
			evictions: this.evictions,
			disposed: this.disposedFlag,
		};
	}

	get size(): number {
		return this.entries.size;
	}
}
