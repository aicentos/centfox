import { describe, expect, it } from "vitest";
import {
	desktopViewerUrl,
	fittedVideoRect,
	type KeyEventLike,
	mapKeyEvent,
	mapPointerToRemote,
	normalizeWheel,
	screenBlocker,
	textCommands,
} from "../src/lib/screen";

describe("desktopViewerUrl", () => {
	it("与移动端同形：/v2/desktop/<pairingId>/viewer#pairing=<secret>", () => {
		expect(desktopViewerUrl("wss://relay.centfox.aicentos.com", "pair-123", "sec ret")).toBe(
			"wss://relay.centfox.aicentos.com/v2/desktop/pair-123/viewer#pairing=sec%20ret",
		);
		expect(desktopViewerUrl("wss://relay.aicentos.com/", "p", "s")).toBe(
			"wss://relay.aicentos.com/v2/desktop/p/viewer#pairing=s",
		);
	});
});

describe("letterbox 坐标换算", () => {
	it("宽画面在方盒子里上下留黑边，中心点映射到 0.5,0.5", () => {
		// 1920x1080 进 800x800：画面 800x450，上下各 175 黑边。
		expect(fittedVideoRect(800, 800, 1920, 1080)).toEqual({ x: 0, y: 175, width: 800, height: 450 });
		const center = mapPointerToRemote(
			{ offsetX: 400, offsetY: 400 },
			{ width: 800, height: 800 },
			{ width: 1920, height: 1080 },
		);
		expect(center).toEqual({ x: 0.5, y: 0.5, inside: true });
	});

	it("黑边上的点 inside=false 且坐标钳制到边缘", () => {
		const inBar = mapPointerToRemote(
			{ offsetX: 400, offsetY: 10 },
			{ width: 800, height: 800 },
			{ width: 1920, height: 1080 },
		);
		expect(inBar.inside).toBe(false);
		expect(inBar.y).toBe(0);
		expect(inBar.x).toBe(0.5);
	});

	it("竖画面左右留黑边；画面左上角映射 0,0", () => {
		const rect = fittedVideoRect(800, 600, 600, 1200);
		expect(rect).toEqual({ x: 250, y: 0, width: 300, height: 600 });
		const corner = mapPointerToRemote(
			{ offsetX: 250, offsetY: 0 },
			{ width: 800, height: 600 },
			{ width: 600, height: 1200 },
		);
		expect(corner).toEqual({ x: 0, y: 0, inside: true });
	});

	it("视频尺寸未知时退化为整盒映射", () => {
		const mapped = mapPointerToRemote(
			{ offsetX: 200, offsetY: 150 },
			{ width: 800, height: 600 },
			{ width: 0, height: 0 },
		);
		expect(mapped).toEqual({ x: 0.25, y: 0.25, inside: true });
	});
});

describe("normalizeWheel", () => {
	it("符号翻转：一格向下滚（+100px）→ 协议 -120", () => {
		expect(normalizeWheel({ deltaX: 0, deltaY: 100, deltaMode: 0 })).toEqual({ deltaX: -0, deltaY: -120 });
		expect(normalizeWheel({ deltaX: 0, deltaY: -100, deltaMode: 0 }).deltaY).toBe(120);
	});

	it("行/页模式换算并钳制到协议上限", () => {
		expect(normalizeWheel({ deltaX: 0, deltaY: 3, deltaMode: 1 }).deltaY).toBe(-120);
		expect(normalizeWheel({ deltaX: 0, deltaY: 100, deltaMode: 2 }).deltaY).toBe(-4096);
	});
});

function key(partial: Partial<KeyEventLike>): KeyEventLike {
	return {
		key: "a",
		code: "KeyA",
		ctrlKey: false,
		metaKey: false,
		altKey: false,
		shiftKey: false,
		repeat: false,
		isComposing: false,
		...partial,
	};
}

describe("mapKeyEvent", () => {
	it("可打印字符走 text，keyup 不发", () => {
		expect(mapKeyEvent(key({}), "down").commands).toEqual([{ type: "text", text: "a" }]);
		expect(mapKeyEvent(key({}), "up").commands).toEqual([]);
		expect(mapKeyEvent(key({ key: "A", shiftKey: true }), "down").commands).toEqual([{ type: "text", text: "A" }]);
		expect(mapKeyEvent(key({ key: "中", code: "KeyZ" }), "down").commands).toEqual([{ type: "text", text: "中" }]);
	});

	it("修饰键单独转发 down/up，右键归一左键，repeat 不重复发", () => {
		expect(mapKeyEvent(key({ key: "Shift", code: "ShiftRight", shiftKey: true }), "down").commands).toEqual([
			{ type: "key", code: "ShiftLeft", action: "down", modifiers: ["shift"] },
		]);
		expect(mapKeyEvent(key({ key: "Shift", code: "ShiftLeft", repeat: true }), "down").commands).toEqual([]);
		expect(mapKeyEvent(key({ key: "Control", code: "ControlLeft" }), "up").commands).toEqual([
			{ type: "key", code: "ControlLeft", action: "up", modifiers: [] },
		]);
	});

	it("Ctrl 组合与特殊键走 key 并 preventDefault", () => {
		const copy = mapKeyEvent(key({ key: "c", code: "KeyC", ctrlKey: true }), "down");
		expect(copy.commands).toEqual([{ type: "key", code: "KeyC", action: "down", modifiers: ["control"] }]);
		expect(copy.preventDefault).toBe(true);
		expect(mapKeyEvent(key({ key: "Enter", code: "Enter" }), "down").commands).toEqual([
			{ type: "key", code: "Enter", action: "down", modifiers: [] },
		]);
		expect(mapKeyEvent(key({ key: " ", code: "Space" }), "up").commands).toEqual([
			{ type: "key", code: "Space", action: "up", modifiers: [] },
		]);
		expect(mapKeyEvent(key({ key: "Tab", code: "Tab" }), "down").preventDefault).toBe(true);
	});

	it("浏览器保留组合标记 reserved 不转发", () => {
		expect(mapKeyEvent(key({ key: "w", code: "KeyW", ctrlKey: true }), "down")).toMatchObject({
			commands: [],
			reserved: true,
		});
		expect(mapKeyEvent(key({ key: "q", code: "KeyQ", metaKey: true }), "down").reserved).toBe(true);
		expect(mapKeyEvent(key({ key: "Tab", code: "Tab", altKey: true }), "down").reserved).toBe(true);
	});

	it("IME 组字中不转发（上屏走 textCommands）", () => {
		expect(mapKeyEvent(key({ key: "Process", isComposing: true }), "down").commands).toEqual([]);
		expect(textCommands("你好，世界")).toEqual([{ type: "text", text: "你好，世界" }]);
		expect(textCommands("a".repeat(300))).toHaveLength(2);
		expect(textCommands("a\nb")).toEqual([{ type: "text", text: "ab" }]);
	});
});

describe("screenBlocker", () => {
	const base = { online: true, desktopControl: true, screenCapable: true, status: undefined };
	it("授权 > 离线 > 旧桌面 > 录屏权限 > 捕获失败", () => {
		expect(screenBlocker({ ...base, desktopControl: false, online: false })).toBe("not-allowed");
		expect(screenBlocker({ ...base, online: false, screenCapable: false })).toBe("offline");
		expect(screenBlocker({ ...base, screenCapable: false })).toBe("update-desktop");
		expect(screenBlocker({ ...base, status: { screen: "permission_denied", input: "ready" } })).toBe(
			"screen-permission",
		);
		expect(screenBlocker({ ...base, status: { screen: "unavailable", input: "ready" } })).toBe("unavailable");
		expect(screenBlocker({ ...base, status: { screen: "streaming", input: "ready" } })).toBeUndefined();
		expect(screenBlocker(base)).toBeUndefined();
	});
});
