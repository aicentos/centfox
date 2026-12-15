import type { RemoteConnectionEvent } from "@centfox/remote-control";
import { describe, expect, it, vi } from "vitest";
import { type PairedDevice, savePairedDevice } from "../src/lib/storage";
import { AppStore } from "../src/lib/store";
import type { LinkConnection } from "../src/lib/supervisor";

const device: PairedDevice = {
	pairingId: "pairing-id-1234567890",
	mobileSecret: "mobile-secret-1234567890",
	desktopIdentityKey: "desktop-key",
	desktopName: "Mac",
	relayBaseUrl: "wss://relay.aicentos.com",
	deviceId: "web-test",
	identitySecretKey: "identity-secret",
	lastEventSequence: 0,
	remember: false,
};

class FakeConnection implements LinkConnection {
	listener: ((event: RemoteConnectionEvent) => void) | undefined;
	readonly calls: Array<{ method: string; sessionId?: string }> = [];

	onEvent(listener: (event: RemoteConnectionEvent) => void): () => void {
		this.listener = listener;
		return () => {
			this.listener = undefined;
		};
	}
	async connect(): Promise<void> {}
	async close(): Promise<void> {}
	async request(method: string, _payload?: unknown, sessionId?: string): Promise<unknown> {
		this.calls.push({ method, sessionId });
		if (method === "session.list") {
			return {
				sessions: [
					{
						id: "s1",
						projectCwd: "/p",
						projectName: "p",
						title: "t",
						updatedAt: 1,
						status: "idle",
						live: true,
					},
				],
			};
		}
		if (method === "project.list") throw new Error("remote request timed out: project.list");
		if (method === "model.list") return { models: [{ key: "m1", label: "M1" }] };
		return {};
	}
	get lastEventSequence(): number {
		return 0;
	}
}

const memoryStorage = () => {
	const map = new Map<string, string>();
	return {
		getItem: (k: string) => map.get(k) ?? null,
		setItem: (k: string, v: string) => void map.set(k, v),
		removeItem: (k: string) => void map.delete(k),
	};
};
vi.stubGlobal("window", { localStorage: memoryStorage(), sessionStorage: memoryStorage() });

describe("AppStore refreshAfterOnline", () => {
	it("project.list 超时不拖垮会话列表，model.list 借会话拉取", async () => {
		const connection = new FakeConnection();
		const store = new AppStore({ createConnection: () => connection });
		store.pair(device);
		connection.listener?.({ type: "state", state: "online" });
		await vi.waitFor(() => expect(store.getState().sessionsLoaded).toBe(true));
		await vi.waitFor(() => expect(store.getState().models).toHaveLength(1));
		expect(store.getState().sessions.map((s) => s.id)).toEqual(["s1"]);
		expect(store.getState().notice).toMatchObject({ kind: "timeout" });
		expect(store.getState().notice?.detail).toContain("project.list");
		expect(connection.calls.map((c) => c.method)).toEqual(["session.list", "project.list", "model.list"]);
		expect(connection.calls[2].sessionId).toBe("s1");
	});
});

describe("AppStore 多标签选举集成", () => {
	/** 假选举：手动驱动角色变化，记录 store 的接管/停止调用。 */
	class FakeElection {
		started = false;
		takeovers = 0;
		stoppedWith: Array<string | undefined> = [];
		constructor(readonly callbacks: { onRoleChange: (role: string) => void; onUnpaired: () => void }) {}
		start(): void {
			this.started = true;
			this.callbacks.onRoleChange("electing");
		}
		stop(notify?: string): void {
			this.stoppedWith.push(notify);
			this.callbacks.onRoleChange("none");
		}
		takeover(): void {
			this.takeovers += 1;
		}
		wake(): void {}
		emit(role: string): void {
			this.callbacks.onRoleChange(role);
		}
	}

	function makeStore() {
		const connections: FakeConnection[] = [];
		let election: FakeElection | undefined;
		const store = new AppStore({
			createConnection: () => {
				const connection = new FakeConnection();
				connections.push(connection);
				return connection;
			},
			// 测试替身只实现 store 用到的选举面。
			createTabElection: (_pairingId, callbacks) => {
				election = new FakeElection(callbacks as never);
				return election as never;
			},
		});
		return { store, connections, election: () => election as FakeElection };
	}

	it("次标签不启动 supervisor，晋升后才连接，一键接管转发选举", () => {
		const { store, connections, election } = makeStore();
		store.pair({ ...device, remember: true });
		expect(store.getState().tabRole).toBe("electing");
		election().emit("follower");
		expect(store.getState().tabRole).toBe("follower");
		expect(connections).toHaveLength(0);
		// 次标签回前台重连不抢连接。
		store.reconnectNow();
		expect(connections).toHaveLength(0);

		store.takeoverTab();
		expect(election().takeovers).toBe(1);
		election().emit("leader");
		expect(store.getState().tabRole).toBe("leader");
		expect(connections).toHaveLength(1);

		// 被接管让位：停 supervisor 回次标签。
		election().emit("follower");
		expect(store.getState().tabRole).toBe("follower");
		expect(store.getState().link.status).toBe("idle");
	});

	it("晋升时重读存储的事件序号与配对变更", () => {
		const { store, connections, election } = makeStore();
		store.pair({ ...device, remember: true, lastEventSequence: 1 });
		election().emit("follower");
		// 主标签期间推进序号并落盘（同浏览器共享 localStorage）。
		savePairedDevice({ ...device, remember: true, lastEventSequence: 99 });
		election().emit("leader");
		expect(store.getState().device?.lastEventSequence).toBe(99);
		expect(connections).toHaveLength(1);
	});

	it("解除配对广播 unpaired；收到远端 unpaired 同步回未配对", () => {
		const { store, election } = makeStore();
		store.pair({ ...device, remember: true });
		election().emit("leader");
		store.unpair();
		expect(election().stoppedWith).toEqual(["unpaired"]);
		expect(store.getState().device).toBeUndefined();
		expect(store.getState().tabRole).toBe("none");

		const second = makeStore();
		second.store.pair({ ...device, remember: true });
		second.election().emit("follower");
		second.election().callbacks.onUnpaired();
		expect(second.store.getState().device).toBeUndefined();
		expect(second.store.getState().tabRole).toBe("none");
	});

	it("无 BroadcastChannel 时降级直连（现状单标签行为）", () => {
		const connections: FakeConnection[] = [];
		const store = new AppStore({
			createConnection: () => {
				const connection = new FakeConnection();
				connections.push(connection);
				return connection;
			},
			createTabElection: () => undefined,
		});
		store.pair(device);
		expect(store.getState().tabRole).toBe("leader");
		expect(connections).toHaveLength(1);
	});
});

describe("AppStore 发送队列与断线体验", () => {
	/** 可编程假连接：prompt 行为与各 method 失败由测试控制。 */
	class QueueConnection implements LinkConnection {
		listener: ((event: RemoteConnectionEvent) => void) | undefined;
		readonly prompts: string[] = [];
		promptError: Error | undefined;
		failMethods = new Map<string, Error>();

		onEvent(listener: (event: RemoteConnectionEvent) => void): () => void {
			this.listener = listener;
			return () => {
				this.listener = undefined;
			};
		}
		async connect(): Promise<void> {}
		async close(): Promise<void> {}
		async request(method: string, payload?: unknown): Promise<unknown> {
			const failure = this.failMethods.get(method);
			if (failure) throw failure;
			if (method === "session.list") {
				return {
					sessions: [
						{
							id: "s1",
							projectCwd: "/p",
							projectName: "p",
							title: "t",
							updatedAt: 1,
							status: "idle",
							live: true,
						},
					],
				};
			}
			if (method === "project.list") return { projects: [] };
			if (method === "model.list") return { models: [] };
			if (method === "session.history") return { entries: [], hasMore: false, state: { status: "idle" } };
			if (method === "session.prompt") {
				if (this.promptError) throw this.promptError;
				this.prompts.push((payload as { text: string }).text);
				return { accepted: true };
			}
			return {};
		}
		get lastEventSequence(): number {
			return 0;
		}
		emitOnline(): void {
			this.listener?.({ type: "state", state: "online" });
		}
		emitPeerOffline(): void {
			this.listener?.({ type: "peer-status", online: false });
		}
	}

	async function onlineStore() {
		const connection = new QueueConnection();
		const store = new AppStore({ createConnection: () => connection, createTabElection: () => undefined });
		store.pair(device);
		connection.emitOnline();
		await vi.waitFor(() => expect(store.getState().sessionsLoaded).toBe(true));
		await store.openSession("s1");
		return { store, connection };
	}

	it("离线发送排队可取消，上线后按序自动发送", async () => {
		const { store, connection } = await onlineStore();
		connection.emitPeerOffline();
		expect(store.getState().link.status).toBe("peer-offline");
		store.sendPrompt("第一条");
		store.sendPrompt("第二条");
		store.sendPrompt("取消这条");
		expect(store.getState().outbox.map((item) => item.status)).toEqual(["queued", "queued", "queued"]);
		expect(store.getState().transcript.entries).toHaveLength(3);
		const cancelId = store.getState().outbox[2].id;
		store.cancelQueuedPrompt(cancelId);
		expect(store.getState().outbox).toHaveLength(2);
		expect(store.getState().transcript.entries).toHaveLength(2);

		connection.emitOnline();
		await vi.waitFor(() => expect(store.getState().outbox).toHaveLength(0));
		expect(connection.prompts).toEqual(["第一条", "第二条"]);
	});

	it("发送超时标失败可重试，重试复用乐观条目不重复", async () => {
		const { store, connection } = await onlineStore();
		connection.promptError = new Error("remote request timed out: session.prompt");
		store.sendPrompt("跑测试");
		await vi.waitFor(() => expect(store.getState().outbox[0]?.status).toBe("failed"));
		expect(store.getState().notice).toMatchObject({ kind: "timeout" });
		expect(store.getState().transcript.entries).toHaveLength(1);

		connection.promptError = undefined;
		store.retryQueuedPrompt(store.getState().outbox[0].id);
		await vi.waitFor(() => expect(store.getState().outbox).toHaveLength(0));
		expect(connection.prompts).toEqual(["跑测试"]);
		expect(store.getState().transcript.entries).toHaveLength(1);
	});

	it("确定没送达（桌面离线）退回排队，不标失败不弹 notice", async () => {
		const { store, connection } = await onlineStore();
		connection.promptError = new Error("remote peer is offline");
		store.sendPrompt("等桌面回来");
		await vi.waitFor(() => expect(store.getState().outbox[0]?.status).toBe("queued"));
		expect(store.getState().notice).toBeUndefined();

		connection.promptError = undefined;
		connection.emitPeerOffline();
		connection.emitOnline();
		await vi.waitFor(() => expect(store.getState().outbox).toHaveLength(0));
		expect(connection.prompts).toEqual(["等桌面回来"]);
	});

	it("createSession/configureModel/abortSession 失败补 notice 且仍抛出", async () => {
		const { store, connection } = await onlineStore();
		connection.failMethods.set("session.create", new Error("link is reconnecting"));
		await expect(store.createSession()).rejects.toThrow("link is reconnecting");
		expect(store.getState().notice).toMatchObject({ kind: "link-not-ready" });

		connection.failMethods.set("session.configure", new Error("remote peer is offline"));
		await expect(store.configureModel("m1")).rejects.toThrow("offline");
		expect(store.getState().notice).toMatchObject({ kind: "peer-offline" });

		connection.failMethods.set("session.abort", new Error("remote connection closed"));
		await expect(store.abortSession()).rejects.toThrow("closed");
		expect(store.getState().notice).toMatchObject({ kind: "transport-closed" });
	});
});

describe("AppStore 文件预览门控", () => {
	it("无 fileRead 标志或无活动会话时不发 file.* 请求", async () => {
		const connection = new FakeConnection();
		const store = new AppStore({ createConnection: () => connection });
		store.pair(device);
		connection.listener?.({ type: "state", state: "online" });
		await vi.waitFor(() => expect(store.getState().sessionsLoaded).toBe(true));
		expect(store.canReadFiles).toBe(false);
		expect(await store.listFiles()).toBeUndefined();
		expect(await store.statFile("a.txt")).toBeUndefined();
		expect(await store.readFile("a.txt")).toBeUndefined();
		expect(connection.calls.some((c) => c.method.startsWith("file."))).toBe(false);
	});
});

describe("AppStore 非当前会话状态（本地通知数据源）", () => {
	it("session.input/state 把非当前会话状态与提问落到列表，resolved 清除", async () => {
		const connection = new FakeConnection();
		const store = new AppStore({ createConnection: () => connection, createTabElection: () => undefined });
		store.pair(device);
		connection.listener?.({ type: "state", state: "online" });
		await vi.waitFor(() => expect(store.getState().sessionsLoaded).toBe(true));
		expect(store.getState().sessions[0]?.status).toBe("idle");

		const emit = (name: string, payload: unknown, sequence: number) =>
			connection.listener?.({
				type: "remote-event",
				event: { type: "event", eventId: `e${sequence}`, sequence, name: name as never, sessionId: "s1", payload },
			});

		emit("session.state", { status: "running" }, 1);
		expect(store.getState().sessions[0]?.status).toBe("running");

		emit(
			"session.input",
			{
				kind: "question",
				request: { requestId: "q1", questions: [{ question: "用哪种方案？", header: "方案", options: [] }] },
			},
			2,
		);
		expect(store.getState().sessions[0]?.status).toBe("waiting_input");
		expect(store.getState().questionBySession.s1?.questions[0]?.question).toBe("用哪种方案？");
		// 不是当前会话，不弹提问面板。
		expect(store.getState().question).toBeUndefined();

		emit("session.input", { kind: "resolved", requestId: "q1" }, 3);
		expect(store.getState().questionBySession.s1).toBeUndefined();

		emit("session.state", { status: "completed" }, 4);
		expect(store.getState().sessions[0]?.status).toBe("completed");
	});
});

describe("AppStore 远程桌面订阅门控", () => {
	it("无 screen 标志不发 screen.subscribe；有标志订阅并记录状态，事件更新", async () => {
		const connection = new FakeConnection();
		const store = new AppStore({ createConnection: () => connection, createTabElection: () => undefined });
		store.pair(device);
		connection.listener?.({ type: "state", state: "online" });
		await vi.waitFor(() => expect(store.getState().sessionsLoaded).toBe(true));

		// 还没收到 device.status（或老桌面不声明 screen）：绝不发这个 method。
		expect(await store.subscribeScreen(true)).toBeUndefined();
		expect(connection.calls.some((c) => c.method === "screen.subscribe")).toBe(false);

		connection.listener?.({
			type: "remote-event",
			event: {
				type: "event",
				eventId: "d1",
				sequence: 1,
				name: "device.status",
				payload: {
					deviceName: "Mac",
					lanEndpoints: [],
					relayEnabled: true,
					runningSessionCount: 0,
					screen: true,
					desktopControl: true,
				},
			},
		});
		expect(store.getState().deviceStatus?.screen).toBe(true);

		// FakeConnection 对未知 method 返回 {}，状态解析不出但请求确实发出。
		await store.subscribeScreen(true);
		expect(connection.calls.some((c) => c.method === "screen.subscribe")).toBe(true);

		connection.listener?.({
			type: "remote-event",
			event: {
				type: "event",
				eventId: "d2",
				sequence: 2,
				name: "screen.status",
				payload: { screen: "permission_denied", input: "permission_denied" },
			},
		});
		expect(store.getState().screenStatus).toEqual({ screen: "permission_denied", input: "permission_denied" });

		await store.subscribeScreen(false);
		expect(store.getState().screenStatus).toBeUndefined();
	});
});

describe("AppStore 附件发送", () => {
	class UploadConnection implements LinkConnection {
		listener: ((event: RemoteConnectionEvent) => void) | undefined;
		readonly calls: Array<{ method: string; payload?: unknown; sessionId?: string }> = [];
		uploadCounter = 0;
		promptError: Error | undefined;

		onEvent(listener: (event: RemoteConnectionEvent) => void): () => void {
			this.listener = listener;
			return () => {
				this.listener = undefined;
			};
		}
		async connect(): Promise<void> {}
		async close(): Promise<void> {}
		async request(method: string, payload?: unknown, sessionId?: string): Promise<unknown> {
			this.calls.push({ method, payload, sessionId });
			if (method === "session.list") {
				return {
					sessions: [
						{
							id: "s1",
							projectCwd: "/p",
							projectName: "p",
							title: "t",
							updatedAt: 1,
							status: "idle",
							live: true,
						},
					],
				};
			}
			if (method === "project.list") return { projects: [] };
			if (method === "model.list") return { models: [] };
			if (method === "session.history") return { entries: [], hasMore: false, state: { status: "idle" } };
			if (method === "session.upload") return { uploadId: `up-${++this.uploadCounter}` };
			if (method === "session.prompt") {
				if (this.promptError) throw this.promptError;
				return { accepted: true };
			}
			return {};
		}
		get lastEventSequence(): number {
			return 0;
		}
	}

	const attachment = {
		id: "att-1",
		kind: "image" as const,
		name: "a.png",
		mimeType: "image/png",
		size: 3,
		dataBase64: "AQID",
		previewDataUrl: "data:image/png;base64,AQID",
	};

	async function onlineUploadStore() {
		const connection = new UploadConnection();
		const store = new AppStore({ createConnection: () => connection, createTabElection: () => undefined });
		store.pair(device);
		connection.listener?.({ type: "state", state: "online" });
		await vi.waitFor(() => expect(store.getState().sessionsLoaded).toBe(true));
		await store.openSession("s1");
		connection.calls.length = 0;
		return { store, connection };
	}

	it("先逐个 upload 再 prompt 带 attachments 引用", async () => {
		const { store, connection } = await onlineUploadStore();
		store.sendPrompt("看看这张图", [attachment, { ...attachment, id: "att-2", name: "b.png" }]);
		await vi.waitFor(() => expect(store.getState().outbox).toHaveLength(0));
		expect(connection.calls.map((c) => c.method)).toEqual(["session.upload", "session.upload", "session.prompt"]);
		expect(connection.calls[0].payload).toEqual({
			kind: "image",
			name: "a.png",
			mimeType: "image/png",
			data: "AQID",
		});
		expect(connection.calls[0].sessionId).toBe("s1");
		expect(connection.calls[2].payload).toEqual({ text: "看看这张图", attachments: ["up-1", "up-2"] });
	});

	it("prompt 失败重试重新 upload 拿新 id，不复用一次性的旧 id", async () => {
		const { store, connection } = await onlineUploadStore();
		connection.promptError = new Error("remote request timed out: session.prompt");
		store.sendPrompt("看看这张图", [attachment]);
		await vi.waitFor(() => expect(store.getState().outbox[0]?.status).toBe("failed"));
		expect(store.getState().outbox[0]?.attachments).toHaveLength(1);

		connection.promptError = undefined;
		store.retryQueuedPrompt(store.getState().outbox[0].id);
		await vi.waitFor(() => expect(store.getState().outbox).toHaveLength(0));
		const prompts = connection.calls.filter((c) => c.method === "session.prompt");
		expect(prompts.map((c) => (c.payload as { attachments: string[] }).attachments)).toEqual([["up-1"], ["up-2"]]);
	});

	it("纯附件无文字不发送（桌面要求 text 非空）", async () => {
		const { store, connection } = await onlineUploadStore();
		store.sendPrompt("   ", [attachment]);
		expect(store.getState().outbox).toHaveLength(0);
		expect(connection.calls).toHaveLength(0);
	});
});

describe("AppStore session.open 超时降级", () => {
	it("open 两次超时仍拉历史展示，notice 报 timeout", async () => {
		class OpenTimeoutConnection extends FakeConnection {
			openCalls = 0;
			override async request(method: string, payload?: unknown, sessionId?: string): Promise<unknown> {
				if (method === "session.open") {
					this.openCalls += 1;
					throw new Error("remote request timed out: session.open");
				}
				if (method === "session.history") {
					return {
						entries: [{ kind: "user", id: "u1", text: "梳理架构", at: 1 }],
						hasMore: false,
						state: { status: "idle" },
					};
				}
				return super.request(method, payload, sessionId);
			}
		}
		const connection = new OpenTimeoutConnection();
		const store = new AppStore({ createConnection: () => connection, createTabElection: () => undefined });
		store.pair(device);
		connection.listener?.({ type: "state", state: "online" });
		await vi.waitFor(() => expect(store.getState().sessionsLoaded).toBe(true));
		await store.openSession("s1");
		// 幂等重试一次 + 降级拉历史：转写可见，不对着空白会话。
		expect(connection.openCalls).toBe(2);
		expect(store.getState().transcript.entries).toHaveLength(1);
		expect(store.getState().notice).toMatchObject({ kind: "timeout" });
		expect(store.getState().historyLoading).toBe(false);
	});
});
