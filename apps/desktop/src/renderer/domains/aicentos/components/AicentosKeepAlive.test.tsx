// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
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
});

it("未访问不挂载，访问后保活：切走隐藏不卸载，切回不重挂载", async () => {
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
