/**
 * 自适应布局的纯逻辑：断点判定、侧边栏状态转换、收起偏好持久化、
 * 切换快捷键判定。React 与 CSS 只消费这里的结论，断点数值与
 * styles.css 的媒体查询必须一致（改一处同步另一处）。
 *
 * 三档模式：
 * - desktop（≥1024px）：侧边栏内嵌，可收起/展开，偏好记 localStorage。
 * - drawer（768–1023px）：侧边栏变 overlay 抽屉，遮罩点击关闭。
 * - mobile（<768px）：单栏，会话列表与会话视图二选一全屏，顶部返回。
 */

export type LayoutMode = "desktop" | "drawer" | "mobile";

/** <768px 为移动单栏（与 styles.css `@media (max-width: 767px)` 对应）。 */
export const MOBILE_MAX_WIDTH = 767;
/** 768–1023px 为抽屉档（与 styles.css `@media (max-width: 1023px)` 对应）。 */
export const DRAWER_MAX_WIDTH = 1023;

export function layoutModeForWidth(width: number): LayoutMode {
	if (width <= MOBILE_MAX_WIDTH) return "mobile";
	if (width <= DRAWER_MAX_WIDTH) return "drawer";
	return "desktop";
}

export type MobilePane = "list" | "session";

export interface SidebarState {
	/** 桌面档收起偏好（持久化）；抽屉/移动档不读它。 */
	readonly collapsed: boolean;
	/** 抽屉档是否打开；桌面/移动档不读它。 */
	readonly drawerOpen: boolean;
	/** 移动档当前全屏面板；桌面/抽屉档不读它。 */
	readonly mobilePane: MobilePane;
}

export const INITIAL_SIDEBAR_STATE: SidebarState = {
	collapsed: false,
	drawerOpen: false,
	mobilePane: "list",
};

/** 侧边栏在当前模式下的实际呈现，App 据此拼布局 class。 */
export type SidebarVisibility =
	| "inline"
	| "collapsed"
	| "drawer-open"
	| "drawer-closed"
	| "mobile-list"
	| "mobile-session";

export function sidebarVisibility(state: SidebarState, mode: LayoutMode): SidebarVisibility {
	switch (mode) {
		case "desktop":
			return state.collapsed ? "collapsed" : "inline";
		case "drawer":
			return state.drawerOpen ? "drawer-open" : "drawer-closed";
		case "mobile":
			return state.mobilePane === "session" ? "mobile-session" : "mobile-list";
	}
}

/**
 * 切换侧边栏（按钮与 Cmd/Ctrl+B 共用）：桌面翻转收起偏好，抽屉
 * 翻转开合，移动在列表/会话两面板间翻转（无会话时由调用方拦截，
 * 这里只做状态翻转）。
 */
export function toggleSidebar(state: SidebarState, mode: LayoutMode): SidebarState {
	switch (mode) {
		case "desktop":
			return { ...state, collapsed: !state.collapsed };
		case "drawer":
			return { ...state, drawerOpen: !state.drawerOpen };
		case "mobile":
			return { ...state, mobilePane: state.mobilePane === "session" ? "list" : "session" };
	}
}

/** 打开某个会话后：移动切到会话面板，抽屉收起让出内容，桌面不变。 */
export function openSessionPane(state: SidebarState, mode: LayoutMode): SidebarState {
	switch (mode) {
		case "mobile":
			return { ...state, mobilePane: "session" };
		case "drawer":
			return { ...state, drawerOpen: false };
		case "desktop":
			return state;
	}
}

/** 移动档返回会话列表（不清 activeSessionId，只是换面板）。 */
export function backToList(state: SidebarState): SidebarState {
	return { ...state, mobilePane: "list" };
}

export function closeDrawer(state: SidebarState): SidebarState {
	return state.drawerOpen ? { ...state, drawerOpen: false } : state;
}

/**
 * 跨档切换时的状态对齐：进入移动档按是否有已选会话决定面板；
 * 进入抽屉档默认关闭（不让抽屉一进档就盖住内容）；进入桌面档
 * 恢复持久化的收起偏好（状态里一直保留，无需处理）。
 */
export function sidebarStateOnModeChange(
	state: SidebarState,
	mode: LayoutMode,
	hasActiveSession: boolean,
): SidebarState {
	switch (mode) {
		case "mobile":
			return { ...state, drawerOpen: false, mobilePane: hasActiveSession ? "session" : "list" };
		case "drawer":
			return { ...state, drawerOpen: false };
		case "desktop":
			return { ...state, drawerOpen: false };
	}
}

/* ---------- 收起偏好持久化 ---------- */

export const SIDEBAR_COLLAPSED_KEY = "centfox-web-sidebar-collapsed";

export interface SidebarStorageLike {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
}

export function parseSidebarCollapsed(raw: string | null): boolean {
	return raw === "1";
}

export function serializeSidebarCollapsed(collapsed: boolean): string {
	return collapsed ? "1" : "0";
}

export function loadSidebarCollapsed(storage?: SidebarStorageLike): boolean {
	try {
		const store = storage ?? window.localStorage;
		return parseSidebarCollapsed(store.getItem(SIDEBAR_COLLAPSED_KEY));
	} catch {
		// 存储不可用（隐私模式等）时默认展开。
		return false;
	}
}

export function saveSidebarCollapsed(collapsed: boolean, storage?: SidebarStorageLike): void {
	try {
		const store = storage ?? window.localStorage;
		store.setItem(SIDEBAR_COLLAPSED_KEY, serializeSidebarCollapsed(collapsed));
	} catch {
		// 偏好存不下不影响使用。
	}
}

/* ---------- 快捷键 ---------- */

/** 侧边栏切换快捷键的单一事实源（Web 版无可配置 keybinding 系统）。 */
export const SIDEBAR_TOGGLE_SHORTCUT = { key: "b", metaOrCtrl: true } as const;

export interface ShortcutEventLike {
	readonly key: string;
	readonly metaKey: boolean;
	readonly ctrlKey: boolean;
	readonly altKey: boolean;
	readonly shiftKey: boolean;
}

/** Cmd+B（macOS）/ Ctrl+B（Windows/Linux），不带 Alt/Shift 修饰。 */
export function isToggleSidebarShortcut(event: ShortcutEventLike): boolean {
	if (event.altKey || event.shiftKey) return false;
	if (!event.metaKey && !event.ctrlKey) return false;
	return event.key.toLowerCase() === SIDEBAR_TOGGLE_SHORTCUT.key;
}
