import { describe, expect, it } from "vitest";
import { webDeviceName } from "../src/lib/device-name";

describe("webDeviceName", () => {
	it.each([
		// Chrome on macOS（UA 里也带 Safari/，不能误判 Safari）
		[
			"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
			"Chrome · macOS",
		],
		// Edge on Windows（UA 里带 Chrome/ 与 Safari/，不能误判 Chrome）
		[
			"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
			"Edge · Windows",
		],
		// Opera on Windows（OPR/ token，同样带 Chrome/）
		[
			"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 OPR/116.0.0.0",
			"Opera · Windows",
		],
		// Safari on macOS
		[
			"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15",
			"Safari · macOS",
		],
		// Firefox on Linux
		["Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0", "Firefox · Linux"],
		// Firefox on Windows
		["Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0", "Firefox · Windows"],
		// Chrome on Android（UA 带 Linux，不能误判 Linux）
		[
			"Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
			"Chrome · Android",
		],
		// Samsung Internet on Android（带 Chrome/，不能误判 Chrome）
		[
			"Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36",
			"Samsung Internet · Android",
		],
		// Safari on iPhone（UA 带 like Mac OS X，不能误判 macOS）
		[
			"Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1",
			"Safari · iOS",
		],
		// Chrome on iOS（CriOS token）
		[
			"Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.0.0 Mobile/15E148 Safari/604.1",
			"Chrome · iOS",
		],
		// Edge on Android（EdgA token）
		[
			"Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 EdgA/131.0.0.0",
			"Edge · Android",
		],
		// Vivaldi on Linux（带 Chrome/，不能误判 Chrome）
		[
			"Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Vivaldi/7.0.0.0",
			"Vivaldi · Linux",
		],
		// Chrome on ChromeOS
		[
			"Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
			"Chrome · ChromeOS",
		],
	])("parses %s", (userAgent, expected) => {
		expect(webDeviceName(userAgent)).toBe(expected);
	});

	it("falls back when the UA is empty or unrecognizable", () => {
		expect(webDeviceName("")).toBe("Web 浏览器");
		expect(webDeviceName("SomeCustomAgent/1.0")).toBe("Web 浏览器");
	});

	it("keeps the OS when only the OS is recognizable", () => {
		expect(webDeviceName("Mozilla/5.0 (Windows NT 10.0; Win64; x64) CustomShell/2.0")).toBe("Web 浏览器 · Windows");
	});

	it("keeps the browser when only the browser is recognizable", () => {
		expect(webDeviceName("CustomOS Mozilla/5.0 Chrome/131.0.0.0")).toBe("Chrome");
	});

	it("never exceeds the 128-char hello.deviceName limit", () => {
		expect(webDeviceName("Chrome/131.0.0.0 ".repeat(50)).length).toBeLessThanOrEqual(128);
	});
});
