import { useAtomValue, useSetAtom } from "jotai";
import { useTranslation } from "react-i18next";
import { useNavigate } from "@tanstack/react-router";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuTrigger,
} from "@centfox-org/ui/dropdown-menu";
import { GlassButton } from "@centfox-org/ui/glass-button";
import { cn } from "@centfox-org/ui/utils";
import { Kbd } from "@centfox-org/theme-ui/shared";
import { RunningPulseDot } from "@centfox-org/theme-ui/sidebar/RunningPulseDot";
import { WaitingPulseBadge } from "@centfox-org/theme-ui/sidebar/WaitingPulseBadge";
import { useShortcutBindings } from "@shared/hooks/useShortcuts";
import { getEffectiveShortcut } from "@shared/lib/shortcuts";
import { MAIN_SPACE, MAIN_SPACE_ICON, SPACE_ICONS, spaceEditorAtom, spacesAtom } from "@shared/store/spaces";
import type { SpaceIcon } from "@shared/store/spaces";
import { spaceActivityAtom } from "@shared/workspace/space-activity-atom";
import { useSpaceNavigation } from "../../hooks/useSpaceNavigation";

/** 一个工作空间在切换列表里的展示数据。 */
interface SpaceListItem {
	id: string;
	name: string;
	icon: SpaceIcon;
}

export function SpaceGlyph({ icon, className }: { icon: SpaceIcon; className?: string }): JSX.Element {
	return icon.kind === "emoji" ? (
		<span aria-hidden="true" className={cn(className, "size-auto")}>
			{icon.value}
		</span>
	) : (
		<span aria-hidden="true" className={cn(SPACE_ICONS[icon.value], "size-4 shrink-0", className)} />
	);
}



type SpaceStatus = "waiting" | "running" | "idle";

/** 有等待就是等待（画面上的问号优先），其次是运行；两者都没有就是空闲。 */
export function statusOf(totals: { running: number; waiting: number } | undefined): SpaceStatus {
	if (!totals) return "idle";
	if (totals.waiting > 0) return "waiting";
	if (totals.running > 0) return "running";
	return "idle";
}

/** 把若干空间的状态收成一个：任何一个在等人就算等待，否则任何一个在跑就算运行。 */
export function summarize(totals: readonly ({ running: number; waiting: number } | undefined)[]): {
	running: number;
	waiting: number;
} {
	let running = 0;
	let waiting = 0;
	for (const entry of totals) {
		running += entry?.running ?? 0;
		waiting += entry?.waiting ?? 0;
	}
	return { running, waiting };
}

/** 状态对应的悬停文案；空闲时没有文案。 */
export function statusLabel(
	status: SpaceStatus,
	totals: { running: number; waiting: number } | undefined,
	countLabelOf: (status: "waiting" | "running", count: number) => string,
): string | undefined {
	if (status === "waiting") return countLabelOf("waiting", totals?.waiting ?? 0);
	if (status === "running") return countLabelOf("running", totals?.running ?? 0);
	return undefined;
}

/** 图标右上角的状态角标：问号优先，其次运行点；与项目行相同的呼吸样式。 */
function StatusBadge({ status }: { status: SpaceStatus }): JSX.Element | null {
	if (status === "waiting") return <WaitingPulseBadge />;
	return status === "running" ? <RunningPulseDot /> : null;
}

export const SpaceSwitcher = WorkspaceSwitcher;
