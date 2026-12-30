import { Outlet } from "@tanstack/react-router";
import { cn } from "@shared/lib/utils";
import { PerfSendProfiler } from "@shared/lib/perf-send";
import { activityPanelFocusAtom } from "@shared/store/activity-atoms";
import { ThemeSurface } from "@centfox-org/theme-ui/appearance/ThemeSurface";
import { RouteContentLoadingView } from "@centfox-org/theme-ui/app/RouteContentLoadingView";
import { AppFrame } from "@centfox-org/theme-ui/layout/AppFrame";
import { MainContentFrame } from "@centfox-org/theme-ui/layout/MainContentFrame";
import { SidebarDock } from "@centfox-org/theme-ui/layout/SidebarDock";
import { SidebarOverlay } from "@centfox-org/theme-ui/layout/SidebarOverlay";
import { useThemeComponent, useThemeSurface } from "@centfox-org/theme-sdk";
import { useAtomValue } from "jotai";
import { memo, useCallback } from "react";
import { AicentosKeepAlive } from "../domains/aicentos/components/AicentosKeepAlive";
import { CanvasKeepAlive } from "../domains/canvas/components/CanvasKeepAlive";
import { CommandMenu } from "../domains/command-menu/components/CommandMenu";
import { SpaceEditorDialog } from "../domains/project/components/SpaceEditorDialog";
import { useActiveWorkspaceViewHeader } from "../domains/plugins/components/WorkspaceViewHeaderSlot";
import { Sidebar } from "../domains/project/components/sidebar/Sidebar";
import { standaloneModeAtom } from "../shared/store/standalone-activity-atoms";
	const {
		actions,
		narrow,
		onOpenSession,
		overlayOpen,
		routePending,
		sidebarCollapsed,
		sidebarWidth,
	} = model;
	const showSidebar = pageLayout !== "app" && !activityFocus;
	// 铺满态：页头与侧边栏都消失，红绿灯没有锚点可量，用默认中线；layoutKey 纳入 activityFocus
	// 让铺满/退出铺满都会重新测一次（此前漏了它，红绿灯会停在「还有页头」时测的旧位置上）。
	const titlebarFallbackCenter = activityFocus ? TITLEBAR_CENTER_FALLBACK : undefined;
	// macOS 红绿灯按页头图标的实测中线摆放；页头形态（布局、窄窗、侧栏、铺满、沉浸式）变了就重新量。
	useTitlebarAnchor(
		`${pageLayout}:${narrow}:${sidebarCollapsed}:${activityFocus}:${workspaceViewHeader?.immersive === true || pageImmersive}`,
		titlebarFallbackCenter,
	);

	const ensureSidebarVisible = useCallback(() => {
		if (narrow) actions.openOverlay();
	}, [actions.openOverlay, narrow]);

	const pageHeader =
		pageLayout === "content" && !activityFocus ? (
			<PerfSendProfiler id="PageHeader">
				<PageHeader
				// 顶栏左簇（展开侧边栏 / 新会话 / 标题）用统一的 4px 间距：
				// 图标按钮自带内边距，默认 8px 会让两枚图标看起来散开。
				classNames={{ left: "gap-1" }}
				sidebarCollapsed={sidebarCollapsed}
				narrow={narrow}
				onExpandSidebar={actions.toggleSidebar}
				onOverlayOpen={actions.openOverlay}
				onOverlayClose={actions.scheduleOverlayClose}
				/>
			</PerfSendProfiler>
		) : null;

	return (
		<TooltipProvider>
			<PerfSendProfiler id="Root(total)">
			<AppFrame
				className={cn("app-frame", appFrameSurface?.rootClassName)}
				// 侧边栏形态挂到整帧根节点上，让任意深度的子树（含插件视图）只靠 CSS 就能自适应，
				// 不必订阅状态再重渲染。始终写死 true/false，选择器才好写。
				// 与 ctx.ui.getSidebarState() / useSidebarState() 同源，见 shared/app-shell/sidebar-state.ts。
				data-sidebar-collapsed={sidebarCollapsed ? "true" : "false"}
				data-sidebar-narrow={narrow ? "true" : "false"}
				data-sidebar-visible={!narrow && !sidebarCollapsed ? "true" : "false"}
				// 铺满态：面板占满内容行，同时取消 AppFrame 的 8px 外边，四边真正贴到窗口。
				data-activity-focus={activityFocus ? "true" : "false"}
				contentClassName={activityFocus ? "p-0" : undefined}
				// 独立模式的内容区在侧边栏一侧收成圆角，见 styles.css。
				data-standalone={standaloneMode ? "true" : undefined}
				decoration={<ThemedAppBackground />}
				overlay={<ThemeSurface className="z-20" slot="app.frameOverlay" />}
			>
				{showSidebar && (
					<>
						<SidebarDock
							className="sidebar-dock"
							visible={!narrow && !sidebarCollapsed}
							width={sidebarWidth}
						>
							<PerfSendProfiler id="Sidebar">
								<Sidebar onOpenSession={onOpenSession} onCollapse={actions.toggleSidebar} />
							</PerfSendProfiler>
						</SidebarDock>
						<SidebarOverlay
							visible={narrow && overlayOpen}
							onMouseEnter={actions.openOverlay}
							onMouseLeave={actions.scheduleOverlayClose}
						>
							<Sidebar onOpenSession={onOpenSession} onCollapse={actions.closeOverlay} floating />
						</SidebarOverlay>
						<SidebarTour onEnsureSidebarVisible={ensureSidebarVisible} />
					</>
				)}
				{pageLayout === "app" ? (
					<div className="app-main-frame relative flex min-h-0 min-w-[320px] flex-1 overflow-visible">
						<RouteContent routePending={routePending} onOpenSession={onOpenSession} />
					</div>
				) : (
					<MainContentFrame
						className="app-main-frame"
						header={pageHeader}
						/*
						 * 铺满态没有页头可浮（`header` 已是 null）。此时仍挂 overlay 会留下
						 * `.main-content-header` 的 8px 上内边距——面板顶部就多出一条空带，
						 * 在无边框窗口（Windows / Linux）上尤其明显。
						 */
						headerOverlay={!activityFocus && (workspaceViewHeader?.immersive === true || pageImmersive)}
					>
						<RouteContent routePending={routePending} onOpenSession={onOpenSession} />
						{/* Aicentos 内嵌页保活层：首次访问后常驻，切走隐藏不销毁 webview。 */}
						<AicentosKeepAlive />
						{/* CentCanvas 内嵌页保活层：首次访问后常驻，切走隐藏不销毁 webview。 */}
						<CanvasKeepAlive />
				{/* 工作空间新建/编辑：入口散在切换器、设置页与「移动到工作空间」，
				    由根布局统一渲染一份，避免每个入口各挂一个弹窗。 */}
				<SpaceEditorDialog />
					</MainContentFrame>
				)}
				{/* 复用 Sidebar 那条 onOpenSession：会话打开的落点逻辑只应有一处宿主实现。 */}
				<CommandMenu onOpenSession={onOpenSession} />
				<PerfSendProfiler id="RootGlobalOverlays">
					<RootGlobalOverlays />
				</PerfSendProfiler>
			</AppFrame>
			</PerfSendProfiler>
		</TooltipProvider>
	);
}
