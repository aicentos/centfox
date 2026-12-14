/**
 * 多标签主标签选举：relay 一房间只允许一处 mobile 在线，同一浏览器开两个
 * 标签页会互相 4001 顶替。这里用 BroadcastChannel 在同源标签之间选一个
 * 主标签独占 supervisor 连接，其余标签静默待命（不连、不抢），主标签
 * 关闭/失联后自动晋升，用户也可一键接管。跨浏览器/无 BroadcastChannel
 * 时没有选举，退回 supervisor 的 4001 replaced 停重连兜底。
 *
 * 协议（频道名含 pairingId 哈希，不同配对互不串扰）：
 * - 启动/晋升先探活（probe）：已有主标签回 announce，探活者直接做次标签，
 *   后开标签不抢连接。无应答才进入 claim 轮次。
 * - claim 轮次收集窗口内的竞争 claim，tabId 字典序最小者胜——两标签同时
 *   启动、或多个次标签同时晋升时裁决确定，不双主。已确立的主标签收到
 *   claim 只回 announce（先到先得），claim 者让位。
 * - 主标签周期心跳；次标签心跳超时不直接晋升，先探活一轮：后台标签的
 *   定时器会被浏览器节流（心跳可能迟到分钟级），但 BroadcastChannel
 *   消息处理不被节流，探活应答能区分「主标签被节流」与「主标签已死」。
 * - 一键接管：次标签发 takeover，主标签让位（先回调停 supervisor，再
 *   广播 yield），接管者收到 yield 才晋升，避免两条连接重叠。主标签
 *   无应答则超时走探活/claim 晋升。
 * - 双主兜底（窗口错位等极端竞态）：主标签收到另一主标签的 announce/
 *   心跳时，leaderSince 早者胜（同刻比 tabId），晚者让位。
 *
 * 安全说明：BroadcastChannel 同源可见，频道名用 pairingId 的哈希而非
 * 明文，避免知道 pairingId 的同源页面猜名加入；但这不是安全边界——
 * 同源脚本本就能读 localStorage 里的配对凭据，伪造 takeover 不扩大
 * 权限。消息里不带任何凭据。
 */

export type TabRole = "none" | "electing" | "leader" | "follower";

/** 选举需要的频道面；测试注入假总线，生产用 BroadcastChannel 适配。 */
export interface TabChannel {
	postMessage(message: unknown): void;
	onMessage(listener: (message: unknown) => void): () => void;
	close(): void;
}

export interface TabLeaderTimers {
	setTimeout(callback: () => void, ms: number): unknown;
	clearTimeout(handle: unknown): void;
	setInterval(callback: () => void, ms: number): unknown;
	clearInterval(handle: unknown): void;
}

export interface TabLeaderOptions {
	readonly channel: TabChannel;
	readonly onRoleChange: (role: TabRole) => void;
	/** 另一标签解除了配对（凭据已清），本标签应同步回到未配对状态。 */
	readonly onUnpaired?: () => void;
	readonly tabId?: string;
	readonly now?: () => number;
	readonly timers?: TabLeaderTimers;
	readonly probeWindowMs?: number;
	readonly claimWindowMs?: number;
	readonly heartbeatMs?: number;
	readonly heartbeatTimeoutMs?: number;
	readonly takeoverTimeoutMs?: number;
}

type TabMessageType = "probe" | "claim" | "announce" | "heartbeat" | "takeover" | "yield" | "bye" | "unpaired";

interface TabMessage {
	readonly v: 1;
	readonly type: TabMessageType;
	readonly from: string;
	/** yield 的接管者。 */
	readonly to?: string;
	/** announce/heartbeat 携带的主标签确立时刻，双主裁决用。 */
	readonly leaderSince?: number;
}

const DEFAULT_PROBE_WINDOW_MS = 250;
const DEFAULT_CLAIM_WINDOW_MS = 250;
const DEFAULT_HEARTBEAT_MS = 1_000;
const DEFAULT_HEARTBEAT_TIMEOUT_MS = 3_500;
const DEFAULT_TAKEOVER_TIMEOUT_MS = 1_500;
const MAX_TAKEOVER_ATTEMPTS = 3;

/** cyrb53 双种子拼 106bit 哈希，频道名不泄露 pairingId 明文且碰撞可忽略。 */
export function tabChannelName(pairingId: string): string {
	const hash = (seed: number): string => {
		let h1 = 0xdeadbeef ^ seed;
		let h2 = 0x41c6ce57 ^ seed;
		for (let i = 0; i < pairingId.length; i++) {
			const ch = pairingId.charCodeAt(i);
			h1 = Math.imul(h1 ^ ch, 2654435761);
			h2 = Math.imul(h2 ^ ch, 1597334677);
		}
		h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
		h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
		return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0");
	};
	return `centfox-web-tab-v1-${hash(0)}${hash(0x9e3779b9)}`;
}

function randomTabId(): string {
	const bytes = new Uint8Array(8);
	crypto.getRandomValues(bytes);
	return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

const globalTimers: TabLeaderTimers = {
	setTimeout: (callback, ms) => setTimeout(callback, ms),
	clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
	setInterval: (callback, ms) => setInterval(callback, ms),
	clearInterval: (handle) => clearInterval(handle as ReturnType<typeof setInterval>),
};

type Phase = "idle" | "probe" | "claim" | "settled";

export class TabLeaderElection {
	readonly tabId: string;
	private readonly channel: TabChannel;
	private readonly options: TabLeaderOptions;
	private readonly timers: TabLeaderTimers;
	private readonly now: () => number;
	private role: TabRole = "none";
	private phase: Phase = "idle";
	private started = false;
	private suspended = false;
	private leaderId: string | undefined;
	private leaderSince = 0;
	private lastLeaderSeenAt = 0;
	private competingClaims = new Set<string>();
	private takeoverPending = false;
	private takeoverAttempts = 0;
	/** 我接管途中又有人点接管：我拿到 yield 后直接转交，不闪烁晋升。 */
	private deferredTakeoverFrom: string | undefined;
	private unsubscribe: (() => void) | undefined;
	private phaseTimer: unknown;
	private heartbeatTimer: unknown;
	private leaderTimeoutTimer: unknown;

	constructor(options: TabLeaderOptions) {
		this.options = options;
		this.channel = options.channel;
		this.tabId = options.tabId ?? randomTabId();
		this.timers = options.timers ?? globalTimers;
		this.now = options.now ?? Date.now;
	}

	get currentRole(): TabRole {
		return this.role;
	}

	get currentLeaderId(): string | undefined {
		return this.role === "leader" ? this.tabId : this.leaderId;
	}

	/** 开始选举：先探活，有主标签就做次标签，没有才 claim。幂等。 */
	start(): void {
		if (this.started && !this.suspended) return;
		this.started = true;
		this.suspended = false;
		this.unsubscribe ??= this.channel.onMessage((message) => this.handleMessage(message));
		this.setRole("electing");
		this.beginProbe();
	}

	/**
	 * 停止选举。notify="bye" 告知次标签晋升（主标签关闭/切换配对）；
	 * notify="unpaired" 告知所有标签配对已解除、同步回未配对。
	 */
	stop(notify?: "bye" | "unpaired"): void {
		if (!this.started) return;
		const wasLeader = this.role === "leader";
		// 先落停止状态再广播：次标签收到 bye 立刻探活，不能被正在关闭的
		// 自己应答成「主标签还活着」。
		this.started = false;
		this.suspended = false;
		this.clearAllTimers();
		this.unsubscribe?.();
		this.unsubscribe = undefined;
		if (notify === "unpaired") this.post({ type: "unpaired" });
		else if (notify === "bye" && wasLeader) this.post({ type: "bye" });
		this.channel.close();
		this.phase = "idle";
		this.leaderId = undefined;
		this.takeoverPending = false;
		this.setRole("none");
	}

	/** pagehide（关页或进 bfcache）：主标签先让位，次标签立刻晋升。 */
	suspend(): void {
		if (!this.started || this.suspended) return;
		const wasLeader = this.role === "leader";
		this.suspended = true;
		this.clearAllTimers();
		if (wasLeader) this.post({ type: "bye" });
		this.phase = "idle";
		this.leaderId = undefined;
		this.takeoverPending = false;
		this.setRole("electing");
	}

	/** bfcache 恢复：重新探活选举，可能已是次标签。 */
	resume(): void {
		if (!this.started || !this.suspended) return;
		this.suspended = false;
		this.setRole("electing");
		this.beginProbe();
	}

	/** 一键接管：请主标签让位；无应答超时后走探活/claim 自行晋升。 */
	takeover(): void {
		if (!this.started || this.suspended || this.role === "leader") return;
		this.takeoverPending = true;
		this.takeoverAttempts = 0;
		// 已在探活/claim 晋升途中：不打断选举，落败时凭 pending 重发接管。
		if (this.phase === "probe" || this.phase === "claim") return;
		this.sendTakeover();
	}

	/**
	 * 回到前台时调用：次标签若心跳已过期（后台定时器被节流没触发），
	 * 立刻探活确认主标签死活；主标签补发一拍心跳。
	 */
	wake(): void {
		if (!this.started || this.suspended) return;
		if (this.role === "leader") {
			this.postHeartbeat();
			return;
		}
		if (
			this.role === "follower" &&
			this.phase === "settled" &&
			this.now() - this.lastLeaderSeenAt > this.heartbeatTimeoutMs
		) {
			this.beginProbe();
		}
	}

	private get probeWindowMs(): number {
		return this.options.probeWindowMs ?? DEFAULT_PROBE_WINDOW_MS;
	}
	private get claimWindowMs(): number {
		return this.options.claimWindowMs ?? DEFAULT_CLAIM_WINDOW_MS;
	}
	private get heartbeatMs(): number {
		return this.options.heartbeatMs ?? DEFAULT_HEARTBEAT_MS;
	}
	private get heartbeatTimeoutMs(): number {
		return this.options.heartbeatTimeoutMs ?? DEFAULT_HEARTBEAT_TIMEOUT_MS;
	}
	private get takeoverTimeoutMs(): number {
		return this.options.takeoverTimeoutMs ?? DEFAULT_TAKEOVER_TIMEOUT_MS;
	}

	private beginProbe(): void {
		this.phase = "probe";
		this.clearPhaseTimer();
		this.clearLeaderTimeout();
		this.phaseTimer = this.timers.setTimeout(() => {
			this.phaseTimer = undefined;
			if (this.phase === "probe") this.beginClaim();
		}, this.probeWindowMs);
		this.post({ type: "probe" });
	}

	private beginClaim(): void {
		this.phase = "claim";
		this.competingClaims = new Set();
		this.clearPhaseTimer();
		this.phaseTimer = this.timers.setTimeout(() => {
			this.phaseTimer = undefined;
			if (this.phase !== "claim") return;
			const winner = [this.tabId, ...this.competingClaims].sort()[0];
			if (winner === this.tabId) this.becomeLeader();
			else {
				this.becomeFollower(winner);
				this.resendTakeoverIfPending();
			}
		}, this.claimWindowMs);
		this.post({ type: "claim" });
	}

	private becomeLeader(): void {
		this.clearPhaseTimer();
		this.clearLeaderTimeout();
		this.phase = "settled";
		this.leaderId = undefined;
		this.leaderSince = this.now();
		this.takeoverPending = false;
		this.deferredTakeoverFrom = undefined;
		this.setRole("leader");
		this.post({ type: "announce", leaderSince: this.leaderSince });
		this.clearHeartbeat();
		this.heartbeatTimer = this.timers.setInterval(() => this.postHeartbeat(), this.heartbeatMs);
	}

	private becomeFollower(leaderId: string): void {
		// 接管超时定时器与探活/claim 共用 phaseTimer：心跳刷新不能把它清掉，
		// 否则主标签忽略 takeover 时接管会无声卡死。探活/claim 定时器靠
		// phase 校验自废，不怕残留。
		if (!this.takeoverPending) this.clearPhaseTimer();
		this.clearHeartbeat();
		this.phase = "settled";
		this.leaderId = leaderId;
		this.lastLeaderSeenAt = this.now();
		this.setRole("follower");
		this.armLeaderTimeout();
	}

	/** 让位给指定标签：先回调（调用方停 supervisor），再广播 yield。 */
	private yieldTo(nextLeaderId: string): void {
		this.becomeFollower(nextLeaderId);
		this.post({ type: "yield", to: nextLeaderId });
	}

	private sendTakeover(): void {
		this.takeoverAttempts += 1;
		this.clearPhaseTimer();
		this.phaseTimer = this.timers.setTimeout(() => {
			this.phaseTimer = undefined;
			if (!this.takeoverPending || this.role === "leader") return;
			// 主标签无应答（已死/冻结/旧版本）：探活确认后自行晋升。
			this.beginProbe();
		}, this.takeoverTimeoutMs);
		this.post({ type: "takeover" });
	}

	private armLeaderTimeout(): void {
		this.clearLeaderTimeout();
		this.leaderTimeoutTimer = this.timers.setTimeout(() => {
			this.leaderTimeoutTimer = undefined;
			if (this.role !== "follower" || this.phase !== "settled") return;
			// 心跳超时先探活：主标签可能只是后台定时器被节流。
			this.beginProbe();
		}, this.heartbeatTimeoutMs);
	}

	private handleMessage(raw: unknown): void {
		if (!this.started || this.suspended) return;
		const message = parseTabMessage(raw);
		if (!message || message.from === this.tabId) return;
		switch (message.type) {
			case "probe":
				if (this.role === "leader") this.post({ type: "announce", leaderSince: this.leaderSince });
				return;
			case "claim":
				if (this.role === "leader") {
					// 先到先得：已确立的主标签不被 claim 抢走。
					this.post({ type: "announce", leaderSince: this.leaderSince });
				} else if (this.phase === "claim") {
					this.competingClaims.add(message.from);
				}
				// 探活期间收到 claim 不记录：对方胜出会 announce，我届时让位；
				// 记录反而可能在对方已死时把我裁决成死者的次标签。
				return;
			case "announce":
			case "heartbeat":
				this.handleLeaderSignal(message);
				return;
			case "takeover":
				if (this.role === "leader") {
					this.yieldTo(message.from);
				} else if (this.takeoverPending) {
					this.deferredTakeoverFrom = message.from;
				}
				return;
			case "yield":
				this.handleYield(message);
				return;
			case "bye":
				if (this.role === "follower" && message.from === this.leaderId) {
					this.leaderId = undefined;
					this.beginProbe();
				}
				return;
			case "unpaired":
				this.options.onUnpaired?.();
				return;
		}
	}

	private handleLeaderSignal(message: TabMessage): void {
		if (this.role === "leader") {
			// 双主兜底：确立早者胜，同刻 tabId 小者胜。
			const otherSince = message.leaderSince ?? Number.POSITIVE_INFINITY;
			const otherWins =
				otherSince < this.leaderSince || (otherSince === this.leaderSince && message.from < this.tabId);
			if (otherWins) this.yieldTo(message.from);
			else this.post({ type: "announce", leaderSince: this.leaderSince });
			return;
		}
		// 探活/claim 期间或次标签期间收到主标签信号：认它为主。
		// claim 期间收到 announce 说明已有确立主标签或竞争胜者（先到先得）。
		this.becomeFollower(message.from);
		if (message.type === "announce") {
			// 接管途中主标签还活着只是没处理 takeover（或新主刚确立）：
			// 在尝试上限内重发接管，超限放弃、安分做次标签。心跳不触发
			// 重发，免得每秒一发。
			this.resendTakeoverIfPending();
		}
	}

	private handleYield(message: TabMessage): void {
		if (!message.to || message.to === message.from) return;
		if (message.to === this.tabId) {
			if (this.role === "leader") return;
			const deferred = this.deferredTakeoverFrom;
			this.deferredTakeoverFrom = undefined;
			if (deferred && deferred !== this.tabId) {
				// 接管途中有人后点接管：直接转交给他，我保持次标签。
				this.takeoverPending = false;
				this.becomeFollower(deferred);
				this.post({ type: "yield", to: deferred });
				return;
			}
			this.becomeLeader();
			return;
		}
		if (this.role === "leader") {
			// 我已是主标签却有人让位给别人（双主残局）：以双主裁决为准，
			// 对方宣布后会走 handleLeaderSignal，这里不动作。
			return;
		}
		// 旁观让位：更新主标签认知；我若也在接管途中，待新主确立后重发。
		this.becomeFollower(message.to);
		this.resendTakeoverIfPending();
	}

	private resendTakeoverIfPending(): void {
		if (!this.takeoverPending) return;
		if (this.takeoverAttempts < MAX_TAKEOVER_ATTEMPTS) this.sendTakeover();
		else this.takeoverPending = false;
	}

	private postHeartbeat(): void {
		if (this.role === "leader") this.post({ type: "heartbeat", leaderSince: this.leaderSince });
	}

	private post(message: Omit<TabMessage, "v" | "from">): void {
		this.channel.postMessage({ v: 1, from: this.tabId, ...message } satisfies TabMessage);
	}

	private setRole(role: TabRole): void {
		if (this.role === role) return;
		this.role = role;
		this.options.onRoleChange(role);
	}

	private clearPhaseTimer(): void {
		if (this.phaseTimer !== undefined) this.timers.clearTimeout(this.phaseTimer);
		this.phaseTimer = undefined;
	}
	private clearHeartbeat(): void {
		if (this.heartbeatTimer !== undefined) this.timers.clearInterval(this.heartbeatTimer);
		this.heartbeatTimer = undefined;
	}
	private clearLeaderTimeout(): void {
		if (this.leaderTimeoutTimer !== undefined) this.timers.clearTimeout(this.leaderTimeoutTimer);
		this.leaderTimeoutTimer = undefined;
	}
	private clearAllTimers(): void {
		this.clearPhaseTimer();
		this.clearHeartbeat();
		this.clearLeaderTimeout();
	}
}

function parseTabMessage(raw: unknown): TabMessage | undefined {
	if (typeof raw !== "object" || raw === null) return undefined;
	const record = raw as Record<string, unknown>;
	if (record.v !== 1 || typeof record.from !== "string" || !record.from) return undefined;
	const type = record.type;
	if (
		type !== "probe" &&
		type !== "claim" &&
		type !== "announce" &&
		type !== "heartbeat" &&
		type !== "takeover" &&
		type !== "yield" &&
		type !== "bye" &&
		type !== "unpaired"
	) {
		return undefined;
	}
	return {
		v: 1,
		type,
		from: record.from,
		to: typeof record.to === "string" ? record.to : undefined,
		leaderSince: typeof record.leaderSince === "number" ? record.leaderSince : undefined,
	};
}

/**
 * 生产装配：BroadcastChannel 不可用（旧浏览器）返回 undefined，
 * 调用方降级为现状单标签行为（直接连，靠 4001 兜底）。
 * 同时挂 pagehide/pageshow 处理关页让位与 bfcache 恢复重选。
 */
export function createTabLeaderElection(
	pairingId: string,
	callbacks: Pick<TabLeaderOptions, "onRoleChange" | "onUnpaired">,
): TabLeaderElection | undefined {
	if (typeof BroadcastChannel === "undefined" || typeof window?.addEventListener !== "function") return undefined;
	const broadcast = new BroadcastChannel(tabChannelName(pairingId));
	const channel: TabChannel = {
		postMessage: (message) => broadcast.postMessage(message),
		onMessage: (listener) => {
			const handler = (event: MessageEvent) => listener(event.data as unknown);
			broadcast.addEventListener("message", handler);
			return () => broadcast.removeEventListener("message", handler);
		},
		close: () => broadcast.close(),
	};
	const election = new TabLeaderElection({ channel, ...callbacks });
	const onPageHide = () => election.suspend();
	const onPageShow = (event: PageTransitionEvent) => {
		if (event.persisted) election.resume();
	};
	window.addEventListener("pagehide", onPageHide);
	window.addEventListener("pageshow", onPageShow);
	const stop = election.stop.bind(election);
	election.stop = (notify) => {
		window.removeEventListener("pagehide", onPageHide);
		window.removeEventListener("pageshow", onPageShow);
		stop(notify);
	};
	return election;
}
