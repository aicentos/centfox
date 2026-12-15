import type { PluginFilePreviewHost } from "@centfox-org/plugin-sdk";
import { useTranslation } from "@centfox-org/plugin-sdk";
import type { JSX } from "react";
import { useEffect, useState } from "react";
import { normalizeTimeRange } from "./agent-context";
import { formatTime } from "./utils";

/**
 * Shared audio/video "send this segment to Agent" controls: mark start/end
 * at the current playhead, then send one `time-range` context. Hidden when
 * the host does not provide sendToAgent.
 */
export function TimeRangeControls({
	host,
	currentTime,
	duration,
	resetKey,
}: {
	host?: PluginFilePreviewHost;
	currentTime: number;
	duration: number;
	/** Changes when the file changes, clearing any half-picked range. */
	resetKey: string;
}): JSX.Element | null {
	const { t } = useTranslation();
	const [startSec, setStartSec] = useState<number | null>(null);
	const [endSec, setEndSec] = useState<number | null>(null);
	const [sent, setSent] = useState(false);

	useEffect(() => {
		setStartSec(null);
		setEndSec(null);
		setSent(false);
	}, [resetKey]);

	const sendToAgent = host?.sendToAgent;
	if (!sendToAgent) return null;
	const range = normalizeTimeRange(startSec, endSec, duration);

	const send = async () => {
		if (!range) return;
		await sendToAgent({ kind: "time-range", ...range });
		setSent(true);
	};

	const buttonClass =
		"cursor-pointer rounded-full bg-[var(--muted)] px-[10px] py-[4px] text-[11px] font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-40";

	return (
		<div className="flex flex-wrap items-center justify-center gap-[6px]">
			<button
				type="button"
				className={buttonClass}
				onClick={() => {
					setStartSec(currentTime);
					setSent(false);
				}}
			>
				{t("timeRange.setStart")}
				{startSec !== null && ` ${formatTime(startSec)}`}
			</button>
			<button
				type="button"
				className={buttonClass}
				onClick={() => {
					setEndSec(currentTime);
					setSent(false);
				}}
			>
				{t("timeRange.setEnd")}
				{endSec !== null && ` ${formatTime(endSec)}`}
			</button>
			<button type="button" className={buttonClass} disabled={!range} onClick={send}>
				{range
					? t("timeRange.sendRange", {
							start: formatTime(range.startSec),
							end: formatTime(range.endSec),
						})
					: t("timeRange.send")}
			</button>
			{(startSec !== null || endSec !== null) && (
				<button
					type="button"
					className={buttonClass}
					onClick={() => {
						setStartSec(null);
						setEndSec(null);
						setSent(false);
					}}
				>
					{t("timeRange.clear")}
				</button>
			)}
			{sent && (
				<span className="text-[11px] text-[var(--muted-foreground)]">{t("timeRange.sent")}</span>
			)}
		</div>
	);
}
