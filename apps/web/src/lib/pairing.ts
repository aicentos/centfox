import {
	generateIdentityKeyPair,
	inviteBoxId,
	inviteBoxUrl,
	isValidInvitePassword,
	normalizeInviteCode,
	normalizeRelayBaseUrl,
	openInvite,
	parseInviteQr,
	parsePairingUri,
	type RemotePairingInvite,
	randomToken,
	readInviteEnvelope,
	toBase64Url,
} from "@centfox/remote-control";
import type { PairedDevice } from "./storage";

/** Web 版默认 relay；桌面 QR/连接码省略 relay 参数时靠这个兜底，四端必须一致。 */
export const DEFAULT_RELAY_BASE_URL = "wss://relay.centfox.aicentos.com";

export type PairingErrorCode =
	| "invalid_code"
	| "invalid_password"
	| "mailbox_not_found"
	| "mailbox_unreadable"
	| "wrong_password"
	| "invalid_uri"
	| "no_relay"
	| "network";

export class PairingError extends Error {
	constructor(
		readonly code: PairingErrorCode,
		message: string,
	) {
		super(message);
		this.name = "PairingError";
	}
}

export type FetchLike = (
	url: string,
	init?: { method?: string },
) => Promise<{
	readonly ok: boolean;
	readonly status: number;
	json(): Promise<unknown>;
}>;

/**
 * 连接码配对：去 relay 信箱领取桌面密封的配对 URI。
 * 信箱内容是密文，relay 只见到连接码的哈希；密码错在 openInvite 处失败。
 * 注意每次 GET 都扣减信箱读取额度（10 次），不要自动重试。
 */
export async function claimInviteCode(input: {
	readonly code: string;
	readonly password: string;
	readonly relayBaseUrl?: string;
	readonly fetchFn?: FetchLike;
}): Promise<RemotePairingInvite> {
	const code = normalizeInviteCode(input.code);
	if (!code) throw new PairingError("invalid_code", "connection code is not 8 Crockford characters");
	const password = input.password.trim();
	if (!isValidInvitePassword(password)) throw new PairingError("invalid_password", "password is not 6 digits");
	const relayBaseUrl = normalizeRelayBaseUrl(input.relayBaseUrl) ?? DEFAULT_RELAY_BASE_URL;
	const fetchFn = input.fetchFn ?? ((url: string, init?: { method?: string }) => fetch(url, init));
	let response: Awaited<ReturnType<FetchLike>>;
	try {
		response = await fetchFn(inviteBoxUrl(relayBaseUrl, inviteBoxId(code)), { method: "GET" });
	} catch {
		throw new PairingError("network", "could not reach the relay mailbox");
	}
	if (response.status === 404) {
		throw new PairingError("mailbox_not_found", "invite mailbox is empty or expired");
	}
	if (!response.ok) throw new PairingError("network", `relay mailbox answered ${response.status}`);
	// relay 信箱响应是 {"envelope": {...}} 包裹层，readInviteEnvelope 吃裸 envelope。
	const body = (await response.json().catch(() => undefined)) as { envelope?: unknown } | undefined;
	const envelope = readInviteEnvelope(body?.envelope);
	if (!envelope) throw new PairingError("mailbox_unreadable", "invite mailbox payload is malformed");
	let uri: string;
	try {
		uri = await openInvite(envelope, code, password);
	} catch {
		throw new PairingError("wrong_password", "invite failed authentication");
	}
	return parseInviteUri(uri);
}

/**
 * 粘贴兜底：接受完整配对 URI（centfox://pair?...），也接受桌面 QR 的
 * 精简版（CENTFOX://PAIR/<code>/<password>），后者转连接码领取。
 */
export async function claimPastedText(input: {
	readonly text: string;
	readonly fetchFn?: FetchLike;
}): Promise<RemotePairingInvite> {
	const text = input.text.trim();
	const qr = parseInviteQr(text);
	if (qr) {
		return claimInviteCode({
			code: qr.code,
			password: qr.password,
			relayBaseUrl: qr.relayBaseUrl,
			fetchFn: input.fetchFn,
		});
	}
	return parseInviteUri(text);
}

function parseInviteUri(uri: string): RemotePairingInvite {
	let invite: RemotePairingInvite;
	try {
		invite = parsePairingUri(uri);
	} catch {
		throw new PairingError("invalid_uri", "pairing link could not be parsed");
	}
	// Web 版 relay-only：桌面没开云端访问（无 relay 地址）时浏览器无路可达。
	// QR 省略 relay 参数只发生在 relay 为默认值时，所以缺省按默认 relay 兜底；
	// 真没开 relay 的桌面会在连接阶段以 peer 离线呈现，配对页文案已提示。
	return invite;
}

/**
 * 把一次邀请落成长期配对：本浏览器生成自己的 identity 与 deviceId。
 * 桌面 pin 住首个出示 mobileSecret 的 identity，所以同一邀请不能再给
 * 第二台设备用——Web 必须走自己的一次配对，不能复用手机凭据。
 */
export function deviceFromInvite(invite: RemotePairingInvite, options: { readonly remember: boolean }): PairedDevice {
	const identity = generateIdentityKeyPair();
	return {
		pairingId: invite.pairingId,
		mobileSecret: invite.mobileSecret,
		desktopIdentityKey: invite.desktopIdentityKey,
		desktopName: invite.desktopName,
		relayBaseUrl: normalizeRelayBaseUrl(invite.relayBaseUrl) ?? DEFAULT_RELAY_BASE_URL,
		deviceId: `web-${randomToken(12)}`,
		identitySecretKey: toBase64Url(identity.secretKey),
		lastEventSequence: 0,
		remember: options.remember,
	};
}

/** 桌面「一键浏览器授权」链接：https://app.centfox.aicentos.com/#pair=<连接码>&pw=<密码>。 */
export interface PairHashParams {
	readonly code: string;
	readonly password: string;
}

/** 解析授权链接 fragment；无参数或畸形返回 undefined（不抛错，页面按手动配对走）。 */
export function parsePairHash(hash: string): PairHashParams | undefined {
	const raw = hash.startsWith("#") ? hash.slice(1) : hash;
	if (!raw) return undefined;
	const params = new URLSearchParams(raw);
	const code = params.get("pair")?.trim();
	const password = params.get("pw")?.trim();
	if (!code || !password) return undefined;
	if (!normalizeInviteCode(code) || !isValidInvitePassword(password)) return undefined;
	return { code, password };
}

/**
 * 启动时领取 fragment 里的授权参数并立即清除 hash：
 * 凭据不留在地址栏与浏览器历史里，无论后续配对成功失败。
 */
export function consumePairHash(
	loc: { hash: string; pathname: string; search: string } = window.location,
	history: { replaceState: (data: unknown, unused: string, url?: string) => void } = window.history,
): PairHashParams | undefined {
	const params = parsePairHash(loc.hash);
	// 只清带配对凭据的 hash：#migrate= 是域名迁移凭据，要留给
	// consumeMigrateHash 领取，无差别清除会让迁移链接在启动时失效。
	const raw = loc.hash.startsWith("#") ? loc.hash.slice(1) : loc.hash;
	const search = new URLSearchParams(raw);
	if (search.has("pair") || search.has("pw")) {
		history.replaceState(null, "", `${loc.pathname}${loc.search}`);
	}
	return params;
}

interface PairHashTarget {
	addEventListener(type: "hashchange", listener: () => void): void;
	removeEventListener(type: "hashchange", listener: () => void): void;
}

/**
 * 页面已打开时再点一键授权链接，浏览器只改 hash、不重载页面：
 * 必须监听 hashchange 领取新邀请，否则表单停留在上一次失败的旧码、
 * 新凭据还留在地址栏。返回退订函数。
 */
export function subscribePairHash(
	onPair: (params: PairHashParams) => void,
	target: PairHashTarget = window,
	loc: { hash: string; pathname: string; search: string } = window.location,
	history: { replaceState: (data: unknown, unused: string, url?: string) => void } = window.history,
): () => void {
	const listener = () => {
		const params = consumePairHash(loc, history);
		if (params) onPair(params);
	};
	target.addEventListener("hashchange", listener);
	return () => target.removeEventListener("hashchange", listener);
}
