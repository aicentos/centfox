// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { AicentosKeepAlive } from "./AicentosKeepAlive";

let pathname = "/";
const mounts = vi.hoisted(() => ({ count: 0 }));

vi.mock("@tanstack/react-router", () => ({
	useLocation: () => ({ pathname }),
}));

vi.mock("./AicentosPage", () => ({
	AicentosPage: ({ active }: { active?: boolean }) => {
		useEffect(() => {
			mounts.count += 1;
		}, []);
		return <div data-testid="aicentos-page">{active ? "active" : "hidden"}</div>;
	},
}));

afterEach(() => {
	cleanup();
	pathname = "/";
	mounts.count = 0;
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

it("未到空闲预挂载时不挂载，访问后保活：切走隐藏不卸载，切回不重挂载", async () => {
	const { rerender } = render(<AicentosKeepAlive />);
	expect(screen.queryByTestId("aicentos-page")).toBeNull();
	expect(mounts.count).toBe(0);

	pathname = "/aicentos";
	rerender(<AicentosKeepAlive />);
	const page = await screen.findByTestId("aicentos-page");
	expect(page.textContent).toBe("active");
	expect(mounts.count).toBe(1);

	// 切走：同一实例留在 DOM 里隐藏，active=false 暂停轮询/扫描。
	pathname = "/";
	rerender(<AicentosKeepAlive />);
	expect(screen.getByTestId("aicentos-page")).toBe(page);
	expect(page.textContent).toBe("hidden");
	expect(page.parentElement?.getAttribute("aria-hidden")).toBe("true");
	expect(page.parentElement?.className).toContain("invisible");
	expect(mounts.count).toBe(1);

	// 切回：不重新挂载（webview 不重载），直接恢复 active。
	pathname = "/aicentos";
	rerender(<AicentosKeepAlive />);
	expect(screen.getByTestId("aicentos-page")).toBe(page);
	expect(page.textContent).toBe("active");
	expect(mounts.count).toBe(1);
});

it("启动延迟后等空闲才后台预挂载隐藏页，首次点开不重挂载", async () => {
	const idleCallbacks: Array<() => void> = [];
	vi.stubGlobal("requestIdleCallback", (callback: () => void) => {
		idleCallbacks.push(callback);
		return idleCallbacks.length;
	});
	vi.stubGlobal("cancelIdleCallback", vi.fn());
	vi.useFakeTimers();
	const { rerender } = render(<AicentosKeepAlive />);

	// 启动延迟未到：不挂载，不和首屏争资源。
	await act(async () => {
		vi.advanceTimersByTime(2_499);
	});
	expect(screen.queryByTestId("aicentos-page")).toBeNull();
	expect(idleCallbacks).toHaveLength(0);

	// 延迟到点只登记空闲回调，空闲真正到来前仍不挂载。
	await act(async () => {
		vi.advanceTimersByTime(1);
	});
	expect(idleCallbacks).toHaveLength(1);
	expect(screen.queryByTestId("aicentos-page")).toBeNull();

	// 空闲到来：隐藏预挂载（active=false，注入扫描/轮询保持暂停）。
	await act(async () => {
		idleCallbacks[0]?.();
	});
	const page = screen.getByTestId("aicentos-page");
	expect(page.textContent).toBe("hidden");
	expect(page.parentElement?.getAttribute("aria-hidden")).toBe("true");
	expect(page.parentElement?.className).toContain("invisible");
	expect(mounts.count).toBe(1);

	// 首次点开：同一实例直接显示，不重新挂载/重载。
	pathname = "/aicentos";
	rerender(<AicentosKeepAlive />);
	expect(screen.getByTestId("aicentos-page")).toBe(page);
	expect(page.textContent).toBe("active");
	expect(mounts.count).toBe(1);
});

it("预挂载前就进入页面时取消空闲调度，不重复挂载", async () => {
	const idleCallbacks: Array<() => void> = [];
	vi.stubGlobal("requestIdleCallback", (callback: () => void) => {
		idleCallbacks.push(callback);
		return idleCallbacks.length;
	});
	vi.stubGlobal("cancelIdleCallback", vi.fn());
	vi.useFakeTimers();
	const { rerender } = render(<AicentosKeepAlive />);

	pathname = "/aicentos";
	rerender(<AicentosKeepAlive />);
	await act(async () => {
		vi.advanceTimersByTime(10_000);
	});
	expect(idleCallbacks).toHaveLength(0);
	expect(screen.getByTestId("aicentos-page").textContent).toBe("active");
	expect(mounts.count).toBe(1);
});

it("无 requestIdleCallback 时启动延迟到点直接预挂载", async () => {
	vi.stubGlobal("requestIdleCallback", undefined);
	vi.useFakeTimers();
	render(<AicentosKeepAlive />);

	await act(async () => {
		vi.advanceTimersByTime(2_499);
	});
	expect(screen.queryByTestId("aicentos-page")).toBeNull();

	await act(async () => {
		vi.advanceTimersByTime(1);
	});
	expect(screen.getByTestId("aicentos-page").textContent).toBe("hidden");
	expect(mounts.count).toBe(1);
});
