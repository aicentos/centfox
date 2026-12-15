import { describe, expect, it, vi } from "vitest";
import { REMOTE_DESKTOP_ICE_SERVERS } from "../src/peer-types.js";
import {
	connectionKindFromStats,
	fetchRemoteIceServers,
	mergeIceServers,
	parseTurnCredentialsResponse,
	relayHttpBaseFromSignalingUrl,
} from "../src/turn.js";

const turnServer = {
	urls: ["turn:turn.cloudflare.com:3478?transport=udp", "turns:turn.cloudflare.com:443?transport=tcp"],
	username: "user",
	credential: "secret",
};

describe("parseTurnCredentialsResponse", () => {
	it("parses configured response and drops malformed servers", () => {
		const parsed = parseTurnCredentialsResponse({
			configured: true,
			iceServers: [turnServer, { urls: ["https://evil.example"] }, { urls: [] }, "junk"],
			expiresAt: 123,
		});
		expect(parsed).toEqual({ configured: true, iceServers: [turnServer], expiresAt: 123 });
	});

	it("rejects non-object and missing configured flag", () => {
		expect(parseTurnCredentialsResponse(null)).toBeUndefined();
		expect(parseTurnCredentialsResponse({ iceServers: [] })).toBeUndefined();
	});
});

describe("mergeIceServers", () => {
	it("keeps STUN first and dedupes urls", () => {
		const merged = mergeIceServers(REMOTE_DESKTOP_ICE_SERVERS, [
			{ urls: ["stun:stun.miwifi.com:3478", "turn:turn.cloudflare.com:3478"] },
		]);
		expect(merged[0]).toEqual(REMOTE_DESKTOP_ICE_SERVERS[0]);
		expect(merged[1]).toEqual({ urls: ["turn:turn.cloudflare.com:3478"] });
	});
});

describe("relayHttpBaseFromSignalingUrl", () => {
	it("converts ws/wss to http/https origin", () => {
		expect(relayHttpBaseFromSignalingUrl("wss://relay.centfox.aicentos.com/v2/desktop/x/viewer#s")).toBe(
			"https://relay.centfox.aicentos.com",
		);
		expect(relayHttpBaseFromSignalingUrl("ws://127.0.0.1:8787/v2/desktop/x/host")).toBe("http://127.0.0.1:8787");
		expect(relayHttpBaseFromSignalingUrl("not a url")).toBeUndefined();
	});
});

describe("fetchRemoteIceServers", () => {
	it("merges TURN servers when configured", async () => {
		const fetchImpl = vi.fn(async () =>
			Response.json({ configured: true, iceServers: [turnServer] }),
		) as unknown as typeof fetch;
		const servers = await fetchRemoteIceServers("https://relay.example", { fetchImpl });
		expect(fetchImpl).toHaveBeenCalledWith(
			"https://relay.example/v2/turn-credentials",
			expect.objectContaining({ signal: expect.anything() }),
		);
		expect(servers).toHaveLength(REMOTE_DESKTOP_ICE_SERVERS.length + 1);
		expect(servers.at(-1)).toEqual(turnServer);
	});

	it("degrades to STUN-only when unconfigured, failing, or unreachable", async () => {
		const unconfigured = vi.fn(async () =>
			Response.json({ configured: false, iceServers: [] }),
		) as unknown as typeof fetch;
		expect(await fetchRemoteIceServers("https://relay.example", { fetchImpl: unconfigured })).toEqual([
			...REMOTE_DESKTOP_ICE_SERVERS,
		]);

		const failing = vi.fn(async () => new Response("no", { status: 502 })) as unknown as typeof fetch;
		expect(await fetchRemoteIceServers("https://relay.example", { fetchImpl: failing })).toEqual([
			...REMOTE_DESKTOP_ICE_SERVERS,
		]);

		const unreachable = vi.fn(async () => {
			throw new Error("offline");
		}) as unknown as typeof fetch;
		expect(await fetchRemoteIceServers("https://relay.example", { fetchImpl: unreachable })).toEqual([
			...REMOTE_DESKTOP_ICE_SERVERS,
		]);

		expect(await fetchRemoteIceServers(undefined)).toEqual([...REMOTE_DESKTOP_ICE_SERVERS]);
	});
});

describe("connectionKindFromStats", () => {
	it("reports relay when either candidate is a TURN relay", () => {
		const report = new Map<string, unknown>([
			["pair", { type: "candidate-pair", state: "succeeded", localCandidateId: "l", remoteCandidateId: "r" }],
			["l", { type: "local-candidate", candidateType: "relay" }],
			["r", { type: "remote-candidate", candidateType: "srflx" }],
		]);
		expect(connectionKindFromStats(report)).toBe("relay");
	});

	it("reports direct for host/srflx and unknown without a selected pair", () => {
		const direct = new Map<string, unknown>([
			["pair", { type: "candidate-pair", nominated: true, localCandidateId: "l", remoteCandidateId: "r" }],
			["l", { type: "local-candidate", candidateType: "host" }],
			["r", { type: "remote-candidate", candidateType: "srflx" }],
		]);
		expect(connectionKindFromStats(direct)).toBe("direct");
		expect(connectionKindFromStats(new Map())).toBe("unknown");
	});
});
