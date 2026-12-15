import {
	type RemoteDeviceStatus,
	type RemoteEvent,
	type RemoteFileEntry,
	type RemoteFileInfo,
	type RemoteModelOption,
	type RemoteProjectSummary,
	type RemoteQuestionAnswer,
	type RemoteQuestionRequest,
	type RemoteScreenStatus,
	type RemoteSessionState,
	type RemoteSessionSummary,
	readDeviceStatus,
	readFileChunk,
	readFileEntries,
	readFileInfo,
	readMessageEvent,
	readModelOptions,
	readProjectSummaries,
	readQuestionRequest,
	readScreenStatus,
	readSessionState,
	readSessionSummaries,
	readSessionSummary,
	readToolEvent,
	readTranscriptEntries,
} from "@centfox/remote-control";
import type { PromptAttachmentInput } from "./attachments";
import { type ClassifiedError, classifyError } from "./errors";
import { type DownloadedFile, type FileReadProgress, readFileInChunks } from "./files";
import { clearPairedDevice, loadPairedDevice, type PairedDevice, savePairedDevice } from "./storage";
import { type LinkConnectionFactory, type LinkSnapshot, LinkSupervisor } from "./supervisor";
import { createTabLeaderElection, type TabLeaderElection, type TabRole } from "./tab-leader";
import {
	appendLocalUserMessage,
	applyMessageEvent,
	applyToolEvent,
	EMPTY_TRANSCRIPT,
	mergeHistory,
	prependHistory,
	removeLocalUserMessage,
	type TranscriptState,
} from "./transcript";

/**
 * 发送队列条目：离线/重连中也能发，先排队，上线后按序自动发送。
 * queued=等上线（确定没送达，可自动发）；sending=请求在途；
 * failed=结果未知或桌面明确拒绝，不自动重发（可能已执行），人工重试。
 * 乐观转写条目 id 为 local-<id>，重试复用同一条目不重复。
 */
export interface QueuedPrompt {
	readonly id: string;
	readonly sessionId: string;
	readonly text: string;
	/**
	 * 附件字节随队列保留：uploadId 一次性，发送失败重试必须重新
	 * upload 拿新 id，不能复用上次的。
	 */
	readonly attachments: readonly PromptAttachmentInput[];
	readonly status: "queued" | "sending" | "failed";
	readonly error?: ClassifiedError;
}

export interface AppState {
	readonly device: PairedDevice | undefined;
	/** 多标签选举角色：follower 不连 supervisor，electing 探活裁决中。 */
	readonly tabRole: TabRole;
	readonly link: LinkSnapshot;
	readonly deviceStatus: RemoteDeviceStatus | undefined;
	/** device.status 最近到达时刻（诊断：区分链路通但桌面没发状态）。 */
	readonly deviceStatusAt: number | undefined;
	readonly lastEventAt: number | undefined;
	readonly projects: readonly RemoteProjectSummary[];
	readonly sessions: readonly RemoteSessionSummary[];
	readonly sessionsLoaded: boolean;
	readonly activeSessionId: string | undefined;
	readonly sessionState: RemoteSessionState | undefined;
	readonly transcript: TranscriptState;
	readonly historyLoading: boolean;
	readonly models: readonly RemoteModelOption[];
	readonly question: RemoteQuestionRequest | undefined;
	/** 各会话待答提问（含非当前会话）：本地通知正文与侧栏状态要用。 */
	readonly questionBySession: Readonly<Record<string, RemoteQuestionRequest>>;
	/** 远程桌面状态（screen.subscribe 应答与 screen.status 事件）；未订阅为 undefined。 */
	readonly screenStatus: RemoteScreenStatus | undefined;
	/** 已分类的错误：UI 按 kind 显示人话，detail 降级诊断小字。 */
	readonly notice: ClassifiedError | undefined;
	readonly outbox: readonly QueuedPrompt[];
}

const INITIAL_STATE: AppState = {
	device: undefined,
	tabRole: "none",
	link: { status: "idle", peerOnline: false, attempt: 0 },
	deviceStatus: undefined,
	deviceStatusAt: undefined,
	lastEventAt: undefined,
	projects: [],
	sessions: [],
	sessionsLoaded: false,
	activeSessionId: undefined,
	sessionState: undefined,
	transcript: EMPTY_TRANSCRIPT,
	historyLoading: false,
	models: [],
	question: undefined,
	questionBySession: {},
	screenStatus: undefined,
	notice: undefined,
	outbox: [],
};

/**
 * 应用状态层：supervisor 管连接，这里管业务状态（会话/转写/提问/模型）。
 * 框架无关的可观察 store，React 用 useSyncExternalStore 订阅。
 *
 * 功能门控：method 白名单是断链式前向兼容——老桌面收到不认识的 method
 * 直接断链。所以只发基线 method；tool.result 等带功能标志的（见
 * device.status）必须等标志确认后才发。MVP 不用 file/screen/actions。
 */
export interface AppStoreOptions {
	readonly createConnection?: LinkConnectionFactory;
	/** 测试注入假选举；返回 undefined 表示无 BroadcastChannel，降级直连。 */
	readonly createTabElection?: (
		pairingId: string,
		callbacks: { onRoleChange: (role: TabRole) => void; onUnpaired: () => void },
	) => TabLeaderElection | undefined;
}

export class AppStore {
	private state: AppState = INITIAL_STATE;
	private readonly listeners = new Set<() => void>();
	private readonly supervisor: LinkSupervisor;
	private readonly createTabElection: NonNullable<AppStoreOptions["createTabElection"]>;
	private election: TabLeaderElection | undefined;
	private initialized = false;
	private sequenceSaveTimer: ReturnType<typeof setTimeout> | undefined;
	private wasOnline = false;
	private flushingOutbox = false;
	private queueCounter = 0;

	constructor(options?: AppStoreOptions) {
		this.createTabElection = options?.createTabElection ?? createTabLeaderElection;
		this.supervisor = new LinkSupervisor({
			onRemoteEvent: (event) => this.handleRemoteEvent(event),
			onStatus: (link) => this.handleLinkStatus(link),
			onSequence: (sequence) => this.persistSequence(sequence),
			createConnection: options?.createConnection,
		});
	}

	getState = (): AppState => this.state;

	subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	};

	/** 页面加载：有存量配对就参选主标签，胜出才连。StrictMode 双调用幂等。 */
	init(): void {
		if (this.initialized) return;
		this.initialized = true;
		const device = loadPairedDevice();
		if (device) {
			this.setState({ device });
			this.startElection(device);
		}
	}

	pair(device: PairedDevice): void {
		this.initialized = true;
		savePairedDevice(device);
		this.supervisor.stop();
		this.setState({ ...INITIAL_STATE, device });
		this.startElection(device);
	}

	unpair(): void {
		// 广播 unpaired：其他标签同步回未配对，免得次标签晋升后拿已清的
		// 凭据继续连。凭据先清再广播，收到广播的标签重读存储已是空。
		clearPairedDevice();
		this.election?.stop("unpaired");
		this.election = undefined;
		this.supervisor.stop();
		this.wasOnline = false;
		this.setState(INITIAL_STATE);
	}

	reconnectNow(): void {
		if (this.state.tabRole === "follower" || this.state.tabRole === "electing") {
			// 非主标签不抢连接；回前台只确认主标签死活，死了自动晋升。
			this.election?.wake();
			return;
		}
		this.election?.wake();
		this.supervisor.reconnectNow();
	}

	/** 次标签一键接管：请主标签让位，拿到主标签后自动连接。 */
	takeoverTab(): void {
		this.election?.takeover();
	}

	private startElection(device: PairedDevice): void {
		// 旧配对的选举先让位：旧频道次标签晋升后重读存储会发现配对已换，
		// 随之切到新配对参选（见 handleTabRole 的晋升重读）。
		this.election?.stop("bye");
		this.election = this.createTabElection(device.pairingId, {
			onRoleChange: (role) => this.handleTabRole(role),
			onUnpaired: () => this.handleRemoteUnpair(),
		});
		if (!this.election) {
			// 无 BroadcastChannel（旧浏览器）：降级现状单标签行为直连，
			// 多开仍靠 supervisor 的 4001 replaced 停重连兜底。
			this.setState({ tabRole: "leader" });
			this.supervisor.start(device);
			return;
		}
		this.election.start();
	}

	private handleTabRole(role: TabRole): void {
		if (role === "leader") {
			// 晋升时重读存储：主标签期间推进的事件序号、甚至另一标签换了
			// 配对/解除了配对，都以存储为准，不拿本标签的旧快照连。
			const stored = loadPairedDevice();
			const current = this.state.device;
			if (!current) return;
			if (!stored && current.remember) {
				this.handleRemoteUnpair();
				return;
			}
			if (stored && stored.pairingId !== current.pairingId) {
				this.supervisor.stop();
				this.setState({ ...INITIAL_STATE, device: stored });
				this.startElection(stored);
				return;
			}
			const device = stored ?? current;
			this.setState({ tabRole: "leader", device });
			this.supervisor.start(device);
			return;
		}
		// electing/follower/none：不持有连接。让位时 supervisor.stop 同步
		// 断开，选举模块随后才广播 yield，接管者连接不与本页重叠。
		this.supervisor.stop();
		this.wasOnline = false;
		this.setState({ tabRole: role });
	}

	private handleRemoteUnpair(): void {
		this.election?.stop();
		this.election = undefined;
		this.supervisor.stop();
		this.wasOnline = false;
		this.setState(INITIAL_STATE);
	}

	dismissNotice(): void {
		this.setState({ notice: undefined });
	}

	async createSession(projectCwd?: string): Promise<void> {
		try {
			const payload = await this.supervisor.request("session.create", projectCwd ? { projectCwd } : undefined);
			const session = readSessionSummary((payload as { session?: unknown } | undefined)?.session);
			if (session) {
				this.upsertSession(session);
				await this.openSession(session.id);
			}
		} catch (error) {
			// 以前被调用方 catch 吞掉无感知；补 notice 后仍抛出保持调用方语义。
			this.notice(error);
			throw error;
		}
	}

	/**
	 * 幂等读请求超时自动重试一次：桌面忙（扫目录/加载大会话）时首请求
	 * 可能只是排队，重试时桌面多半已把活干完。非超时错误不重试。
	 */
	private async requestIdempotent(
		method: "session.open" | "session.history" | "file.list" | "file.stat",
		payload: unknown,
		sessionId?: string,
	): Promise<unknown> {
		try {
			return await this.supervisor.request(method, payload, sessionId);
		} catch (error) {
			if (classifyError(error).kind !== "timeout") throw error;
			return this.supervisor.request(method, payload, sessionId);
		}
	}

	async openSession(sessionId: string): Promise<void> {
		const sameSession = this.state.activeSessionId === sessionId;
		this.setState({
			activeSessionId: sessionId,
			// 重连对齐重开同一会话时保留现有转写（含 live 流式与排队条目），
			// 历史回来后 mergeHistory 合并；切会话才清空。
			transcript: sameSession ? this.state.transcript : EMPTY_TRANSCRIPT,
			sessionState: sameSession ? this.state.sessionState : undefined,
			question: sameSession ? this.state.question : undefined,
			historyLoading: true,
		});
		try {
			const opened = await this.requestIdempotent("session.open", undefined, sessionId);
			if (this.state.activeSessionId !== sessionId) return;
			const state = readSessionState((opened as { state?: unknown } | undefined)?.state);
			this.setState({ sessionState: state, question: state.pendingQuestion });
			this.recordQuestion(sessionId, state.pendingQuestion);
			void this.supervisor
				.request("model.list", undefined, sessionId)
				.then((payload) => this.setState({ models: readModelOptions(payload) }))
				.catch(() => undefined);
		} catch (error) {
			// open 超时/失败不等于会话看不了：历史走文件读、不依赖 runtime
			// 加载，降级继续拉历史，别让用户对着空白会话干等。
			this.notice(error);
			if (this.state.activeSessionId !== sessionId) return;
		}
		try {
			await this.loadHistory(sessionId);
		} catch (error) {
			this.notice(error);
		} finally {
			if (this.state.activeSessionId === sessionId) this.setState({ historyLoading: false });
		}
	}

	async loadOlderHistory(): Promise<void> {
		const sessionId = this.state.activeSessionId;
		const first = this.state.transcript.entries[0];
		if (!sessionId || !first || this.state.historyLoading) return;
		this.setState({ historyLoading: true });
		try {
			const payload = await this.requestIdempotent("session.history", { limit: 120, before: first.id }, sessionId);
			if (this.state.activeSessionId !== sessionId) return;
			const record = payload as { hasMore?: unknown } | undefined;
			this.setState({
				transcript: prependHistory(this.state.transcript, readTranscriptEntries(payload), record?.hasMore === true),
			});
		} catch (error) {
			this.notice(error);
		} finally {
			this.setState({ historyLoading: false });
		}
	}

	/**
	 * 发送一律入队：在线立即发，离线/重连中排队等上线自动发。
	 * 乐观条目立即上屏并带排队状态；不再抛错，失败落在条目本身。
	 */
	sendPrompt(text: string, attachments: readonly PromptAttachmentInput[] = []): void {
		const sessionId = this.state.activeSessionId;
		const trimmed = text.trim();
		// 桌面 session.prompt 要求 text 非空（与移动端一致）：纯附件不发。
		if (!sessionId || !trimmed) return;
		const id = `${Date.now()}-${this.queueCounter++}`;
		this.setState({
			transcript: appendLocalUserMessage(this.state.transcript, trimmed, Date.now(), `local-${id}`),
			outbox: [...this.state.outbox, { id, sessionId, text: trimmed, attachments, status: "queued" }],
		});
		void this.flushOutbox();
	}

	/** 取消排队/放弃失败条目：队列与乐观条目一起移除。发送中不可取消。 */
	cancelQueuedPrompt(id: string): void {
		const item = this.state.outbox.find((entry) => entry.id === id);
		if (!item || item.status === "sending") return;
		this.setState({
			outbox: this.state.outbox.filter((entry) => entry.id !== id),
			transcript:
				item.sessionId === this.state.activeSessionId
					? removeLocalUserMessage(this.state.transcript, `local-${id}`)
					: this.state.transcript,
		});
	}

	/** 人工重试失败条目：复用同一乐观条目（不重复上屏），在线立即发。 */
	retryQueuedPrompt(id: string): void {
		this.setState({
			outbox: this.state.outbox.map((entry) =>
				entry.id === id && entry.status === "failed" ? { ...entry, status: "queued", error: undefined } : entry,
			),
		});
		void this.flushOutbox();
	}

	/**
	 * 按序发送队列。确定没送达（没上线/桌面离线）退回 queued 等下次
	 * 上线；结果未知（超时/断线）标 failed 停自动重发，防桌面执行两遍，
	 * 由用户看条目状态决定重试。任一条目失败即停本轮，保持顺序。
	 */
	private async flushOutbox(): Promise<void> {
		if (this.flushingOutbox || this.state.link.status !== "online") return;
		this.flushingOutbox = true;
		try {
			for (;;) {
				const next = this.state.outbox.find((entry) => entry.status === "queued");
				if (!next || this.state.link.status !== "online") return;
				this.patchOutbox(next.id, { status: "sending", error: undefined });
				try {
					// 附件逐个 upload 拿一次性 id，再随 prompt 引用。中途失败
					// 已传的 id 作废（桌面 TTL 清理），重试整批重传。
					const uploadIds: string[] = [];
					for (const attachment of next.attachments) {
						const payload = await this.supervisor.request(
							"session.upload",
							{
								kind: attachment.kind,
								name: attachment.name,
								mimeType: attachment.mimeType,
								data: attachment.dataBase64,
							},
							next.sessionId,
						);
						const uploadId = (payload as { uploadId?: unknown } | undefined)?.uploadId;
						if (typeof uploadId !== "string" || !uploadId) {
							throw new Error("session.upload did not return an uploadId");
						}
						uploadIds.push(uploadId);
					}
					await this.supervisor.request(
						"session.prompt",
						uploadIds.length > 0 ? { text: next.text, attachments: uploadIds } : { text: next.text },
						next.sessionId,
					);
					this.setState({ outbox: this.state.outbox.filter((entry) => entry.id !== next.id) });
				} catch (error) {
					const classified = classifyError(error);
					if (classified.definitelyNotSent) {
						this.patchOutbox(next.id, { status: "queued" });
					} else {
						this.patchOutbox(next.id, { status: "failed", error: classified });
						this.notice(error);
					}
					return;
				}
			}
		} finally {
			this.flushingOutbox = false;
		}
	}

	private patchOutbox(id: string, patch: Partial<QueuedPrompt>): void {
		this.setState({
			outbox: this.state.outbox.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)),
		});
	}

	async abortSession(): Promise<void> {
		const sessionId = this.state.activeSessionId;
		if (!sessionId) return;
		try {
			await this.supervisor.request("session.abort", undefined, sessionId);
		} catch (error) {
			this.notice(error);
			throw error;
		}
	}

	async configureModel(modelKey: string): Promise<void> {
		const sessionId = this.state.activeSessionId;
		if (!sessionId) return;
		try {
			const payload = await this.supervisor.request("session.configure", { modelKey }, sessionId);
			const state = readSessionState((payload as { state?: unknown } | undefined)?.state);
			this.setState({ sessionState: state });
		} catch (error) {
			this.notice(error);
			throw error;
		}
	}

	async respondQuestion(
		requestId: string,
		cancelled: boolean,
		answers: readonly RemoteQuestionAnswer[],
	): Promise<void> {
		const sessionId = this.state.activeSessionId;
		if (!sessionId) return;
		try {
			await this.supervisor.request("session.respond", { requestId, cancelled, answers }, sessionId);
		} catch (error) {
			this.notice(error);
			throw error;
		}
		if (this.state.question?.requestId === requestId) this.setState({ question: undefined });
		if (this.state.questionBySession[sessionId]?.requestId === requestId) {
			this.recordQuestion(sessionId, undefined);
		}
	}

	/** 文件预览可用：已选会话且桌面声明 fileRead。老桌面绝不发 file.*。 */
	get canReadFiles(): boolean {
		return this.state.activeSessionId !== undefined && this.state.deviceStatus?.fileRead === true;
	}

	/** 列目录；path 省略/"" 是会话工作目录本身。不可用时返回 undefined 不发请求。 */
	async listFiles(path?: string): Promise<{ path: string; entries: RemoteFileEntry[] } | undefined> {
		const sessionId = this.state.activeSessionId;
		if (!sessionId || this.state.deviceStatus?.fileRead !== true) return undefined;
		const payload = await this.requestIdempotent("file.list", path ? { path } : undefined, sessionId);
		const record = payload as { path?: unknown } | undefined;
		return {
			path: typeof record?.path === "string" ? record.path : (path ?? ""),
			entries: readFileEntries(payload),
		};
	}

	/** stat 探活：转写路径点击先走这里，不存在由调用方提示。 */
	async statFile(path: string): Promise<RemoteFileInfo | undefined> {
		const sessionId = this.state.activeSessionId;
		if (!sessionId || this.state.deviceStatus?.fileRead !== true) return undefined;
		const payload = await this.requestIdempotent("file.stat", { path }, sessionId);
		return readFileInfo(payload);
	}

	/** 分块读全文件（700KB/块、10MB 上限、进度/取消见 files.ts）。 */
	async readFile(
		path: string,
		options?: { readonly signal?: AbortSignal; readonly onProgress?: (p: FileReadProgress) => void },
	): Promise<DownloadedFile | undefined> {
		const sessionId = this.state.activeSessionId;
		if (!sessionId || this.state.deviceStatus?.fileRead !== true) return undefined;
		return readFileInChunks(
			async (payload) => readFileChunk(await this.supervisor.request("file.read", payload, sessionId)),
			path,
			options,
		);
	}

	/** 工具结果全文；老桌面无此 method，必须等 device.status 标志确认。 */
	async fetchToolResult(toolCallId: string): Promise<string | undefined> {
		const sessionId = this.state.activeSessionId;
		if (!sessionId || this.state.deviceStatus?.toolResult !== true) return undefined;
		const payload = await this.supervisor.request("tool.result", { toolCallId }, sessionId);
		const result = (payload as { result?: unknown } | undefined)?.result;
		return typeof result === "string" ? result : undefined;
	}

	/**
	 * 远程桌面订阅：桌面只在订阅期间捕获屏幕。老桌面不声明 screen
	 * 标志时绝不发这个 method（会断链），返回 undefined 由 UI 提示更新。
	 * cursor 不请求：浏览器画面里有真实光标，不需要自己画指针。
	 */
	async subscribeScreen(active: boolean): Promise<RemoteScreenStatus | undefined> {
		if (this.state.deviceStatus?.screen !== true) return undefined;
		const payload = await this.supervisor.request("screen.subscribe", { active });
		const status = readScreenStatus(payload);
		this.setState({ screenStatus: active ? status : undefined });
		return status;
	}

	private handleLinkStatus(link: LinkSnapshot): void {
		this.setState({ link });
		if (link.status === "online" && !this.wasOnline) {
			this.wasOnline = true;
			void this.refreshAfterOnline();
			// 排队消息不等列表/历史对齐完，上线即按序发出。
			void this.flushOutbox();
		} else if (link.status !== "online") {
			this.wasOnline = false;
			// 断线后桌面忘了订阅；重连后由桌面视图重新 subscribe。
			if (this.state.screenStatus) this.setState({ screenStatus: undefined });
		}
		if (link.status === "revoked") {
			// 桌面已撤销：本地凭据作废，清掉免得下次还拿它连；其他标签
			// 同步回未配对，免得次标签晋升后拿作废凭据重连。
			clearPairedDevice();
			this.election?.stop("unpaired");
			this.election = undefined;
			// 配对已撤销，排队消息永远发不出去，清队列免得误以为还会发。
			this.setState({ tabRole: "none", outbox: [] });
		}
	}

	/**
	 * 上线后拉列表：与手机端同序（先 session.list，再 project.list），
	 * 三请求独立结算——任一超时/失败不拖垮其余，session 成功先展示。
	 * model.list 桌面要求带 sessionId（借一个已有会话，与手机端同法），
	 * 无会话时跳过，打开会话后再补。
	 */
	private async refreshAfterOnline(): Promise<void> {
		let sessions: readonly RemoteSessionSummary[] = this.state.sessions;
		try {
			const payload = await this.supervisor.request("session.list", { limit: 80 });
			sessions = sortSessions(readSessionSummaries(payload));
			this.setState({ sessions, sessionsLoaded: true });
		} catch (error) {
			this.setState({ sessionsLoaded: true });
			this.notice(error);
		}
		try {
			const payload = await this.supervisor.request("project.list");
			this.setState({ projects: readProjectSummaries(payload) });
		} catch (error) {
			this.notice(error);
		}
		const borrow = sessions.find((session) => session.live) ?? sessions[0];
		if (borrow) {
			try {
				const payload = await this.supervisor.request("model.list", undefined, borrow.id);
				this.setState({ models: readModelOptions(payload) });
			} catch {
				// 模型列表失败不阻塞会话使用，打开会话时还会再拉。
			}
		}
		// 重连后把当前会话的历史与状态对齐一遍（事件重放可能有断档）。
		const active = this.state.activeSessionId;
		if (active) await this.openSession(active);
	}

	private async loadHistory(sessionId: string): Promise<void> {
		const payload = await this.requestIdempotent("session.history", { limit: 240 }, sessionId);
		if (this.state.activeSessionId !== sessionId) return;
		const record = payload as { hasMore?: unknown; state?: unknown } | undefined;
		const state = readSessionState(record?.state);
		// 合并而非整表替换：保留未落定 live、排队/失败乐观条目与本地
		// 已落定尾条（见 mergeHistory 取舍）。切回某会话时其排队条目
		// 不在当前转写里，先补回再合并，历史已包含的会被抵消。
		let transcript = this.state.transcript;
		for (const item of this.state.outbox) {
			if (item.sessionId !== sessionId) continue;
			if (!transcript.entries.some((entry) => entry.id === `local-${item.id}`)) {
				transcript = appendLocalUserMessage(transcript, item.text, Date.now(), `local-${item.id}`);
			}
		}
		this.setState({
			transcript: mergeHistory(transcript, readTranscriptEntries(payload), record?.hasMore === true),
			sessionState: state,
			question: state.pendingQuestion ?? this.state.question,
		});
		if (state.pendingQuestion) this.recordQuestion(sessionId, state.pendingQuestion);
	}

	private handleRemoteEvent(event: RemoteEvent): void {
		this.state = { ...this.state, lastEventAt: Date.now() };
		const active = this.state.activeSessionId;
		switch (event.name) {
			case "device.status": {
				const status = readDeviceStatus(event.payload);
				if (status) this.setState({ deviceStatus: status, deviceStatusAt: Date.now() });
				return;
			}
			case "session.list":
				this.setState({ sessions: sortSessions(readSessionSummaries(event.payload)), sessionsLoaded: true });
				return;
			case "session.state": {
				if (!event.sessionId) return;
				const state = readSessionState(event.payload);
				// 非当前会话的状态也落到列表：侧栏徽标与本地通知都靠它，
				// 只等 session.list 全量刷新会迟到甚至漏掉短暂的提问态。
				this.patchSessionStatus(event.sessionId, state.status);
				if (state.pendingQuestion) this.recordQuestion(event.sessionId, state.pendingQuestion);
				else if (state.status !== "waiting_input") this.recordQuestion(event.sessionId, undefined);
				if (event.sessionId === active) {
					this.setState({ sessionState: state, question: state.pendingQuestion ?? this.state.question });
				}
				return;
			}
			case "session.message": {
				if (event.sessionId !== active) return;
				const message = readMessageEvent(event.payload);
				if (message) this.setState({ transcript: applyMessageEvent(this.state.transcript, message) });
				return;
			}
			case "session.tool": {
				if (event.sessionId !== active) return;
				const tool = readToolEvent(event.payload);
				if (tool) this.setState({ transcript: applyToolEvent(this.state.transcript, tool) });
				return;
			}
			case "session.input": {
				if (!event.sessionId) return;
				const payload = event.payload as { kind?: unknown; request?: unknown; requestId?: unknown } | undefined;
				if (payload?.kind === "question") {
					const question = readQuestionRequest(payload.request);
					if (question) {
						this.recordQuestion(event.sessionId, question);
						this.patchSessionStatus(event.sessionId, "waiting_input");
						if (event.sessionId === active) this.setState({ question });
					}
				} else if (payload?.kind === "resolved") {
					if (this.state.questionBySession[event.sessionId]?.requestId === payload.requestId) {
						this.recordQuestion(event.sessionId, undefined);
					}
					if (event.sessionId === active && this.state.question?.requestId === payload.requestId) {
						this.setState({ question: undefined });
					}
				}
				return;
			}
			case "screen.status": {
				const status = readScreenStatus(event.payload);
				if (status) this.setState({ screenStatus: status });
				return;
			}
			case "session.resync":
				// 事件序号断档：整表重拉，不猜中间发生了什么。
				void this.refreshAfterOnline();
				return;
			default:
				return;
		}
	}

	/** 列表里某个会话的状态就地更新；不在列表里（还没拉到）则忽略。 */
	private patchSessionStatus(sessionId: string, status: RemoteSessionSummary["status"]): void {
		if (!this.state.sessions.some((entry) => entry.id === sessionId && entry.status !== status)) return;
		this.setState({
			sessions: this.state.sessions.map((entry) => (entry.id === sessionId ? { ...entry, status } : entry)),
		});
	}

	private recordQuestion(sessionId: string, question: RemoteQuestionRequest | undefined): void {
		const current = this.state.questionBySession[sessionId];
		if (current?.requestId === question?.requestId) return;
		const next = { ...this.state.questionBySession };
		if (question) next[sessionId] = question;
		else delete next[sessionId];
		this.setState({ questionBySession: next });
	}

	private upsertSession(session: RemoteSessionSummary): void {
		const rest = this.state.sessions.filter((entry) => entry.id !== session.id);
		this.setState({ sessions: sortSessions([session, ...rest]) });
	}

	private persistSequence(sequence: number): void {
		const device = this.state.device;
		if (!device || sequence <= device.lastEventSequence) return;
		const updated = { ...device, lastEventSequence: sequence };
		this.state = { ...this.state, device: updated };
		// 流式事件很密，落盘节流到 1s 一次；丢最后一小段只多重放几条。
		if (this.sequenceSaveTimer) return;
		this.sequenceSaveTimer = setTimeout(() => {
			this.sequenceSaveTimer = undefined;
			if (this.state.device) savePairedDevice(this.state.device);
		}, 1_000);
	}

	private notice(error: unknown): void {
		this.setState({ notice: classifyError(error) });
	}

	private setState(patch: Partial<AppState>): void {
		this.state = { ...this.state, ...patch };
		for (const listener of this.listeners) listener();
	}
}

function sortSessions(sessions: readonly RemoteSessionSummary[]): RemoteSessionSummary[] {
	return [...sessions].sort((a, b) => {
		const pinA = a.pinnedAt ?? 0;
		const pinB = b.pinnedAt ?? 0;
		if (pinA !== pinB) return pinB - pinA;
		return b.updatedAt - a.updatedAt;
	});
}
