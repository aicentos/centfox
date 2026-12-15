/// <reference lib="dom" />

import { REMOTE_DESKTOP_ICE_SERVERS } from "./peer-types.js";

/**
 * TURN 中转兜底：严格 NAT（对称 NAT、运营商 CGNAT、企业防火墙）下
 * STUN 打洞必然失败，画面只能经 TURN relay。短期凭据由 relay Worker
 * 的 /v2/turn-credentials 发放（Cloudflare Calls TURN，未配置时返回
 * configured:false）；桌面与 Web 建 PeerConnection 前拉取，失败或
 * 未配置一律降级为纯 STUN 直连，不阻塞连接。
 */

export interface TurnCredentialsResult {
	readonly configured: boolean;
	readonly iceServers: readonly RTCIceServer[];
	readonly expiresAt?: number;
}

export type RemoteConnectionKind = "direct" | "relay" | "unknown";

const DEFAULT_FETCH_TIMEOUT_MS = 3_000;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

function parseIceServer(value: unknown): RTCIceServer | undefined {
	if (!isRecord(value)) return undefined;
	const rawUrls = value.urls;
	const urls = (Array.isArray(rawUrls) ? rawUrls : [rawUrls]).filter(
		(url): url is string => typeof url === "string" && /^(?:stun|turn|turns):/.test(url),
	);
	if (urls.length === 0) return undefined;
	const server: { urls: string[]; username?: string; credential?: string } = { urls };
	if (typeof value.username === "string" && value.username) server.username = value.username;
	if (typeof value.credential === "string" && value.credential) server.credential = value.credential;
	return server;
}

/** 解析 relay /v2/turn-credentials 响应；形状不对返回 undefined（调用方降级）。 */
export function parseTurnCredentialsResponse(value: unknown): TurnCredentialsResult | undefined {
	if (!isRecord(value) || typeof value.configured !== "boolean") return undefined;
	const rawServers = Array.isArray(value.iceServers) ? value.iceServers : [value.iceServers];
	const iceServers = rawServers.map(parseIceServer).filter((server): server is RTCIceServer => server !== undefined);
	return {
		configured: value.configured,
		iceServers,
		...(typeof value.expiresAt === "number" ? { expiresAt: value.expiresAt } : {}),
	};
}

/** 现有 STUN 在前（直连优先），TURN 在后；按 urls 去重。 */
export function mergeIceServers(base: readonly RTCIceServer[], extra: readonly RTCIceServer[]): RTCIceServer[] {
	const seen = new Set<string>();
	const merged: RTCIceServer[] = [];
	for (const server of [...base, ...extra]) {
		const urls = (Array.isArray(server.urls) ? server.urls : [server.urls]).filter((url) => !seen.has(url));
		if (urls.length === 0) continue;
		for (const url of urls) seen.add(url);
		merged.push({ ...server, urls });
	}
	return merged;
}

/** 信令地址 wss://relay…/v2/desktop/… → relay 的 https origin。 */
export function relayHttpBaseFromSignalingUrl(signalingUrl: string): string | undefined {
	try {
		const url = new URL(signalingUrl);
		if (url.protocol === "wss:") url.protocol = "https:";
		else if (url.protocol === "ws:") url.protocol = "http:";
		else if (url.protocol !== "https:" && url.protocol !== "http:") return undefined;
		return url.origin;
	} catch {
		return undefined;
	}
}

export interface FetchRemoteIceServersOptions {
	readonly fetchImpl?: typeof fetch;
	readonly timeoutMs?: number;
}

/**
 * 拉取 TURN 凭据并与内置 STUN 合并。任何失败（未配置、网络、超时、
 * 响应形状不对）都返回纯 STUN 列表，调用方无需分支。
 */
export async function fetchRemoteIceServers(
	relayHttpBase: string | undefined,
	options: FetchRemoteIceServersOptions = {},
): Promise<RTCIceServer[]> {
	const fallback = [...REMOTE_DESKTOP_ICE_SERVERS];
	if (!relayHttpBase) return fallback;
	const fetchImpl = options.fetchImpl ?? fetch;
	try {
		const response = await fetchImpl(`${relayHttpBase.replace(/\/$/, "")}/v2/turn-credentials`, {
			signal: AbortSignal.timeout(options.timeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS),
		});
		if (!response.ok) return fallback;
		const parsed = parseTurnCredentialsResponse(await response.json());
		if (!parsed || !parsed.configured || parsed.iceServers.length === 0) return fallback;
		return mergeIceServers(fallback, parsed.iceServers);
	} catch {
		return fallback;
	}
}

/**
 * 从 getStats 判定实际走直连还是 TURN 中转：选中候选对任一端
 * candidateType=relay 即中转。只读类型字段，不碰地址。
 */
export function connectionKindFromStats(
	report: Iterable<readonly [string, unknown]> | ReadonlyMap<string, unknown>,
): RemoteConnectionKind {
	const entries = new Map<string, Record<string, unknown>>();
	for (const [id, value] of report) {
		if (isRecord(value)) entries.set(id, value);
	}
	for (const stats of entries.values()) {
		if (stats.type !== "candidate-pair") continue;
		if (stats.state !== "succeeded" && stats.nominated !== true && stats.selected !== true) continue;
		const local = typeof stats.localCandidateId === "string" ? entries.get(stats.localCandidateId) : undefined;
		const remote = typeof stats.remoteCandidateId === "string" ? entries.get(stats.remoteCandidateId) : undefined;
		if (local?.candidateType === "relay" || remote?.candidateType === "relay") return "relay";
		if (local || remote) return "direct";
	}
	return "unknown";
}
