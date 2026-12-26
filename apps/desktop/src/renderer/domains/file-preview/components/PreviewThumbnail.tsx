import { cn } from "@shared/lib/utils";
import { pluginFilePreviewsAtom, previewConsentRevisionAtom, type RegisteredFilePreview } from "@shared/store/atoms";
import type { FilePreviewItem } from "@centfox-org/theme-ui/file-preview";
import { getExtension } from "@centfox-org/theme-ui/file-preview/types";
import { useAtomValue } from "jotai";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { usePluginFilePreviewModel } from "../hooks/usePluginFilePreviewModel";
import { resolvePreviewRenderer } from "../preview-registry";
import {
	generateHostThumbnail,
	normalizePluginThumbnail,
	previewFileIdentity,
	thumbnailKindFor,
} from "./preview-host";

/**
 * 文件缩略图（P1-7）：优先插件的 thumbnailComponent / thumbnail 回调，
 * 其次宿主生成器（图片缩放 / PDF 首页 / 视频截帧，带 LRU+localStorage
 * 缓存），都不行回退格式图标。文件列表 / 网格 / 对话框缩略图条共用。
 */
export function PreviewThumbnail({
	item,
	width = 128,
	height = 128,
	className,
	contribution: contributionProp,
}: {
	item: FilePreviewItem;
	width?: number;
	height?: number;
	className?: string;
	/** 明确指定渲染器贡献；省略时按扩展名/MIME 从注册表解析。 */
	contribution?: RegisteredFilePreview | null;
}): JSX.Element {
	const { t } = useTranslation("chat");
	const pluginPreviews = useAtomValue(pluginFilePreviewsAtom);
	const contribution =
		contributionProp !== undefined
			? contributionProp
			: resolvePreviewRenderer(pluginPreviews, item.name, item.mime).selected;
	const ext = getExtension(item.name);
	const { file } = usePluginFilePreviewModel(item, ext);
	const [src, setSrc] = useState<string | null>(null);
	const [failed, setFailed] = useState(false);
	const identity = previewFileIdentity(item);
	const consentRevision = useAtomValue(previewConsentRevisionAtom);
	const ThumbnailComponent = contribution?.thumbnailComponent;

	useEffect(() => {
		if (ThumbnailComponent) return;
		let cancelled = false;
		setSrc(null);
		setFailed(false);
		void (async () => {
			let dataUrl: string | null = null;
			if (contribution?.thumbnail) {
				try {
					dataUrl = normalizePluginThumbnail(
						await contribution.thumbnail(file, { width, height }),
					);
				} catch {
					dataUrl = null;
				}
			}
			dataUrl ??= await generateHostThumbnail(item, { width, height });
			if (cancelled) return;
			if (dataUrl) setSrc(dataUrl);
			else setFailed(true);
		})();
		return () => {
			cancelled = true;
		};
		// identity/size 变化才重新生成；item 对象引用变化不重跑
		// eslint-disable-next-line react-hooks/exhaustive-deps
		// consentRevision：用户放行项目外文件后，此前读取失败的缩略图要重读
	}, [identity, item.size, width, height, contribution, file, ThumbnailComponent, consentRevision]);

	if (ThumbnailComponent) {
		return (
			<div className={cn("flex items-center justify-center overflow-hidden", className)}>
				<ThumbnailComponent file={file} width={width} height={height} />
			</div>
		);
	}
	if (src) {
		return (
			<img
				src={src}
				alt={item.name}
				draggable={false}
				className={cn("h-full w-full object-cover", className)}
			/>
		);
	}
	const kind = thumbnailKindFor(item.name, item.mime);
	return (
		<div
			role="img"
			aria-label={t("fileEditor.thumbnailUnavailable", { name: item.name })}
			className={cn(
				"flex h-full w-full flex-col items-center justify-center gap-1 bg-muted text-muted-foreground",
				className,
			)}
		>
			<span
				className={`h-5 w-5 ${
					kind === "video"
						? "icon-[mdi--file-video-outline]"
						: kind === "pdf"
							? "icon-[mdi--file-pdf-box]"
							: kind === "image"
								? "icon-[mdi--image-outline]"
								: "icon-[mdi--file-outline]"
				} ${failed ? "" : "animate-pulse"}`}
			/>
			{ext ? <span className="text-[10px] uppercase">{ext}</span> : null}
		</div>
	);
}
