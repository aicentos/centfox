/**
 * TURN 短期凭据发放：严格 NAT 下 WebRTC 直连打洞必然失败，画面经
 * Cloudflare Calls TURN 中转。长期 TURN key 只存在 Worker secrets
 * （TURN_KEY_ID / TURN_API_TOKEN，兼容 CF 文档的 TURN_KEY_API_TOKEN
 * 命名），客户端拿到的是 1 小时短期凭据。未配置时明确返回
 * configured:false，客户端降级纯 STUN 直连。
 *
 * 端点无鉴权（桌面/Web 建连前都要拉，配对凭据在信令通道里不在
 * 这里）：靠凭据缓存（全网共用一份到过期前）+ 按 IP 限流控制滥用
 * 面；短期凭据泄露的影响上限是 TTL 内借用 TURN 带宽。
 */

export interface TurnEnv {
	readonly TURN_KEY_ID?: string;
	readonly TURN_API_TOKEN?: string;
	readonly TURN_KEY_API_TOKEN?: string;
}

interface IceServer {
	readonly urls: string[];
	readonly username?: string;
	readonly credential?: string;
}

export interface TurnCredentialsBody {
	readonly configured: boolean;
	readonly iceServers: IceServer[];
	readonly expiresAt?: number;
	readonly error?: string;
	/** 上游 CF 状态码（仅诊断用，不含任何凭据/响应体）。 */
	readonly upstreamStatus?: number;
}

/** 上游失败时携带状态码，502 响应透出便于区分 401（secret 不对）/404（key id 不对）/5xx。 */
class TurnUpstreamError extends Error {
	constructor(readonly upstreamStatus: number) {
		super(`cloudflare turn credentials ${upstreamStatus}`);
	}
}

const CREDENTIAL_TTL_SECONDS = 3_600;
/** 过期前 5 分钟就刷新，避免客户端拿到马上过期的凭据。 */
const CACHE_REFRESH_MARGIN_MS = 5 * 60_000;
const RATE_LIMIT_PER_MINUTE = 30;

let cache: { body: TurnCredentialsBody; expiresAt: number } | undefined;
let inflight: Promise<TurnCredentialsBody> | undefined;
const rateBuckets = new Map<string, { windowStart: number; count: number }>();

/** secret 粘贴时常带首尾空格/换行，CF 会直接 401；统一 trim 后再用。 */
function trimmed(value: string | undefined): string | undefined {
	const result = value?.trim();
	return result ? result : undefined;
}

export function turnConfigured(env: TurnEnv): boolean {
	return Boolean(trimmed(env.TURN_KEY_ID) && (trimmed(env.TURN_API_TOKEN) ?? trimmed(env.TURN_KEY_API_TOKEN)));
}

function rateLimited(request: Request, now: number): boolean {
	const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
	const bucket = rateBuckets.get(ip);
	if (!bucket || now - bucket.windowStart >= 60_000) {
		rateBuckets.set(ip, { windowStart: now, count: 1 });
		if (rateBuckets.size > 10_000) rateBuckets.clear();
		return false;
	}
	bucket.count += 1;
	return bucket.count > RATE_LIMIT_PER_MINUTE;
}

function parseCloudflareIceServers(value: unknown): IceServer[] {
	if (typeof value !== "object" || value === null) return [];
	const raw = (value as Record<string, unknown>).iceServers;
	const list = Array.isArray(raw) ? raw : [raw];
	const servers: IceServer[] = [];
	for (const entry of list) {
		if (typeof entry !== "object" || entry === null) continue;
		const record = entry as Record<string, unknown>;
		const urls = (Array.isArray(record.urls) ? record.urls : [record.urls]).filter(
			(url): url is string => typeof url === "string" && /^(?:stun|turn|turns):/.test(url),
		);
		if (urls.length === 0) continue;
		servers.push({
			urls,
			...(typeof record.username === "string" ? { username: record.username } : {}),
			...(typeof record.credential === "string" ? { credential: record.credential } : {}),
		});
	}
	return servers;
}

async function generateCredentials(env: TurnEnv, fetchImpl: typeof fetch): Promise<TurnCredentialsBody> {
	const token = trimmed(env.TURN_API_TOKEN) ?? trimmed(env.TURN_KEY_API_TOKEN);
	const response = await fetchImpl(
		`https://rtc.live.cloudflare.com/v1/turn/keys/${trimmed(env.TURN_KEY_ID)}/credentials/generate-ice-servers`,
		{
			method: "POST",
			headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
			body: JSON.stringify({ ttl: CREDENTIAL_TTL_SECONDS }),
		},
	);
	if (!response.ok) throw new TurnUpstreamError(response.status);
	const iceServers = parseCloudflareIceServers(await response.json());
	if (iceServers.length === 0) throw new TurnUpstreamError(response.status);
	return { configured: true, iceServers, expiresAt: Date.now() + CREDENTIAL_TTL_SECONDS * 1_000 };
}

export interface TurnCredentialsDeps {
	readonly fetchImpl?: typeof fetch;
	readonly now?: () => number;
}

/** 返回 {status, body}；index.ts 负责 CORS 与安全头。 */
export async function handleTurnCredentials(
	request: Request,
	env: TurnEnv,
	deps: TurnCredentialsDeps = {},
): Promise<{ status: number; body: TurnCredentialsBody }> {
	if (!turnConfigured(env)) return { status: 200, body: { configured: false, iceServers: [] } };
	const now = (deps.now ?? Date.now)();
	if (rateLimited(request, now)) {
		return { status: 429, body: { configured: true, iceServers: [], error: "rate_limited" } };
	}
	if (cache && cache.expiresAt - now > CACHE_REFRESH_MARGIN_MS) return { status: 200, body: cache.body };
	inflight ??= generateCredentials(env, deps.fetchImpl ?? fetch)
		.then((body) => {
			cache = { body, expiresAt: body.expiresAt ?? now };
			return body;
		})
		.finally(() => {
			inflight = undefined;
		});
	try {
		return { status: 200, body: await inflight };
	} catch (error) {
		// 上游失败不缓存，客户端降级直连；旧缓存若还在有效期内优先给旧的。
		if (cache && cache.expiresAt > now) return { status: 200, body: cache.body };
		return {
			status: 502,
			body: {
				configured: true,
				iceServers: [],
				error: "turn_unavailable",
				...(error instanceof TurnUpstreamError ? { upstreamStatus: error.upstreamStatus } : {}),
			},
		};
	}
}

/** 测试隔离：清缓存与限流桶。 */
export function resetTurnCredentialsStateForTest(): void {
	cache = undefined;
	inflight = undefined;
	rateBuckets.clear();
}
