// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { CanvasKeepAlive } from "./CanvasKeepAlive";

let pathname = "/";
const mounts = vi.hoisted(() => ({ count: 0 }));

vi.mock("@tanstack/react-router", () => ({
	useLocation: () => ({ pathname }),
}));

vi.mock("./CanvasPage", () => ({
	CanvasPage: () => {
		useEffect(() => {
			mounts.count += 1;
		}, []);
		return <div data-testid="canvas-page">canvas</div>;
	},
}));

afterEach(() => {
	cleanup();
	pathname = "/";
	mounts.count = 0;
});

it("首次进入前不挂载（不预加载重画布），访问后保活：切走隐藏不卸载，切回不重挂载", async () => {
	const { rerender } = render(<CanvasKeepAlive />);
	expect(screen.queryByTestId("canvas-page")).toBeNull();
	expect(mounts.count).toBe(0);

	pathname = "/canvas";
	rerender(<CanvasKeepAlive />);
	const page = await screen.findByTestId("canvas-page");
	expect(mounts.count).toBe(1);
	expect(page.parentElement?.getAttribute("aria-hidden")).toBe("false");

	pathname = "/";
	rerender(<CanvasKeepAlive />);
	expect(screen.getByTestId("canvas-page")).toBe(page);
	expect(page.parentElement?.getAttribute("aria-hidden")).toBe("true");
	expect(page.parentElement?.className).toContain("invisible");
	expect(mounts.count).toBe(1);

	pathname = "/canvas";
	rerender(<CanvasKeepAlive />);
	expect(screen.getByTestId("canvas-page")).toBe(page);
	expect(page.parentElement?.getAttribute("aria-hidden")).toBe("false");
	expect(mounts.count).toBe(1);
});
