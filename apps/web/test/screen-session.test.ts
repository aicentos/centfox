import type { RemoteDesktopSignal, RemoteInputCommand } from "@centfox/remote-desktop";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type ScreenPhase, ScreenSession } from "../src/lib/screen-session";

class FakeSignaling {
	handlers: { onSignal(signal: RemoteDesktopSignal): void; onClose(reason?: string): void } | undefined;
	readonly sent: RemoteDesktopSignal[] = [];
	closed = false;
	failConnect = false;

	async connect(handlers: NonNullable<FakeSignaling["handlers"]>): Promise<void> {
		if (this.failConnect) throw new Error("signaling down");
		this.handlers = handlers;
	}
	async send(signal: RemoteDesktopSignal): Promise<void> {
		this.sent.push(signal);
	}
	async close(): Promise<void> {
		this.closed = true;
	}
}

class FakeViewer {
	connectionState: RTCPeerConnectionState = "new";
	readonly accepted: RemoteDesktopSignal[] = [];
	readonly inputs: RemoteInputCommand[] = [];
	closed = false;
	/** false 时 sendInput 一直 pending，模拟输入通道还没打开。 */
	inputOpen = true;

	constructor(
		private readonly sendSignal: (signal: RemoteDesktopSignal) => Promise<void>,
		readonly onStream: (stream: MediaStream) => void,
		readonly iceServers: readonly RTCIceServer[] = [],
	) {}

	async getStats(): Promise<RTCStatsReport> {
		return new Map<string, unknown>([
			["pair", { type: "candidate-pair", state: "succeeded", localCandidateId: "l", remoteCandidateId: "r" }],
			["l", { type: "local-candidate", candidateType: "relay" }],
			["r", { type: "remote-candidate", candidateType: "srflx" }],
		]) as unknown as RTCStatsReport;
	}

	async acceptSignal(signal: RemoteDesktopSignal): Promise<void> {
		this.accepted.push(signal);
		if (signal.type === "offer") {
			await this.sendSignal({
				type: "answer",
				protocolVersion: 1,
				sessionId: signal.sessionId,
				sdp: "answer-sdp",
			});
		}
	}
	async sendInput(message: RemoteInputCommand): Promise<void> {
		if (!this.inputOpen) return new Promise<void>(() => undefined);
		this.inputs.push(message);
	}
	close(): void {
		this.closed = true;
		this.connectionState = "closed";
	}
}

function makeSession() {
	const signaling = new FakeSignaling();
	let viewer: FakeViewer | undefined;
	const phases: ScreenPhase[] = [];
	const kinds: string[] = [];
	const streams: MediaStream[] = [];
	const session = new ScreenSession({
		target: "wss://relay.example/v2/desktop/p1/viewer#pairing=s",
		sessionId: "p1",
		onStream: (stream) => streams.push(stream),
		onPhase: (phase) => phases.push(phase),
		onConnectionKind: (kind) => kinds.push(kind),
		fetchIceServers: async () => [
			{ urls: ["stun:stun.example:3478"] },
			{ urls: ["turn:turn.example:3478"], username: "u", credential: "c" },
		],
		createSignaling: () => signaling,
		createViewer: (sendSignal, onStream, iceServers) => {
			viewer = new FakeViewer(sendSignal, onStream, iceServers);
			return viewer;
		},
		offerTimeoutMs: 5_000,
		pollMs: 100,
		disconnectGraceMs: 1_000,
	});
	return { session, signaling, viewer: () => viewer as FakeViewer, phases, streams, kinds };
}

const offer: RemoteDesktopSignal = { type: "offer", protocolVersion: 1, sessionId: "p1", sdp: "offer-sdp" };

describe("ScreenSession", () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it("offer→answer→connected→输入探活后可转发，close 清理", async () => {
		const { session, signaling, viewer, phases, kinds } = makeSession();
		await session.start();
		signaling.handlers?.onSignal(offer);
		await vi.advanceTimersByTimeAsync(0);
		expect(viewer().accepted).toEqual([offer]);
		expect(viewer().iceServers).toHaveLength(2);
		expect(viewer().iceServers[1]?.urls).toEqual(["turn:turn.example:3478"]);
		expect(signaling.sent.map((signal) => signal.type)).toEqual(["answer"]);

		viewer().connectionState = "connected";
		await vi.advanceTimersByTimeAsync(100);
		expect(phases).toEqual(["connected"]);
		expect(kinds).toEqual(["relay"]);
		// 心跳探活成功后输入才放行。
		await vi.advanceTimersByTimeAsync(0);
		expect(session.canSendInput).toBe(true);
		session.sendInput({ type: "pointer.move", x: 0.5, y: 0.5 });
		await vi.advanceTimersByTimeAsync(0);
		expect(viewer().inputs.map((input) => input.type)).toEqual(["heartbeat", "pointer.move"]);

		session.close();
		expect(viewer().closed).toBe(true);
		expect(signaling.closed).toBe(true);
		expect(session.canSendInput).toBe(false);
	});

	it("输入通道没打开时输入丢弃不排队", async () => {
		const { session, signaling, viewer } = makeSession();
		await session.start();
		signaling.handlers?.onSignal(offer);
		viewer().inputOpen = false;
		viewer().connectionState = "connected";
		await vi.advanceTimersByTimeAsync(300);
		expect(session.canSendInput).toBe(false);
		session.sendInput({ type: "pointer.move", x: 0.1, y: 0.1 });
		expect(viewer().inputs).toEqual([]);
		session.close();
	});

	it("host 不在线 offer 永不到：超时报 no-offer", async () => {
		const { session, phases } = makeSession();
		await session.start();
		await vi.advanceTimersByTimeAsync(5_000);
		expect(phases).toEqual(["no-offer"]);
		session.close();
	});

	it("ICE failed 如实报 ice-failed，终态不回退", async () => {
		const { session, signaling, viewer, phases } = makeSession();
		await session.start();
		signaling.handlers?.onSignal(offer);
		viewer().connectionState = "connecting";
		await vi.advanceTimersByTimeAsync(200);
		viewer().connectionState = "failed";
		await vi.advanceTimersByTimeAsync(100);
		expect(phases).toEqual(["ice-failed"]);
		viewer().connectionState = "connected";
		await vi.advanceTimersByTimeAsync(200);
		expect(phases).toEqual(["ice-failed"]);
		session.close();
	});

	it("disconnected 超宽限判失败，宽限内恢复回 connected", async () => {
		const { session, signaling, viewer, phases } = makeSession();
		await session.start();
		signaling.handlers?.onSignal(offer);
		viewer().connectionState = "connected";
		await vi.advanceTimersByTimeAsync(100);
		viewer().connectionState = "disconnected";
		await vi.advanceTimersByTimeAsync(500);
		expect(phases).toEqual(["connected", "disconnected"]);
		viewer().connectionState = "connected";
		await vi.advanceTimersByTimeAsync(100);
		expect(phases).toEqual(["connected", "disconnected", "connected"]);

		viewer().connectionState = "disconnected";
		await vi.advanceTimersByTimeAsync(1_200);
		expect(phases.at(-1)).toBe("ice-failed");
		session.close();
	});

	it("信令连不上报 signaling-failed；连通后信令掉线不打扰", async () => {
		const first = makeSession();
		first.signaling.failConnect = true;
		await first.session.start();
		expect(first.phases).toEqual(["signaling-failed"]);
		first.session.close();

		const second = makeSession();
		await second.session.start();
		second.signaling.handlers?.onSignal(offer);
		second.viewer().connectionState = "connected";
		await vi.advanceTimersByTimeAsync(100);
		second.signaling.handlers?.onClose("relay restarted");
		expect(second.phases).toEqual(["connected"]);
		second.session.close();
	});

	it("桌面发 end 报 ended", async () => {
		const { session, signaling, phases } = makeSession();
		await session.start();
		signaling.handlers?.onSignal({ type: "end", protocolVersion: 1, sessionId: "p1", reason: "revoked" });
		expect(phases).toEqual(["ended"]);
		session.close();
	});
});
