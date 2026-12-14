import type { RemoteConnectionEvent, RemoteEvent } from "@centfox/remote-control";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PairedDevice } from "../src/lib/storage";
import { type LinkConnection, type LinkSnapshot, LinkSupervisor } from "../src/lib/supervisor";

const device: PairedDevice = {
	pairingId: "pairing-id-1234567890",
	mobileSecret: "mobile-secret-1234567890",
	desktopIdentityKey: "desktop-key",
	desktopName: "Mac",
	relayBaseUrl: "wss://relay.aicentos.com",
	deviceId: "web-test",
	identitySecretKey: "identity-secret",
	lastEventSequence: 41,
	remember: true,
};

class FakeConnection implements LinkConnection {
	listener: ((event: RemoteConnectionEvent) => void) | undefined;
	closed = false;
	probeResult: "ok" | "fail" = "ok";
	readonly requests: string[] = [];

	constructor(readonly resumeFrom: number) {}

	onEvent(listener: (event: RemoteConnectionEvent) => void): () => void {
		this.listener = listener;
		return () => {
			this.listener = undefined;
		};
	}

	async connect(): Promise<void> {}

	async close(): Promise<void> {
		this.closed = true;
	}

	async request(method: string): Promise<unknown> {
		this.requests.push(method);
		if (method === "diagnostics.snapshot" && this.probeResult === "fail") {
			throw new Error("probe failed");
		}
		return {};
	}

	get lastEventSequence(): number {
		return this.resumeFrom;
	}

	emit(event: RemoteConnectionEvent): void {
		this.listener?.(event);
	}

	emitRemote(name: RemoteEvent["name"], sequence: number): void {
		this.emit({
			type: "remote-event",
			event: { type: "event", eventId: `e${sequence}`, sequence, name },
		});
	}
}

function harness() {
	const connections: FakeConnection[] = [];
	const statuses: LinkSnapshot[] = [];
	const sequences: number[] = [];
	const remoteEvents: RemoteEvent[] = [];
	const supervisor = new LinkSupervisor({
		onRemoteEvent: (event) => remoteEvents.push(event),
		onStatus: (snapshot) => statuses.push(snapshot),
		onSequence: (sequence) => sequences.push(sequence),
		createConnection: (_device, resumeFrom) => {
			const connection = new FakeConnection(resumeFrom);
			connections.push(connection);
			return connection;
		},
		initialBackoffMs: 1_000,
		maxBackoffMs: 4_000,
		handshakeTimeoutMs: 20_000,
		probeIntervalMs: 30_000,
	});
	return { supervisor, connections, statuses, sequences, remoteEvents };
}

describe("LinkSupervisor", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("连接上线，resume 序号从存量值开始，事件序号推进回调", async () => {
		const { supervisor, connections, sequences } = harness();
		supervisor.start(device);
		expect(connections).toHaveLength(1);
		expect(connections[0].resumeFrom).toBe(41);
		expect(supervisor.snapshot.status).toBe("connecting");
		connections[0].emit({ type: "state", state: "online" });
		expect(supervisor.snapshot.status).toBe("online");
		connections[0].emitRemote("session.list", 42);
		expect(sequences).toEqual([42]);
		supervisor.stop();
	});

	it("transport 断开后退避重连，序号不回退", async () => {
		const { supervisor, connections } = harness();
		supervisor.start(device);
		connections[0].emit({ type: "state", state: "online" });
		connections[0].emitRemote("session.list", 50);
		connections[0].emit({ type: "state", state: "reconnecting" });
		expect(supervisor.snapshot.status).toBe("reconnecting");
		expect(connections[0].closed).toBe(true);
		await vi.advanceTimersByTimeAsync(1_000);
		expect(connections).toHaveLength(2);
		expect(connections[1].resumeFrom).toBe(50);
		supervisor.stop();
	});

	it("桌面离线不拆连接，回来自动 online", async () => {
		const { supervisor, connections } = harness();
		supervisor.start(device);
		connections[0].emit({ type: "state", state: "online" });
		connections[0].emit({ type: "peer-status", online: false });
		expect(supervisor.snapshot.status).toBe("peer-offline");
		expect(connections[0].closed).toBe(false);
		connections[0].emit({ type: "state", state: "online" });
		expect(supervisor.snapshot.status).toBe("online");
		expect(connections).toHaveLength(1);
		supervisor.stop();
	});

	it("unauthorized 是终态，不再重试", async () => {
		const { supervisor, connections } = harness();
		supervisor.start(device);
		connections[0].emit({
			type: "error",
			error: { code: "unauthorized", message: "pin mismatch", retryable: false },
		});
		expect(supervisor.snapshot.status).toBe("failed");
		await vi.advanceTimersByTimeAsync(60_000);
		expect(connections).toHaveLength(1);
		supervisor.stop();
	});

	it("device.revoked 进入 revoked 终态并透传事件", async () => {
		const { supervisor, connections, remoteEvents } = harness();
		supervisor.start(device);
		connections[0].emit({ type: "state", state: "online" });
		connections[0].emitRemote("device.revoked", 42);
		expect(supervisor.snapshot.status).toBe("revoked");
		expect(remoteEvents.map((event) => event.name)).toContain("device.revoked");
		await vi.advanceTimersByTimeAsync(60_000);
		expect(connections).toHaveLength(1);
		supervisor.stop();
	});

	it("握手超时触发重连", async () => {
		const { supervisor, connections } = harness();
		supervisor.start(device);
		await vi.advanceTimersByTimeAsync(20_000);
		expect(supervisor.snapshot.status).toBe("reconnecting");
		await vi.advanceTimersByTimeAsync(1_000);
		expect(connections).toHaveLength(2);
		supervisor.stop();
	});

	it("探活连续两次失败重建连接", async () => {
		const { supervisor, connections } = harness();
		supervisor.start(device);
		connections[0].emit({ type: "state", state: "online" });
		connections[0].probeResult = "fail";
		await vi.advanceTimersByTimeAsync(30_000);
		expect(supervisor.snapshot.status).toBe("online");
		await vi.advanceTimersByTimeAsync(30_000);
		expect(supervisor.snapshot.status).toBe("reconnecting");
		supervisor.stop();
	});

	it("reconnectNow 跳过退避立即重连", async () => {
		const { supervisor, connections } = harness();
		supervisor.start(device);
		connections[0].emit({ type: "state", state: "online" });
		connections[0].emit({ type: "state", state: "reconnecting" });
		supervisor.reconnectNow();
		await vi.advanceTimersByTimeAsync(0);
		expect(connections).toHaveLength(2);
		supervisor.stop();
	});
	it("被另一处顶替（4001）停自动重连，手动 reconnectNow 才抢回", async () => {
		const { supervisor, connections } = harness();
		supervisor.start(device);
		connections[0].emit({ type: "state", state: "online" });
		connections[0].emit({
			type: "state",
			state: "reconnecting",
			closeCode: 4001,
			closeReason: "Connection replaced",
		});
		expect(supervisor.snapshot.status).toBe("replaced");
		expect(supervisor.snapshot.lastCloseCode).toBe(4001);
		await vi.advanceTimersByTimeAsync(60_000);
		expect(connections).toHaveLength(1);
		supervisor.reconnectNow();
		await vi.advanceTimersByTimeAsync(0);
		expect(connections).toHaveLength(2);
		supervisor.stop();
	});
});
