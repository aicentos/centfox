/**
 * 配对凭据的浏览器存储。
 *
 * 安全前提（方案文档「凭据存储是最大安全面」）：本应用部署在独立 origin
 * app.centfox.aicentos.com（旧 app.aicentos.com 兼容期双绑）、严格 CSP、零第三方脚本。identity 私钥与 mobileSecret
 * 是长期凭据，XSS 即等于完整冒充这台设备，直到桌面端解除配对——所以
 * 「记住」走 localStorage 的同时必须提供「不记住」走 sessionStorage
 * （关页即弃）。凭据永不进 URL 与日志。
 */

export interface PairedDevice {
	readonly pairingId: string;
	readonly mobileSecret: string;
	/** 桌面 identity 公钥（base64url），连接时 pin 住校验。 */
	readonly desktopIdentityKey: string;
	readonly desktopName: string;
	/** wss:// 基地址；Web 版 relay-only，不走 LAN。 */
	readonly relayBaseUrl: string;
	/** 本浏览器自己的设备 id，桌面设备列表里以此区分。 */
	readonly deviceId: string;
	/** 本浏览器 identity 私钥（base64url 裸字节，noble 接口决定）。 */
	readonly identitySecretKey: string;
	/** 已收到的最高事件序号，断线重连 resume 用。 */
	readonly lastEventSequence: number;
	/** true = localStorage 记住；false = sessionStorage 关页即弃。 */
	readonly remember: boolean;
}

const STORAGE_KEY = "centfox-web-pairing-v1";
const LANG_KEY = "centfox-web-lang";

export interface StorageLike {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
}

export interface PairingStores {
	readonly persistent: StorageLike;
	readonly session: StorageLike;
}

function browserStores(): PairingStores {
	return { persistent: window.localStorage, session: window.sessionStorage };
}

export function parsePairedDevice(raw: string | null): PairedDevice | undefined {
	if (!raw) return undefined;
	try {
		const value: unknown = JSON.parse(raw);
		if (typeof value !== "object" || value === null) return undefined;
		const record = value as Record<string, unknown>;
		const text = (key: string): string | undefined =>
			typeof record[key] === "string" && record[key] ? (record[key] as string) : undefined;
		const pairingId = text("pairingId");
		const mobileSecret = text("mobileSecret");
		const desktopIdentityKey = text("desktopIdentityKey");
		const desktopName = text("desktopName");
		const relayBaseUrl = text("relayBaseUrl");
		const deviceId = text("deviceId");
		const identitySecretKey = text("identitySecretKey");
		if (
			!pairingId ||
			!mobileSecret ||
			!desktopIdentityKey ||
			!desktopName ||
			!relayBaseUrl ||
			!deviceId ||
			!identitySecretKey
		) {
			return undefined;
		}
		return {
			pairingId,
			mobileSecret,
			desktopIdentityKey,
			desktopName,
			relayBaseUrl,
			deviceId,
			identitySecretKey,
			lastEventSequence:
				typeof record.lastEventSequence === "number" && record.lastEventSequence >= 0
					? Math.floor(record.lastEventSequence)
					: 0,
			remember: record.remember === true,
		};
	} catch {
		return undefined;
	}
}

/** 先查 localStorage 再查 sessionStorage；损坏数据视为未配对并清掉。 */
export function loadPairedDevice(stores: PairingStores = browserStores()): PairedDevice | undefined {
	for (const store of [stores.persistent, stores.session]) {
		const raw = store.getItem(STORAGE_KEY);
		if (!raw) continue;
		const device = parsePairedDevice(raw);
		if (device) return device;
		store.removeItem(STORAGE_KEY);
	}
	return undefined;
}

export function savePairedDevice(device: PairedDevice, stores: PairingStores = browserStores()): void {
	const target = device.remember ? stores.persistent : stores.session;
	const other = device.remember ? stores.session : stores.persistent;
	other.removeItem(STORAGE_KEY);
	target.setItem(STORAGE_KEY, JSON.stringify(device));
}

export function clearPairedDevice(stores: PairingStores = browserStores()): void {
	stores.persistent.removeItem(STORAGE_KEY);
	stores.session.removeItem(STORAGE_KEY);
}

export type Lang = "zh" | "en";

export function loadLang(): Lang {
	try {
		const stored = window.localStorage.getItem(LANG_KEY);
		if (stored === "zh" || stored === "en") return stored;
	} catch {
		// 存储不可用时按浏览器语言走。
	}
	return /^zh\b/i.test(navigator.language) ? "zh" : "en";
}

export function saveLang(lang: Lang): void {
	try {
		window.localStorage.setItem(LANG_KEY, lang);
	} catch {
		// 语言偏好存不下不影响使用。
	}
}
