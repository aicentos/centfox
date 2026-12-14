import type { RemoteScreenStatus } from "@centfox/remote-control";
import type { RemoteInputCommand } from "@centfox/remote-desktop";

/**
 * 远程桌面的纯逻辑：信令地址、letterbox 坐标换算、键盘/滚轮映射、
 * 「为什么没画面」的判定。编排（信令+viewer 生命周期）在
 * screen-session.ts，渲染在 components/DesktopView.tsx。
 */

/**
 * relay 的 viewer 信令地址，与移动端 PairingURI.desktopViewerUrl 同形：
 * secret 放 fragment，WebSocketRemoteDesktopSignaling 会把它摘出来
 * 作为 subprotocol 呈递，永不进 URL 请求行。sessionId 即 pairingId
 * （桌面 host 从自己的 host URL 里取同一段，两边对齐）。
 */
export function desktopViewerUrl(relayBaseUrl: string, pairingId: string, mobileSecret: string): string {
	const base = relayBaseUrl.replace(/\/+$/, "");
	return `${base}/v2/desktop/${encodeURIComponent(pairingId)}/viewer#pairing=${encodeURIComponent(mobileSecret)}`;
}

/* ---------- letterbox 坐标 ---------- */

export interface FittedRect {
	readonly x: number;
	readonly y: number;
	readonly width: number;
	readonly height: number;
}

/** object-fit: contain 时画面在元素盒子里的实际矩形（黑边在外）。 */
export function fittedVideoRect(
	boxWidth: number,
	boxHeight: number,
	videoWidth: number,
	videoHeight: number,
): FittedRect {
	if (boxWidth <= 0 || boxHeight <= 0 || videoWidth <= 0 || videoHeight <= 0) {
		return { x: 0, y: 0, width: boxWidth, height: boxHeight };
	}
	const scale = Math.min(boxWidth / videoWidth, boxHeight / videoHeight);
	const width = videoWidth * scale;
	const height = videoHeight * scale;
	return { x: (boxWidth - width) / 2, y: (boxHeight - height) / 2, width, height };
}

export interface MappedPointer {
	/** 归一化坐标 0..1（协议口径），已钳制到画面边缘。 */
	readonly x: number;
	readonly y: number;
	/** 点是否落在画面内（黑边上为 false：按下不转发，拖动钳制跟随）。 */
	readonly inside: boolean;
}

export function mapPointerToRemote(
	point: { readonly offsetX: number; readonly offsetY: number },
	box: { readonly width: number; readonly height: number },
	video: { readonly width: number; readonly height: number },
): MappedPointer {
	const rect = fittedVideoRect(box.width, box.height, video.width, video.height);
	const rawX = rect.width > 0 ? (point.offsetX - rect.x) / rect.width : 0;
	const rawY = rect.height > 0 ? (point.offsetY - rect.y) / rect.height : 0;
	return {
		x: Math.min(1, Math.max(0, rawX)),
		y: Math.min(1, Math.max(0, rawY)),
		inside: rawX >= 0 && rawX <= 1 && rawY >= 0 && rawY <= 1,
	};
}

/* ---------- 滚轮 ---------- */

/**
 * 浏览器 wheel → 协议 pointer.scroll。符号相反：浏览器 deltaY>0 是
 * 页面向下滚，协议 deltaY>0 是滚轮向上（与移动端手势同口径）。
 * 量级对齐一格 120（Windows WHEEL_DELTA）：Chrome 一格约 100px、
 * Firefox 一格 3 行。协议上限 ±4096。
 */
export function normalizeWheel(input: {
	readonly deltaX: number;
	readonly deltaY: number;
	readonly deltaMode: number;
}): { readonly deltaX: number; readonly deltaY: number } {
	const factor = input.deltaMode === 1 ? 40 : input.deltaMode === 2 ? 480 : 1.2;
	const cap = (value: number) => Math.min(4096, Math.max(-4096, -value * factor));
	return { deltaX: cap(input.deltaX), deltaY: cap(input.deltaY) };
}

/* ---------- 键盘 ---------- */

export interface KeyEventLike {
	readonly key: string;
	readonly code: string;
	readonly ctrlKey: boolean;
	readonly metaKey: boolean;
	readonly altKey: boolean;
	readonly shiftKey: boolean;
	readonly repeat: boolean;
	readonly isComposing: boolean;
}

export interface KeyMapping {
	readonly commands: readonly RemoteInputCommand[];
	/** 浏览器/系统保留组合，页面根本收不到或拦不下，UI 需明说。 */
	readonly reserved: boolean;
	/** 调用方是否应 preventDefault（拦下浏览器快捷键、Tab 焦点等）。 */
	readonly preventDefault: boolean;
}

const MODIFIER_CODES: Readonly<Record<string, string>> = {
	ShiftLeft: "ShiftLeft",
	ShiftRight: "ShiftLeft",
	ControlLeft: "ControlLeft",
	ControlRight: "ControlLeft",
	AltLeft: "AltLeft",
	AltRight: "AltLeft",
	MetaLeft: "MetaLeft",
	MetaRight: "MetaLeft",
};

/** 桌面注入端认识的特殊键（code 与 DOM KeyboardEvent.code 同名）。 */
const SPECIAL_CODES: ReadonlySet<string> = new Set([
	"Enter",
	"NumpadEnter",
	"Backspace",
	"Tab",
	"Escape",
	"Delete",
	"Insert",
	"Home",
	"End",
	"PageUp",
	"PageDown",
	"ArrowUp",
	"ArrowDown",
	"ArrowLeft",
	"ArrowRight",
	"Space",
]);

function modifiersOf(event: KeyEventLike): readonly ("alt" | "control" | "meta" | "shift")[] {
	const modifiers: ("alt" | "control" | "meta" | "shift")[] = [];
	if (event.altKey) modifiers.push("alt");
	if (event.ctrlKey) modifiers.push("control");
	if (event.metaKey) modifiers.push("meta");
	if (event.shiftKey) modifiers.push("shift");
	return modifiers;
}

function isReservedCombo(event: KeyEventLike): boolean {
	const command = event.ctrlKey || event.metaKey;
	if (command && ["KeyW", "KeyT", "KeyN", "Tab"].includes(event.code)) return true;
	if (event.metaKey && ["KeyQ", "Space"].includes(event.code)) return true;
	if (event.altKey && event.code === "Tab") return true;
	return false;
}

/**
 * 键盘事件 → 输入命令。桌面注入端不读 modifiers 字段，修饰键状态靠
 * 修饰键自身的 down/up 事件，所以修饰键单独转发（右键归一到左键，
 * 注入端只认左）；可打印字符走 text（任意语言、含 IME 上屏结果由
 * 调用方在 compositionend 时以 text 发出）；Ctrl/Alt/Cmd 组合与
 * 特殊键走 key。keyup 只补 key 的 up，text 是原子动作没有 up。
 */
export function mapKeyEvent(event: KeyEventLike, action: "down" | "up"): KeyMapping {
	const none: KeyMapping = { commands: [], reserved: false, preventDefault: false };
	if (event.isComposing || event.key === "Process" || event.key === "Dead") return none;

	const modifierCode = MODIFIER_CODES[event.code];
	if (modifierCode) {
		if (action === "down" && event.repeat) return { ...none, preventDefault: true };
		return {
			commands: [{ type: "key", code: modifierCode, action, modifiers: modifiersOf(event) }],
			reserved: false,
			preventDefault: false,
		};
	}

	if (isReservedCombo(event)) {
		// 页面多半收不到这类事件；收到了也拦不下，如实标记给 UI 提示。
		return { commands: [], reserved: true, preventDefault: false };
	}

	const combo = event.ctrlKey || event.metaKey || event.altKey;
	const special = SPECIAL_CODES.has(event.code) || /^F([1-9]|1[0-2])$/.test(event.code);
	if (combo || special) {
		const code = event.code === "NumpadEnter" ? "Enter" : event.code;
		return {
			commands: [{ type: "key", code, action, modifiers: modifiersOf(event) }],
			reserved: false,
			preventDefault: true,
		};
	}

	if (action === "up") return none;
	// 可打印字符（含 Shift 产出的大写/符号）：text 注入不依赖键盘布局。
	if ([...event.key].length === 1 && !/[\u0000-\u001f\u007f]/u.test(event.key)) {
		return { commands: [{ type: "text", text: event.key }], reserved: false, preventDefault: true };
	}
	return none;
}

/** IME 上屏文本 → text 命令（协议上限 256 字符，超长截断分段由调用方处理）。 */
export function textCommands(text: string): RemoteInputCommand[] {
	const clean = text.replace(/[\u0000-\u001f\u007f]/gu, "");
	const commands: RemoteInputCommand[] = [];
	for (let index = 0; index < clean.length; index += 256) {
		commands.push({ type: "text", text: clean.slice(index, index + 256) });
	}
	return commands;
}

/* ---------- 没画面的原因 ---------- */

export type ScreenBlocker =
	| "not-allowed"
	| "offline"
	| "update-desktop"
	| "screen-permission"
	| "unavailable"
	| undefined;

/**
 * 与移动端 blocker 同序：授权 > 在线 > 桌面版本 > 录屏权限 > 捕获失败。
 * status 还没回来（未订阅/订阅在途）不算 blocker，画面区显示连接中。
 */
export function screenBlocker(input: {
	readonly online: boolean;
	readonly desktopControl: boolean | undefined;
	readonly screenCapable: boolean;
	readonly status: RemoteScreenStatus | undefined;
}): ScreenBlocker {
	if (input.desktopControl === false) return "not-allowed";
	if (!input.online) return "offline";
	if (!input.screenCapable) return "update-desktop";
	if (input.status?.screen === "permission_denied") return "screen-permission";
	if (input.status?.screen === "unavailable") return "unavailable";
	return undefined;
}
