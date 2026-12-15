import { type PluginFilePreviewProps, useTranslation } from "@centfox-org/plugin-sdk";
import type { JSX } from "react";
import { lazy, Suspense } from "react";
import { isAudioExtension, isImageExtension, isVideoExtension } from "./formats";

/**
 * Per-kind chunks: the audio player (motion, visualiser) is not downloaded
 * for images/videos and vice versa.
 */
const AudioPreview = lazy(() =>
	import("./AudioPreview").then((module) => ({ default: module.AudioPreview })),
);
const ImagePreview = lazy(() =>
	import("./ImagePreview").then((module) => ({ default: module.ImagePreview })),
);
const VideoPreview = lazy(() =>
	import("./VideoPreview").then((module) => ({ default: module.VideoPreview })),
);

export default function MediaPreview({ file, host }: PluginFilePreviewProps): JSX.Element {
	const { t } = useTranslation();
	let preview: JSX.Element | null = null;
	if (isImageExtension(file.extension)) {
		preview = <ImagePreview file={file} host={host} />;
	} else if (file.extension === "webm") {
		preview = file.mime.startsWith("video/") ? (
			<VideoPreview file={file} host={host} />
		) : (
			<AudioPreview file={file} host={host} />
		);
	} else if (isVideoExtension(file.extension)) {
		preview = <VideoPreview file={file} host={host} />;
	} else if (isAudioExtension(file.extension)) {
		preview = <AudioPreview file={file} host={host} />;
	}
	if (!preview) {
		return (
			<div className="flex h-full min-h-0 flex-1 items-center justify-center p-8 text-[13px] text-[var(--muted-foreground)]">
				{t("preview.unsupported")}
			</div>
		);
	}
	return (
		<Suspense
			fallback={
				<div className="flex min-h-0 flex-1 items-center justify-center bg-[var(--background)]">
					<div className="size-6 animate-spin rounded-full border-2 border-[var(--border)] border-t-[var(--muted-foreground)]" />
				</div>
			}
		>
			{preview}
		</Suspense>
	);
}
