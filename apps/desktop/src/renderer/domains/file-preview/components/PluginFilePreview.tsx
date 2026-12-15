import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@shared/components/ui/dropdown-menu";
import { promptAttachmentAtom, type RegisteredFilePreview } from "@shared/store/atoms";
import type {
	PluginFilePreviewHost,
	PluginFilePreviewProps,
	PluginPreviewAgentContext,
} from "@centfox-org/plugin-sdk";
import type { FilePreviewItem } from "@centfox-org/theme-ui/file-preview";
import { useSetAtom } from "jotai";
import {
	type ComponentType,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { useTranslation } from "react-i18next";
import { usePluginTextResolver } from "../../plugins/runtime/plugin-i18n";
import { usePluginFilePreviewModel } from "../hooks/usePluginFilePreviewModel";
import { downloadItem } from "../preview-utils";
import {
	generateHostThumbnail,
	type PluginPreviewViewState,
	normalizePluginThumbnail,
	previewFileIdentity,
	previewViewStateStore,
	rendererIdOf,
	viewStateKey,
} from "./preview-host";
import { PreviewErrorBoundary } from "./PreviewErrorBoundary";

/** 「打开方式」选择器的数据与回调，由 PreviewContent 层持有状态后传入。 */
export interface PreviewOpenWith {
	/** 全部候选渲染器（已排序），>1 时工具栏出选择器。 */
	candidates: RegisteredFilePreview[];
	/** 当前正在用的渲染器 id。 */
	selectedRendererId: string;
	/** 该扩展名已设定的默认渲染器 id，未设为 null。 */
	defaultRendererId: string | null;
	/** 切换渲染器（仅本次打开，即时生效）。 */
	onSelectRenderer: (rendererId: string) => void;
	/** 把某渲染器设为该扩展名默认并持久化。 */
	onSetDefaultRenderer: (rendererId: string) => void;
	/** 清除该扩展名的默认渲染器。 */
	onClearDefaultRenderer: () => void;
}

/**
 * 统一预览容器：插件只负责渲染文件本体，工具栏（全屏/复制/下载/外部打开/
 * 发送给 Agent/插件自定义动作/打开方式）由宿主按 capabilities 声明统一渲染。
 * 单个插件崩溃被 ErrorBoundary 隔离，不影响应用其余部分。
 * 内容访问免权限：用户明确打开了这一个文件，宿主代为交付（非任意 fs 访问）。
 *
 * 视图状态（P1-10）：宿主在容器层捕获滚动与原生媒体播放进度，插件经
 * host.saveViewState 存页码/缩放/私有状态；文件变更刷新（重挂载）后
 * 宿主恢复滚动/进度，插件经 host.restoreViewState 恢复自己的部分。
 */
export function PluginFilePreview({
	item,
	ext,
	contribution,
	openWith,
}: {
	item: FilePreviewItem;
	ext: string;
	contribution: RegisteredFilePreview;
	openWith?: PreviewOpenWith;
}): JSX.Element {
	const { t } = useTranslation("chat");
	const resolvePluginText = usePluginTextResolver();
	const model = usePluginFilePreviewModel(item, ext);
	const setPromptAttachment = useSetAtom(promptAttachmentAtom);
	const containerRef = useRef<HTMLDivElement>(null);
	const [lazyComponent, setLazyComponent] =
		useState<ComponentType<PluginFilePreviewProps> | null>(null);
	const [lazyError, setLazyError] = useState(false);

	useEffect(() => {
		if (contribution.component || !contribution.loadComponent) return;
		let cancelled = false;
		contribution
			.loadComponent()
			.then((mod) => {
				if (!cancelled) setLazyComponent(() => mod.default);
			})
			.catch(() => {
				if (!cancelled) setLazyError(true);
			});
		return () => {
			cancelled = true;
		};
	}, [contribution]);

	const sendToAgent = useCallback(
		(ctx: PluginPreviewAgentContext) => {
			const detail =
				ctx.kind === "selection"
					? ctx.text
					: ctx.kind === "time-range"
						? `${ctx.startSec}s-${ctx.endSec}s ${ctx.text ?? ""}`
						: ctx.kind === "table-region" || ctx.kind === "image-region"
							? (ctx.text ?? "")
							: (ctx.text ?? "");
			const clipped = detail.slice(0, 32_000);
			const instruction = `用户从文件预览中发送了上下文：文件 ${item.path ?? item.name}（${ctx.kind}）。${clipped ? `\n${clipped}` : ""}`;
			// 多段选区分次发送时累积而非覆盖（同文件预览上下文合并，异源则替换）。
			setPromptAttachment((prev) => {
				const prevContext = prev?.context;
				const prevPayload = prevContext?.payload as
					| { filePath?: string | null; fileName?: string; details?: string[]; detail?: string }
					| undefined;
				const sameSource =
					prevContext?.schema === "centfox.file-preview.context" &&
					prevPayload?.fileName === item.name;
				if (prev && prevContext && prevPayload && sameSource) {
					const details = [
						...(prevPayload.details ?? (prevPayload.detail ? [prevPayload.detail] : [])),
						clipped,
					].slice(-20);
					return {
						...prev,
						context: {
							...prevContext,
							payload: {
								...prevPayload,
								kind: ctx.kind,
								detail: details.join("\n---\n"),
								details,
							},
						},
						instructions: [...(prev.instructions ?? []), instruction].slice(-20),
					};
				}
				return {
					id: `file-preview:${item.path ?? item.name}:${ctx.kind}`,
					label: item.name,
					labels: [item.name],
					ownerPluginId: contribution.pluginId,
					context: {
						schema: "centfox.file-preview.context",
						version: 1,
						payload: { kind: ctx.kind, fileName: item.name, filePath: item.path ?? null, detail: clipped, details: [clipped] },
					},
					instructions: [instruction],
				};
			});
		},
		[contribution.pluginId, item.name, item.path, setPromptAttachment],
	);

	// --- 视图状态保存 / 恢复 ---
	const stateKey = viewStateKey(contribution.pluginId, previewFileIdentity(item));
	const pendingStateRef = useRef<PluginPreviewViewState>({});
	const flushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const flushViewState = useCallback(() => {
		if (flushTimerRef.current) {
			clearTimeout(flushTimerRef.current);
			flushTimerRef.current = null;
		}
		const pending = pendingStateRef.current;
		pendingStateRef.current = {};
		if (Object.keys(pending).length > 0) previewViewStateStore.save(stateKey, pending);
	}, [stateKey]);
	const queueViewState = useCallback(
		(patch: PluginPreviewViewState) => {
			pendingStateRef.current = { ...pendingStateRef.current, ...patch };
			if (flushTimerRef.current) return;
			flushTimerRef.current = setTimeout(flushViewState, 250);
		},
		[flushViewState],
	);

	// 容器层捕获：任意后代滚动容器 + 原生音视频进度。scroll / timeupdate
	// 不冒泡，用捕获阶段监听；恢复时找最大的可滚动后代 / 第一个媒体元素。
	useEffect(() => {
		const container = containerRef.current;
		if (!container) return;
		const restored = previewViewStateStore.restore(stateKey);

		const onScroll = (event: Event) => {
			const target = event.target;
			if (!(target instanceof HTMLElement) || target === container) return;
			queueViewState({ scrollTop: target.scrollTop, scrollLeft: target.scrollLeft });
		};
		const onMedia = (event: Event) => {
			const target = event.target;
			if (!(target instanceof HTMLMediaElement)) return;
			queueViewState({
				currentTimeSec: target.currentTime,
				playing: !target.paused && !target.ended,
			});
		};
		container.addEventListener("scroll", onScroll, true);
		container.addEventListener("timeupdate", onMedia, true);
		container.addEventListener("pause", onMedia, true);
		container.addEventListener("play", onMedia, true);

		// 恢复：插件内容多为异步渲染，短时间内重试几次直到可滚动后代出现。
		let attempts = 0;
		let raf = 0;
		let timer: ReturnType<typeof setTimeout> | null = null;
		const tryRestore = () => {
			attempts++;
			let done = true;
			if (restored?.scrollTop || restored?.scrollLeft) {
				const scrollable = [...container.querySelectorAll<HTMLElement>("*")]
					.filter((el) => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)
					.sort((a, b) => b.scrollHeight - a.scrollHeight)[0];
				if (scrollable) {
					scrollable.scrollTop = restored.scrollTop ?? 0;
					scrollable.scrollLeft = restored.scrollLeft ?? 0;
					// 内容还没撑到原高度时 scrollTop 会被钳住，稍后重试
					if (scrollable.scrollTop < (restored.scrollTop ?? 0) - 1) done = false;
				} else {
					done = false;
				}
			}
			if (restored?.currentTimeSec) {
				const media = container.querySelector<HTMLMediaElement>("video, audio");
				if (media) {
					const apply = () => {
						if (Math.abs(media.currentTime - (restored.currentTimeSec ?? 0)) > 0.5) {
							media.currentTime = restored.currentTimeSec ?? 0;
						}
						if (restored.playing) void media.play().catch(() => {});
					};
					if (media.readyState >= 1) apply();
					else media.addEventListener("loadedmetadata", apply, { once: true });
				} else {
					done = false;
				}
			}
			if (!done && attempts < 20) timer = setTimeout(tryRestore, 150);
		};
		raf = requestAnimationFrame(tryRestore);

		return () => {
			cancelAnimationFrame(raf);
			if (timer) clearTimeout(timer);
			container.removeEventListener("scroll", onScroll, true);
			container.removeEventListener("timeupdate", onMedia, true);
			container.removeEventListener("pause", onMedia, true);
			container.removeEventListener("play", onMedia, true);
			flushViewState();
		};
	}, [stateKey, queueViewState, flushViewState]);

	const host = useMemo<PluginFilePreviewHost>(
		() => ({
			sendToAgent,
			saveViewState: (state) => queueViewState(state),
			restoreViewState: () => {
				// 先把待落盘的合并进去，插件读到的永远是最新一份
				flushViewState();
				return previewViewStateStore.restore(stateKey);
			},
			clearViewState: () => {
				pendingStateRef.current = {};
				previewViewStateStore.clear(stateKey);
			},
			createThumbnail: async (request) => {
				if (contribution.thumbnail) {
					try {
						const fromPlugin = normalizePluginThumbnail(
							await contribution.thumbnail(model.file, request),
						);
						if (fromPlugin) return fromPlugin;
					} catch {
						// 插件回调失败：回退宿主生成器
					}
				}
				return generateHostThumbnail(item, request);
			},
		}),
		[sendToAgent, queueViewState, flushViewState, stateKey, contribution, model.file, item],
	);

	const Component = contribution.component ?? lazyComponent;
	const caps = contribution.capabilities ?? {};
	const actions = contribution.toolbarActions ?? [];
	const showOpenWith = (openWith?.candidates.length ?? 0) > 1;
	const showToolbar =
		caps.fullscreen ||
		caps.copy ||
		caps.download ||
		caps.externalOpen ||
		actions.length > 0 ||
		showOpenWith;
	const rendererLabel = (candidate: RegisteredFilePreview): string =>
		resolvePluginText(candidate.pluginId, candidate.label) || candidate.pluginId;

	return (
		<div ref={containerRef} className="relative isolate flex min-h-0 flex-1 flex-col overflow-hidden">
			{showToolbar ? (
				<div className="flex shrink-0 items-center gap-1 border-b border-border/60 px-2 py-1">
					{caps.fullscreen ? (
						<ToolbarButton
							icon="icon-[mdi--fullscreen]"
							label={t("fileEditor.fullscreen")}
							onClick={() => void containerRef.current?.requestFullscreen?.().catch(() => {})}
						/>
					) : null}
					{caps.copy ? (
						<ToolbarButton
							icon="icon-[mdi--content-copy]"
							label={t("fileEditor.copyPath")}
							onClick={() => void navigator.clipboard?.writeText(item.path ?? item.name)}
						/>
					) : null}
					{caps.download ? (
						<ToolbarButton
							icon="icon-[mdi--download]"
							label={t("fileEditor.download")}
							onClick={() => void downloadItem(item)}
						/>
					) : null}
					{caps.externalOpen && item.path ? (
						<ToolbarButton
							icon="icon-[mdi--open-in-new]"
							label={t("fileEditor.openExternal")}
							onClick={() =>
								void window.centfox.shell.openPathWithDefaultApplication(item.path as string)
							}
						/>
					) : null}
					<ToolbarButton
						icon="icon-[mdi--message-arrow-right-outline]"
						label={t("fileEditor.sendToAgent")}
						onClick={() => sendToAgent({ kind: "file" })}
					/>
					{actions.map((action) => (
						<ToolbarButton
							key={action.id}
							icon="icon-[mdi--puzzle-outline]"
							label={resolvePluginText(contribution.pluginId, action.label) || action.label}
							onClick={() => void action.onInvoke(model.file)}
						/>
					))}
					{showOpenWith && openWith ? (
						<div className="ml-auto">
							<DropdownMenu>
								<DropdownMenuTrigger asChild>
									<button
										type="button"
										title={t("fileEditor.openWith")}
										aria-label={t("fileEditor.openWith")}
										className="flex h-7 items-center gap-1 rounded-md px-2 text-[12px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
									>
										<span className="icon-[mdi--open-in-app] h-4 w-4" />
										<span className="max-w-36 truncate">{rendererLabel(contribution)}</span>
										<span className="icon-[mdi--chevron-down] h-3.5 w-3.5" />
									</button>
								</DropdownMenuTrigger>
								<DropdownMenuContent align="end" className="w-64">
									<DropdownMenuLabel>{t("fileEditor.openWith")}</DropdownMenuLabel>
									{openWith.candidates.map((candidate) => {
										const id = rendererIdOf(candidate);
										const selected = id === openWith.selectedRendererId;
										const isDefault = id === openWith.defaultRendererId;
										return (
											<DropdownMenuItem
												key={`${candidate.pluginId}:${id}`}
												onSelect={() => openWith.onSelectRenderer(id)}
												className="gap-2"
											>
												<span
													className={`h-4 w-4 shrink-0 ${selected ? "icon-[mdi--check]" : ""}`}
												/>
												<span className="min-w-0 flex-1 truncate">{rendererLabel(candidate)}</span>
												{isDefault ? (
													<span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
														{t("fileEditor.defaultRenderer")}
													</span>
												) : null}
											</DropdownMenuItem>
										);
									})}
									<DropdownMenuSeparator />
									{openWith.defaultRendererId === openWith.selectedRendererId ? (
										<DropdownMenuItem
											onSelect={() => openWith.onClearDefaultRenderer()}
											className="gap-2"
										>
											<span className="icon-[mdi--star-off-outline] h-4 w-4 shrink-0" />
											<span>{t("fileEditor.clearDefaultRenderer", { ext })}</span>
										</DropdownMenuItem>
									) : (
										<DropdownMenuItem
											onSelect={() =>
												openWith.onSetDefaultRenderer(openWith.selectedRendererId)
											}
											className="gap-2"
										>
											<span className="icon-[mdi--star-outline] h-4 w-4 shrink-0" />
											<span>{t("fileEditor.setDefaultRenderer", { ext })}</span>
										</DropdownMenuItem>
									)}
								</DropdownMenuContent>
							</DropdownMenu>
						</div>
					) : null}
				</div>
			) : null}
			<PreviewErrorBoundary resetKey={`${item.path ?? item.name}-${contribution.pluginId}`}>
				<div className="relative isolate flex min-h-0 flex-1 flex-col overflow-hidden [transform:translateZ(0)]">
					{Component ? (
						<Component file={model.file} host={host} />
					) : (
						<div className="flex flex-1 items-center justify-center p-8 text-[13px] text-muted-foreground">
							{lazyError ? t("fileEditor.unsupported") : "…"}
						</div>
					)}
				</div>
			</PreviewErrorBoundary>
		</div>
	);
}

function ToolbarButton({
	icon,
	label,
	onClick,
}: {
	icon: string;
	label: string;
	onClick: () => void;
}): JSX.Element {
	return (
		<button
			type="button"
			title={label}
			aria-label={label}
			onClick={onClick}
			className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
		>
			<span className={`${icon} h-4 w-4`} />
		</button>
	);
}
