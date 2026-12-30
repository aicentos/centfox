/** 复用宿主提供的流式语音输入；插件只驱动与订阅识别结果，不直接访问麦克风。 */
import type { PluginSpeechApi, PluginSpeechEvent, PluginSpeechStatus } from "@centfox-org/plugin-sdk";

export type HostSpeechInputStatus = PluginSpeechStatus;
export type HostSpeechInputEvent = PluginSpeechEvent;

export interface HostSpeechInputApi {
	getStatus(): Promise<HostSpeechInputStatus>;
	start(): Promise<{ sessionId: string }>;
	stop(sessionId: string): Promise<void>;
	cancel(sessionId: string): Promise<void>;
	onEvent(handler: (event: HostSpeechInputEvent) => void): () => void;
}

interface CentfoxHostWindow {
	centfox?: {
		speechInput?: HostSpeechInputApi;
	};
}

export function getHostSpeechInput(): HostSpeechInputApi | null {
	const host = (window as unknown as CentfoxHostWindow).centfox;
	return host?.speechInput ?? null;
}
