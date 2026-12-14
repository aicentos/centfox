import { describe, expect, it } from "vitest";
import {
	backToList,
	closeDrawer,
	INITIAL_SIDEBAR_STATE,
	isToggleSidebarShortcut,
	layoutModeForWidth,
	loadSidebarCollapsed,
	openSessionPane,
	parseSidebarCollapsed,
	type SidebarState,
	saveSidebarCollapsed,
	serializeSidebarCollapsed,
	sidebarStateOnModeChange,
	sidebarVisibility,
	toggleSidebar,
} from "../src/lib/layout";

const state = (patch: Partial<SidebarState> = {}): SidebarState => ({
	...INITIAL_SIDEBAR_STATE,
	...patch,
});

describe("layoutModeForWidth 断点", () => {
	it("<768 移动单栏，768–1023 抽屉，≥1024 桌面", () => {
		expect(layoutModeForWidth(320)).toBe("mobile");
		expect(layoutModeForWidth(767)).toBe("mobile");
		expect(layoutModeForWidth(768)).toBe("drawer");
		expect(layoutModeForWidth(1023)).toBe("drawer");
		expect(layoutModeForWidth(1024)).toBe("desktop");
		expect(layoutModeForWidth(1920)).toBe("desktop");
	});
});

describe("sidebarVisibility", () => {
	it("桌面看 collapsed，抽屉看 drawerOpen，移动看 mobilePane", () => {
		expect(sidebarVisibility(state(), "desktop")).toBe("inline");
		expect(sidebarVisibility(state({ collapsed: true }), "desktop")).toBe("collapsed");
		expect(sidebarVisibility(state(), "drawer")).toBe("drawer-closed");
		expect(sidebarVisibility(state({ drawerOpen: true }), "drawer")).toBe("drawer-open");
		expect(sidebarVisibility(state(), "mobile")).toBe("mobile-list");
		expect(sidebarVisibility(state({ mobilePane: "session" }), "mobile")).toBe("mobile-session");
	});

	it("无关字段不串档：收起偏好不影响抽屉与移动呈现", () => {
		const collapsed = state({ collapsed: true });
		expect(sidebarVisibility(collapsed, "drawer")).toBe("drawer-closed");
		expect(sidebarVisibility(collapsed, "mobile")).toBe("mobile-list");
	});
});

describe("toggleSidebar", () => {
	it("桌面翻转 collapsed 且可逆", () => {
		const once = toggleSidebar(state(), "desktop");
		expect(once.collapsed).toBe(true);
		expect(toggleSidebar(once, "desktop").collapsed).toBe(false);
	});

	it("抽屉翻转 drawerOpen，不动 collapsed 偏好", () => {
		const opened = toggleSidebar(state({ collapsed: true }), "drawer");
		expect(opened.drawerOpen).toBe(true);
		expect(opened.collapsed).toBe(true);
		expect(toggleSidebar(opened, "drawer").drawerOpen).toBe(false);
	});

	it("移动在列表/会话面板间翻转", () => {
		expect(toggleSidebar(state(), "mobile").mobilePane).toBe("session");
		expect(toggleSidebar(state({ mobilePane: "session" }), "mobile").mobilePane).toBe("list");
	});
});

describe("openSessionPane / backToList / closeDrawer", () => {
	it("打开会话：移动切会话面板，抽屉收起，桌面不变", () => {
		expect(openSessionPane(state(), "mobile").mobilePane).toBe("session");
		expect(openSessionPane(state({ drawerOpen: true }), "drawer").drawerOpen).toBe(false);
		const desktop = state({ collapsed: true });
		expect(openSessionPane(desktop, "desktop")).toBe(desktop);
	});

	it("返回列表只换面板；关抽屉幂等", () => {
		expect(backToList(state({ mobilePane: "session" })).mobilePane).toBe("list");
		const closed = state();
		expect(closeDrawer(closed)).toBe(closed);
		expect(closeDrawer(state({ drawerOpen: true })).drawerOpen).toBe(false);
	});
});

describe("sidebarStateOnModeChange 跨档对齐", () => {
	it("进入移动档：有已选会话看会话，没有看列表", () => {
		expect(sidebarStateOnModeChange(state(), "mobile", true).mobilePane).toBe("session");
		expect(sidebarStateOnModeChange(state({ mobilePane: "session" }), "mobile", false).mobilePane).toBe("list");
	});

	it("进入抽屉档默认关闭；回到桌面恢复收起偏好", () => {
		const fromDesktop = sidebarStateOnModeChange(state({ drawerOpen: true }), "drawer", true);
		expect(fromDesktop.drawerOpen).toBe(false);
		const back = sidebarStateOnModeChange(state({ collapsed: true, drawerOpen: true }), "desktop", true);
		expect(back.collapsed).toBe(true);
		expect(back.drawerOpen).toBe(false);
		expect(sidebarVisibility(back, "desktop")).toBe("collapsed");
	});
});

describe("收起偏好持久化", () => {
	it("序列化往返，损坏值按展开处理", () => {
		expect(parseSidebarCollapsed(serializeSidebarCollapsed(true))).toBe(true);
		expect(parseSidebarCollapsed(serializeSidebarCollapsed(false))).toBe(false);
		expect(parseSidebarCollapsed(null)).toBe(false);
		expect(parseSidebarCollapsed("yes")).toBe(false);
	});

	it("load/save 走注入存储，存储抛错时降级", () => {
		const map = new Map<string, string>();
		const storage = {
			getItem: (key: string) => map.get(key) ?? null,
			setItem: (key: string, value: string) => void map.set(key, value),
		};
		expect(loadSidebarCollapsed(storage)).toBe(false);
		saveSidebarCollapsed(true, storage);
		expect(loadSidebarCollapsed(storage)).toBe(true);

		const broken = {
			getItem: () => {
				throw new Error("denied");
			},
			setItem: () => {
				throw new Error("denied");
			},
		};
		expect(loadSidebarCollapsed(broken)).toBe(false);
		expect(() => saveSidebarCollapsed(true, broken)).not.toThrow();
	});
});

describe("isToggleSidebarShortcut", () => {
	const event = (patch: Partial<Parameters<typeof isToggleSidebarShortcut>[0]> = {}) => ({
		key: "b",
		metaKey: false,
		ctrlKey: false,
		altKey: false,
		shiftKey: false,
		...patch,
	});

	it("Cmd+B 与 Ctrl+B 命中，大小写不敏感", () => {
		expect(isToggleSidebarShortcut(event({ metaKey: true }))).toBe(true);
		expect(isToggleSidebarShortcut(event({ ctrlKey: true }))).toBe(true);
		expect(isToggleSidebarShortcut(event({ metaKey: true, key: "B" }))).toBe(true);
	});

	it("裸 B、Alt/Shift 组合、其他键不命中", () => {
		expect(isToggleSidebarShortcut(event())).toBe(false);
		expect(isToggleSidebarShortcut(event({ metaKey: true, altKey: true }))).toBe(false);
		expect(isToggleSidebarShortcut(event({ ctrlKey: true, shiftKey: true }))).toBe(false);
		expect(isToggleSidebarShortcut(event({ metaKey: true, key: "k" }))).toBe(false);
	});
});
