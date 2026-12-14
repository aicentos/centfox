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
		expect(store.getState().notice).toContain("project.list");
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
