import { describe, expect, it } from "vitest";
import { resolveRemoteClientKind } from "./remote-device-kind.js";

describe("resolveRemoteClientKind", () => {
	it("trusts a reported kind over the name", () => {
		expect(resolveRemoteClientKind("web", "Pixel 9")).toBe("web");
		expect(resolveRemoteClientKind("phone", "Chrome · macOS")).toBe("phone");
	});

	it("falls back to the browser name for records paired before clientKind", () => {
		for (const name of [
			"Chrome · macOS",
			"Safari · iOS",
			"Firefox · Windows",
			"Edge · Linux",
			"Centfox Web",
			"浏览器",
		]) {
			expect(resolveRemoteClientKind(undefined, name)).toBe("web");
		}
	});

	it("treats anything else without a kind as a phone", () => {
		for (const name of ["Xiaomi 14", "iPhone", "Pixel 9", "工作手机", "mobile-3f9c2a"]) {
			expect(resolveRemoteClientKind(undefined, name)).toBe("phone");
		}
	});
});
