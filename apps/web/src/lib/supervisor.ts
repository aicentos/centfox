import {
	decodePublicKey,
	fromBase64Url,
	identityKeyPairFromSecret,
	RemoteConnection,
	type RemoteConnectionEvent,
	type RemoteEvent,
	type RemoteRequestMethod,
	relayControlUrl,
	WebSocketRemoteTransport,
} from "@centfox/remote-control";
import { webDeviceName } from "./device-name";
import type { PairedDevice } from "./storage";

/**
 * 连接 supervisor：协议包只给单条连接的状态机，退避重连、每轮新建
 * transport、resume 序号、探活都要客户端自己管（对照移动端 DesktopLink）。
 * Web 版 relay-only 一条通道，没有 LAN/P2P 候选竞速，逻辑相应简化。
 */

export type LinkStatus =
	| "idle"
	| "connecting"
	| "online"
	| "peer-offline"
	| "reconnecting"
	| "replaced"
	| "revoked"
	| "failed";

export interface LinkSnapshot {
	readonly status: LinkStatus;
	readonly peerOnline: boolean;
	readonly attempt: number;
	readonly rttMs?: number;
	readonly lastError?: string;
	/** 最近一次传输关闭的 code/reason（诊断用，如 relay 4001 Connection replaced）。 */
	readonly lastCloseCode?: number;
	readonly lastCloseReason?: string;
}

/** supervisor 需要的连接面；测试注入假连接。 */
export interface LinkConnection {
	onEvent(listener: (event: RemoteConnectionEvent) => void): () => void;
	connect(): Promise<void>;
	close(): Promise<void>;
	request(
		method: RemoteRequestMethod,
		payload?: unknown,
		sessionId?: string,
		options?: { readonly timeoutMs?: number },
	): Promise<unknown>;
	readonly lastEventSequence: number;
}

export type LinkConnectionFactory = (device: PairedDevice, resumeFrom: number) => LinkConnection;

export interface SupervisorOptions {
	readonly onRemoteEvent: (event: RemoteEvent) => void;
	readonly onStatus: (snapshot: LinkSnapshot) => void;
	/** 事件序号推进时回调，调用方持久化供下次 resume。 */
	readonly onSequence: (sequence: number) => void;
	readonly createConnection?: LinkConnectionFactory;
	readonly initialBackoffMs?: number;
	readonly maxBackoffMs?: number;
	readonly handshakeTimeoutMs?: number;
	readonly probeIntervalMs?: number;
	readonly now?: () => number;
}

const KEEPALIVE_INTERVAL_MS = 25_000;
const REQUEST_TIMEOUT_MS = 20_000;
/**
 * 桌面要扫会话目录/加载会话/转换大转写/读文件的方法：20s 在大工作区
 * 不够，超时还会让后续请求排队陪跑。给足 60s，其余保持 20s 快速失败。
 */
const SLOW_REQUEST_TIMEOUT_MS = 60_000;
const SLOW_METHODS: ReadonlySet<RemoteRequestMethod> = new Set([
	"project.list",
	"session.list",
	"session.open",
	"session.history",
	"file.list",
	"file.stat",
	"file.read",
	"tool.result",
]);

/** userAgent 可注入便于测试，默认读 navigator.userAgent 生成设备名。 */
export function createRelayConnection(device: PairedDevice, resumeFrom: number, userAgent?: string): LinkConnection {
	const transport = new WebSocketRemoteTransport(relayControlUrl(device.relayBaseUrl, device.pairingId, "mobile"), {
		pairingSecret: device.mobileSecret,
		keepaliveIntervalMs: KEEPALIVE_INTERVAL_MS,
	});
	const connection = new RemoteConnection(transport, {
		role: "mobile",
		deviceId: device.deviceId,
		deviceName: webDeviceName(userAgent),
		clientKind: "web",
		// screen: true 让桌面按需捕获（只在 screen.subscribe 期间录屏）；
		// 不声明的话桌面会为这个配对全程推流，隐私与电量都吃亏。
		capabilities: { chat: true, sessionRead: true, screen: true },
		identity: identityKeyPairFromSecret(fromBase64Url(device.identitySecretKey)),
		expectedPeerIdentityKey: decodePublicKey(device.desktopIdentityKey, "desktopIdentityKey"),
		resumeFrom,
		requestTimeoutMs: REQUEST_TIMEOUT_MS,
	});
	return {
		onEvent: (listener) => connection.onEvent(listener),
		connect: () => connection.connect(),
		close: () => connection.close(),
		request: (method, payload, sessionId, options) => connection.request(method, payload, sessionId, options),
		get lastEventSequence() {
			return connection.getSnapshot().lastEventSequence;
		},
	};
}

export class LinkSupervisor {
	private device: PairedDevice | undefined;
	private connection: LinkConnection | undefined;
	private unsubscribe: (() => void) | undefined;
	private status: LinkStatus = "idle";
	private peerOnline = false;
	private attempt = 0;
	private backoffMs: number;
	private rttMs: number | undefined;
	private lastError: string | undefined;
	private lastCloseCode: number | undefined;
	private lastCloseReason: string | undefined;
	private lastSequence = 0;
	private reconnectTimer: ReturnType<typeof setTimeout> | undefined;
	private handshakeTimer: ReturnType<typeof setTimeout> | undefined;
	private probeTimer: ReturnType<typeof setInterval> | undefined;
	private probeFailures = 0;
	private generation = 0;

	constructor(private readonly options: SupervisorOptions) {
		this.backoffMs = options.initialBackoffMs ?? 1_000;
	}

	get snapshot(): LinkSnapshot {
		return {
			status: this.status,
			peerOnline: this.peerOnline,
			attempt: this.attempt,
			rttMs: this.rttMs,
			lastError: this.lastError,
			lastCloseCode: this.lastCloseCode,
			lastCloseReason: this.lastCloseReason,
		};
	}

	get isOnline(): boolean {
		return this.status === "online";
	}

	start(device: PairedDevice): void {
		this.stop();
		this.device = device;
		this.lastSequence = device.lastEventSequence;
		this.attempt = 0;
		this.backoffMs = this.options.initialBackoffMs ?? 1_000;
		void this.connectOnce();
	}

	stop(): void {
		this.generation += 1;
		this.clearTimers();
		this.teardownConnection();
		this.device = undefined;
		this.peerOnline = false;
		this.setStatus("idle");
	}

	/** 回到前台/网络恢复时调用：不等退避，立刻重连（已在线则只探活）。 */
	reconnectNow(): void {
		if (!this.device || this.status === "revoked" || this.status === "failed") return;
		if (this.status === "replaced") {
			// 被另一个标签页/浏览器顶替后不自动抢回，用户点重连才抢。
			this.backoffMs = this.options.initialBackoffMs ?? 1_000;
			void this.connectOnce();
			return;
		}
		if (this.status === "online") {
			void this.probe();
			return;
		}
		this.backoffMs = this.options.initialBackoffMs ?? 1_000;
		if (this.reconnectTimer) {
			clearTimeout(this.reconnectTimer);
			this.reconnectTimer = undefined;
			void this.connectOnce();
		} else if (this.status === "connecting" || this.status === "peer-offline") {
			// 握手可能已僵死（休眠唤醒后 socket 半开），整条重建。
			this.teardownConnection();
			void this.connectOnce();
		}
	}

	async request(method: RemoteRequestMethod, payload?: unknown, sessionId?: string): Promise<unknown> {
		if (!this.connection || this.status !== "online") {
			throw new Error(`link is ${this.status}`);
		}
		return this.connection.request(
			method,
			payload,
			sessionId,
			SLOW_METHODS.has(method) ? { timeoutMs: SLOW_REQUEST_TIMEOUT_MS } : undefined,
		);
	}

	private async connectOnce(): Promise<void> {
		const device = this.device;
		if (!device) return;
		const generation = ++this.generation;
		this.attempt += 1;
		this.setStatus(this.attempt === 1 ? "connecting" : "reconnecting");
		const factory = this.options.createConnection ?? createRelayConnection;
		const connection = factory(device, this.lastSequence);
		this.connection = connection;
		this.unsubscribe = connection.onEvent((event) => {
			if (generation === this.generation) this.handleConnectionEvent(event);
		});
		this.armHandshakeTimeout(generation);
		try {
			await connection.connect();
		} catch (error) {
			if (generation !== this.generation) return;
			this.lastError = error instanceof Error ? error.message : String(error);
			this.scheduleReconnect(generation);
		}
	}

	private handleConnectionEvent(event: RemoteConnectionEvent): void {
		switch (event.type) {
			case "state":
				if (event.state === "online") {
					this.clearHandshakeTimer();
					this.peerOnline = true;
					this.attempt = 0;
					this.backoffMs = this.options.initialBackoffMs ?? 1_000;
					this.probeFailures = 0;
					this.setStatus("online");
					this.startProbing();
				} else if (event.state === "failed") {
					// fail() 先发 error 事件定性；这里只兜底没有 error 的失败。
					if (this.status !== "failed" && this.status !== "revoked") {
						this.scheduleReconnect(this.generation);
					}
				} else if (event.state === "reconnecting") {
					if (event.closeCode !== undefined) this.lastCloseCode = event.closeCode;
					if (event.closeReason) this.lastCloseReason = event.closeReason;
					if (event.closeCode === 4001 || event.closeReason === "Connection replaced") {
						// relay 一房间一 mobile：另一个标签页/浏览器已接管。
						// 自动重连只会互相顶替循环，停下来等用户手动抢回。
						this.clearTimers();
						this.teardownConnection();
						this.peerOnline = false;
						this.setStatus("replaced");
						return;
					}
					// transport 已断（onClose），这条连接不会自愈，新建一条。
					this.scheduleReconnect(this.generation);
				}
				return;
			case "peer-status":
				this.peerOnline = event.online;
				if (!event.online && (this.status === "online" || this.status === "connecting")) {
					// 桌面离线但 relay socket 还停着；桌面回来 relay 会重新 ack，
					// 不必拆连接。探活停掉，等 online 状态事件再恢复。
					this.stopProbing();
					this.setStatus("peer-offline");
				} else {
					this.publish();
				}
				return;
			case "remote-event": {
				const remote = event.event;
				if (remote.sequence > this.lastSequence) {
					this.lastSequence = remote.sequence;
					this.options.onSequence(remote.sequence);
				}
				if (remote.name === "device.revoked") {
					this.setStatus("revoked");
					this.clearTimers();
					this.teardownConnection();
					this.options.onRemoteEvent(remote);
					return;
				}
				this.options.onRemoteEvent(remote);
				return;
			}
			case "error": {
				this.lastError = event.error.message;
				if (event.error.code === "unauthorized" || event.error.code === "approval_rejected") {
					// 身份 pin 不符或配对已被撤销：重试不会好，停下来让用户重新配对。
					this.clearTimers();
					this.teardownConnection();
					this.setStatus("failed");
				} else {
					this.publish();
				}
				return;
			}
			default:
				return;
		}
	}

	private scheduleReconnect(generation: number): void {
		if (generation !== this.generation || !this.device) return;
		if (this.status === "revoked" || this.status === "failed" || this.status === "replaced") return;
		this.clearHandshakeTimer();
		this.stopProbing();
		this.teardownConnection();
		this.peerOnline = false;
		this.setStatus("reconnecting");
		// 抖动防多端同步重连风暴；只向下抖，首延不超退避值。
		const delay = this.backoffMs * (0.5 + Math.random() * 0.5);
		this.backoffMs = Math.min(this.options.maxBackoffMs ?? 60_000, this.backoffMs * 2);
		this.reconnectTimer = setTimeout(() => {
			this.reconnectTimer = undefined;
			void this.connectOnce();
		}, delay);
	}

	private armHandshakeTimeout(generation: number): void {
		this.clearHandshakeTimer();
		this.handshakeTimer = setTimeout(() => {
			this.handshakeTimer = undefined;
			if (generation !== this.generation) return;
			if (this.status === "connecting" || this.status === "reconnecting") {
				this.lastError = "handshake timed out";
				this.scheduleReconnect(generation);
			}
		}, this.options.handshakeTimeoutMs ?? 20_000);
	}

	private startProbing(): void {
		this.stopProbing();
		const interval = this.options.probeIntervalMs ?? 60_000;
		if (interval <= 0) return;
		this.probeTimer = setInterval(() => {
			if (this.status === "online") void this.probe();
		}, interval);
	}

	/**
	 * diagnostics.snapshot 探活（与移动端 RTT 采样同法）：桌面从内存应答，
	 * 往返即链路延迟。连续两次失败视为半开连接，整条重建。
	 */
	private async probe(): Promise<void> {
		// 后台标签页不探活：每探一次都经 relay 转发唤醒 DO，纯耗额度。
		if (typeof document !== "undefined" && document.hidden) return;
		const connection = this.connection;
		if (!connection || this.status !== "online") return;
		const startedAt = (this.options.now ?? Date.now)();
		try {
			await connection.request("diagnostics.snapshot");
			if (this.connection !== connection) return;
			this.rttMs = Math.max(0, (this.options.now ?? Date.now)() - startedAt);
			this.probeFailures = 0;
			this.publish();
		} catch {
			if (this.connection !== connection || this.status !== "online") return;
			this.probeFailures += 1;
			if (this.probeFailures >= 2) {
				this.lastError = "link probe failed";
				this.scheduleReconnect(this.generation);
			}
		}
	}

	private teardownConnection(): void {
		this.unsubscribe?.();
		this.unsubscribe = undefined;
		const connection = this.connection;
		this.connection = undefined;
		if (connection) void connection.close().catch(() => undefined);
	}

	private clearHandshakeTimer(): void {
		if (this.handshakeTimer) clearTimeout(this.handshakeTimer);
		this.handshakeTimer = undefined;
	}

	private stopProbing(): void {
		if (this.probeTimer) clearInterval(this.probeTimer);
		this.probeTimer = undefined;
	}

	private clearTimers(): void {
		this.clearHandshakeTimer();
		this.stopProbing();
		if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
		this.reconnectTimer = undefined;
	}

	private setStatus(status: LinkStatus): void {
		this.status = status;
		this.publish();
	}

	private publish(): void {
		this.options.onStatus(this.snapshot);
	}
}
