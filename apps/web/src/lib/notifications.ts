import type { RemoteSessionStatus, RemoteSessionSummary } from "@centfox/remote-control";

/**
 * 本地通知：页面开着（哪怕在后台标签）时，Agent 提问 / 会话完成 /
 * 出错用 Notification API 提醒。不是 Web Push——关掉页面就收不到，
 * 不引入 service worker 推送与服务端订阅。
 *
 * 触发口径与移动端 SessionWatch 对齐：看会话列表状态转换，首次出现
 * 的会话不报（首拉列表/重连对齐会把存量状态一次性涌进来）。
 */

export type SessionAlertKind = "needs-input" | "finished" | "failed";

export interface SessionAlert {
	readonly sessionId: string;
	readonly title: string;
	readonly kind: SessionAlertKind;
}

const ACTIVE_STATUSES: ReadonlySet<RemoteSessionStatus> = new Set(["running", "thinking", "waiting_input"]);

function alertKind(previous: RemoteSessionStatus, next: RemoteSessionStatus): SessionAlertKind | undefined {
	switch (next) {
		case "waiting_input":
			return "needs-input";
		case "error":
			return "failed";
		case "completed":
			return ACTIVE_STATUSES.has(previous) ? "finished" : undefined;
		case "idle":
			// 两次列表刷新之间跑完的 turn 读作 idle；提问被撤回也回 idle，
			// 后者不是新闻。
			return ACTIVE_STATUSES.has(previous) && previous !== "waiting_input" ? "finished" : undefined;
		default:
			// aborted 是人主动停的；running/thinking 是开工，都不提醒。
			return undefined;
	}
}

function alertTitle(session: RemoteSessionSummary): string {
	const title = session.title.trim();
	if (title) return title;
	const preview = session.preview?.trim() ?? "";
	return preview ? preview.slice(0, 60) : session.projectName;
}

/** 两次会话列表之间的状态转换 → 值得提醒的事件。 */
export function diffSessionAlerts(
	previous: readonly RemoteSessionSummary[],
	next: readonly RemoteSessionSummary[],
): SessionAlert[] {
	const before = new Map(previous.map((session) => [session.id, session.status]));
	const alerts: SessionAlert[] = [];
	for (const session of next) {
		const prevStatus = before.get(session.id);
		if (prevStatus === undefined || prevStatus === session.status) continue;
		const kind = alertKind(prevStatus, session.status);
		if (kind) alerts.push({ sessionId: session.id, title: alertTitle(session), kind });
	}
	return alerts;
}

/* ---------- 开关持久化 ---------- */

export const NOTIFICATIONS_ENABLED_KEY = "centfox-web-notifications";

export interface NotificationsStorageLike {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
}

/** 默认开：但权限只在用户点开关时申请，没授权前不会真的弹。 */
export function loadNotificationsEnabled(storage?: NotificationsStorageLike): boolean {
	try {
		const store = storage ?? window.localStorage;
		return store.getItem(NOTIFICATIONS_ENABLED_KEY) !== "0";
	} catch {
		return true;
	}
}

export function saveNotificationsEnabled(enabled: boolean, storage?: NotificationsStorageLike): void {
	try {
		const store = storage ?? window.localStorage;
		store.setItem(NOTIFICATIONS_ENABLED_KEY, enabled ? "1" : "0");
	} catch {
		// 偏好存不下不影响本次使用。
	}
}

/* ---------- 权限与是否打扰 ---------- */

export type NotificationPermissionState = "unsupported" | "default" | "granted" | "denied";

/** 侧栏开关的呈现态：unsupported 时不渲染开关。 */
export type NotificationToggleState = "unsupported" | "needs-permission" | "on" | "off" | "denied";

export function notificationPermission(): NotificationPermissionState {
	if (typeof Notification === "undefined") return "unsupported";
	return Notification.permission;
}

export function notificationToggleState(
	enabled: boolean,
	permission: NotificationPermissionState,
): NotificationToggleState {
	if (permission === "unsupported") return "unsupported";
	if (permission === "denied") return "denied";
	if (!enabled) return "off";
	return permission === "granted" ? "on" : "needs-permission";
}

export interface ShouldNotifyInput {
	readonly enabled: boolean;
	readonly permission: NotificationPermissionState;
	/** document.visibilityState === "visible" */
	readonly pageVisible: boolean;
	/** document.hasFocus()：可见但窗口没聚焦（别的 app 在前）仍要提醒。 */
	readonly pageFocused: boolean;
	readonly activeSessionId: string | undefined;
	readonly alertSessionId: string;
}

/**
 * 页面可见、窗口聚焦、且正在看的正是这个会话时不打扰——提问面板/
 * 完成状态就在眼前。其余情况（后台标签、别的会话、窗口失焦）都提醒。
 */
export function shouldNotify(input: ShouldNotifyInput): boolean {
	if (!input.enabled || input.permission !== "granted") return false;
	if (input.pageVisible && input.pageFocused && input.activeSessionId === input.alertSessionId) return false;
	return true;
}

/* ---------- 发出通知 ---------- */

export interface NotificationLike {
	onclick: ((event: Event) => void) | null;
	close(): void;
}

export type NotificationFactory = (title: string, options: NotificationOptions) => NotificationLike;

const defaultFactory: NotificationFactory = (title, options) => new Notification(title, options);

export interface ShowNotificationInput {
	readonly alert: SessionAlert;
	/** 提问原文（已知时），拼进正文让用户不点开也知道问什么。 */
	readonly detail?: string;
	readonly body: string;
	readonly onOpen: (sessionId: string) => void;
	readonly createNotification?: NotificationFactory;
	readonly focusWindow?: () => void;
}

/**
 * tag 按会话+类型去重：同一会话重复提问替换旧通知而不是叠一串。
 * 点击聚焦窗口并打开对应会话。返回通知对象供调用方在会话被打开/
 * 问题解决时主动收回；不支持或构造失败返回 undefined。
 */
export function showSessionNotification(input: ShowNotificationInput): NotificationLike | undefined {
	const create = input.createNotification ?? (typeof Notification === "undefined" ? undefined : defaultFactory);
	if (!create) return undefined;
	const body = input.detail ? `${input.body}：${input.detail.slice(0, 160)}` : input.body;
	let notification: NotificationLike;
	try {
		notification = create(input.alert.title, {
			body,
			tag: `centfox-web-${input.alert.sessionId}-${input.alert.kind}`,
			icon: "/icon-192.png",
		});
	} catch {
		// 部分移动浏览器构造 Notification 会抛（要求走 SW），静默降级。
		return undefined;
	}
	notification.onclick = () => {
		(input.focusWindow ?? (() => window.focus()))();
		input.onOpen(input.alert.sessionId);
		notification.close();
	};
	return notification;
}
