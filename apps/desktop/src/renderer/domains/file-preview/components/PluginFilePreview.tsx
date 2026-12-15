import { promptAttachmentAtom, type RegisteredFilePreview } from "@shared/store/atoms";
import type { PluginFilePreviewProps, PluginPreviewAgentContext } from "@centfox-org/plugin-sdk";
import type { FilePreviewItem } from "@centfox-org/theme-ui/file-preview";
import { useSetAtom } from "jotai";
import { type ComponentType, useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { usePluginFilePreviewModel } from "../hooks/usePluginFilePreviewModel";
import { downloadItem } from "../preview-utils";
import { PreviewErrorBoundary } from "./PreviewErrorBoundary";

/**
 * 统一预览容器：插件只负责渲染文件本体，工具栏（全屏/复制/下载/外部打开/
 * 发送给 Agent/插件自定义动作）由宿主按 capabilities 声明统一渲染。
 * 单个插件崩溃被 ErrorBoundary 隔离，不影响应用其余部分。
 * 内容访问免权限：用户明确打开了这一个文件，宿主代为交付（非任意 fs 访问）。
 */
export function PluginFilePreview({
	item,
	ext,
	contribution,
}: {
	item: FilePreviewItem;
	ext: string;
	contribution: RegisteredFilePreview;
}): JSX.Element {
	const { t } = useTranslation("chat");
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
						: (ctx.text ?? "");
			const clipped = detail.slice(0, 32_000);
			setPromptAttachment({
				id: `file-preview:${item.path ?? item.name}:${ctx.kind}`,
				label: item.name,
				labels: [item.name],
				ownerPluginId: contribution.pluginId,
				context: {
					schema: "centfox.file-preview.context",
					version: 1,
					payload: {
						kind: ctx.kind,
						fileName: item.name,
						filePath: item.path ?? null,
						detail: clipped,
					},
				},
				instructions: [
					`用户从文件预览中发送了上下文：文件 ${item.path ?? item.name}（${ctx.kind}）。${clipped ? `\n${clipped}` : ""}`,
				],
			});
		},
		[contribution.pluginId, item.name, item.path, setPromptAttachment],
	);

	const Component = contribution.component ?? lazyComponent;
	const caps = contribution.capabilities ?? {};
	const actions = contribution.toolbarActions ?? [];
	const showToolbar =
		caps.fullscreen || caps.copy || caps.download || caps.externalOpen || actions.length > 0;

	return (
		<div ref={containerRef} className="relative isolate flex min-h-0 flex-1 flex-col overflow-hidden">
			{showToolbar ? (
				<div className="flex shrink-0 items-center gap-1 border-b border-border/60 px-2 py-1">
					{caps.fullscreen ? (
						<ToolbarButton
							icon="icon-[mdi--fullscreen]"
							label={t("fileEditor.fullscreen", "全屏")}
							onClick={() => void containerRef.current?.requestFullscreen?.().catch(() => {})}
						/>
					) : null}
					{caps.copy ? (
						<ToolbarButton
							icon="icon-[mdi--content-copy]"
							label={t("fileEditor.copyPath", "复制路径")}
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
							label={t("fileEditor.openExternal", "外部打开")}
							onClick={() =>
								void window.centfox.shell.openPathWithDefaultApplication(item.path as string)
							}
						/>
					) : null}
					<ToolbarButton
						icon="icon-[mdi--message-arrow-right-outline]"
						label={t("fileEditor.sendToAgent", "发送给 Agent")}
						onClick={() => sendToAgent({ kind: "file" })}
					/>
					{actions.map((action) => (
						<ToolbarButton
							key={action.id}
							icon="icon-[mdi--puzzle-outline]"
							label={action.label}
							onClick={() => void action.onInvoke(model.file)}
						/>
					))}
				</div>
			) : null}
			<PreviewErrorBoundary resetKey={`${item.path ?? item.name}-${contribution.pluginId}`}>
				<div className="relative isolate flex min-h-0 flex-1 flex-col overflow-hidden [transform:translateZ(0)]">
					{Component ? (
						<Component file={model.file} host={{ sendToAgent }} />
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
