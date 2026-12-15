import type { FilePreviewContext, FilePreviewItem } from "@centfox-org/theme-ui/file-preview";
import { FilePreviewDialogView as ThemeFilePreviewDialogView } from "@centfox-org/theme-ui/file-preview/FilePreviewDialogView";
import { LightboxImage } from "./LightboxImage";
import { PreviewBody } from "./PreviewContent";
import { PreviewErrorBoundary } from "./PreviewErrorBoundary";
import { PreviewThumbnail } from "./PreviewThumbnail";

export interface FilePreviewDialogViewLabels {
	readonly close: string;
	readonly download: string;
	readonly showInFolder: string;
}

export interface FilePreviewDialogViewProps {
	readonly context: FilePreviewContext | null;
	readonly isImageGroup: boolean;
	readonly item: FilePreviewItem | null;
	readonly labels: FilePreviewDialogViewLabels;
	readonly onClose: () => void;
	readonly onDownload: (item: FilePreviewItem) => void;
	readonly onGoNext: () => void;
	readonly onGoPrev: () => void;
	readonly onSelectIndex: (index: number) => void;
	readonly onShowInFolder: (path: string) => void;
}

/**
 * Desktop adapter: resolves image src + host preview body into theme-ui shell.
 */
export function FilePreviewDialogView({
	context,
	isImageGroup,
	item,
	labels,
	onClose,
	onDownload,
	onGoNext,
	onGoPrev,
	onSelectIndex,
	onShowInFolder,
}: FilePreviewDialogViewProps): JSX.Element {
	return (
		<ThemeFilePreviewDialogView
			context={context}
			isImageGroup={isImageGroup}
			item={item}
			labels={labels}
			onClose={onClose}
			onDownload={onDownload}
			onGoNext={onGoNext}
			onGoPrev={onGoPrev}
			onSelectIndex={onSelectIndex}
			onShowInFolder={onShowInFolder}
			lightbox={
				item ? (
					<LightboxImage key={item.path ?? item.url ?? item.name} item={item} onClose={onClose} />
				) : null
			}
			previewBody={
				item ? (
					<PreviewErrorBoundary resetKey={item}>
						<PreviewBody item={item} />
					</PreviewErrorBoundary>
				) : null
			}
			thumbnails={
				isImageGroup && context ? (
					<div className="flex max-w-full gap-2 overflow-x-auto p-1.5">
						{context.items.map((it, i) => (
							<ThumbnailHost
								key={it.path ?? it.url ?? `${it.name}-${i}`}
								item={it}
								active={i === context.index}
								onClick={() => onSelectIndex(i)}
							/>
						))}
					</div>
				) : null
			}
		/>
	);
}

/**
 * 缩略图条单格：走宿主缩略图生成 + 缓存（下采样 data URL），
 * 不再为 64px 格子整图读盘。插件缩略图 / PDF / 视频同样可用。
 */
function ThumbnailHost({
	item,
	active,
	onClick,
}: {
	item: FilePreviewItem;
	active: boolean;
	onClick: () => void;
}): JSX.Element {
	return (
		<button
			type="button"
			onClick={onClick}
			aria-label={item.name}
			className={`h-16 w-16 shrink-0 overflow-hidden rounded-md transition-opacity ${
				active ? "ring-1 ring-inset ring-border" : "opacity-60 hover:opacity-100"
			}`}
		>
			<PreviewThumbnail item={item} width={128} height={128} />
		</button>
	);
}
