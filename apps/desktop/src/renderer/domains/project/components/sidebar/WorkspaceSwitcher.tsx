import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "@tanstack/react-router";
import { Button } from "@centfox-org/ui";
import { ButtonGroup, ButtonGroupItem } from "@centfox-org/ui/button-group";
import { Popover, PopoverBubbleContent, PopoverTrigger } from "@centfox-org/ui/popover";
import { cn } from "@centfox-org/ui/utils";
import { Kbd } from "@centfox-org/theme-ui/shared";
import { RunningPulseDot } from "@centfox-org/theme-ui/sidebar/RunningPulseDot";
import { WaitingPulseBadge } from "@centfox-org/theme-ui/sidebar/WaitingPulseBadge";
import { useShortcutBindings } from "@shared/hooks/useShortcuts";
import { getEffectiveShortcut } from "@shared/lib/shortcuts";
import { MAIN_SPACE, MAIN_SPACE_ICON, reorderSpace, SPACE_ICONS, spaceEditorAtom, spacesAtom } from "@shared/store/spaces";
import type { SpaceIcon } from "@shared/store/spaces";
import { spaceActivityAtom } from "@shared/workspace/space-activity-atom";
import { useSpaceNavigation } from "../../hooks/useSpaceNavigation";

const DRAG_TYPE = "application/x-centfox-space";

/** 一个工作空间在切换列表里的展示数据。 */
interface SpaceListItem {
	id: string;
	name: string;
	icon: SpaceIcon;
}

/**
 * 按钮组里的图标：未选中时压低透明度，悬停、选中或菜单展开时恢复。
 * 透明度只作用在图标上，运行 / 等待角标保持原样，否则余光里会看不清。
 * 格宽 w-7 与按钮同高，悬停和点击区域才是正圆。
 */
const GROUP_ITEM = "group/space w-7";
const GROUP_GLYPH =
	"size-4 opacity-60 transition-opacity group-hover/space:opacity-100 group-data-[active]/space:opacity-100 group-data-[state=open]/space:opacity-100";

export function SpaceGlyph({ icon, className }: { icon: SpaceIcon; className?: string }): JSX.Element {
	return icon.kind === "emoji" ? <span aria-hidden="true" className={cn(className, "size-auto")}>{icon.value}</span> :
		<span aria-hidden="true" className={cn(SPACE_ICONS[icon.value], "size-4 shrink-0", className)} />;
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

/** 空间图标 + 右上角状态角标：问号优先，其次运行点；两者都用与项目行相同的呼吸样式。 */
function SpaceGlyphWithStatus({
	spaceId,
	icon,
	className,
}: { spaceId: string; icon: SpaceIcon; className?: string }): JSX.Element {
	const totals = useAtomValue(spaceActivityAtom).get(spaceId);
	const status = statusOf(totals);
	if (status === "idle") return <SpaceGlyph icon={icon} className={className} />;
	return (
		<span className="relative flex items-center justify-center">
			<SpaceGlyph icon={icon} className={className} />
			{status === "waiting" ? <WaitingPulseBadge /> : <RunningPulseDot />}
		</span>
	);
}

/** 「更多」按钮：被收纳的空间里有人在等 / 在跑时同样点灯。 */
function MoreDots({ hiddenStatus }: { hiddenStatus: SpaceStatus }): JSX.Element {
	if (hiddenStatus === "idle") {
		return <span aria-hidden="true" className={cn("icon-[solar--menu-dots-bold]", GROUP_GLYPH)} />;
	}
	return (
		<span className="relative flex items-center justify-center">
			<span aria-hidden="true" className={cn("icon-[solar--menu-dots-bold]", GROUP_GLYPH)} />
			{hiddenStatus === "waiting" ? <WaitingPulseBadge /> : <RunningPulseDot />}
		</span>
	);
}

/**
 * 侧栏底部的工作空间切换器。
 *
 * 与参照实现同形态：一排固定宽度的图标格，按可用宽度算出能摆几格，摆不下的收进末尾「更多」；
 * 末格在放得下时是「新建」，放不下时是「更多」——两者互斥，所以空格子不会既当新建又当更多。
 * 名称与状态（几个在跑 / 几个在等你）只出现在 aria-label / title；拖到另一格即换位，
 * 只改显示顺序，归属跟着空间 id 走。
 */
/** 侧栏工作空间切换器；`SpaceSwitcher` 为同一组件的别名（设置页与测试按此名引用）。 */
export function WorkspaceSwitcher(): JSX.Element {
	const { t } = useTranslation("project");
	const [state, setSpaces] = useAtom(spacesAtom);
	const switchSpace = useSpaceNavigation();
	const activity = useAtomValue(spaceActivityAtom);
	const bindings = useShortcutBindings();
	const navigate = useNavigate();
	const row = useRef<HTMLDivElement>(null);
	const [slots, setSlots] = useState(4);
	const [open, setOpen] = useState(false);
	// 新建与改名都走全局那一份弹窗（spaceEditorAtom）：移动菜单里的「新建工作空间」
	// 也要用同一份，否则那个入口点下去什么也不会发生。
	const editSpace = useSetAtom(spaceEditorAtom);

	useEffect(() => {
		if (!row.current || typeof ResizeObserver === "undefined") return;
		// n 格占 28n + 间距 4(n - 1) + 按钮组内边距 4 = 32n。
		const observer = new ResizeObserver(([entry]) =>
			setSlots(Math.max(2, Math.floor((entry?.contentRect.width ?? 0) / 32))),
		);
		observer.observe(row.current);
		return () => observer.disconnect();
	}, []);

	// 主空间永远占首格；溢出时尾格给「更多」，中间能摆多少摆多少。
	const room = Math.max(0, slots - 2);
	const overflow = state.spaces.length > room;
	const directCount = overflow ? Math.min(state.spaces.length, room) : state.spaces.length;
	const allSpaces: SpaceListItem[] = [
		{ id: MAIN_SPACE, name: t("spaces.main"), icon: MAIN_SPACE_ICON },
		...state.spaces.map(({ id, name, icon }) => ({ id, name, icon })),
	];
	const visible = allSpaces.slice(0, directCount + 1);
	const hidden = allSpaces.slice(directCount + 1);
	const hiddenSelected = hidden.some(({ id }) => id === state.selected);
	const createSpace = (): void => {
		setOpen(false);
		editSpace({});
	};

	const countLabelOf = (status: "waiting" | "running", count: number): string =>
		status === "waiting" ? t("spaces.activity.waiting", { count }) : t("spaces.activity.running", { count });

	/** 被收纳的空间里是否有人在等 / 在跑：只给「更多」按钮点灯，不额外造一格。 */
	const hiddenActivity = summarize(hidden.map(({ id }) => activity.get(id)));
	const hiddenStatus = statusOf(hiddenActivity);
	const hiddenStatusLabel = statusLabel(hiddenStatus, hiddenActivity, countLabelOf);
	/** 格子与列表行的提示：名称 + 状态 + 数量。 */
	function titledSpaceName(name: string, id: string): string {
		const totals = activity.get(id);
		const label = statusLabel(statusOf(totals), totals, countLabelOf);
		return label ? `${name} · ${label}` : name;
	}

	return (
		<div ref={row} className="flex min-w-0 flex-1 items-center justify-center" data-workspace-switcher>
			<ButtonGroup variant="ghost" className="gap-1" aria-label={t("spaces.settingsTitle")}>
				{visible.map((space) => (
					<ButtonGroupItem
						key={space.id}
						className={GROUP_ITEM}
						active={state.selected === space.id}
						aria-pressed={state.selected === space.id}
						aria-label={titledSpaceName(space.name, space.id)}
						title={titledSpaceName(space.name, space.id)}
						data-workspace-id={space.id}
						icon={<SpaceGlyphWithStatus spaceId={space.id} icon={space.icon} className={GROUP_GLYPH} />}
						draggable={space.id !== MAIN_SPACE}
						onDragStart={(event) => event.dataTransfer.setData(DRAG_TYPE, space.id)}
						onDragOver={(event) => event.preventDefault()}
						onDrop={(event) => {
							event.preventDefault();
							const source = event.dataTransfer.getData(DRAG_TYPE);
							if (!source) return;
							setSpaces((current) => reorderSpace(current, source, space.id));
						}}
						onClick={() => void switchSpace(space.id)}
					/>
				))}
				{overflow ? (
					<Popover open={open} onOpenChange={setOpen}>
						<PopoverTrigger asChild>
							<ButtonGroupItem
								active={hiddenSelected}
								aria-pressed={hiddenSelected}
								aria-label={hiddenStatusLabel ? `${t("spaces.more")} · ${hiddenStatusLabel}` : t("spaces.more")}
								title={hiddenStatusLabel ? `${t("spaces.more")} · ${hiddenStatusLabel}` : t("spaces.more")}
								icon={<MoreDots hiddenStatus={hiddenStatus} />}
							/>
						</PopoverTrigger>
						<PopoverBubbleContent side="top" align="start" sideOffset={8} surfaceOpacity={1} className="flex w-56 flex-col gap-2 p-1.5">
							<div className="flex flex-col">
								{/* 列表给全部工作空间（含主空间），并标出各自的直达快捷键：
								    溢出时用户看不到格子上的空间，列表就是唯一入口。 */}
								{allSpaces.map((space, index) => {
									// Ctrl+1..9 对应完整顺序里的前 9 个工作空间，更多的没有快捷键可用。
									const shortcut = index < 9 ? getEffectiveShortcut(`switch-space-${index + 1}`, bindings) : "";
									return (
										<Button
											key={space.id}
											type="button"
											variant={state.selected === space.id ? "secondary" : "ghost"}
											className="w-full justify-start"
											aria-label={titledSpaceName(space.name, space.id)}
											aria-keyshortcuts={shortcut || undefined}
											onClick={() => {
												setOpen(false);
												void switchSpace(space.id);
											}}
										>
											<SpaceGlyphWithStatus spaceId={space.id} icon={space.icon} />
											<span className="truncate">{space.name}</span>
											{shortcut && <Kbd keys={shortcut} size="xs" className="ml-auto" />}
										</Button>
									);
								})}
							</div>
							{/* 列表与底部操作之间靠留白分区，不画分隔线。 */}
							<div className="flex items-center gap-1">
								<SpaceSideAction icon="icon-[solar--add-linear]" label={t("spaces.new")} onClick={createSpace} />
								<SpaceSideAction
									icon="icon-[solar--settings-minimalistic-linear]"
									label={t("spaces.spaceSettings")}
									onClick={() => {
										setOpen(false);
										void navigate({ to: "/settings/$tab", params: { tab: "spaces" } });
									}}
								/>
							</div>
						</PopoverBubbleContent>
					</Popover>
				) : (
					<ButtonGroupItem
						className={GROUP_ITEM}
						aria-label={t("spaces.new")}
						title={t("spaces.new")}
						icon={<span aria-hidden="true" className={cn("icon-[solar--add-linear]", GROUP_GLYPH)} />}
						onClick={createSpace}
					/>
				)}
			</ButtonGroup>
		</div>
	);
}

/** 切换列表底部的一枚图标操作：等宽、带底色的圆角长条，不写文字，靠 aria-label / title 说明。 */
function SpaceSideAction({
	icon,
	label,
	onClick,
}: {
	readonly icon: string;
	readonly label: string;
	readonly onClick: () => void;
}): JSX.Element {
	return (
		<Button
			type="button"
			variant="secondary"
			size="sm"
			className="min-w-0 flex-1 justify-center"
			aria-label={label}
			title={label}
			onClick={onClick}
		>
			<span aria-hidden="true" className={cn(icon, "size-4 shrink-0")} />
		</Button>
	);
}

export const SpaceSwitcher = WorkspaceSwitcher;
