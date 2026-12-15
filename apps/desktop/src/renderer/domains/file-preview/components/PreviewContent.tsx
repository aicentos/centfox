import {
	filePreviewContextReadonlyAtom,
	pluginFilePreviewsAtom,
	previewDefaultRenderersAtom,
} from "@shared/store/atoms";
import {
	AUDIO_EXTENSIONS,
	IMAGE_EXTENSIONS,
	VIDEO_EXTENSIONS,
	getExtension,
	getPreviewLabel,
} from "@centfox-org/theme-ui/file-preview/types";
import { PreviewBodyView } from "@centfox-org/theme-ui/file-preview/PreviewBodyView";
import type { FilePreviewItem } from "@centfox-org/theme-ui/file-preview";
import { useNavigate } from "@tanstack/react-router";
import { useAtomValue, useSetAtom } from "jotai";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { PluginI18nBoundary } from "../../plugins/runtime/plugin-i18n";
import { usePreviewBodyModel } from "../hooks/usePreviewBodyModel";
import { downloadItem, isPreviewSupported, isTextExtension } from "../preview-utils";
import { recommendedPluginFor, resolvePreviewRenderer } from "../preview-registry";
import { EditableTextFileView } from "./EditableTextFileView";
import { PluginFilePreview } from "./PluginFilePreview";
import { previewFileIdentity, rendererIdOf } from "./preview-host";

export {
	AUDIO_EXTENSIONS,
	IMAGE_EXTENSIONS,
	VIDEO_EXTENSIONS,
	getExtension,
	getPreviewLabel,
	downloadItem,
	isPreviewSupported,
};
export { PreviewThumbnail } from "./PreviewThumbnail";

/**
 * 扩展名 → 预览组件的分发 + 加载状态机 + 文件实时刷新。
 * 内嵌预览（FilePreviewView）与全局灯箱（FilePreviewDialog）共用。
 *
 * 候选渲染器 >1 时本层持有 selectedRenderer 状态并直渲 PluginFilePreview
 * （工具栏「打开方式」切换即时生效，不等 hooks 层重读 localStorage）；
 * 设为默认写 previewDefaultRenderersAtom → localStorage
 * `centfox.preview.default.<ext>`，usePreviewBodyModel 读同一约定。
 * 无候选且有推荐插件时出推荐条，一键跳插件市场（能力页发现区）。
 */
export function PreviewBody({
	item,
	refreshNonce = 0,
	editable = false,
}: {
	item: FilePreviewItem;
	refreshNonce?: number;
	editable?: boolean;
}): JSX.Element {
	const extension = getExtension(item.name);
	const pluginPreviews = useAtomValue(pluginFilePreviewsAtom);
	const defaultRenderers = useAtomValue(previewDefaultRenderersAtom);
	const setDefaultRenderer = useSetAtom(previewDefaultRenderersAtom);
	const { candidates, selected: resolved } = useMemo(
		() =>
			resolvePreviewRenderer(pluginPreviews, item.name, item.mime, {
				preferredRendererId: defaultRenderers[extension],
			}),
		[pluginPreviews, item.name, item.mime, defaultRenderers, extension],
	);

	// 本次打开的临时选择；换文件 / 换扩展名自动失效（key 不匹配即忽略）。
	const selectionKey = `${previewFileIdentity(item)}|${extension}`;
	const [selection, setSelection] = useState<{ key: string; rendererId: string } | null>(null);
	const selected =
		(selection?.key === selectionKey
			? candidates.find((candidate) => rendererIdOf(candidate) === selection.rendererId)
			: undefined) ?? resolved;

	if (editable && item.path && isTextExtension(extension) && candidates.length === 0) {
		return (
			<EditableTextFileView item={{ ...item, path: item.path }} refreshNonce={refreshNonce} />
		);
	}

	if (selected && candidates.length > 1) {
		return (
			<PluginI18nBoundary pluginId={selected.pluginId}>
				<PluginFilePreview
					key={`${selectionKey}-${refreshNonce}-${rendererIdOf(selected)}`}
					item={item}
					ext={extension}
					contribution={selected}
					openWith={{
						candidates,
						selectedRendererId: rendererIdOf(selected),
						defaultRendererId: defaultRenderers[extension] ?? null,
						onSelectRenderer: (rendererId) =>
							setSelection({ key: selectionKey, rendererId }),
						onSetDefaultRenderer: (rendererId) => {
							setSelection({ key: selectionKey, rendererId });
							setDefaultRenderer({ extension, rendererId });
						},
						onClearDefaultRenderer: () =>
							setDefaultRenderer({ extension, rendererId: null }),
					}}
				/>
			</PluginI18nBoundary>
		);
	}

	const recommended = candidates.length === 0 ? recommendedPluginFor(item.name, item.mime) : null;
	if (recommended && !isPreviewSupported(item.name)) {
		return (
			<div className="flex min-h-0 flex-1 flex-col">
				<RecommendedPluginBar
					pluginId={recommended.pluginId}
					labelZh={recommended.labelZh}
					labelEn={recommended.labelEn}
				/>
				<ReadonlyPreviewBody item={item} refreshNonce={refreshNonce} />
			</div>
		);
	}

	return <ReadonlyPreviewBody item={item} refreshNonce={refreshNonce} />;
}

/** 不支持格式的推荐插件条：说明 + 跳插件市场（能力页发现区，预填搜索）。 */
function RecommendedPluginBar({
	pluginId,
	labelZh,
	labelEn,
}: {
	pluginId: string;
	labelZh: string;
	labelEn: string;
}): JSX.Element {
	const { t, i18n } = useTranslation("chat");
	const navigate = useNavigate();
	const closeDialog = useSetAtom(filePreviewContextReadonlyAtom);
	const label = i18n.language?.startsWith("zh") ? labelZh : labelEn;
	return (
		<div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border/60 bg-muted/40 px-3 py-2">
			<span className="icon-[mdi--puzzle-outline] h-4 w-4 shrink-0 text-muted-foreground" />
			<span className="min-w-0 flex-1 text-[12px] text-muted-foreground">
				{t("fileEditor.recommendedPlugin", { plugin: label })}
			</span>
			<button
				type="button"
				onClick={() => {
					// 先关全局预览对话框，否则它会盖住跳过去的市场页
					closeDialog(null);
					void navigate({
						to: "/abilities",
						search: { q: pluginId, scope: "discover" },
					});
				}}
				className="flex h-7 shrink-0 items-center gap-1 rounded-md bg-primary px-2.5 text-[12px] text-primary-foreground transition-opacity hover:opacity-90"
			>
				<span className="icon-[mdi--storefront-outline] h-3.5 w-3.5" />
				{t("fileEditor.openPluginMarketplace")}
			</button>
		</div>
	);
}

function ReadonlyPreviewBody({
	item,
	refreshNonce,
}: {
	item: FilePreviewItem;
	refreshNonce: number;
}): JSX.Element {
	const model = usePreviewBodyModel(item, refreshNonce);
	return <PreviewBodyView {...model} />;
}
