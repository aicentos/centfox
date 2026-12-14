/**
 * Web 端上报给桌面的设备名：从 UA 解析「浏览器 · 系统」，让桌面已配对
 * 列表能区分是哪台浏览器，而不是一串随机 pairingId。解析不到就回落
 * 「Web 浏览器」。协议 hello.deviceName 上限 128 字符，这里截断兜底。
 */

const FALLBACK_NAME = "Web 浏览器";
const MAX_DEVICE_NAME_LENGTH = 128;

/**
 * 顺序即优先级：Edge/Opera/Samsung/Vivaldi 的 UA 都带 Chrome/ 与 Safari/
 * token，必须排在 Chrome、Safari 前面；CriOS/FxiOS/EdgiOS 是 iOS 上
 * 各浏览器的 token（底层都是 WebKit，但品牌按浏览器算）。
 */
const BROWSERS: ReadonlyArray<readonly [RegExp, string]> = [
	[/\bEdg(?:A|iOS)?\//, "Edge"],
	[/\bOPR\/|\bOpera[ /]/, "Opera"],
	[/\bVivaldi\//, "Vivaldi"],
	[/\bSamsungBrowser\//, "Samsung Internet"],
	[/\bFirefox\/|\bFxiOS\//, "Firefox"],
	[/\bCriOS\/|\bChrome\/|\bChromium\//, "Chrome"],
	[/\bSafari\//, "Safari"],
];

/**
 * 顺序即优先级：Android UA 带 Linux，iOS UA 带「like Mac OS X」，
 * 都必须排在 Linux / macOS 前面。iPadOS 桌面模式 UA 与 macOS 无异，
 * 纯 UA 分辨不了，按 macOS 报。
 */
const OPERATING_SYSTEMS: ReadonlyArray<readonly [RegExp, string]> = [
	[/\b(?:iPhone|iPad|iPod)\b/, "iOS"],
	[/\bAndroid\b/, "Android"],
	[/\bCrOS\b/, "ChromeOS"],
	[/\bWindows(?: NT)?\b/, "Windows"],
	[/\bMacintosh\b|\bMac OS X\b/, "macOS"],
	[/\bLinux\b|\bX11\b/, "Linux"],
];

function matchLabel(userAgent: string, table: ReadonlyArray<readonly [RegExp, string]>): string | undefined {
	for (const [pattern, label] of table) {
		if (pattern.test(userAgent)) return label;
	}
	return undefined;
}

/** 纯函数：UA 可注入便于测试，默认读 navigator.userAgent。 */
export function webDeviceName(userAgent?: string): string {
	const ua = userAgent ?? (typeof navigator === "undefined" ? "" : navigator.userAgent);
	const browser = matchLabel(ua, BROWSERS);
	const os = matchLabel(ua, OPERATING_SYSTEMS);
	const name = browser && os ? `${browser} · ${os}` : (browser ?? (os ? `${FALLBACK_NAME} · ${os}` : FALLBACK_NAME));
	return name.slice(0, MAX_DEVICE_NAME_LENGTH);
}
