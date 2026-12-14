import type { RemoteSessionStatus, RemoteSessionSummary } from "@centfox/remote-control";
import { describe, expect, it, vi } from "vitest";
import {
	diffSessionAlerts,
	loadNotificationsEnabled,
	notificationToggleState,
	saveNotificationsEnabled,
	shouldNotify,
	showSessionNotification,
} from "../src/lib/notifications";

function session(id: string, status: RemoteSessionStatus, title = `会话 ${id}`): RemoteSessionSummary {
	return { id, projectCwd: "/p", projectName: "p", title, updatedAt: 1, status, live: true };
}

describe("diffSessionAlerts", () => {
	it("running→waiting_input 提问、running→completed/idle 完成、→error 出错", () => {
		const before = [
			session("a", "running"),
			session("b", "thinking"),
			session("c", "running"),
			session("d", "running"),
		];
		const after = [
			session("a", "waiting_input"),
			session("b", "completed"),
			session("c", "idle"),
			session("d", "error"),
		];
		expect(diffSessionAlerts(before, after)).toEqual([
			{ sessionId: "a", title: "会话 a", kind: "needs-input" },
			{ sessionId: "b", title: "会话 b", kind: "finished" },
			{ sessionId: "c", title: "会话 c", kind: "finished" },
			{ sessionId: "d", title: "会话 d", kind: "failed" },
		]);
	});

	it("首次出现的会话不报（首拉列表不把存量状态涌出来）", () => {
		expect(diffSessionAlerts([], [session("a", "waiting_input"), session("b", "completed")])).toEqual([]);
	});

	it("waiting_input→idle（提问撤回）、→aborted（人主动停）、idle→completed 不报", () => {
		const before = [session("a", "waiting_input"), session("b", "running"), session("c", "idle")];
		const after = [session("a", "idle"), session("b", "aborted"), session("c", "completed")];
		expect(diffSessionAlerts(before, after)).toEqual([]);
	});

	it("状态没变不报；标题为空回落预览/项目名", () => {
		expect(diffSessionAlerts([session("a", "running")], [session("a", "running")])).toEqual([]);
		const untitled = { ...session("a", "waiting_input", "  "), preview: "帮我看这个报错" };
		expect(diffSessionAlerts([session("a", "running", "")], [untitled])[0]?.title).toBe("帮我看这个报错");
	});
});

describe("开关持久化与呈现态", () => {
	it("默认开，关掉记住，重新打开记住", () => {
		const map = new Map<string, string>();
		const storage = {
			getItem: (key: string) => map.get(key) ?? null,
			setItem: (key: string, value: string) => void map.set(key, value),
		};
		expect(loadNotificationsEnabled(storage)).toBe(true);
		saveNotificationsEnabled(false, storage);
		expect(loadNotificationsEnabled(storage)).toBe(false);
		saveNotificationsEnabled(true, storage);
		expect(loadNotificationsEnabled(storage)).toBe(true);
	});

	it("toggle 态：未授权待申请、已授权开、关、被拒、不支持", () => {
		expect(notificationToggleState(true, "default")).toBe("needs-permission");
		expect(notificationToggleState(true, "granted")).toBe("on");
		expect(notificationToggleState(false, "granted")).toBe("off");
		expect(notificationToggleState(false, "default")).toBe("off");
		expect(notificationToggleState(true, "denied")).toBe("denied");
		expect(notificationToggleState(true, "unsupported")).toBe("unsupported");
	});
});

describe("shouldNotify", () => {
	const base = {
		enabled: true,
		permission: "granted" as const,
		pageVisible: true,
		pageFocused: true,
		activeSessionId: "a",
		alertSessionId: "a",
	};

	it("正看着这个会话时不打扰", () => {
		expect(shouldNotify(base)).toBe(false);
	});

	it("后台标签、窗口失焦、看别的会话都提醒", () => {
		expect(shouldNotify({ ...base, pageVisible: false })).toBe(true);
		expect(shouldNotify({ ...base, pageFocused: false })).toBe(true);
		expect(shouldNotify({ ...base, alertSessionId: "b" })).toBe(true);
		expect(shouldNotify({ ...base, activeSessionId: undefined })).toBe(true);
	});

	it("开关关或没授权不提醒", () => {
		expect(shouldNotify({ ...base, enabled: false, pageVisible: false })).toBe(false);
		expect(shouldNotify({ ...base, permission: "default", pageVisible: false })).toBe(false);
		expect(shouldNotify({ ...base, permission: "denied", pageVisible: false })).toBe(false);
	});
});

describe("showSessionNotification", () => {
	it("tag 按会话+类型去重，正文拼提问原文，点击聚焦并打开会话", () => {
		const created: Array<{ title: string; options: NotificationOptions }> = [];
		const focusWindow = vi.fn();
		const onOpen = vi.fn();
		const notification = showSessionNotification({
			alert: { sessionId: "s1", title: "修 bug", kind: "needs-input" },
			detail: "用哪种方案？",
			body: "Agent 在等你回答",
			onOpen,
			focusWindow,
			createNotification: (title, options) => {
				created.push({ title, options });
				return { onclick: null, close: vi.fn() };
			},
		});
		expect(created).toEqual([
			{
				title: "修 bug",
				options: {
					body: "Agent 在等你回答：用哪种方案？",
					tag: "centfox-web-s1-needs-input",
					icon: "/icon-192.png",
				},
			},
		]);
		notification?.onclick?.(new Event("click"));
		expect(focusWindow).toHaveBeenCalledOnce();
		expect(onOpen).toHaveBeenCalledWith("s1");
	});

	it("构造抛错（移动浏览器要求 SW）静默降级", () => {
		expect(
			showSessionNotification({
				alert: { sessionId: "s1", title: "t", kind: "finished" },
				body: "会话已完成",
				onOpen: () => undefined,
				createNotification: () => {
					throw new Error("not allowed");
				},
			}),
		).toBeUndefined();
	});
});
