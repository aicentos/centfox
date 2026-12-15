import type { PluginFilePreviewContribution, PluginFilePreviewHost } from "@centfox-org/plugin-sdk";
import type { FilePreviewItem } from "@centfox-org/theme-ui/file-preview";
import { getExtension } from "@centfox-org/theme-ui/file-preview/types";
import type { RegisteredFilePreview } from "@shared/store/atoms";

/**
 * 新 SDK 类型的本地别名：从已导出的贡献 / host 类型推导，避免依赖
 * plugin-sdk index 的再导出（index 补导出后可直接改回具名 import）。
 */
export type PluginPreviewViewState = NonNullable<ReturnType<NonNullable<PluginFilePreviewHost["restoreViewState"]>>>;
export type PluginPreviewThumbnailRequest = Parameters<NonNullable<PluginFilePreviewHost["createThumbnail"]>>[0];
export type PluginPreviewThumbnailProvider = NonNullable<PluginFilePreviewContribution["thumbnail"]>;

/**
 * 预览宿主侧纯逻辑（打开方式 / 视图状态 / 缩略图缓存），与 React 组件解耦
 * 以便单测。存储一律走 localStorage + 内存 LRU，全部容错：配额满、private
 * mode、脏数据都只降级为「不缓存」，不抛错打断预览。
 */

/** 渲染器在选择器 / 默认设置里的稳定 id：贡献 id 优先，缺省用 pluginId。 */
export function rendererIdOf(contribution: Pick<RegisteredFilePreview, "id" | "pluginId">): string {
	return contribution.id ?? contribution.pluginId;
}

/** 文件身份键（视图状态 / 缩略图缓存共用）：路径优先，其次 URL，最后文件名。 */
export function previewFileIdentity(item: Pick<FilePreviewItem, "name" | "path" | "url">): string {
	return item.path ?? item.url ?? item.name;
}

/** 宿主能直接取到文件字节的 URL：item.url 原样，本地路径走 media 协议。 */
export function previewSourceUrl(item: Pick<FilePreviewItem, "path" | "url">): string | null {
	if (item.url) return item.url;
	if (!item.path) return null;
	const params = new URLSearchParams({ path: item.path });
	return `centfox-media://local/stream?${params.toString()}`;
}

// ---------------------------------------------------------------------------
// 视图状态（P1-10）：滚动 / 缩放 / 页码 / 播放进度，刷新不丢
// ---------------------------------------------------------------------------

export const PREVIEW_VIEW_STATE_STORAGE_KEY = "centfox.preview.viewState.v1";
const VIEW_STATE_MAX_ENTRIES = 100;
const VIEW_STATE_CUSTOM_MAX_CHARS = 8_192;

interface StoredViewState {
	state: PluginPreviewViewState;
	updatedAt: number;
}

function finiteNumber(value: unknown): number | undefined {
	return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/**
 * 把任意输入收窄成可落盘的视图状态：数字字段只收有限数（页码取整、进度
 * 非负），custom 只收 JSON 可序列化且不超限的对象。返回 null = 无有效字段。
 */
export function sanitizeViewState(raw: unknown): PluginPreviewViewState | null {
	if (raw == null || typeof raw !== "object") return null;
	const record = raw as Record<string, unknown>;
	const state: PluginPreviewViewState = {};
	const scrollTop = finiteNumber(record.scrollTop);
	if (scrollTop !== undefined) state.scrollTop = Math.max(0, scrollTop);
	const scrollLeft = finiteNumber(record.scrollLeft);
	if (scrollLeft !== undefined) state.scrollLeft = Math.max(0, scrollLeft);
	const zoom = finiteNumber(record.zoom);
	if (zoom !== undefined && zoom > 0) state.zoom = zoom;
	const page = finiteNumber(record.page);
	if (page !== undefined && page >= 1) state.page = Math.floor(page);
	const currentTimeSec = finiteNumber(record.currentTimeSec);
	if (currentTimeSec !== undefined) state.currentTimeSec = Math.max(0, currentTimeSec);
	if (typeof record.playing === "boolean") state.playing = record.playing;
	if (record.custom != null && typeof record.custom === "object" && !Array.isArray(record.custom)) {
		try {
			const serialized = JSON.stringify(record.custom);
			if (serialized.length <= VIEW_STATE_CUSTOM_MAX_CHARS) {
				state.custom = JSON.parse(serialized) as Record<string, unknown>;
			}
		} catch {
			// 循环引用等不可序列化：丢弃 custom，其余字段照常保存
		}
	}
	return Object.keys(state).length > 0 ? state : null;
}

/** 视图状态的存储键：插件 + 文件身份的 FNV-1a 哈希，不把本地路径明文落盘。 */
export function viewStateKey(pluginId: string, fileIdentity: string): string {
	const input = `${pluginId}\0${fileIdentity}`;
	let hash = 0x811c9dc5;
	for (let i = 0; i < input.length; i++) {
		hash ^= input.charCodeAt(i);
		hash = Math.imul(hash, 0x01000193);
	}
	return `${pluginId}:${(hash >>> 0).toString(36)}`;
}

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function defaultStorage(): StorageLike | null {
	try {
		return typeof localStorage === "undefined" ? null : localStorage;
	} catch {
		return null;
	}
}

/**
 * 视图状态存储：内存 Map 为真相源，localStorage 做跨会话持久化，
 * 条目数超上限时按 updatedAt 淘汰最旧。合并写：save 只覆盖传入字段。
 */
export class PreviewViewStateStore {
	private entries: Map<string, StoredViewState> | null = null;

	constructor(
		private readonly storage: StorageLike | null = defaultStorage(),
		private readonly maxEntries = VIEW_STATE_MAX_ENTRIES,
	) {}

	private load(): Map<string, StoredViewState> {
		if (this.entries) return this.entries;
		this.entries = new Map();
		try {
			const raw = this.storage?.getItem(PREVIEW_VIEW_STATE_STORAGE_KEY);
			if (raw) {
				const parsed: unknown = JSON.parse(raw);
				if (parsed != null && typeof parsed === "object") {
					for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
						if (value == null || typeof value !== "object") continue;
						const entry = value as Record<string, unknown>;
						const state = sanitizeViewState(entry.state);
						if (state) {
							this.entries.set(key, {
								state,
								updatedAt: finiteNumber(entry.updatedAt) ?? 0,
							});
						}
					}
				}
			}
		} catch {
			// 脏数据：当空存储
		}
		return this.entries;
	}

	private persist(): void {
		if (!this.entries) return;
		try {
			this.storage?.setItem(PREVIEW_VIEW_STATE_STORAGE_KEY, JSON.stringify(Object.fromEntries(this.entries)));
		} catch {
			// 配额满：内存态仍可用，本次会话内恢复不受影响
		}
	}

	restore(key: string): PluginPreviewViewState | null {
		return this.load().get(key)?.state ?? null;
	}

	save(key: string, patch: PluginPreviewViewState, now = Date.now()): PluginPreviewViewState | null {
		const clean = sanitizeViewState(patch);
		if (!clean) return this.restore(key);
		const entries = this.load();
		const merged = { ...entries.get(key)?.state, ...clean };
		entries.delete(key);
		entries.set(key, { state: merged, updatedAt: now });
		while (entries.size > this.maxEntries) {
			const oldest = entries.keys().next().value as string;
			entries.delete(oldest);
		}
		this.persist();
		return merged;
	}

	clear(key: string): void {
		if (this.load().delete(key)) this.persist();
	}
}

/** 全局单例：所有预览表面（内嵌 / 对话框 / 活动面板）共享同一份状态。 */
export const previewViewStateStore = new PreviewViewStateStore();

// ---------------------------------------------------------------------------
// 缩略图（P1-7）：宿主生成（图片 / PDF 首页 / 视频截帧）+ LRU 缓存
// ---------------------------------------------------------------------------

export type ThumbnailKind = "image" | "pdf" | "video";

const THUMBNAIL_IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "gif", "webp", "bmp", "avif", "svg", "ico"]);
const THUMBNAIL_VIDEO_EXTENSIONS = new Set(["mp4", "webm", "mov", "m4v", "ogv"]);

/** 这个文件宿主能不能生成缩略图；不能返回 null（走插件回调 / 格式图标）。 */
export function thumbnailKindFor(name: string, mime?: string): ThumbnailKind | null {
	const ext = getExtension(name);
	if (ext === "pdf" || mime === "application/pdf") return "pdf";
	if (THUMBNAIL_IMAGE_EXTENSIONS.has(ext) || mime?.startsWith("image/")) return "image";
	if (THUMBNAIL_VIDEO_EXTENSIONS.has(ext) || mime?.startsWith("video/")) return "video";
	return null;
}

/** 等比缩放进目标框（不放大超过原图），至少 1px。 */
export function fitThumbnailSize(
	sourceWidth: number,
	sourceHeight: number,
	request: PluginPreviewThumbnailRequest,
): { width: number; height: number } {
	const scale = Math.min(1, request.width / Math.max(1, sourceWidth), request.height / Math.max(1, sourceHeight));
	return {
		width: Math.max(1, Math.round(sourceWidth * scale)),
		height: Math.max(1, Math.round(sourceHeight * scale)),
	};
}

export const THUMBNAIL_STORAGE_KEY = "centfox.preview.thumbnails.v1";
const THUMBNAIL_MEMORY_MAX_BYTES = 8 * 1024 * 1024;
const THUMBNAIL_MEMORY_MAX_ENTRIES = 128;
/** localStorage 持久化总上限（字符数）：缩略图不值得挤占业务存储。 */
const THUMBNAIL_STORAGE_MAX_CHARS = 1_500_000;
const THUMBNAIL_ITEM_MAX_CHARS = 256_000;

interface StoredThumbnail {
	dataUrl: string;
	updatedAt: number;
}

/**
 * 缩略图缓存：内存 LRU（字节 + 条目双上限）+ localStorage 持久层
 * （总字符上限、按 updatedAt 淘汰）。只收 `data:image/` URL，单张超限不落盘。
 */
export class ThumbnailCache {
	private memory = new Map<string, StoredThumbnail>();
	private memoryBytes = 0;
	private persisted: Map<string, StoredThumbnail> | null = null;

	constructor(
		private readonly storage: StorageLike | null = defaultStorage(),
		private readonly options: {
			memoryMaxBytes?: number;
			memoryMaxEntries?: number;
			storageMaxChars?: number;
		} = {},
	) {}

	private loadPersisted(): Map<string, StoredThumbnail> {
		if (this.persisted) return this.persisted;
		this.persisted = new Map();
		try {
			const raw = this.storage?.getItem(THUMBNAIL_STORAGE_KEY);
			if (raw) {
				const parsed: unknown = JSON.parse(raw);
				if (parsed != null && typeof parsed === "object") {
					for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
						if (value == null || typeof value !== "object") continue;
						const entry = value as Record<string, unknown>;
						if (typeof entry.dataUrl === "string" && entry.dataUrl.startsWith("data:image/")) {
							this.persisted.set(key, {
								dataUrl: entry.dataUrl,
								updatedAt: finiteNumber(entry.updatedAt) ?? 0,
							});
						}
					}
				}
			}
		} catch {
			// 脏数据：当空缓存
		}
		return this.persisted;
	}

	get(key: string): string | null {
		const hit = this.memory.get(key);
		if (hit) {
			this.memory.delete(key);
			this.memory.set(key, hit);
			return hit.dataUrl;
		}
		const stored = this.loadPersisted().get(key);
		if (!stored) return null;
		this.putMemory(key, stored);
		return stored.dataUrl;
	}

	set(key: string, dataUrl: string, now = Date.now()): void {
		if (!dataUrl.startsWith("data:image/")) return;
		const entry: StoredThumbnail = { dataUrl, updatedAt: now };
		this.putMemory(key, entry);
		if (dataUrl.length > THUMBNAIL_ITEM_MAX_CHARS) return;
		const persisted = this.loadPersisted();
		persisted.delete(key);
		persisted.set(key, entry);
		const maxChars = this.options.storageMaxChars ?? THUMBNAIL_STORAGE_MAX_CHARS;
		let total = 0;
		for (const value of persisted.values()) total += value.dataUrl.length;
		while (total > maxChars && persisted.size > 1) {
			const oldest = persisted.keys().next().value as string;
			total -= persisted.get(oldest)?.dataUrl.length ?? 0;
			persisted.delete(oldest);
		}
		try {
			this.storage?.setItem(THUMBNAIL_STORAGE_KEY, JSON.stringify(Object.fromEntries(persisted)));
		} catch {
			// 配额满：内存层仍可用
		}
	}

	private putMemory(key: string, entry: StoredThumbnail): void {
		const existing = this.memory.get(key);
		if (existing) {
			this.memoryBytes -= existing.dataUrl.length;
			this.memory.delete(key);
		}
		this.memory.set(key, entry);
		this.memoryBytes += entry.dataUrl.length;
		const maxBytes = this.options.memoryMaxBytes ?? THUMBNAIL_MEMORY_MAX_BYTES;
		const maxEntries = this.options.memoryMaxEntries ?? THUMBNAIL_MEMORY_MAX_ENTRIES;
		while ((this.memoryBytes > maxBytes || this.memory.size > maxEntries) && this.memory.size > 1) {
			const oldest = this.memory.keys().next().value as string;
			this.memoryBytes -= this.memory.get(oldest)?.dataUrl.length ?? 0;
			this.memory.delete(oldest);
		}
	}

	get size(): number {
		return this.memory.size;
	}
}

export const thumbnailCache = new ThumbnailCache();

/** 缓存键：文件身份 + 目标尺寸 + 已知大小（同名文件内容变了 size 多半也变）。 */
export function thumbnailCacheKey(
	item: Pick<FilePreviewItem, "name" | "path" | "url" | "size">,
	request: PluginPreviewThumbnailRequest,
): string {
	return `${previewFileIdentity(item)}|${item.size ?? ""}|${request.width}x${request.height}`;
}

function drawToDataUrl(
	source: CanvasImageSource,
	sourceWidth: number,
	sourceHeight: number,
	request: PluginPreviewThumbnailRequest,
): string | null {
	const { width, height } = fitThumbnailSize(sourceWidth, sourceHeight, request);
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext("2d");
	if (!ctx) return null;
	ctx.drawImage(source, 0, 0, width, height);
	try {
		return canvas.toDataURL("image/webp", 0.82);
	} catch {
		// 跨域污染 canvas 等：生成失败，调用方回退原图 / 图标
		return null;
	}
}

function loadImageThumbnail(url: string, request: PluginPreviewThumbnailRequest): Promise<string | null> {
	return new Promise((resolve) => {
		const img = new Image();
		img.crossOrigin = "anonymous";
		img.onload = () => resolve(drawToDataUrl(img, img.naturalWidth, img.naturalHeight, request));
		img.onerror = () => resolve(null);
		img.src = url;
	});
}

function loadVideoThumbnail(url: string, request: PluginPreviewThumbnailRequest): Promise<string | null> {
	return new Promise((resolve) => {
		const video = document.createElement("video");
		video.muted = true;
		video.playsInline = true;
		video.preload = "metadata";
		video.crossOrigin = "anonymous";
		let settled = false;
		const finish = (value: string | null) => {
			if (settled) return;
			settled = true;
			video.removeAttribute("src");
			video.load();
			resolve(value);
		};
		const timer = setTimeout(() => finish(null), 10_000);
		video.onloadedmetadata = () => {
			// 截第 1 秒（或片长 10%）的帧，避开常见黑场片头
			const target = Math.min(1, (video.duration || 0) * 0.1);
			if (target <= 0) {
				clearTimeout(timer);
				finish(drawToDataUrl(video, video.videoWidth, video.videoHeight, request));
				return;
			}
			video.currentTime = target;
		};
		video.onseeked = () => {
			clearTimeout(timer);
			finish(drawToDataUrl(video, video.videoWidth, video.videoHeight, request));
		};
		video.onerror = () => {
			clearTimeout(timer);
			finish(null);
		};
		video.src = url;
	});
}

async function loadPdfThumbnail(url: string, request: PluginPreviewThumbnailRequest): Promise<string | null> {
	// pdfjs 较重：只在真的要 PDF 缩略图时懒加载，worker 走 ?raw 内联
	//（与 office-viewer preset 同一做法，file:// 下不依赖外部 worker 文件）。
	const [pdfjs, worker] = await Promise.all([import("pdfjs-dist"), import("pdfjs-dist/build/pdf.worker.min.mjs?raw")]);
	if (!pdfjs.GlobalWorkerOptions.workerSrc) {
		pdfjs.GlobalWorkerOptions.workerSrc = URL.createObjectURL(
			new Blob([worker.default], { type: "text/javascript" }),
		);
	}
	const task = pdfjs.getDocument({ url });
	try {
		const pdf = await task.promise;
		const page = await pdf.getPage(1);
		const base = page.getViewport({ scale: 1 });
		const { width, height } = fitThumbnailSize(base.width, base.height, request);
		const viewport = page.getViewport({ scale: width / base.width });
		const canvas = document.createElement("canvas");
		canvas.width = width;
		canvas.height = height;
		const ctx = canvas.getContext("2d");
		if (!ctx) return null;
		await page.render({ canvasContext: ctx, viewport }).promise;
		return canvas.toDataURL("image/webp", 0.82);
	} finally {
		void task.destroy().catch(() => {});
	}
}

const inFlightThumbnails = new Map<string, Promise<string | null>>();

/**
 * 宿主生成缩略图：先查缓存，未命中按类型生成（图片 canvas 缩放 / PDF 首页
 * pdfjs 渲染 / 视频截帧），成功后写缓存。并发同键请求合并。生成不了
 * （不支持的格式、无源、解码失败）返回 null，调用方回退图标。
 */
export function generateHostThumbnail(
	item: FilePreviewItem,
	request: PluginPreviewThumbnailRequest,
): Promise<string | null> {
	const kind = thumbnailKindFor(item.name, item.mime);
	const url = previewSourceUrl(item);
	if (!kind || !url) return Promise.resolve(null);
	const key = thumbnailCacheKey(item, request);
	const cached = thumbnailCache.get(key);
	if (cached) return Promise.resolve(cached);
	const pending = inFlightThumbnails.get(key);
	if (pending) return pending;
	const task = (async (): Promise<string | null> => {
		try {
			const dataUrl =
				kind === "image"
					? await loadImageThumbnail(url, request)
					: kind === "video"
						? await loadVideoThumbnail(url, request)
						: await loadPdfThumbnail(url, request);
			if (dataUrl) thumbnailCache.set(key, dataUrl);
			return dataUrl;
		} catch {
			return null;
		} finally {
			inFlightThumbnails.delete(key);
		}
	})();
	inFlightThumbnails.set(key, task);
	return task;
}

/** 插件自定义缩略图回调的返回值归一化：只接受 data:image/ URL。 */
export function normalizePluginThumbnail(result: unknown): string | null {
	if (typeof result === "string") {
		return result.startsWith("data:image/") ? result : null;
	}
	if (result != null && typeof result === "object") {
		const dataUrl = (result as Record<string, unknown>).dataUrl;
		if (typeof dataUrl === "string" && dataUrl.startsWith("data:image/")) return dataUrl;
	}
	return null;
}
