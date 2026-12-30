import {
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
import { useAtomValue, useSetAtom } from "jotai";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { PluginI18nBoundary } from "../../plugins/runtime/plugin-i18n";
import { usePreviewBodyModel } from "../hooks/usePreviewBodyModel";
import { downloadItem, isPreviewSupported, isTextExtension } from "../preview-utils";
import {
	isOfficialPluginSourceEnabled,
	matchMarketplacePreviewPlugin,
	type MarketplacePreviewCandidate,
	matchOfficialPreviewPlugin,
	previewPluginDiscoveryFor,
	type RecommendedPreviewPlugin,
	resolvePreviewRenderer,
} from "../preview-registry";
import { EditableTextFileView } from "./EditableTextFileView";
import { PluginFilePreview } from "./PluginFilePreview";
import { PreviewConsentGate } from "./PreviewConsentGate";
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
 * 无候选且格式可发现（已知专业格式或任意带扩展名/MIME 的未知格式）
 * 时出动态推荐条，查官方源与市场后一键安装并打开。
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

	// 无已装候选时才做动态发现：已知专业格式用预设标签/关键词，
	// 任意未知格式（有扩展名或 MIME）同样查官方源+市场，不再依赖预设列表。
	// memo 保证合成的发现目标引用稳定，不会因重渲染重复发起查询。
	const discovery = useMemo(
		() => (candidates.length === 0 ? previewPluginDiscoveryFor(item.name, item.mime) : null),
		[candidates.length, item.name, item.mime],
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
			<PreviewConsentGate item={item}>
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
			</PreviewConsentGate>
		);
	}

	if (discovery && !isPreviewSupported(item.name)) {
		return (
			<div className="flex min-h-0 flex-1 flex-col">
				<RecommendedPluginBar recommended={discovery} extension={extension} mime={item.mime} />
				<PreviewConsentGate item={item}>
					<ReadonlyPreviewBody item={item} refreshNonce={refreshNonce} />
				</PreviewConsentGate>
			</div>
		);
	}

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
