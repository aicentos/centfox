import { SELF } from "cloudflare:test";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { handleTurnCredentials, resetTurnCredentialsStateForTest } from "../src/turn-credentials.js";

const env = { TURN_KEY_ID: "key-id", TURN_API_TOKEN: "key-secret" };
const cfBody = {
	iceServers: [
		{ urls: ["stun:stun.cloudflare.com:3478"] },
		{
			urls: ["turn:turn.cloudflare.com:3478?transport=udp", "turns:turn.cloudflare.com:443?transport=tcp"],
			username: "user",
			credential: "secret",
		},
	],
};

function request(ip = "203.0.113.1"): Request {
	return new Request("https://relay.test/v2/turn-credentials", { headers: { "CF-Connecting-IP": ip } });
}

describe("handleTurnCredentials", () => {
	beforeEach(() => resetTurnCredentialsStateForTest());

	it("reports unconfigured without TURN secrets", async () => {
		const result = await handleTurnCredentials(request(), {});
		expect(result).toEqual({ status: 200, body: { configured: false, iceServers: [] } });
	});

	it("generates credentials from Cloudflare and caches until near expiry", async () => {
		const fetchImpl = vi.fn(async () => Response.json(cfBody, { status: 201 })) as unknown as typeof fetch;
		const first = await handleTurnCredentials(request(), env, { fetchImpl });
		expect(first.status).toBe(200);
		expect(first.body.configured).toBe(true);
		expect(first.body.iceServers).toEqual(cfBody.iceServers);
		expect(first.body.expiresAt).toBeGreaterThan(Date.now());
		expect(fetchImpl).toHaveBeenCalledWith(
			"https://rtc.live.cloudflare.com/v1/turn/keys/key-id/credentials/generate-ice-servers",
			expect.objectContaining({
				method: "POST",
				headers: expect.objectContaining({ Authorization: "Bearer key-secret" }),
				body: JSON.stringify({ ttl: 3600 }),
			}),
		);

		const second = await handleTurnCredentials(request(), env, { fetchImpl });
		expect(second.body).toEqual(first.body);
		expect(fetchImpl).toHaveBeenCalledTimes(1);
	});

	it("accepts the TURN_KEY_API_TOKEN alias", async () => {
		const fetchImpl = vi.fn(async () => Response.json(cfBody)) as unknown as typeof fetch;
		const result = await handleTurnCredentials(
			request(),
			{ TURN_KEY_ID: "key-id", TURN_KEY_API_TOKEN: "alias-secret" },
			{ fetchImpl },
		);
		expect(result.status).toBe(200);
	});

	it("returns 502 when Cloudflare fails and does not cache the failure", async () => {
		const failing = vi.fn(async () => new Response("no", { status: 500 })) as unknown as typeof fetch;
		const result = await handleTurnCredentials(request(), env, { fetchImpl: failing });
		expect(result).toEqual({
			status: 502,
			body: { configured: true, iceServers: [], error: "turn_unavailable", upstreamStatus: 500 },
		});

		const ok = vi.fn(async () => Response.json(cfBody)) as unknown as typeof fetch;
		expect((await handleTurnCredentials(request(), env, { fetchImpl: ok })).status).toBe(200);
	});

	it("trims pasted secrets and surfaces upstream 401 status", async () => {
		const fetchImpl = vi.fn(async () => Response.json(cfBody)) as unknown as typeof fetch;
		const result = await handleTurnCredentials(
			request(),
			{ TURN_KEY_ID: " key-id\n", TURN_API_TOKEN: " key-secret " },
			{ fetchImpl },
		);
		expect(result.status).toBe(200);
		expect(fetchImpl).toHaveBeenCalledWith(
			"https://rtc.live.cloudflare.com/v1/turn/keys/key-id/credentials/generate-ice-servers",
			expect.objectContaining({ headers: expect.objectContaining({ Authorization: "Bearer key-secret" }) }),
		);

		resetTurnCredentialsStateForTest();
		const unauthorized = vi.fn(async () => new Response("no", { status: 401 })) as unknown as typeof fetch;
		expect((await handleTurnCredentials(request(), env, { fetchImpl: unauthorized })).body.upstreamStatus).toBe(401);
	});

	it("rate limits per IP", async () => {
		const fetchImpl = vi.fn(async () => Response.json(cfBody)) as unknown as typeof fetch;
		for (let i = 0; i < 30; i += 1) {
			expect((await handleTurnCredentials(request(), env, { fetchImpl })).status).toBe(200);
		}
		expect((await handleTurnCredentials(request(), env, { fetchImpl })).status).toBe(429);
		expect((await handleTurnCredentials(request("203.0.113.2"), env, { fetchImpl })).status).toBe(200);
	});
});

describe("turn-credentials route", () => {
	it("serves unconfigured state with CORS for the web origin only", async () => {
		const allowed = await SELF.fetch("https://relay.test/v2/turn-credentials", {
			headers: { Origin: "https://app.centfox.aicentos.com" },
		});
		expect(allowed.status).toBe(200);
		expect(allowed.headers.get("Access-Control-Allow-Origin")).toBe("https://app.centfox.aicentos.com");
		expect(await allowed.json()).toEqual({ configured: false, iceServers: [] });

		const other = await SELF.fetch("https://relay.test/v2/turn-credentials", {
			headers: { Origin: "https://evil.example" },
		});
		expect(other.headers.get("Access-Control-Allow-Origin")).toBeNull();

		const preflight = await SELF.fetch("https://relay.test/v2/turn-credentials", {
			method: "OPTIONS",
			headers: { Origin: "http://localhost:5173" },
		});
		expect(preflight.status).toBe(204);

		const post = await SELF.fetch("https://relay.test/v2/turn-credentials", { method: "POST" });
		expect(post.status).toBe(405);
	});
});
