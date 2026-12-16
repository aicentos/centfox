import { UpdateEntryButtonFace } from "@centfox-org/theme-ui/shared";
import type { JSX } from "react";
import { useSidebarUpdateButtonModel } from "./useSidebarUpdateButtonModel";

/**
 * 侧栏顶部的更新入口：图标与样式对齐上游（主色实底 + 箭头向下），点击一律打开更新对话框，
 * 下载、看进度、重启、重试都在那里完成。与上游不同的是它在「发现新版本 → 下载完成」这段常驻，
 * 下载中把进度画成**液面**：亮面自下而上长满，既不是转圈的环，25px 内也能读出走到哪。
 */
export function SidebarUpdateButton(): JSX.Element | null {
	const model = useSidebarUpdateButtonModel();

	if (!model) return null;

	return (
		<span className="relative inline-flex">
			<UpdateEntryButtonFace
				phase={model.phase === "plugins" ? "available" : model.phase}
				percent={model.percent}
				label={model.label}
				onClick={model.onOpen}
			/>
			{/* 统一更新中心角标：客户端 + 官方插件待更新总数；读数由 aria-label 承担。 */}
			{model.badgeCount > 0 ? (
				<span
					aria-hidden="true"
					data-testid="update-badge"
					className="absolute -right-1 -top-1 z-10 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-destructive px-0.5 text-[9px] font-semibold leading-none text-destructive-foreground"
				>
					{model.badgeCount > 99 ? "99+" : model.badgeCount}
				</span>
			) : null}
		</span>
	);
}
