import type { ComponentType, ReactNode } from "react";
import type { ConversationMessage } from "./conversation.js";
import type { Disposable } from "./disposable.js";
import type { PluginImageRef } from "./images.js";
import type { PluginPromptAttachment } from "./prompt-attachment.js";
import type { ConversationScenario } from "./scenario.js";
import type { PluginShortcutScopeContribution } from "./shortcuts.js";

export interface PluginGlobalSlotContribution {
	id: string;
	component: ComponentType;
}

export interface PluginAbilityDetailSlotProps {
	abilityId: string;
	installed: boolean;
	enabled: boolean;
}

/** Inline setup/status surface rendered near the top of one ability detail page. */
export interface PluginAbilityDetailSlotContribution {
	id: string;
	abilityId: string;
	component: ComponentType<PluginAbilityDetailSlotProps>;
}

/**
 * Props handed to a workspace-view component. A workspace view owns the whole
 * content area, so unlike panel slots it is addressed by its own route and can
 * be deep-linked; the host passes back its identity so one component can serve
 * several registered views.
 */
export interface PluginWorkspaceViewProps {
	/** The contribution id as registered (NOT namespaced). */
	viewId: string;
	/** The owning plugin id. */
	pluginId: string;
	/**
	 * Parameters from {@link PluginUiApi.openWorkspaceView}; `{}` when opened without any.
	 * They change in place while the view stays mounted. Undefined before Plugin API 2.23.
	 */
	params?: Readonly<Record<string, string>>;
}

export interface PluginOpenWorkspaceViewOptions {
	/**
	 * What to show, such as `{ site: "acme", tab: "audit" }`. Kept in the URL, so back and
	 * forward work. At most 32 entries; keys up to 64 and values up to 2048 characters.
	 * Never put secrets here.
	 */
	readonly params?: Readonly<Record<string, string>>;
}

/**
 * Props handed to a plugin record-view component rendered in the conversation-area record page
 * (`/record/<pluginId>/<recordType>/<recordId>`). The host owns the page shell, back button and
 * activity panel; the plugin renders the read-only record content for `recordId`.
 */
export interface PluginRecordMessage {
	readonly id: string;
	readonly role: "user" | "assistant";
	readonly text: string;
	/** Render the assistant reply with the host's streaming indicator. */
	readonly streaming?: boolean;
}

export interface PluginRecordViewProps {
	/** The owning plugin id. */
	readonly pluginId: string;
	/** The record type passed to {@link PluginUiApi.openRecordView}. */
	readonly recordType: string;
	/** The record id this page shows. */
	readonly recordId: string;
	/** Optional flat parameters kept in the URL. */
	readonly params?: Readonly<Record<string, string>>;
	/**
	 * Render record messages with the host conversation message list (bubbles,
	 * markdown, streaming phase and scrolling). When present, plugins should use
	 * this instead of building their own message cards.
	 */
	readonly renderMessageList?: (messages: readonly PluginRecordMessage[]) => ReactNode;
}

/**
 * A plugin-provided conversation-area record view. Registering adds a renderer for
 * `recordType`; users reach it through {@link PluginUiApi.openRecordView} or a conversation turn's
 * `recordRef`, never through the activity tab bar or activity panel.
 */
export interface PluginRecordViewContribution {
	/** Record type identifier, unique within the plugin, e.g. `"execution"`. */
	recordType: string;
	component: ComponentType<PluginRecordViewProps>;
}

export interface PluginOpenRecordViewOptions {
	/** Optional page title shown by the host header. */
	readonly title?: string;
	/** Optional flat parameters kept in the URL. */
	readonly params?: Readonly<Record<string, string>>;
}

/**
 * Badge tone. The host maps it to its own theme colors — a plugin cannot pick a
 * raw color, so badges stay consistent with the built-in navigation entries.
 */
export type PluginNavBadgeTone = "accent" | "danger" | "default" | "warning";

/**
 * A badge on the plugin's sidebar navigation entry.
 *
 * `beta` is the host's own preset — it renders exactly like the built-in
 * 知识库 Beta 标识, wording included (and localized by the host), so plugins do
 * not have to spell "Beta" themselves in every locale.
 *
 * `count` renders `99+` past 99 and disappears at 0 — an unread badge showing
 * "0" is worse than no badge.
 */
export type PluginNavBadge =
	| { kind: "beta" }
	| { kind: "text"; text: string; tone?: PluginNavBadgeTone }
	| { kind: "count"; count: number; tone?: PluginNavBadgeTone }
	| { kind: "dot"; tone?: PluginNavBadgeTone };

/**
 * A **workspace view**（工作区视图）: a full-page surface a plugin contributes to
 * the host's primary navigation. It is the plugin counterpart of a built-in page
 * such as 自动化 / 知识库 — the host gives it its own route
 * (`/workspace/<pluginId>/<viewId>`) and a sidebar entry, and the plugin owns the
 * entire content area while it is open.
 *
 * Use it for standalone workbenches that are NOT bound to one conversation
 * (dashboards, boards, consoles). Conversation-scoped UI belongs in an
 * {@link PluginActivityTabContribution activity tab}; floating UI belongs in a
 * {@link PluginGlobalSlotContribution global slot}.
 */
export interface PluginWorkspaceViewContribution {
	/** Unique within the plugin; the host namespaces it as `${pluginId}:${id}`. */
	id: string;
	/** Sidebar entry label. Supports `%catalogKey%` i18n lookup. */
	label: string;
	/**
	 * Sidebar entry icon as an **iconify class string** (e.g.
	 * `"icon-[solar--widget-5-linear]"`) — NOT a React node, because the host
	 * renders it inside its own nav button and persists nav layout by key.
	 *
	 * Omit it to inherit the plugin's own `plugin.json` icon: a packaged image
	 * (svg / png / webp …) is masked with the theme's foreground color, so a plugin
	 * that ships artwork does not have to find a lookalike in an icon set. Set
	 * {@link PluginWorkspaceViewContribution.iconTint} to `false` to keep its colors.
	 */
	icon?: string;
	/**
	 * Whether an image icon is tinted with the theme's foreground color. Defaults to
	 * `true`, which keeps the entry consistent with the built-in navigation and legible
	 * in every theme.
	 *
	 * Pass `false` for a full-color logo. Weigh it first: the entry renders at 16px
	 * beside monochrome built-ins, and a fixed-color image cannot follow the active
	 * theme — a dark logo can disappear on a dark sidebar. Has no effect on Iconify
	 * class icons, which are always tinted.
	 */
	iconTint?: boolean;
	/** Optional one-line description; shown as the nav entry tooltip. */
	description?: string;
	/**
	 * Initial badge on the sidebar entry. `{ kind: "text" }` supports the same
	 * `%catalogKey%` i18n lookup as {@link label}. Update it at runtime with
	 * {@link PluginUiApi.setWorkspaceViewBadge}.
	 */
	badge?: PluginNavBadge;
	/** Zero-props aside from {@link PluginWorkspaceViewProps}. */
	component: ComponentType<PluginWorkspaceViewProps>;
	/** Sort hint among this plugin's own views (ascending). Defaults to 0. */
	navOrder?: number;
	/**
	 * Whether this view takes a sidebar entry. Defaults to `true`.
	 *
	 * Pass `false` for a surface users open occasionally — a setup page, a
	 * diagnostics console. It then lives only under Settings → More options,
	 * where the host lists every off-sidebar view and opens it inside the
	 * settings shell, so switching between such pages stays one click.
	 *
	 * The sidebar is a scarce, user-curated space: a plugin that always claims a
	 * slot pushes the entries someone actually uses into the overflow menu.
	 */
	sidebar?: boolean;
}

/**
 * What a workspace view puts into the **host page header** — the window's top
 * bar that also carries the drag region, the macOS traffic-light gutter and the
 * sidebar trigger.
 *
 * Without this the header still renders, showing the app name above the
 * plugin's own toolbar — two stacked bars. Set `hideTitle` and move the view's
 * toolbar in here and the surface gets a single, host-consistent header.
 *
 * `left` / `right` are ReactNodes rendered by the host inside that bar (left:
 * right after the sidebar trigger; right: before the window controls). They are
 * rendered in the plugin's i18n + CSS scope, so `useTranslation()` and the
 * plugin's own classes work as usual. Pass fresh nodes whenever the view's
 * state changes — this is a live setter, not a one-time registration.
 */
export interface PluginWorkspaceViewHeader {
	/** Replaces the host title text. Supports `%catalogKey%` i18n lookup. */
	title?: string;
	/** Drop the host title entirely (use when {@link left} carries its own). */
	hideTitle?: boolean;
	/** Rendered in the header's left cluster, after the sidebar trigger. */
	left?: ReactNode;
	/** Rendered in the header's action cluster, before the window controls. */
	right?: ReactNode;
	/**
	 * Float the host header OVER the view instead of stacking above it. The view
	 * then owns the full content height, and its top `~44px` sit under the
	 * transparent header strip (window drag region / traffic lights / sidebar
	 * trigger all keep working on top). Use for immersive full-page surfaces
	 * whose own hero starts at the very top; leave unset for toolbar-style
	 * headers that need their own opaque row.
	 */
	immersive?: boolean;
}

export interface PluginAudioMetadata {
	/** Embedded title; preview renderers should fall back to file.name. */
	title?: string;
	artist?: string;
	/** Embedded cover art as a Data URL when available. */
	coverDataUrl?: string;
}

export interface PluginPreviewUrlOptions {
	/** Optional media hint for ambiguous containers such as webm. */
	mediaKind?: "audio" | "video";
}

/**
 * The file handed to a file-preview plugin component. The host does NOT
 * pre-read or guess encoding — the plugin decides whether to read text or
 * bytes. `path` is also exposed for plugins that prefer native fetch.
 */
/** 分段/限额/取消读取选项（宿主实现，大文件不整读入内存）。 */
export interface PluginPreviewReadOptions {
	signal?: AbortSignal;
	/** 超限抛错而非静默截断。 */
	maxBytes?: number;
	/** 字节偏移（分段读）。 */
	offset?: number;
	/** 本段最多读取字节数。 */
	limit?: number;
}

export interface PluginPreviewFile {
	path: string | null;
	name: string;
	extension: string;
	mime: string;
	size: number;
	/** Read the file as a UTF-8 string. */
	readText(options?: PluginPreviewReadOptions): Promise<string>;
	/** Read the raw file bytes. */
	readBytes(options?: PluginPreviewReadOptions): Promise<ArrayBuffer>;
	/** A fetchable streaming URL for the file (Range-capable). */
	getUrl(options?: PluginPreviewUrlOptions): string;
	/**
	 * Subscribe to on-disk changes of this file. The listener fires (debounced
	 * by the host) whenever the file's contents change, letting previews update
	 * live. Returns a Disposable; call dispose() to stop watching. A no-op for
	 * files without a real path (url-only sources).
	 */
	watch(listener: () => void): Disposable;
	/**
	 * Host-provided audio metadata for local media files. Returns null when the
	 * host cannot provide metadata, e.g. url-only sources or unsupported files.
	 */
	getAudioMetadata?(): Promise<PluginAudioMetadata | null>;
}

/** 文本选区在文件中的位置。行 / 列为 1-based，offset 为 0-based 字符偏移。 */
export interface PluginPreviewTextRange {
	startLine?: number;
	startColumn?: number;
	endLine?: number;
	endColumn?: number;
	startOffset?: number;
	endOffset?: number;
}

/**
 * 表格区域。行 / 列均为 0-based（含端点），与多数表格库的索引一致；
 * `sheetName` 仅多工作表文件（xlsx 等）需要，单表文件省略。
 */
export interface PluginPreviewTableRange {
	sheetName?: string;
	startRow: number;
	startColumn: number;
	endRow: number;
	endColumn: number;
}

/**
 * 图片区域。缺省 `unit: "normalized"`，x / y / width / height 均为相对
 * 图片宽高的 0–1 比例（与缩放、DPR 无关）；`"pixel"` 时为原始像素坐标。
 */
export interface PluginPreviewImageRegion {
	x: number;
	y: number;
	width: number;
	height: number;
	unit?: "normalized" | "pixel";
}

/**
 * 预览里「发送给 Agent」的一份上下文。宿主已经知道当前预览的是哪个文件，
 * 所以这里只描述文件内的哪一部分、以及附带什么文本，不重复带文件引用。
 *
 * - `file`：整个文件，`text` 可选（摘录 / 说明）；
 * - `selection`：文本选区，`text` 为选中的原文，`range` 定位它在文件中的位置；
 * - `table-region`：表格的一块区域，`text` 可选（建议 TSV / Markdown 渲染）；
 * - `image-region`：图片的一块区域，`text` 可选（OCR 结果 / 描述）；
 * - `time-range`：音视频的一段时间，`startSec` / `endSec` 为秒，`text` 可选（字幕摘录）。
 */
export type PluginPreviewAgentContext =
	| { kind: "file"; text?: string }
	| { kind: "selection"; text: string; range?: PluginPreviewTextRange }
	| { kind: "table-region"; text?: string; range: PluginPreviewTableRange }
	| { kind: "image-region"; text?: string; region: PluginPreviewImageRegion }
	| { kind: "time-range"; text?: string; startSec: number; endSec: number };

/**
 * 宿主注入预览组件的能力。全部可选：旧宿主、缩略图等嵌入场景可能不提供，
 * 调用前先判断是否存在，缺失时隐藏对应入口而不是报错。
 *
 * 工具栏本身由宿主渲染（见 {@link PluginFilePreviewContribution.capabilities}
 * 与 {@link PluginFilePreviewContribution.toolbarActions}），插件组件只负责
 * 内容区，不要再自绘一条与宿主重复的工具栏。
 */
/**
 * 一次预览的视图状态：文件在磁盘上变化触发自动刷新、或预览被重挂载时，
 * 宿主据此恢复用户刚才看到的位置，而不是跳回开头。
 *
 * 宿主自动保存 / 恢复它能观察到的部分（容器内滚动位置、音视频播放进度）；
 * 插件内部才知道的部分（页码、缩放、工作表、相机位姿…）由插件经
 * {@link PluginFilePreviewHost.saveViewState} 写入、挂载时经
 * {@link PluginFilePreviewHost.restoreViewState} 读回。全部字段可选，
 * 只写自己用到的；`custom` 放插件私有状态，必须 JSON 可序列化且保持小
 * （宿主会截断 / 丢弃不可序列化或过大的值，恢复时拿到什么就用什么）。
 */
export interface PluginPreviewViewState {
	/** 主滚动容器的纵向滚动位置（CSS 像素）。宿主自动维护，插件一般不用写。 */
	scrollTop?: number;
	/** 主滚动容器的横向滚动位置（CSS 像素）。宿主自动维护，插件一般不用写。 */
	scrollLeft?: number;
	/** 缩放倍率（1 = 100%）。 */
	zoom?: number;
	/** 当前页码，1-based（PDF / 文档 / 幻灯片类）。 */
	page?: number;
	/** 音视频播放进度（秒）。宿主对原生 `<video>` / `<audio>` 自动维护。 */
	currentTimeSec?: number;
	/** 刷新前是否正在播放；恢复时宿主 / 插件据此决定是否续播。 */
	playing?: boolean;
	/** 插件私有状态（JSON 可序列化）。键名请带插件自己的语义，避免与宿主字段混淆。 */
	custom?: Record<string, unknown>;
}

/** 宿主向插件索取缩略图时给的目标尺寸（CSS 像素，均为正数）。 */
export interface PluginPreviewThumbnailRequest {
	width: number;
	height: number;
}

/**
 * 插件自定义缩略图的返回值：`data:image/...` URL，或带实际尺寸的对象。
 * 返回 `null` 表示「这个文件我生成不了」，宿主回退到自己的生成器
 * （图片 / PDF 首页 / 视频截帧）或格式图标。
 */
export type PluginPreviewThumbnailResult =
	| string
	| { dataUrl: string; width?: number; height?: number }
	| null;

/**
 * 插件自定义缩略图回调（见 {@link PluginFilePreviewContribution.thumbnail}）。
 * 保持便宜：文件列表里可能并发调用很多次；重活请自己缓存。抛错 / reject
 * 与返回 `null` 同效（宿主回退），不会让列表崩掉。
 */
export type PluginPreviewThumbnailProvider = (
	file: PluginPreviewFile,
	request: PluginPreviewThumbnailRequest,
) => Promise<PluginPreviewThumbnailResult> | PluginPreviewThumbnailResult;

export interface PluginFilePreviewHost {
	/**
	 * 把一份预览上下文发送给 Agent（挂到当前会话的输入区 / 上下文区）。
	 * 对应能力需先在 `capabilities` 里声明（`selection` / `selectionContext` /
	 * `tableRegion` / `imageRegion` / `timeRange`），宿主据此决定是否露出入口。
	 */
	sendToAgent?(context: PluginPreviewAgentContext): void | Promise<void>;
	/**
	 * 保存当前视图状态（页码 / 缩放 / 播放进度 / 私有状态），文件变更刷新
	 * 或预览重挂载后经 {@link PluginFilePreviewHost.restoreViewState} 恢复。
	 * 是合并写：只覆盖传入的字段，未传字段保留。状态变化时随时调用即可，
	 * 宿主负责节流与落盘；卸载时宿主还会把滚动 / 播放进度一并 flush。
	 * 对应声明：`capabilities.viewState` 或贡献上的 `viewState: true`
	 * （未声明时宿主仍可提供本方法，声明只是让宿主 / 市场知道你支持恢复）。
	 */
	saveViewState?(state: PluginPreviewViewState): void;
	/**
	 * 读回上次保存的视图状态；从未保存过返回 `null`。挂载后尽早调用
	 * （内容渲染前），把页码 / 缩放 / 进度设回原位。同步返回，不必等 Promise。
	 */
	restoreViewState?(): PluginPreviewViewState | null;
	/** 清除本文件的视图状态（下次打开从头开始）。 */
	clearViewState?(): void;
	/**
	 * 请宿主为当前文件生成一张缩略图（图片缩放 / PDF 首页 / 视频截帧，
	 * 带缓存）。生成不了返回 `null`。插件自己有更好画法时改走贡献上的
	 * `thumbnail` 回调 / `thumbnailComponent`，不要在这里绕。
	 */
	createThumbnail?(request: PluginPreviewThumbnailRequest): Promise<string | null>;
}

export interface PluginFilePreviewProps {
	file: PluginPreviewFile;
	/** Host capabilities; absent on older hosts — feature-detect before use. */
	host?: PluginFilePreviewHost;
}

/**
 * A file handed to {@link PluginUiApi.previewFile} — the *opening* side of the
 * global previewer, the mirror image of {@link PluginPreviewFile} (which is the
 * *rendering* side). Bytes never cross over: the host reads the source itself.
 *
 * Exactly one of `path` (local absolute path) or `url` (host media / http URL)
 * must be given. `path` is the shape the host's own file tree uses, so the
 * previewer also offers "在 Finder 中显示" for it.
 */
export interface PluginPreviewFileRef {
	/** Local absolute path. Requires the `fs.read` permission. */
	path?: string;
	/** Fetchable URL (host media URL or http/https). Requires `ui.slot.message`. */
	url?: string;
	/**
	 * Display name **including the extension** — the previewer dispatches to a
	 * renderer by this extension, not by `mimeType`. Optional for `path`
	 * sources (the host falls back to the path's basename).
	 */
	name?: string;
	mimeType?: string;
	/** Byte size, shown in the previewer's download detail when known. */
	size?: number;
}

/**
 * 预览能力声明（全为布尔，省略 = 未声明）。这是**声明**而非实现：宿主据此
 * 渲染工具栏按钮 / 决定露出哪些入口，组件内部仍要真的支持对应行为
 * （如声明 `zoom` 就要能缩放）。声明了但组件做不到，用户点下去只会得到
 * 一个无效按钮。
 */
export interface PluginFilePreviewCapabilities {
	/** 支持缩放（图片 / PDF / 图纸类）。 */
	zoom?: boolean;
	/** 支持全屏查看。 */
	fullscreen?: boolean;
	/** 允许下载原文件，宿主在工具栏出下载按钮。 */
	download?: boolean;
	/** 允许复制内容（文本 / 图片），宿主在工具栏出复制按钮。 */
	copy?: boolean;
	/** 允许用系统默认应用打开，宿主在工具栏出外部打开按钮。 */
	externalOpen?: boolean;
	/**
	 * 能渲染缩略图：贡献上给了 `thumbnail` 回调或 `thumbnailComponent` 时声明。
	 * 两者都没给也声明了，宿主会用自己的生成器（图片 / PDF / 视频）兜底。
	 */
	thumbnail?: boolean;
	/**
	 * 支持视图状态保存 / 恢复（滚动 / 缩放 / 页码 / 播放进度），文件变更
	 * 自动刷新不丢位置。实现走 `host.saveViewState` / `host.restoreViewState`；
	 * 滚动与原生媒体进度宿主自动维护，声明了主要是承诺页码 / 缩放这类
	 * 插件内部状态也会恢复。
	 */
	viewState?: boolean;
	/**
	 * 支持选区上下文（文本选区 / 表格区域 / 图片区域 / 时间段任一），是
	 * `selectionContext` / `tableRegion` / `imageRegion` / `timeRange` 的
	 * 总开关式简写：只声明它时宿主按「能发选区给 Agent」露出入口，具体
	 * 哪一种仍由 `sendToAgent` 的 `kind` 决定。细粒度声明优先于本字段。
	 */
	selection?: boolean;
	/** 支持在预览内搜索（文本 / 文档类）。 */
	search?: boolean;
	/** 能把文本选区发送给 Agent（`selection` 上下文）。 */
	selectionContext?: boolean;
	/** 能把表格区域发送给 Agent（`table-region` 上下文）。 */
	tableRegion?: boolean;
	/** 能把图片区域发送给 Agent（`image-region` 上下文）。 */
	imageRegion?: boolean;
	/** 能把音视频时间段发送给 Agent（`time-range` 上下文）。 */
	timeRange?: boolean;
}

/**
 * 宿主工具栏里的一枚插件自定义动作。工具栏由宿主统一渲染（与内置按钮
 * 同排、同风格），插件只声明动作本身，不自绘按钮。
 */
export interface PluginFilePreviewToolbarAction {
	/** Unique within this contribution. */
	id: string;
	/** Button label / tooltip. Supports `%catalogKey%` i18n lookup. */
	label: string;
	/** Button icon as a React node. Omit to inherit the plugin's `plugin.json#icon`. */
	icon?: ReactNode;
	/** 点击时执行，拿到当前预览的文件。抛错 / reject 由宿主以 toast 呈现。 */
	onInvoke(file: PluginPreviewFile): void | Promise<void>;
}

/** 缩略图组件的 props。`width` / `height` 为宿主给的目标尺寸（CSS 像素）。 */
export interface PluginFilePreviewThumbnailProps {
	file: PluginPreviewFile;
	width?: number;
	height?: number;
	/** Host capabilities; absent on older hosts — feature-detect before use. */
	host?: PluginFilePreviewHost;
}

/**
 * A file-preview renderer contributed by a plugin. The host dispatches by
 * extension (and, when declared, MIME type) before its built-in fallback
 * renderers.
 *
 * `component` 与 `loadComponent` **二选一**：前者是已加载的组件，后者是
 * 懒加载工厂（重型渲染库不必在插件激活时就进包）。两个都给时宿主优先
 * `component`；两个都不给则该贡献不可用，宿主应跳过并告警。
 *
 * 能力声明一致性（新格式只写插件、不改宿主的约定）：`capabilities` 是
 * 声明、贡献字段是实现，两边要对得上——
 *
 * | 声明 | 实现 |
 * | --- | --- |
 * | `capabilities.thumbnail` | `thumbnail` 回调或 `thumbnailComponent`（都没有则宿主生成器兜底） |
 * | `capabilities.viewState` / `viewState: true` | 组件内 `host.saveViewState` + `host.restoreViewState` |
 * | `capabilities.selection`（或细粒度 `selectionContext` 等） | 组件内 `host.sendToAgent({ kind: "selection" \| ... })` |
 * | `capabilities.zoom` / `search` | 组件内部真的能缩放 / 搜索（宿主只按声明露入口） |
 * | `capabilities.fullscreen` / `copy` / `download` / `externalOpen` | 宿主工具栏按钮，组件无事可做 |
 *
 * 全部新字段可选、缺省即旧行为：老插件不改代码照常工作，新插件按上表
 * 逐项声明 + 实现即可接入打开方式选择、缩略图与刷新恢复。
 */
export interface PluginFilePreviewContribution {
	/**
	 * Unique within the plugin; the host namespaces it as `${pluginId}:${id}`.
	 * Omit for the legacy shape — the host then identifies the contribution
	 * only by its extensions. Declare it when one plugin registers several
	 * previews for the same extension and they need telling apart.
	 */
	id?: string;
	/** Display name in previewer menus. Supports `%catalogKey%` i18n lookup. */
	label?: string;
	/**
	 * Lower-case extensions without the dot, e.g. ["svg"]. May be empty when
	 * dispatch is purely by {@link mimeTypes}.
	 */
	extensions: string[];
	/**
	 * MIME types this preview handles, lower-case, e.g. `["image/svg+xml"]`;
	 * a `type/*` wildcard (e.g. `"image/*"`) matches the whole family.
	 * Complements `extensions` for files whose extension is missing or
	 * misleading; either match dispatches to this preview.
	 */
	mimeTypes?: string[];
	/**
	 * Dispatch priority when several previews match the same file: higher
	 * wins, defaults to 0, ties keep registration order (the legacy
	 * first-registrant-wins behaviour). Built-in renderers sit below 0, so
	 * any registered preview still beats the fallback as before.
	 */
	priority?: number;
	/** Capability declarations driving the host-rendered toolbar. */
	capabilities?: PluginFilePreviewCapabilities;
	/** Extra actions the host renders into the preview toolbar. */
	toolbarActions?: PluginFilePreviewToolbarAction[];
	/**
	 * Eagerly-loaded preview component. Mutually exclusive with
	 * {@link loadComponent} — provide exactly one of the two. Optional only
	 * so the lazy form type-checks; existing contributions that pass
	 * `component` are unaffected.
	 */
	component?: ComponentType<PluginFilePreviewProps>;
	/**
	 * Lazy form of {@link component}: called the first time a matching file
	 * is previewed, resolving to the component as the module default
	 * (`() => import("./Preview.js")`). Mutually exclusive with `component`.
	 */
	loadComponent?: () => Promise<{ default: ComponentType<PluginFilePreviewProps> }>;
	/**
	 * Small static rendering for file lists / grids. Pair with
	 * `capabilities.thumbnail`; keep it cheap — it may mount many at once.
	 */
	thumbnailComponent?: ComponentType<PluginFilePreviewThumbnailProps>;
	/**
	 * 自定义缩略图回调：返回 `data:image/...` URL（或 `null` 回退宿主生成器）。
	 * 与 {@link PluginFilePreviewContribution.thumbnailComponent} 二选一即可：
	 * 能画成一张图就用回调（宿主可缓存、跨列表复用），需要活的 DOM 才用组件。
	 * 两者都给时宿主优先组件。配 `capabilities.thumbnail` 声明。
	 */
	thumbnail?: PluginPreviewThumbnailProvider;
	/**
	 * 声明本渲染器支持视图状态恢复（等价于 `capabilities.viewState`，
	 * 写在贡献上更靠近实现）。宿主自动恢复滚动 / 播放进度；页码 / 缩放
	 * 由组件经 `host.saveViewState` / `host.restoreViewState` 维护。
	 */
	viewState?: boolean;
	/**
	 * 声明本渲染器支持选区上下文（等价于 `capabilities.selection`）。
	 * 实现是组件内调用 `host.sendToAgent` 并带上选区 / 区域 / 时间段。
	 */
	selection?: boolean;
}

/**
 * An activity-panel tab contributed by a plugin. Registering only adds the
 * tab to the "addable pool" — it renders only after the user attaches it in
 * the activity panel (scoped by session cwd).
 */
/** Host residency policy for an activity-panel tab. */
export type PluginActivityTabRetention = "active-only" | "warm" | "pinned";
/**
 * 活动面板标签卡此刻所在的工作空间。`cwd` 与面板自己的作用域一致（项目详情页是项目根，
 * 会话页是会话 cwd），插件据此判断这个工作空间该不该出现自己的标签卡。
 */
export interface PluginActivityTabScope {
	readonly cwd: string | null;
}

/**
 * 一帧的标签卡状态，由 {@link PluginActivityTabContribution.useMeta} 按当前工作空间返回。
 * 只影响「在不在栏上」这类摆放语义；名字与图标仍以注册时声明为默认值。
 */
export interface PluginActivityTabMeta {
	/** 覆盖注册时的 label（已本地化）；省略时用注册值。 */
	readonly label?: string;
	/** 覆盖注册时的 icon；省略时用注册值。 */
	readonly icon?: ReactNode;
	/** 标签卡角标；0 / 省略表示不显示。 */
	readonly badge?: number;
	/**
	 * 固定上栏：只要本帧返回的 meta 非空且 `pinned` 为 true，标签卡就一直在标签栏里，
	 * 用户无法用减号移除，也不受「+」可添加池与历史隐藏记录左右。
	 * 省略 = 按用户的上栏记录 / `initiallyVisible` 决定，用户仍可移除。
	 */
	readonly pinned?: boolean;
}

/** {@link PluginActivityTabContribution.useMeta} 的返回：null = 本帧不进入候选。 */
export type PluginActivityTabMetaResult = PluginActivityTabMeta | null;

/**
 * 浮在标签卡上的对话的位置与外观。只调外框和配色，消息、工具卡片和流式动画始终由宿主绘制，
 * 与「对话」标签一致。数值超出范围会在注册时报错。
 */
export interface PluginConversationDockOptions {
	/** 水平位置，缺省 `"center"`。 */
	readonly align?: "left" | "center" | "right";
	/** 展开后面板的最大宽度（px，320–1600），缺省 800；放不下时自动收窄。 */
	readonly width?: number;
	/** 输入框的最大宽度（px，320–1600，含左右各 16 的边距），缺省 512；展开前后不变。 */
	readonly composerWidth?: number;
	/** 展开后的高度，占卡片的比例（0.3–1），缺省 0.8。 */
	readonly height?: number;
	/** 左右留给自己工具条的宽度（px，0–400），对话只在剩下的范围里摆放。 */
	readonly inset?: { readonly left?: number; readonly right?: number };
	/** 用户没动过时的样子：只有输入框（缺省）、展开对话、收成按钮。之后按标签卡记住用户的选择。 */
	readonly defaultMode?: "composer" | "expanded" | "minimized";
	/** 展开后上方两角的圆角（px，0–48），缺省 20。 */
	readonly radius?: number;
	/** 展开后的底色，CSS 颜色，可用主题变量（如 `var(--card)`）。缺省为应用背景色。 */
	readonly background?: string;
	/** 用户气泡的颜色，CSS 颜色。缺省沿用用户在设置里选的。 */
	readonly bubble?: { readonly background: string; readonly foreground: string };
}

/**
 * 浮在标签卡上的对话的位置与外观。只调外框和配色，消息、工具卡片和流式动画始终由宿主绘制，
 * 与「对话」标签一致。数值超出范围会在注册时报错。
 */
export interface PluginConversationDockOptions {
	/** 水平位置，缺省 `"center"`。 */
	readonly align?: "left" | "center" | "right";
	/** 展开后面板的最大宽度（px，320–1600），缺省 800；放不下时自动收窄。 */
	readonly width?: number;
	/** 输入框的最大宽度（px，320–1600，含左右各 16 的边距），缺省 512；展开前后不变。 */
	readonly composerWidth?: number;
	/** 展开后的高度，占卡片的比例（0.3–1），缺省 0.8。 */
	readonly height?: number;
	/** 左右留给自己工具条的宽度（px，0–400），对话只在剩下的范围里摆放。 */
	readonly inset?: { readonly left?: number; readonly right?: number };
	/** 用户没动过时的样子：只有输入框（缺省）、展开对话、收成按钮。之后按标签卡记住用户的选择。 */
	readonly defaultMode?: "composer" | "expanded" | "minimized";
	/** 展开后上方两角的圆角（px，0–48），缺省 20。 */
	readonly radius?: number;
	/** 展开后的底色，CSS 颜色，可用主题变量（如 `var(--card)`）。缺省为应用背景色。 */
	readonly background?: string;
	/** 用户气泡的颜色，CSS 颜色。缺省沿用用户在设置里选的。 */
	readonly bubble?: { readonly background: string; readonly foreground: string };
}

export interface PluginActivityTabContribution {
	/**
	 * 这张卡需要的面板宽度：像素值，或 `"max"`（跟随窗口拉满）。画布、预览这类宽内容卡声明它。
	 *
	 * 面板宽度按选中的标签卡决定：声明了 `defaultWidth` 的卡用它自己的宽度，用户在它上面拖出的
	 * 宽度也只记在这张卡上；没声明的卡共用用户给普通卡定的宽度（默认 360）。用户拖过就以用户为准，
	 * 双击分隔条回到这里声明的值。Plugin API `^2.14.0`；旧宿主忽略。
	 */
	defaultWidth?: number | "max";
	/**
	 * 独立模式下，这张卡在前台时，把当前会话的输入框浮在它底部（可展开完整对话，也可收成按钮），
	 * 用户不用切回「对话」就能和 agent 交流。适合边看边让 agent 改的面板，如设计画布。
	 *
	 * 缺省 `false`。它会挡住卡片底部一段，自己的工具条要避开（见 `inset`）。分栏与浮窗里不起作用。
	 * 传对象可以调整位置与外观。Plugin API `^2.26.0`；旧宿主忽略。
	 */
	conversationDock?: boolean | PluginConversationDockOptions;
	/**
	 * 标签栏上的默认相对位置，越小越靠前；缺省 100（排在全部内置标签卡之后）。
	 *
	 * 内置的取值可作标尺：文件 0、批量 10、浏览器 15、计划 18、待办 20、后台任务 30。
	 * 下限被宿主钳到 10，「文件」永远是第一枚；用户拖拽出来的顺序优先于这个值。
	 */
	order?: number;
	id: string;
	label: string;
	/**
	 * Tab icon as a React node (not an iconify class string).
	 * Omit to inherit the host-resolved brand icon from `plugin.json#icon`
	 * (`ctx.plugin.iconUrl`). Prefer omitting for package brand icons so the
	 * plugin never loads assets via absolute `/…` paths or host protocols.
	 */
	icon?: ReactNode;
	component: ComponentType;
	/**
	 * 允许该标签卡出现的对话场景 slug 列表（镜像工具的 scope_use）。**fail-closed**：
	 * 未声明/空数组 = 任何会话都不显示；声明后仅在列出的场景里出现（如
	 * `["project", "conversation"]`）。会话页插槽据此随对话类型显隐。
	 */
	scope_use?: readonly ConversationScenario[];
	/**
	 * 注册后是否默认在标签栏里（缺省 `true`）。声明 `false` 表示「出现条件由我
	 * 自己决定」——注册只是入池，之后由 {@link PluginUiApi.setActivityTabVisible}
	 * 或 {@link PluginUiApi.openActivityTab} 决定何时上栏（如 git 只在仓库目录、
	 * 工作台跟随输入栏 toggle）。无论哪种，用户仍可用减号手动隐藏。
	 */
	initiallyVisible?: boolean;
	/**
	 * Component residency while the tab is inactive. Defaults to `"warm"`:
	 * visited tabs stay mounted in the host's bounded LRU cache. Use
	 * `"active-only"` for cheap, stateless content and `"pinned"` for runtimes
	 * that must never be evicted while available.
	 */
	retention?: PluginActivityTabRetention;
	/**
	 * @deprecated Use {@link PluginActivityTabContribution.retention}. `true`
	 * maps to `"pinned"`; `false` maps to `"active-only"`.
	 */
	keepAliveWhenAvailable?: boolean;
	/**
	 * 按当前工作面决定这一帧的 meta：返回 `null` 表示本帧不进入候选（既不上栏，也不在
	 * 「+」里），返回 `{ pinned: true }` 表示固定上栏且不可移除。
	 *
	 * 这是一个 **React hook**：宿主每次解析标签栏时按「已注册定义」各调用一次。约束：
	 * 渲染期必须是纯计算，探测一类的异步工作放进 `useEffect`；抛错与 `null` 同效。
	 */
	useMeta?: (scope: PluginActivityTabScope) => PluginActivityTabMetaResult;
}

/**
 * 会话底部面板的组件贡献。
 *
 * 与 {@link PluginActivityTabContribution} 的分工：活动面板在右侧、一个贡献只有一个
 * 实例、适合「看某个东西的当前状态」；底部面板横跨会话页下沿、可分屏、**同一个贡献
 * 可以开多个实例**，适合终端、日志跟随这类长驻的工作面。
 *
 * meta 走命令式的 {@link PluginBottomPanelContextValue.setMeta} 而不是「每帧返回 meta
 * 的 hook」：多实例场景下 hook 拿不到实例身份，两套 meta 事实源会在改名后打架。
 */
export interface PluginBottomPanelContribution {
	/** Unique within the plugin; the host namespaces it as `plugin:<pluginId>:<id>`. */
	id: string;
	/** 「+」菜单里的名字，也是新实例的初始名。Supports `%catalogKey%` i18n lookup. */
	label: string;
	/**
	 * Tab icon as a React node or an iconify class string.
	 * Omit to inherit the host-resolved brand icon from `plugin.json#icon`.
	 */
	icon?: ReactNode;
	/** Zero-props；实例上下文经 {@link useBottomPanel} 取。 */
	component: ComponentType;
	/**
	 * 允许出现的对话场景 slug 列表。**fail-closed**：未声明/空数组 = 任何会话都不出现。
	 */
	scope_use?: readonly ConversationScenario[];
	/** 「+」菜单里的相对位置，越小越靠前；缺省 100（排在内置之后）。 */
	order?: number;
	/**
	 * 同一会话里最多能开几个实例；缺省不限。单例面板给 1，终端一类不设。
	 */
	maxInstances?: number;
}

/** Explicit conversation scope for an activity-tab command. */
export interface PluginActivityTabTargetOptions {
	/**
	 * Absolute cwd whose activity-tab state should be changed. Omit to target
	 * the conversation currently displayed by the host. Tool handlers and
	 * background work should pass the triggering session's cwd so a foreground
	 * navigation change cannot redirect the command to another conversation.
	 */
	cwd?: string;
	/**
	 * 触发本次命令的会话 id（工具 handler 传 `session.id`）。宿主据此判断请求来自后台会话时
	 * 只上栏、不抢前台面板（Plugin API `^2.14.0`）。用户点击触发的调用不传。
	 */
	sessionId?: string;
}

/** Options for {@link PluginUiApi.openActivityTab}. */
export interface PluginOpenActivityTabOptions extends PluginActivityTabTargetOptions {
	/**
	 * Desired panel width as it opens: a pixel number, or `"max"` to track the
	 * widest the window allows — `"max"` keeps following window resizes until the
	 * user drags the divider. The host clamps to its min/max bounds. Omit to keep
	 * the user's current width.
	 */
	width?: number | "max";
}

export interface PluginCaptureRegion {
	x: number;
	y: number;
	width: number;
	height: number;
}

/**
 * Decoration a plugin contributes to the next outgoing prompt while its input
 * action is active. `metadata` is shallow-merged into the prompt request and
 * `instructions` are appended as hidden, model-visible guidance.
 */
export interface PluginPromptDecoration {
	metadata?: Record<string, unknown>;
	/** Hidden plugin-owned instructions appended to the next agent turn. */
	instructions?: string[];
}

/**
 * 输入栏模型选择器左侧的一枚按钮。与 `PluginInputActionContribution` 的区别：那个是**开关**
 * （激活后进 prompt decoration），这个是**动作**（点一下就执行），所以不参与工作集与 decoratePrompt。
 */
export interface PluginComposerButtonContribution {
	id: string;
	label: string;
	/** 悬停提示卡里的那一行说明。不写就不出卡（只剩按钮的原生 title）。 */
	description?: string;
	/** 按钮图标。省略则继承 `plugin.json#icon`。 */
	icon?: ReactNode;
	/** 当前不可用（例如草稿为空）。按钮变灰但仍可悬停读说明。 */
	disabled?: boolean;
	/** 允许出现的对话场景（fail-closed：缺省/空 = 任何会话都不显示）。 */
	scope_use?: readonly ConversationScenario[];
	/** 点击时执行。`context` 是点击当下的会话坐标。 */
	onClick(context: PluginComposerButtonContext): void;
	/** 提示卡右上角的设置入口。 */
	onOpenSettings?(): void;
	/** 设置入口的无障碍名（如「优化提示词设置」）。缺省时宿主退到按钮名。 */
	settingsLabel?: string;
	/**
	 * 动作是否正在执行：按钮换成转圈、暂时不可点，悬停/聚焦都不弹说明卡。缺省不忙。
	 *
	 * 它与 `canShowCard` 的分工：那个只能拦「这一次要不要弹卡」，按钮本身还是可悬停、可再点；
	 * 忙态要的是上游的一致行为——点下去按钮立刻进进度态，卡片不再出现，也不会被误点第二次。
	 * 要让它实时变化，配对给 {@link subscribeState}；宿主在状态变化时重渲染，不轮询。
	 */
	busy?(): boolean;
	/** 忙态变化通知：调用监听器即表示 `busy()` 的结果可能变了。返回取消订阅。 */
	subscribeState?(listener: () => void): () => void;
	/**
	 * 此刻允不允许弹说明卡；缺省允许。宿主在**要开卡的那一刻**问一次，不是订阅。
	 *
	 * 用途：动作已经开始执行（按钮图标换成进度、转圈之类）时返回 `false`——那时弹出
	 * 「这个按钮能做什么」会挡住输入框，答的也不是用户当下关心的事。忙态请优先用
	 * {@link busy}：它还会把按钮本身置为不可点。
	 */
	canShowCard?(): boolean;
}

export interface PluginComposerButtonContext {
	readonly sessionPath: string | null;
	readonly cwd: string | null;
	/**
	 * 点击那一刻输入框里的草稿。需要 `conversation.draft.read`；未授予时为 `null`。
	 *
	 * 只给这一次点击的快照，不是订阅：插件拿不到用户逐键输入的全程内容。回写用
	 * `ctx.conversation.insertText()`（它替换草稿，不是追加）。
	 */
	readonly draft: string | null;
}

/**
 * An action button shown in a row beneath the AI input bar. Rendered as a
 * toggle: clicking activates, clicking again deactivates. While active, the
 * host calls `decoratePrompt()` before each send and merges the returned
 * metadata into the outgoing prompt request. The plugin owns any side state
 * (it is the same Module Federation instance as its other slots).
 */
export interface PluginInputActionContribution {
	id: string;
	label: string;
	/** Button icon as a React node. Omit to inherit the plugin's `plugin.json#icon`. */
	icon?: ReactNode;
	/** Whether the action begins in the active state. Defaults to false. */
	defaultActive?: boolean;
	/**
	 * 该输入动作所依赖的 agent 工具名。设置后，仅当该工具在当前会话处于激活（按工具的
	 * scope_use 解析）时才显示这个 badge——避免在工具被场景屏蔽（如批量任务）时仍显示一个
	 * 点了也无效的开关。不设则始终显示。例如「图像生成」设为 "generate_image"。
	 */
	requiresActiveTool?: string;
	/**
	 * 允许该 toggle 出现的对话场景 slug 列表（镜像工具的 scope_use）。**fail-closed**：
	 * 未声明/空数组 = 任何会话都不显示；声明后仅在列出的场景里出现。与 `requiresActiveTool`
	 * 取「与」：两者都满足才显示。
	 */
	scope_use?: readonly ConversationScenario[];
	/**
	 * When true, this plugin's agent contributions (tools / skills / MCP /
	 * systemPrompt) and Activity Tabs are hard-isolated: inactive until this
	 * toggle is on (knowledgeMode-style). Default false.
	 */
	hardIsolation?: boolean;
	/**
	 * Fired when the user toggles the action; `active` is the new state. Return
	 * `false` when `active` is true to VETO the activation (e.g. the plugin needs
	 * configuration first) — the toggle stays off. Deactivation can't be vetoed.
	 */
	onToggle?(active: boolean): boolean | void;
	/**
	 * Called by the host before sending while the action is active. The
	 * returned metadata is merged into the outgoing prompt request.
	 */
	decoratePrompt?(): PluginPromptDecoration | void;
}

/**
 * A declarative, serializable descriptor for one card rendered beneath a
 * message. `type` selects a registered card renderer; `key` drives cross-turn
 * dedup (same key across turns = one logical card, shown only under its latest
 * anchor); `payload` carries STABLE REFERENCES (e.g. image ids), not a content
 * snapshot — the renderer resolves live state from it. `title`/`icon` label the
 * card's tab (override the renderer's registration defaults). Rides a tool
 * result's out-of-band `details.cards`; crosses the agent→host boundary, so
 * `icon` is an icon-symbol string, not a node.
 */
export interface CardDescriptor {
	type: string;
	key?: string;
	payload?: unknown;
	title?: string;
	icon?: string;
}

/** A pending (in-flight) tool call handed to a renderer's `pendingFor`. */
export interface PluginPendingToolCall {
	toolName: string;
	args: Record<string, unknown>;
}

/**
 * Props for a card renderer. `descriptor` is the card's data; `pending` is true
 * while it was synthesized from an in-flight tool (render a skeleton); `message`
 * is the anchoring conversation message.
 */
export interface PluginCardProps {
	descriptor: CardDescriptor;
	pending: boolean;
	message: ConversationMessage;
}

/**
 * A card renderer registered by a plugin, keyed by `type`. A descriptor whose
 * `type` matches is rendered by `component`. `title`/`icon` are the default tab
 * label/icon (a descriptor may override either). `pendingFor`, given an
 * in-flight tool call, returns a provisional descriptor so a skeleton card
 * appears (and claims a tab) before the tool's result lands — or null when this
 * renderer doesn't handle that tool. The `type` must be globally unique across
 * plugins (convention: prefix with the plugin id, e.g. "image-gen:preview").
 */
export interface PluginCardRendererContribution {
	type: string;
	component: ComponentType<PluginCardProps>;
	title?: string;
	/** Default tab icon as a React node. Omit to inherit the plugin's `plugin.json#icon`. */
	icon?: ReactNode;
	pendingFor?: (toolCall: PluginPendingToolCall) => CardDescriptor | null;
}

/** A tool call handed to a tool-call slot renderer. */
export interface PluginToolCallSlotToolCall {
	toolCallId: string;
	toolName: string;
	args: Record<string, unknown>;
	status: "pending" | "success" | "error" | "cancelled";
	result?: string;
	isError?: boolean;
}

export interface PluginToolCallSlotProps {
	toolCall: PluginToolCallSlotToolCall;
}

/**
 * A component that **replaces the host's default inline transcript rendering**
 * for a specific tool (matched by `toolName`; first registered renderer wins).
 * This is how a plugin renders rich UI for its OWN agent tool's output — plugin
 * tools cannot emit `details.cards`, so the message card system (registerCardRenderer)
 * does not serve them; the tool-call slot does.
 */
export interface PluginToolCallSlotContribution {
	id: string;
	toolName: string;
	component: ComponentType<PluginToolCallSlotProps>;
	/**
	 * Keep the call inside the collapsed work process, where `component` is drawn as that
	 * step's row in place of the host's. The row has no expandable detail, so keep it to one
	 * light line. Use it for a record of a step rather than a deliverable. Default `false`:
	 * the component stands on its own in the transcript, always visible. Needs Plugin API `^2.24.0`; older hosts ignore it.
	 */
	foldable?: boolean;
}

/**
 * A card rendered at the bottom of the message list for the LATEST turn — NOT
 * bound to a tool call. The host mounts `component` in the footer slot and
 * re-mounts it each session/turn; the plugin owns visibility entirely (it reads
 * live state via SDK hooks — `useActiveConversation`, `useConversationMessages`,
 * `ctx.conversation.on("turn-end")` — and returns `null` to render nothing,
 * e.g. git renders only inside a repo that has changes). `scope_use` gates which
 * conversation scenarios it may appear in (**fail-closed**, mirrors the other
 * slots). `id` must be unique within the plugin.
 */
export interface PluginTurnCardContribution {
	id: string;
	component: ComponentType;
	/**
	 * 允许该 turn 卡出现的对话场景 slug 列表（镜像其它插槽的 scope_use）。**fail-closed**：
	 * 未声明/空数组 = 任何会话都不显示；声明后仅在列出的场景里出现（如 `["project"]`）。
	 */
	scope_use?: readonly ConversationScenario[];
}

/**
 * Options for {@link PluginUiApi.notify}. Surfaces a host toast so users can
 * see plugin failures without opening DevTools.
 */
export interface PluginNotifyOptions {
	/** Toast body. Required even when `error` is set (user-facing summary). */
	message: string;
	/** Defaults to plugin display name when omitted. */
	title?: string;
	/** Defaults to `"info"`; when `error` is set and variant omitted, host uses `"error"`. */
	variant?: "info" | "success" | "warning" | "error";
	/**
	 * Optional failure cause. Host formats message + stack and adds a
	 * "复制堆栈" action so the user can paste it into bug reports / chat.
	 *
	 * A `PluginAiError` (also when wrapped as `cause`) is shown as a setup problem instead:
	 * the host appends the reason and replaces the action with a link to the model settings.
	 */
	error?: unknown;
	/**
	 * Opens the place where the user picks this plugin's model. Used as the "change model"
	 * action when `error` says the model the plugin asked for is unavailable; the host cannot
	 * know where a plugin keeps that choice. Ignored for every other error.
	 */
	modelSettingsAction?: () => void;
	/**
	 * Auto-dismiss delay in ms. `0` keeps the toast until dismissed.
	 * Defaults: sticky (`0`) when `error` is present, otherwise host default (~4s).
	 */
	durationMs?: number;
	/**
	 * Also send a system notification when Centfox is not the focused app, for results the user
	 * would otherwise miss. Requires `notifications.system` and Plugin API `^2.23.0`. The host
	 * follows the user's notification setting and sends at most 5 per plugin in 10 minutes;
	 * the toast is always shown.
	 */
	system?: boolean;
	/**
	 * One of this plugin's workspace views, opened when the user clicks the system notification
	 * or the toast's "View" action. An `error` keeps its own action. Plugin API `^2.23.0`.
	 */
	openView?: { readonly viewId: string; readonly params?: Readonly<Record<string, string>> };
}

/** A toast shown by {@link PluginUiApi.notify}. Needs Plugin API `^2.23.0`; older hosts return `undefined`. */
export interface PluginNotification {
	/**
	 * Change the toast in place, for example to report progress. Omitted fields keep their
	 * value, and the auto-dismiss timer restarts: pass `durationMs` with the final message
	 * when the toast was created with `0`. A new system notification is only sent when the
	 * patch itself has `system: true`.
	 *
	 * Returns `false` without showing anything when the toast is already gone; call `notify`
	 * again if the user must see the message.
	 */
	update(options: Partial<PluginNotifyOptions>): boolean;
	/** Remove the toast. No-op when it is already gone. */
	close(): void;
}

/**
 * 新会话上下文区的激活条件。**只能写本插件自己的东西**——填别人的 id 一律不生效。
 *
 * 这条限制是故意的：否则插件 A 可以声明「只要用户提到 B 的技能我就上屏」，把别人的
 * 使用场景劫持过来。
 *
 * 各字段取并集：任意一条命中即激活。至少要声明一条——全空等于「任何新会话都上屏」，宿主拒掉。
 */
export interface PluginNewSessionContextActivation {
	/** 本插件提供的 skill 名；用户在输入框里提到时命中。 */
	skills?: readonly string[];
	/** 本插件提供的 MCP server 名。 */
	mcpServers?: readonly string[];
}

/**
 * 渲染上下文。这是一个**会继续生长的对象**：后续新增字段不会破坏既有插件，所以按需
 * 解构、不要假定它只有这些键。
 */
export interface PluginNewSessionContext {
	/** 输入框里提到的、属于本插件的能力。 */
	readonly mentionedAbilities: {
		readonly skills: readonly string[];
		readonly mcpServers: readonly string[];
	};
	/**
	 * 输入框中尚未发送的文本。需要 `conversation.draft.read` 权限，未授予时恒为空串。
	 *
	 * 只在本贡献处于激活状态时提供——插件拿不到「用户随便打点什么」的全程流水。
	 */
	readonly draft: string;
	/** 当前工作区目录；未选择项目时为 null。 */
	readonly cwd: string | null;
	/** 回写输入栏。刻意不提供「直接发送」：越过发送前这道关不属于本区职责。 */
	readonly composer: {
		/** 把资源挂成附件，随下一次发送带走。 */
		attach(attachment: PluginPromptAttachment): void;
		/**
		 * 往草稿里插一段文本。始终是插入而非替换，免得抹掉用户已经打的内容。
		 *
		 * `position` 缺省为 `"end"`（光标处）。`"start"` 插到最前面，适合「先定题、细节
		 * 由用户补」这类写法——用户点完多半光标并不在开头，位置只能由调用方定死。
		 */
		insertText(text: string, options?: { position?: "start" | "end" }): void;
	};
}

/**
 * 新会话页输入框下方的一块内容（`ui.slot.new-session-context`）。
 *
 * 与 input-action 的分工：那是发送前的开关，这是发送前的**上下文**——把用户接下来多半
 * 要用到的素材摆出来。激活与否由宿主按 {@link PluginNewSessionContextActivation} 裁决，
 * 插件只负责在被激活后渲染，因此拿不到用户逐键输入的全程内容。
 *
 * 同时有多个贡献上屏时，宿主会在该区域顶部出 tabbar；只有一个时直接渲染内容。
 */
export interface PluginNewSessionContextContribution {
	id: string;
	/** tabbar 上的标题；只有一个贡献上屏时不展示。 */
	label: string;
	/** tab 图标；省略时用插件自己的图标。 */
	icon?: ReactNode;
	activateWhen: PluginNewSessionContextActivation;
	/**
	 * 横向占位。`"input"`（默认）与输入框同宽，适合补充说明一类的窄内容；`"wide"` 铺满
	 * 页面可用宽度，留给画廊、素材墙这类「内容本身就是主角」的东西——把它们压在输入框
	 * 宽度里，每一项都会小到看不清。
	 */
	width?: "input" | "wide";
	render(context: PluginNewSessionContext): ReactNode;
}

/**
 * 菜单项的类型。省略即普通命令项；其余类型让「列表就是状态」的场景（分支列表、开关、
 * 加载中、空态）不必退化成纯文字：
 * - `checkbox` / `radio`：`checked` 决定勾选标记，点它触发 `onSelect` 后菜单不自动关；
 * - `label`：分组标题，不可点；
 * - `loading` / `empty`：占位行，自动禁用、不可点；
 * - `submenu`：`children` 是下一级菜单项（只支持一层）。
 */
export type PluginHeaderActionMenuItemKind =
	| "item"
	| "checkbox"
	| "radio"
	| "label"
	| "loading"
	| "empty"
	| "submenu";

/** 顶栏动作的下拉菜单项。点击一项执行 `onSelect` 并关闭菜单（`checkbox` / `radio` 例外）。 */
export interface PluginHeaderActionMenuItem {
	/** 项在菜单内唯一的 id。 */
	id: string;
	/** 默认 `item`。 */
	kind?: PluginHeaderActionMenuItemKind;
	label: string;
	/** 菜单项前的图标，16px 方框内显示。`checkbox` / `radio` 已选中时换成勾选标记。 */
	icon?: ReactNode;
	/** `submenu` 且给了 `children` 时可省略。 */
	onSelect?: () => void;
	/** `submenu` 的下一级菜单项。 */
	children?: readonly PluginHeaderActionMenuItem[];
	/** `checkbox` / `radio` 是否已选中。 */
	checked?: boolean;
	disabled?: boolean;
	/** 禁用原因：禁用时排在 `title` 之前显示，用户才知道为什么点不了。 */
	disabledReason?: string;
	/** 危险操作（红色）。 */
	destructive?: boolean;
	/** 在这一项之前画一条分隔线。 */
	separatorBefore?: boolean;
}

/** 角标与图标的语义色，跟随宿主主题；`neutral` 为默认。 */
export type PluginHeaderActionTone = "neutral" | "info" | "success" | "warning" | "danger";

/** 气泡尺寸：`sm` 约 16rem，`md`（默认）约 24rem，`lg` 约 32rem。 */
export type PluginHeaderActionPopoverSize = "sm" | "md" | "lg";

/** 气泡的容器形态：默认 `popover`；需要专注的界面用 `dialog`。 */
export type PluginHeaderActionPopoverHost = "popover" | "dialog";

/** 气泡声明：直接给组件，或给组件加容器参数。 */
export type PluginHeaderActionPopover =
	| ComponentType<PluginHeaderActionPopoverProps>
	| {
			component: ComponentType<PluginHeaderActionPopoverProps>;
			size?: PluginHeaderActionPopoverSize;
			host?: PluginHeaderActionPopoverHost;
			title?: string;
	  };

/** 顶栏动作可以出现的页面。 */
export type PluginHeaderActionSurface = "conversation" | "new-session";

/** 顶栏动作此刻能拿到的上下文：它在哪个页面、当前工作目录是什么。 */
export interface PluginHeaderActionContext {
	/** 当前页面。`conversation` = 会话页；`new-session` = 新会话页。 */
	surface: PluginHeaderActionSurface;
	/** 当前工作目录；没有项目（例如空白新会话）时为 `null`。 */
	cwd: string | null;
}

/** 顶栏动作气泡里的内容组件拿到的 props。 */
export interface PluginHeaderActionPopoverProps {
	/** 关闭气泡（例如内容里点了「完成」）。 */
	close: () => void;
}

/**
 * 顶栏动作此刻的**声明**，由 {@link PluginHeaderActionContribution.useAction} 返回。
 *
 * 宿主用它统一渲染成与内置按钮完全一致的一格；插件能决定的只有下面这些字段，没有 `className`、
 * `style`，也无法替换按钮本身，且**只有图标、没有文字**：名称靠悬浮提示（`title`）显示。
 * `click` / `menuItems` / `popover` **三选一**：
 * 同时给多个时按 `menuItems` > `popover` > `onClick` 取第一个；一个都没有则该动作不显示。
 *
 * 宿主会校验并截断：`title` 最长 40 字（超出截断），`menuItems` 最多
 * 20 项，`badge` 只接受数字（≥ 1，超过 99 显示 `99+`）或 `true`（红点）。
 */
export interface PluginHeaderActionState {
	/** 必填。悬浮提示、无障碍名称（按钮上不显示文字，用户靠它认出这个动作）。 */
	title: string;
	/**
	 * 必填。图标节点，宿主放进 16px 的固定方框里并忽略指针事件，建议直接用
	 * iconify 的 `<span className="icon-[solar--…]" />`。
	 */
	icon: ReactNode;
	/** 角标：数字显示计数，`true` 显示红点。被收纳时宿主会把它汇总到收纳入口上。 */
	badge?: number | boolean;
	/** 选中态（例如面板已打开）。 */
	active?: boolean;
	disabled?: boolean;
	/** 禁用原因：禁用时替代 `title` 显示，用户才知道为什么点不了。 */
	disabledReason?: string;
	/** 角标与图标的语义色，默认 `neutral`。 */
	tone?: PluginHeaderActionTone;
	/**
	 * 图标右侧的文字，用于「状态本身就是文字」的动作（分支名、当前模型、同步落后数）。
	 * 最长 24 字；顶栏有位置时显示，被收纳、页头挤窄、顶栏超过 4 格时自动退回纯图标
	 * （`labelRole: "readout"` 不受 4 格限制，见下）。
	 */
	label?: string;
	/**
	 * 文字的角色。默认 `"caption"`：文字是按钮名称的补充，顶栏超过 4 格时收起。
	 * `"readout"`：文字就是要展示的、随时间变化的状态值（如 `≈123 tok/s`），顶栏超过 4 格时仍显示，
	 * 被 `promoteWhenActive` 露出时也显示；被收纳或页头挤窄时照样只剩图标，所以读数仍要写进 `title`。
	 * 只给读数用，命令名称不要标成 readout。Plugin API `^2.13.0`；旧宿主忽略此字段，表现与 `"caption"` 相同。
	 */
	labelRole?: "caption" | "readout";
	/** 选中态时即使被收纳也要在活动面板开关左侧露出来。 */
	promoteWhenActive?: boolean;
	/** 点击直接执行。 */
	onClick?: () => void;
	/** 点击向下弹出下拉菜单。 */
	menuItems?: readonly PluginHeaderActionMenuItem[];
	/**
	 * 点击弹出气泡，内容是你自己的组件。气泡的背景、圆角、投影由宿主固定，宽高随内容自适应；
	 * 被收纳时它会在收纳托盘里**内联展开**（宽约 260px），内容请能在这个宽度下正常显示。
	 */
	popover?: PluginHeaderActionPopover;
}

/**
 * 会话页顶栏右侧按钮组里的一格（`ui.slot.header-action`）。
 *
 * 顶栏右侧是**宿主统一管理的一个按钮组**：内置按钮（导出 / 置顶 / 终端 / 底部面板）与所有插件
 * 贡献排在同一组里，外观由宿主决定，插件不能自定义样式。显示规则：
 * - 顶栏最多显示 7 格（不含最右侧固定的「活动面板」开关），内置与插件共用这 7 个名额；
 * - 超出的、以及用户主动收起的动作进入「收纳」托盘（悬浮在按钮组上时，组下方出现的小白条）；
 * - 用户可以在托盘里拖动调整顺序、决定哪些在顶栏哪些收纳，这份布局按动作 id 记在本机；
 * - 新装插件的动作：顶栏还有空位就排进去，否则进收纳，不会挤走用户已有的布局。
 * 所以插件**不能**假定自己一定在顶栏上，也不能依赖相邻的是谁。
 *
 * 默认出现在会话页与新会话页；`surfaces` 可收窄。
 */
export interface PluginHeaderActionContribution {
	/** 贡献 id，在本插件内唯一，最长 64 字符。用户的布局按 `${插件 id}:${id}` 记忆，请不要随意改名。 */
	id: string;
	/**
	 * 默认排序权重，小的靠左。**只影响用户还没自己调整过时的初始位置**，省略按注册顺序排在最后；
	 * 同值按插件 id、贡献 id 稳定排序。
	 */
	order?: number;
	/** 能出现在哪些页面；省略 = 会话页 + 新会话页。 */
	surfaces?: readonly PluginHeaderActionSurface[];
	/**
	 * 用户还没调整过布局时的偏好：`prefer` 表示优先上顶栏（「我在哪个分支」这类信息藏在收纳里等于没有）。
	 * 仍然受 7 格上限与用户布局约束。
	 */
	pin?: "prefer";
	/**
	 * 返回动作此刻的声明，返回 `null` 表示当前不适用（例如没有项目目录），宿主不显示也不占位。
	 *
	 * 这是一个 **React hook**：宿主在会话页顶栏挂载期间一直调用它，所以可以在里面用任意 hook
	 * （`useActiveConversation()`、`useTranslation()`、你自己的 store……），数据变化时自然重新声明。
	 * 约束：
	 * - 渲染期必须是纯计算，不要在里面发请求、起定时器；这类副作用放进 `useEffect`；
	 * - 抛错只会让这一项消失（错误边界隔离），不会影响其它动作；
	 * - 每次渲染都可以返回新对象，宿主不依赖引用相等。
	 */
	useAction: (context: PluginHeaderActionContext) => PluginHeaderActionState | null;
}

/**
 * 宿主左侧侧边栏此刻的形态。给插件自适应布局用——尤其是沉浸式工作区视图：
 * 侧边栏收起时宿主页头会长出「展开侧边栏」按钮并占住左上角，视图自己画在那一带的
 * 东西需要让位。
 */
export interface PluginSidebarState {
	/** 用户手动收起了侧边栏。窄屏下这一位仍然只反映用户意愿，不受窗口宽度影响。 */
	collapsed: boolean;
	/** 窗口窄到侧边栏改走悬浮覆盖，不再占据左侧一栏。 */
	narrow: boolean;
	/** 侧边栏此刻是否实际占着左边那一栏。等价于 `!collapsed && !narrow`，多数自适应只需要这一位。 */
	visible: boolean;
	/**
	 * 侧边栏占位时的实际宽度（CSS 像素，随用户拖动变化）；`visible` 为 false 时为 0。
	 * 用于让插件内部的二级侧栏与宿主侧栏等宽。
	 */
	width: number;
}

export interface PluginUiApi {
	registerGlobalSlot(contribution: PluginGlobalSlotContribution): Disposable;
	registerAbilityDetailSlot(contribution: PluginAbilityDetailSlotContribution): Disposable;
	/** Render an opaque setup URL as a host-themed PNG data URL. */
	createQrCode(text: string): Promise<string>;
	/**
	 * Register a **workspace view**（工作区视图）— a full-page surface with its own
	 * route and sidebar entry, on par with the host's built-in pages. Needs the
	 * `ui.slot.workspace-view` permission (missing permission = **warn+noop**).
	 *
	 * The entry lands in the sidebar's「更多」收纳 by default; the user can pin it
	 * to the top region or reorder it, and that layout is remembered.
	 */
	registerWorkspaceView(contribution: PluginWorkspaceViewContribution): Disposable;
	/**
	 * Register a read-only record view rendered in the host's conversation-area record page.
	 * Needs `ui.slot.activity-tab` (missing permission = warn+noop) and Plugin API `^2.29.0`.
	 */
	registerRecordView(contribution: PluginRecordViewContribution): Disposable;
	/**
	 * Open the conversation-area record page for one of this plugin's registered record views.
	 * No-op when the record type is not registered (e.g. permission missing). Plugin API `^2.29.0`.
	 */
	openRecordView(recordType: string, recordId: string, options?: PluginOpenRecordViewOptions): void;
	/**
	 * Register a **new-session context block** — content shown beneath the input
	 * on the new-session page, surfaced only when the user's current selection or
	 * draft matches {@link PluginNewSessionContextActivation}. Needs the
	 * `ui.slot.new-session-context` permission (missing permission = **warn+noop**).
	 */
	registerNewSessionContext(contribution: PluginNewSessionContextContribution): Disposable;
	/**
	 * Register a **header action** — one declarative slot in the conversation
	 * page header's host-managed button group (icon / badge plus a click,
	 * menu or popover; no custom styling — see
	 * {@link PluginHeaderActionContribution}). The user decides, via the group's
	 * overflow tray, which actions sit in the header (max 7 shared with the host's
	 * own buttons) and in what order. Needs the `ui.slot.header-action`
	 * permission (missing permission = **warn+noop**) and Plugin API `^2.9.0`.
	 */
	registerHeaderAction(contribution: PluginHeaderActionContribution): Disposable;
	/**
	 * Navigate to one of this plugin's own workspace views. `viewId` is the
	 * contribution id passed to {@link PluginUiApi.registerWorkspaceView}. No-op
	 * when the view is not registered (e.g. permission missing).
	 *
	 * `options.params` (Plugin API `^2.23.0`) reach the component as the `params` prop.
	 * Opening a view that is already showing only updates them.
	 */
	openWorkspaceView(viewId: string, options?: PluginOpenWorkspaceViewOptions): void;
	/**
	 * Update (or clear, with `null`) the badge on one of this plugin's workspace
	 * view entries. Re-registering the view is NOT a way to do this — it would
	 * remount the whole surface — so live badges (unread counts, status dots)
	 * must come through here.
	 *
	 * No-op when the view is not registered (e.g. permission missing).
	 */
	setWorkspaceViewBadge(viewId: string, badge: PluginNavBadge | null): void;
	/**
	 * Fill (or clear, with `null`) the host page header while one of this
	 * plugin's workspace views is open. Call it from the view component (an
	 * effect that re-runs on state change) and clear it on unmount — the host
	 * keeps the entry keyed by view, and only applies it on that view's route.
	 *
	 * The header itself is never removed: it owns the window drag region and the
	 * macOS traffic-light gutter. This is how a view takes it over instead.
	 *
	 * No-op when the view is not registered (e.g. permission missing).
	 */
	setWorkspaceViewHeader(viewId: string, header: PluginWorkspaceViewHeader | null): void;
	/**
	 * Register a preview component keyed by file extension (and optionally
	 * MIME type). The host dispatches registered previews before its built-in
	 * fallback renderers; on conflict the higher `priority` wins, ties keep
	 * registration order (first registrant wins, as before). When several
	 * renderers match, the user can switch between them （打开方式） and pin
	 * one as the default for that extension; the pinned choice outranks
	 * `priority`. Declare `id` + `label` so the picker can tell yours apart.
	 */
	registerFilePreview(contribution: PluginFilePreviewContribution): Disposable;
	/**
	 * Register an activity-panel tab into the addable pool. The user attaches
	 * it manually via the panel's "+" picker; attach records are keyed by the
	 * session cwd.
	 */
	registerActivityTab(contribution: PluginActivityTabContribution): Disposable;
	/**
	 * Register a component into the session's bottom panel addable pool. The user
	 * opens instances from the panel's "+" menu; one contribution can have several
	 * instances in the same session, and each instance renames itself through
	 * {@link useBottomPanel}.
	 */
	registerBottomPanel(contribution: PluginBottomPanelContribution): Disposable;
	/**
	 * Register a toggle action shown beneath the AI input bar. While active,
	 * its `decoratePrompt()` annotates the next outgoing prompt.
	 */
	registerInputAction(contribution: PluginInputActionContribution): Disposable;
	/**
	 * Register a one-shot button shown left of the input bar's model selector.
	 * Unlike an input action this is not a toggle: clicking runs `onClick`.
	 */
	registerComposerButton(contribution: PluginComposerButtonContribution): Disposable;
	/**
	 * Register a card renderer keyed by `type`. Cards rendered beneath a message
	 * come from tool results' out-of-band `details.cards` (or `pendingFor` for
	 * in-flight tools); the host resolves each card's `type` to a registered
	 * renderer. Multiple cards under one message are shown as a tab-switcher
	 * ("收纳") or a flat list.
	 */
	registerCardRenderer(contribution: PluginCardRendererContribution): Disposable;
	/**
	 * Register a renderer that replaces the host's default inline transcript UI
	 * for a tool call (matched by `toolName`). The complement to card renderers:
	 * use it to render UI for a plugin's own agent tool output.
	 */
	registerToolCallSlot(contribution: PluginToolCallSlotContribution): Disposable;
	/**
	 * Register a card rendered at the bottom of the message list for the latest
	 * turn — NOT bound to a tool call. The host mounts the component in the
	 * footer slot; the plugin owns visibility (return `null` to render nothing,
	 * e.g. git renders only in a repo with changes). Gated by `scope_use`
	 * (fail-closed). Needs the `ui.slot.turn-card` permission.
	 */
	registerTurnCard(contribution: PluginTurnCardContribution): Disposable;
	/**
	 * Register a keyboard shortcut scope on the host's shared ShortcutScopeStack
	 * (same path as host UI: modal > overlay > surface > app). Needs
	 * `ui.shortcuts.register`. Plugins cannot use kind `"app"` (reserved for
	 * host-configurable global actions). Prefer {@link usePluginShortcutScope}
	 * from React components with a module-captured `registerShortcutScope`.
	 */
	registerShortcutScope(contribution: PluginShortcutScopeContribution): Disposable;
	/**
	 * Programmatically attach (if needed) and activate one of this plugin's
	 * own activity tabs in a conversation's activity panel. `tabId`
	 * is the contribution id passed to registerActivityTab. Any payload (e.g.
	 * which image to edit) is passed via the plugin's own in-memory state.
	 *
	 * Pass `options.width` to size the panel as it opens — a pixel number, or
	 * `"max"` to expand it to the widest the current window allows (the host
	 * still clamps to its min/max and always yields the resident sidebar's
	 * column). Omit to leave the user's current width untouched.
	 *
	 * Omit `options.cwd` for the conversation currently displayed by the host.
	 * Tool handlers and background work should pass their session cwd explicitly.
	 */
	openActivityTab(tabId: string, options?: PluginOpenActivityTabOptions): void;
	/**
	 * 把本插件的某个活动面板标签卡在目标会话里上栏 / 下栏，**不激活也不展开
	 * 面板**——`openActivityTab` 是「用户此刻要看它」，这个是「它现在该不该在
	 * 栏里」。配合 `initiallyVisible: false` 使用，插件即可完全掌握自己标签卡的
	 * 出现条件（如 git 只在仓库目录里上栏、工作台跟随输入栏 toggle）。
	 *
	 * 上栏记录按会话 cwd 持久化，所以只需在条件变化时调用一次；
	 * 用户随后用减号手动隐藏的结果不会被重复调用覆盖。缺省作用于宿主当前显示的
	 * 会话；工具 handler 与后台任务应通过 `options.cwd` 传入自己的会话 cwd。既没有
	 * 显式 cwd、也没有活动会话时为 no-op（无处记录）。
	 */
	setActivityTabVisible(tabId: string, visible: boolean, options?: PluginActivityTabTargetOptions): void;
	/**
	 * 直接设置活动面板宽度：像素值，或 `"max"` 表示「跟随窗口拉满」（宿主仍会夹到
	 * 自己的 min/max 内，并从可用宽度中扣除常驻侧边栏占的那一栏）。
	 *
	 * `"max"` 是一种持续状态而非一次性求值：窗口尺寸变化时面板跟着变宽变窄，直到
	 * 用户拖动分隔条或有人写入具体像素为止。传数字则是一次性的固定宽度。
	 *
	 * 与 `openActivityTab(id, { width })` 的区别：那里的宽度只在标签卡首次 attach
	 * 时生效（避免 activate 重放覆盖用户手拖的宽度）；这个是命令式的，每次调用都
	 * 生效，供插件在自己的标签卡被激活、进入某种视图时按需调整。用户随后仍可拖动。
	 */
	setActivityPanelWidth(width: number | "max", options?: PluginActivityTabTargetOptions): void;
	/**
	 * 这个会话此刻是否在用户眼前：普通会话就是正在显示的那一个，团队会话里任一成员都算。
	 * 传工具 handler 上下文里的 `session.id`。用来决定一个工具的副作用该不该落到用户
	 * 眼前的界面上（例如把画布切到刚建好的设计），同时跑着几个会话时尤其要分清。
	 * Plugin API `^2.14.0`；旧宿主没有这个方法，调用前先判断是否存在。
	 */
	isSessionInView?(sessionId: string): boolean;
	/**
	 * Bind or clear plugin-owned context for outgoing prompts. The host renders
	 * its label/icon and carries a structured `context` as a versioned snapshot.
	 * Attachments default to one-shot; `lifecycle: "sticky"` remains until the
	 * plugin or user clears the capsule.
	 */
	setPromptAttachment(attachment: PluginPromptAttachment | null): void;
	/**
	 * Open the host's global full-screen image previewer for the given image.
	 * Only the image reference (id/url) crosses over — bytes stay out-of-band.
	 *
	 * Pass `group` (e.g. all images of the message) to open as an image group:
	 * the previewer shows a thumbnail strip + arrows and starts at `ref`.
	 */
	previewImage(ref: PluginImageRef, group?: PluginImageRef[]): void;
	/**
	 * Open the host's global file previewer for any file — the general form of
	 * {@link PluginUiApi.previewImage}, which only takes image URLs. Accepts a
	 * local absolute `path` (the shape the host's own file tree uses) as well as
	 * a `url`; the previewer dispatches by the file's extension, so a file type
	 * some plugin registered via `registerFilePreview` lands in that renderer.
	 *
	 * Pass `group` (e.g. all outputs of one run) to open as a group: images get
	 * the thumbnail strip + arrows, and the previewer starts at `file`.
	 *
	 * Permissions: `fs.read` as soon as any entry carries a `path` (it hands a
	 * local file to the host to read); `ui.slot.message` for url-only calls,
	 * same gate as `previewImage`.
	 */
	previewFile(file: PluginPreviewFileRef, group?: PluginPreviewFileRef[]): void;
	/**
	 * Capture a rectangle in the current Centfox window and open the host save
	 * dialog. Coordinates use renderer DIP values such as getBoundingClientRect().
	 * Requires `ui.slot.activity-tab`.
	 */
	captureRegion(rect: PluginCaptureRegion, defaultFileName: string): Promise<string | null>;
	/**
	 * Copy an image to the system clipboard. Takes a `data:image/...;base64,`
	 * URL and goes through the native clipboard, so it does not depend on the
	 * renderer's `ClipboardItem` support. No permission required — the plugin
	 * can only write what it already rendered.
	 */
	copyImage(dataUrl: string): Promise<void>;
	/**
	 * Hand a URL to the OS default browser (Electron `shell.openExternal`) —
	 * NOT the in-app browser panel. Only `http:`/`https:` are accepted; the host
	 * rejects every other protocol, so this cannot be used to launch arbitrary
	 * schemes. Needs `shell.openExternal`.
	 */
	openExternal(url: string): Promise<void>;
	/**
	 * Show a global toast in the host UI (bottom-right). No permission required.
	 * Prefer this over swallowing errors into opaque UI copy: pass `error` so
	 * the host attaches a one-click "copy stack" action for the user.
	 *
	 * Capture `ctx.ui.notify` in `activate` if React components need it
	 * (components do not receive `ctx`).
	 */
	notify(options: PluginNotifyOptions): PluginNotification;
	/**
	 * 读当前侧边栏形态。无需权限——这是纯布局信息，不含任何用户数据。
	 *
	 * React 组件请改用 `useSidebarState()`：它会在状态变化时重渲染，不必自己订阅。
	 * 这一对只为拿不到 hook 的地方准备（`activate()` 内、工具处理器、命令式绘制的画布）。
	 */
	getSidebarState(): PluginSidebarState;
	/**
	 * 订阅侧边栏形态变化——用户收起/展开侧边栏、或窗口跨过窄屏阈值时触发。
	 * 返回 Disposable 取消订阅；请在插件失活时释放。
	 *
	 * 回调按值去重：拖窗口不会把它打成回调风暴，只有三元组真的变了才通知。
	 */
	onSidebarStateChanged(listener: (state: PluginSidebarState) => void): Disposable;
	/**
	 * 请求收起（`true`）或展开（`false`）宿主左侧侧边栏，效果与用户点收起/展开按钮相同。
	 * 需要 `ui.sidebar.control` 权限（缺权限 = **warn+noop**）。窄屏下侧边栏本就走悬浮覆盖，
	 * 这里只改用户意愿位 `collapsed`。
	 */
	setSidebarCollapsed(collapsed: boolean): void;
}
