import type { WorkSurfaceScope } from "@shared/workspace/work-surface";

export interface ChatViewProps {
	onAbort: () => Promise<void>;
	onSend: (overrideText?: string) => Promise<void>;
	onSendQueued: (runtimeId: string, id: string) => Promise<void>;
	cwdOverride?: string;
}

export interface ChatViewHeaderModel {
	exportDisabled: boolean;
	exporting: boolean;
	exportTitle: string;
	panelOpen: boolean;
	panelTitle: string;
}

export interface ChatViewModel {
	cwd: string | null;
	exporting: boolean;
	exportTitle: string;
	header: ChatViewHeaderModel;
	isStreaming: boolean;
	pendingLabel?: string;
	rootClassName?: string;
	/** 对话流中仍在执行的前台 shell 命令数（只订阅计数，不订阅消息数组）。 */
	runningCommands: number;
	sessionId: string | null;
	workSurface: WorkSurfaceScope | null;
}

export interface ChatViewActions {
	finishExport: () => void;
	openExport: () => void;
	togglePanel: () => void;
}

export interface ChatViewModelResult {
	actions: ChatViewActions;
	model: ChatViewModel;
}
