import { REMOTE_PROTOCOL_VERSION } from "@centfox/remote-control";
import { REMOTE_DESKTOP_WEBSOCKET_PROTOCOL } from "@centfox/remote-desktop/protocol";
import {
	inviteWriterToken,
	pairingSecretFromHeaders,
	parseDesktopRoute,
	parseInviteRoute,
	parseRelayRoute,
	sha256,
} from "./auth.js";
import { relayInfo, relayWarn } from "./relay-log.js";
import { RemoteDesktopRoom } from "./remote-desktop-room.js";
import { RemoteInviteBox } from "./remote-invite-box.js";
import { RemotePairRoom } from "./remote-pair-room.js";
import { handleTurnCredentials, type TurnEnv } from "./turn-credentials.js";

interface Env extends TurnEnv {
	readonly REMOTE_PAIR_ROOM: DurableObjectNamespace<RemotePairRoom>;
	readonly REMOTE_DESKTOP_ROOM: DurableObjectNamespace<RemoteDesktopRoom>;
	readonly REMOTE_INVITE_BOX: DurableObjectNamespace<RemoteInviteBox>;
}

/** A sealed invite is a few hundred bytes; anything much larger is not one. */
const MAX_INVITE_BODY_BYTES = 16_384;

const securityHeaders = {
	"Cache-Control": "no-store",
	"X-Content-Type-Options": "nosniff",
	// 功能域不参与搜索收录（域名收敛 SEO 口径）。
	"X-Robots-Tag": "noindex, nofollow",
} as const;

/**
 * Web 远程控制客户端（app.centfox.aicentos.com，旧 app.aicentos.com 兼容期保留）要跨域读 invite 信箱与 /health；
 * 信箱内容是密文、凭连接码寻址，放行这两个 origin 不扩大信任面。
 * localhost 任意端口供本地开发。WebSocket 路由不受 CORS 约束，不加。
 */
const CORS_ALLOWED_ORIGINS = new Set([
	"https://app.centfox.aicentos.com",
	"https://app.aicentos.com",
	"https://centfox-web.pages.dev",
]);
const CORS_LOCAL_ORIGIN = /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/;

function corsHeaders(request: Request): Record<string, string> {
	const origin = request.headers.get("Origin");
	if (!origin || (!CORS_ALLOWED_ORIGINS.has(origin) && !CORS_LOCAL_ORIGIN.test(origin))) return {};
	return {
		"Access-Control-Allow-Origin": origin,
		"Access-Control-Allow-Methods": "GET, PUT, DELETE, OPTIONS",
		"Access-Control-Allow-Headers": "Content-Type, X-Centfox-Invite-Token, X-Vetta-Invite-Token",
		"Access-Control-Max-Age": "86400",
		Vary: "Origin",
	};
}

function withCors(request: Request, response: Response): Response {
	const headers = corsHeaders(request);
	if (Object.keys(headers).length === 0) return response;
	const merged = new Headers(response.headers);
	for (const [name, value] of Object.entries(headers)) merged.set(name, value);
	return new Response(response.body, { status: response.status, headers: merged });
}

export { RemoteDesktopRoom, RemoteInviteBox, RemotePairRoom };

export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		const url = new URL(request.url);
		if (url.pathname === "/health") {
			if (request.method === "OPTIONS") return withCors(request, new Response(null, { status: 204 }));
			if (request.method === "GET") {
				return withCors(request, json({ status: "ok", protocolVersion: REMOTE_PROTOCOL_VERSION }));
			}
		}
		if (url.pathname === "/v2/turn-credentials") {
			if (request.method === "OPTIONS") return withCors(request, new Response(null, { status: 204 }));
			if (request.method !== "GET") return withCors(request, json({ error: "method_not_allowed" }, 405));
			const { status, body } = await handleTurnCredentials(request, env);
			return withCors(request, json(body, status));
		}
		const inviteRoute = parseInviteRoute(url.pathname);
		if (inviteRoute) {
			if (request.method === "OPTIONS") return withCors(request, new Response(null, { status: 204 }));
			return withCors(request, await handleInvite(request, env, inviteRoute.boxId));
		}
		const controlRoute = parseRelayRoute(url.pathname);
		const desktopRoute = parseDesktopRoute(url.pathname);
		const route = controlRoute ?? desktopRoute;
		if (!route) return json({ error: "not_found" }, 404);
		if (request.method !== "GET" || request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
			return json({ error: "websocket_upgrade_required" }, 426);
		}
		const requiredProtocol = desktopRoute ? REMOTE_DESKTOP_WEBSOCKET_PROTOCOL : undefined;
		const credentials = pairingSecretFromHeaders(request.headers, requiredProtocol);
		if (!credentials) {
			relayWarn("upgrade_rejected", { role: route.role, reason: "missing_pairing_protocol" });
			return json({ error: "unauthorized" }, 401);
		}
		const [credentialHash, pairingHash] = await Promise.all([
			sha256(credentials.pairingSecret),
			sha256(route.pairingId),
		]);
		const roomTag = pairingHash.slice(0, 12);
		const namespace = desktopRoute ? env.REMOTE_DESKTOP_ROOM : env.REMOTE_PAIR_ROOM;
		// WebRTC signaling has no credentials of its own: the pair room, which
		// the desktop registered over the control channel, vouches for both roles.
		let preauthorized: "mobile" | "desktop" | undefined;
		if (desktopRoute) {
			const relayRole = desktopRoute.role === "viewer" ? "mobile" : "desktop";
			const authStub = env.REMOTE_PAIR_ROOM.get(env.REMOTE_PAIR_ROOM.idFromName(route.pairingId));
			const authResponse = await authStub.fetch(
				new Request("https://remote-pair-room.internal/authorize", {
					method: "POST",
					headers: { "X-Centfox-Relay-Role": relayRole, "X-Centfox-Credential-Hash": credentialHash },
				}),
			);
			if (!authResponse.ok) {
				relayWarn("upgrade_rejected", { role: route.role, reason: "not_registered_or_invalid" });
				return json({ error: "unauthorized" }, 401);
			}
			preauthorized = relayRole;
		}
		const id = namespace.idFromName(route.pairingId);
		const stub = namespace.get(id);
		const internalRequest = new Request("https://remote-pair-room.internal/connect", {
			headers: {
				Upgrade: "websocket",
				...(desktopRoute
					? { "X-Centfox-Desktop-Role": desktopRoute.role }
					: { "X-Centfox-Relay-Role": route.role }),
				"X-Centfox-Credential-Hash": credentialHash,
				...(credentials.peerCredentialHash ? { "X-Centfox-Peer-Hash": credentials.peerCredentialHash } : {}),
				...(preauthorized ? { "X-Centfox-Preauthorized": preauthorized } : {}),
				"X-Centfox-Room-Tag": roomTag,
			},
		});
		const response = await stub.fetch(internalRequest);
		relayInfo("upgrade_completed", { roomTag, role: route.role, status: response.status });
		return response;
	},
};

/** Reading is open to whoever knows the code; writing and withdrawing need the desktop's token. */
async function handleInvite(request: Request, env: Env, boxId: string): Promise<Response> {
	if (request.method !== "GET" && request.method !== "PUT" && request.method !== "DELETE") {
		return json({ error: "method_not_allowed" }, 405);
	}
	const headers: Record<string, string> = { "X-Centfox-Box-Tag": boxId.slice(0, 8) };
	let body: string | undefined;
	if (request.method !== "GET") {
		const token = inviteWriterToken(request.headers);
		if (!token) return json({ error: "unauthorized" }, 401);
		headers["X-Centfox-Writer-Hash"] = await sha256(token);
	}
	if (request.method === "PUT") {
		const length = Number(request.headers.get("Content-Length") ?? "0");
		if (length > MAX_INVITE_BODY_BYTES) return json({ error: "too_large" }, 413);
		body = await request.text();
		if (body.length > MAX_INVITE_BODY_BYTES) return json({ error: "too_large" }, 413);
		headers["Content-Type"] = "application/json";
	}
	const stub = env.REMOTE_INVITE_BOX.get(env.REMOTE_INVITE_BOX.idFromName(boxId));
	const response = await stub.fetch(
		new Request("https://remote-invite-box.internal/invite", { method: request.method, headers, body }),
	);
	if (response.ok) return response;
	const error =
		{ 400: "invalid_invite", 401: "unauthorized", 404: "not_found", 409: "taken" }[response.status] ?? "failed";
	return json({ error }, response.status);
}

function json(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { ...securityHeaders, "Content-Type": "application/json; charset=utf-8" },
	});
}
