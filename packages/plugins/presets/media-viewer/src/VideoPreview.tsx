import {
	type PluginFilePreviewHost,
	type PluginPreviewFile,
	useTranslation,
} from "@centfox-org/plugin-sdk";
import type { JSX } from "react";
import { useEffect, useState } from "react";
import { TimeRangeControls } from "./TimeRangeControls";
import { versionedUrl } from "./utils";

export function VideoPreview({
	file,
	host,
}: {
	file: PluginPreviewFile;
	host?: PluginFilePreviewHost;
}): JSX.Element {
	const { t } = useTranslation();
	const [version, setVersion] = useState(0);
	const [failed, setFailed] = useState(false);
	const [currentTime, setCurrentTime] = useState(0);
	const [duration, setDuration] = useState(0);

	useEffect(() => {
		setVersion(0);
		setFailed(false);
		setCurrentTime(0);
		setDuration(0);
		const watcher = file.watch(() => {
			setFailed(false);
			setVersion((value) => value + 1);
		});
		return () => watcher.dispose();
	}, [file]);

	const src = versionedUrl(file.getUrl({ mediaKind: "video" }), version);

	if (failed || !src) {
		return (
			<div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-8 text-[var(--muted-foreground)]">
				<div className="text-[40px]">□</div>
				<span className="text-[13px]">{t("video.error")}</span>
			</div>
		);
	}

	return (
		<div className="flex min-h-0 flex-1 flex-col bg-black">
			<video
				src={src}
				controls
				preload="metadata"
				className="min-h-0 w-full flex-1 object-contain"
				onError={() => setFailed(true)}
				onLoadedMetadata={(event) => setDuration(event.currentTarget.duration)}
				onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
				onSeeked={(event) => setCurrentTime(event.currentTarget.currentTime)}
			/>
			{host?.sendToAgent && (
				<div className="shrink-0 bg-[var(--background)] px-4 py-2">
					<TimeRangeControls
						host={host}
						currentTime={currentTime}
						duration={duration}
						resetKey={`${file.name}:${version}`}
					/>
				</div>
			)}
		</div>
	);
}
