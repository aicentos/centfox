import type { RemoteConnectionEvent } from "@centfox/remote-control";
import { describe, expect, it, vi } from "vitest";
import type { PairedDevice } from "../src/lib/storage";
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
