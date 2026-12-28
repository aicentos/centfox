import type { PluginScheduleStatus } from "@vetta-org/plugin-sdk";

/**
 * 插件宿主服务（按插件授权的目录等）的 IPC 通道。
 *
 * 带 `sessionId` 的通道由插件经 capability session 调用，插件身份与权限在主进程核对；
 * `MANAGE_*` 由宿主自己的界面调用，按插件 id 查看和撤销。
 */
export const PLUGIN_HOST_CHANNELS = {
	FILE_GRANT_PICK: "centfox:plugin-host:file-grant:pick",
	FILE_GRANT_LIST: "centfox:plugin-host:file-grant:list",
	FILE_GRANT_RELEASE: "centfox:plugin-host:file-grant:release",
	SYSTEM_NOTIFICATION: "centfox:plugin-host:system-notification",
	SCHEDULE_REGISTER: "centfox:plugin-host:schedule:register",
	SCHEDULE_UNREGISTER: "centfox:plugin-host:schedule:unregister",
	SCHEDULE_RUN_NOW: "centfox:plugin-host:schedule:run-now",
	SCHEDULE_CANCEL: "centfox:plugin-host:schedule:cancel",
	SCHEDULE_STATUS: "centfox:plugin-host:schedule:status",
	SCHEDULE_PROGRESS: "centfox:plugin-host:schedule:progress",
	SCHEDULE_FINISH: "centfox:plugin-host:schedule:finish",
	MANAGE_SCHEDULE_LIST: "centfox:plugin-host:manage:schedule:list",
	MANAGE_SCHEDULE_SET_ENABLED: "centfox:plugin-host:manage:schedule:set-enabled",
	MANAGE_FILE_GRANT_LIST: "centfox:plugin-host:manage:file-grant:list",
	MANAGE_FILE_GRANT_REVOKE: "centfox:plugin-host:manage:file-grant:revoke",} as const;

export const PLUGIN_HOST_EVENTS = {
	FILE_GRANTS_CHANGED: "centfox:plugin-host:file-grants-changed",
	SCHEDULE_RUN: "centfox:plugin-host:schedule-run",
	SCHEDULE_ABORT: "centfox:plugin-host:schedule-abort",
	SCHEDULE_CHANGED: "centfox:plugin-host:schedule-changed",
	STORAGE_CHANGED: "centfox:plugin-host:storage-changed",} as const;

export interface PluginFileGrantsChangedEvent {
	readonly pluginId: string;
}

export interface PluginStorageChangedEvent {
	readonly pluginId: string;
	readonly revision: string;
	readonly changedPaths: readonly string[];
}

/** 主进程让注册任务的那个插件实例开始运行。 */
export interface PluginScheduleRunEvent {
	readonly sessionId: string;
	readonly taskId: string;
	readonly runId: string;
	readonly reason: "schedule" | "manual";
	readonly lastRunAt: number | null;
}

export interface PluginScheduleAbortEvent {
	readonly sessionId: string;
	readonly runId: string;
}

export interface PluginScheduleChangedEvent {
	readonly pluginId: string;
	readonly status: PluginScheduleStatus;
}

export interface PluginSystemNotificationRequest {
	readonly title: string;
	readonly message: string;
	readonly openView?: { readonly viewId: string; readonly params?: Readonly<Record<string, string>> };
}
