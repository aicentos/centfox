import { type PairedDevice, parsePairedDevice, type StorageLike } from "./storage";

/**
 * 域名收敛迁移：app.aicentos.com → app.centfox.aicentos.com。
 *
 * 换 origin 后 localStorage 配对凭据读不到，旧域名页面显示迁移横幅，
 * 点击后把凭据经 URL fragment 一次性带到新域名（与一键授权同机制：
 * fragment 不发服务器、不进日志）；新域名读后立即 replaceState 清除
 * hash 并落盘。旧域名兼容期内双绑，不做无脑 301。
 */

export const OLD_APP_HOST = "app.aicentos.com";
export const NEW_APP_HOST = "app.centfox.aicentos.com";
const DISMISS_KEY = "centfox-web-domain-migration-dismissed";

function toBase64Url(text: string): string {
	const bytes = new TextEncoder().encode(text);
	let binary = "";
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): string | undefined {
	try {
		const base64 = value.replaceAll("-", "+").replaceAll("_", "/");
		const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
		const binary = atob(padded);
		const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
		return new TextDecoder().decode(bytes);
	} catch {
		return undefined;
	}
}

/** 迁移链接：凭据只在 fragment 里，链接本身即长期凭据，不要分享。 */
export function buildMigrationUrl(device: PairedDevice): string {
	return `https://${NEW_APP_HOST}/#migrate=${toBase64Url(JSON.stringify(device))}`;
}

/** 解析迁移 fragment；无参数或畸形返回 undefined（不抛错）。 */
export function parseMigrateHash(hash: string): PairedDevice | undefined {
	const raw = hash.startsWith("#") ? hash.slice(1) : hash;
	if (!raw) return undefined;
	const value = new URLSearchParams(raw).get("migrate")?.trim();
	if (!value) return undefined;
	const json = fromBase64Url(value);
	if (!json) return undefined;
	return parsePairedDevice(json);
}

/**
 * 启动时领取迁移参数并立即清除 hash：凭据不留在地址栏与浏览器历史，
 * 无论后续导入成功失败。与 consumePairHash 同口径，调用方二选一先行。
 */
export function consumeMigrateHash(
	loc: { hash: string; pathname: string; search: string } = window.location,
	history: { replaceState: (data: unknown, unused: string, url?: string) => void } = window.history,
): PairedDevice | undefined {
	const device = parseMigrateHash(loc.hash);
	if (device && loc.hash) history.replaceState(null, "", `${loc.pathname}${loc.search}`);
	return device;
}

/** 旧域名 + 已配对 + 未关闭横幅时才提示迁移。 */
export function shouldShowMigrationBanner(input: {
	readonly hostname: string;
	readonly paired: boolean;
	readonly dismissed: boolean;
}): boolean {
	return input.hostname === OLD_APP_HOST && input.paired && !input.dismissed;
}

export function loadMigrationDismissed(store: StorageLike = window.localStorage): boolean {
	try {
		return store.getItem(DISMISS_KEY) === "1";
	} catch {
		return false;
	}
}

export function saveMigrationDismissed(store: StorageLike = window.localStorage): void {
	try {
		store.setItem(DISMISS_KEY, "1");
	} catch {
		// 存不下只是下次再提示，不影响使用。
	}
}
