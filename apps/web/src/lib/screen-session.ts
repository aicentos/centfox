import {
	connectionKindFromStats,
	fetchRemoteIceServers,
	type RemoteConnectionKind,
	type RemoteDesktopSignal,
	RemoteDesktopViewer,
	type RemoteInputCommand,
	relayHttpBaseFromSignalingUrl,
	WebSocketRemoteDesktopSignaling,
} from "@centfox/remote-desktop";

/**
 * 一次远程桌面观看的编排：连 relay viewer 信令 → 等桌面 host 的
 * offer（relay 在 host/viewer 都在线时发 peer_ready，host 才发
 * offer）→ RemoteDesktopViewer 应答 → ontrack 挂 video → 输入经
 * DataChannel 转发。
 *
 * viewer 类不暴露连接状态回调，只有 connectionState getter，所以
 * 这里轮询它判定 ICE 成败。建连前向 relay 拉 TURN 短期凭据与内置
 * STUN 合并（严格 NAT 经中转兜底）；relay 未配置 TURN 或拉取失败
 * 降级纯 STUN，对称 NAT 下仍会失败，必须如实报 ice-failed 并给
 * 重试，不假装还在连。
 *
 * 注意 relay 一房间一 viewer：连上信令即接管这个配对的画面，
 * 手机端正在看的画面会被顶掉；断开信令时 relay 也会关 host 的
 * 信令 socket，桌面会重启 host。所以只在用户明确打开桌面视图时
 * start、关闭时 close，不后台常驻。
 */

export type ScreenPhase =
	| "connecting"
	| "connected"
	| "disconnected"
	| "ice-failed"
	| "no-offer"
	| "signaling-failed"
	| "ended";

export interface ScreenViewerLike {
	acceptSignal(signal: RemoteDesktopSignal): Promise<void>;
	sendInput(message: RemoteInputCommand): Promise<void>;
	close(): void;
	readonly connectionState: RTCPeerConnectionState;
	getStats?(): Promise<RTCStatsReport>;
}

export interface ScreenSignalingLike {
	connect(handlers: { onSignal(signal: RemoteDesktopSignal): void; onClose(reason?: string): void }): Promise<void>;
	send(signal: RemoteDesktopSignal): Promise<void>;
	close(): Promise<void>;
}

export interface ScreenSessionOptions {
	/** desktopViewerUrl() 拼好的信令地址（secret 在 fragment）。 */
	readonly target: string;
	/** 即 pairingId，与桌面 host 的 sessionId 对齐。 */
	readonly sessionId: string;
	readonly onStream: (stream: MediaStream) => void;
	readonly onPhase: (phase: ScreenPhase) => void;
	/** 连通后实际走直连还是 TURN 中转（getStats 候选类型判定）。 */
	readonly onConnectionKind?: (kind: RemoteConnectionKind) => void;
	readonly createSignaling?: (target: string) => ScreenSignalingLike;
	readonly createViewer?: (
		sendSignal: (signal: RemoteDesktopSignal) => Promise<void>,
		onStream: (stream: MediaStream) => void,
		iceServers: readonly RTCIceServer[],
	) => ScreenViewerLike;
	/** 测试注入 TURN 拉取；默认向 relay /v2/turn-credentials 拉。 */
	readonly fetchIceServers?: () => Promise<readonly RTCIceServer[]>;
	/** 等 offer 的上限；host 不在线时 offer 永不到，超时报 no-offer。 */
	readonly offerTimeoutMs?: number;
	readonly pollMs?: number;
	/** disconnected 持续多久判定失败（ICE 可能自愈，先给宽限）。 */
	readonly disconnectGraceMs?: number;
	readonly now?: () => number;
}

const DEFAULT_OFFER_TIMEOUT_MS = 20_000;
const DEFAULT_POLL_MS = 500;
const DEFAULT_DISCONNECT_GRACE_MS = 10_000;

export class ScreenSession {
	private readonly signaling: ScreenSignalingLike;
	private viewer: ScreenViewerLike | undefined;
	private readonly pendingSignals: RemoteDesktopSignal[] = [];
	private kindReported = false;
	private phase: ScreenPhase = "connecting";
	private closed = false;
	private offerReceived = false;
	private inputReady = false;
	private inputProbing = false;
	private disconnectedSince: number | undefined;
	private pollTimer: ReturnType<typeof setInterval> | undefined;
	private offerTimer: ReturnType<typeof setTimeout> | undefined;
	private readonly startedAt: number;

	constructor(private readonly options: ScreenSessionOptions) {
		this.startedAt = this.now();
		this.signaling = (options.createSignaling ?? ((target) => new WebSocketRemoteDesktopSignaling(target)))(
			options.target,
		);
	}

	get currentPhase(): ScreenPhase {
		return this.phase;
	}

	/** 输入通道是否已确认打开（心跳探活成功）；未就绪时输入直接丢弃不排队。 */
	get canSendInput(): boolean {
		return this.inputReady && !this.closed;
	}

	async start(): Promise<void> {
		const iceServers = await (this.options.fetchIceServers?.() ??
			fetchRemoteIceServers(relayHttpBaseFromSignalingUrl(this.options.target)));
		if (this.closed) return;
		this.viewer = (
			this.options.createViewer ??
			((sendSignal, onStream, servers) =>
				new RemoteDesktopViewer(
					{ sessionId: this.options.sessionId, rtcConfiguration: { iceServers: [...servers] } },
					sendSignal,
					onStream,
				))
		)(
			(signal) => this.signaling.send(signal),
			(stream) => {
				if (!this.closed) this.options.onStream(stream);
			},
			iceServers,
		);
		for (const signal of this.pendingSignals.splice(0)) this.deliverSignal(signal);
		this.pollTimer = setInterval(() => this.poll(), this.options.pollMs ?? DEFAULT_POLL_MS);
		this.offerTimer = setTimeout(() => {
			if (!this.closed && !this.offerReceived && this.phase === "connecting") this.setPhase("no-offer");
		}, this.options.offerTimeoutMs ?? DEFAULT_OFFER_TIMEOUT_MS);
		try {
			await this.signaling.connect({
				onSignal: (signal) => {
					if (signal.type === "offer") this.offerReceived = true;
					if (signal.type === "end" && !this.closed) this.setPhase("ended");
					this.deliverSignal(signal);
				},
				onClose: () => {
					if (this.closed) return;
					// 已连通后信令掉线不影响 peer（画面与输入走 P2P），不打扰；
					// 还没连通就断了（被顶替/桌面离线/鉴权失败）如实报。
					if (this.phase === "connecting") this.setPhase("signaling-failed");
				},
			});
		} catch {
			if (!this.closed) this.setPhase("signaling-failed");
		}
	}

	/**
	 * 转发一条输入。通道未确认打开时丢弃：viewer.sendInput 会等通道
	 * 打开后才发，指针移动排队等开只会涌出一串过期坐标。
	 */
	sendInput(command: RemoteInputCommand): void {
		if (!this.canSendInput) return;
		void this.viewer?.sendInput(command).catch(() => {
			this.inputReady = false;
		});
	}

	close(): void {
		if (this.closed) return;
		this.closed = true;
		if (this.pollTimer) clearInterval(this.pollTimer);
		if (this.offerTimer) clearTimeout(this.offerTimer);
		this.pollTimer = undefined;
		this.offerTimer = undefined;
		try {
			this.viewer?.close();
		} catch {
			// peer 已关。
		}
		void this.signaling.close().catch(() => undefined);
	}

	private now(): number {
		return (this.options.now ?? Date.now)();
	}

	private setPhase(phase: ScreenPhase): void {
		if (this.closed || this.phase === phase) return;
		// 终态不回退：ended/ice-failed 后轮询的 connecting 不覆盖。
		if (this.phase === "ended" || this.phase === "ice-failed") return;
		this.phase = phase;
		this.options.onPhase(phase);
	}

	private deliverSignal(signal: RemoteDesktopSignal): void {
		if (!this.viewer) {
			this.pendingSignals.push(signal);
			return;
		}
		void this.viewer.acceptSignal(signal).catch(() => {
			if (!this.closed && this.phase === "connecting") this.setPhase("signaling-failed");
		});
	}

	private poll(): void {
		if (this.closed || !this.viewer) return;
		const state = this.viewer.connectionState;
		if (state === "connected") {
			this.disconnectedSince = undefined;
			this.setPhase("connected");
			this.reportConnectionKind();
			this.probeInput();
			return;
		}
		if (state === "failed") {
			this.inputReady = false;
			this.setPhase("ice-failed");
			return;
		}
		if (state === "closed") {
			this.inputReady = false;
			if (this.phase === "connected" || this.phase === "disconnected") this.setPhase("ended");
			return;
		}
		if (state === "disconnected") {
			this.disconnectedSince ??= this.now();
			if (this.phase === "connected") this.setPhase("disconnected");
			if (this.now() - this.disconnectedSince > (this.options.disconnectGraceMs ?? DEFAULT_DISCONNECT_GRACE_MS)) {
				this.inputReady = false;
				this.setPhase("ice-failed");
			}
		}
	}

	/**
	 * 输入通道打开没有回调，用一条心跳探活：sendInput 在通道打开前
	 * 一直 pending，race 超时判定未就绪，下一轮轮询再探。探活心跳
	 * 最终会在通道打开时送达，桌面忽略即可。
	 */
	private probeInput(): void {
		if (this.inputReady || this.inputProbing || this.closed || !this.viewer) return;
		this.inputProbing = true;
		const probe = this.viewer?.sendInput({ type: "heartbeat", sentAt: this.now() });
		const timeout = new Promise<"timeout">((resolve) => setTimeout(() => resolve("timeout"), 2_000));
		void Promise.race([probe.then(() => "ok" as const), timeout])
			.then((result) => {
				if (result === "ok" && !this.closed) this.inputReady = true;
			})
			.catch(() => undefined)
			.finally(() => {
				this.inputProbing = false;
			});
	}

	private reportConnectionKind(): void {
		if (this.kindReported || !this.viewer?.getStats || !this.options.onConnectionKind) return;
		this.kindReported = true;
		void this.viewer
			.getStats()
			.then((report) => {
				if (!this.closed) this.options.onConnectionKind?.(connectionKindFromStats(report));
			})
			.catch(() => undefined);
	}

	/** startedAt 供诊断/测试确认超时口径。 */
	get startedAtMs(): number {
		return this.startedAt;
	}
}
