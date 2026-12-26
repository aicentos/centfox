import { describe, expect, it } from "vitest";

import {
	resolveDetectedPlatformLabel,
	resolveDownloadOs,
	resolveDownloadTarget,
	resolveUnsignedInstallHint,
} from "../src/lib/download-target";

const VERSION = "0.1.0";
const BASE = "https://dl.centfox.aicentos.com/app";

/** Apple Silicon 上的 Chrome / Safari 同样上报 "Intel Mac OS X"，这是 issue #5 的根因。 */
const MAC_UA =
	"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";
const MAC_SAFARI_UA =
	"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
const WINDOWS_UA =
	"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";
const LINUX_UA =
	"Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";

describe("resolveDownloadOs", () => {
	it("区分 macOS、Windows 与 Linux", () => {
		expect(resolveDownloadOs(MAC_UA)).toBe("macos");
		expect(resolveDownloadOs(WINDOWS_UA)).toBe("windows");
		expect(resolveDownloadOs(LINUX_UA)).toBe("linux");
	});

	it("手机 UA 不归为任何桌面系统", () => {
		// 回归用例：iPhone 的 UA 里带 "Mac OS X"、Android 的带 "Linux"，
		// 旧实现会因此给手机推 dmg / AppImage，用户根本装不了。
		const IPHONE_UA =
			"Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
		const ANDROID_UA =
			"Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36";
		expect(resolveDownloadOs(IPHONE_UA)).toBe("mobile");
		expect(resolveDownloadOs(ANDROID_UA)).toBe("mobile");
	});
});

describe("resolveDownloadTarget", () => {
	it("只有 UA 时不会把 Mac 判成 Intel", () => {
		// 回归用例：旧实现用 /ARM|arm64|aarch64/ 匹配 UA，Apple 芯片因此拿到 x64 安装包。
		expect(resolveDownloadTarget({ userAgent: MAC_UA }, { version: VERSION }).architecture).not.toBe("x64");
	});

	it("Apple 芯片的 Mac 拿 arm64 安装包", () => {
		const target = resolveDownloadTarget({ userAgent: MAC_UA, architectureHint: "arm" }, { version: VERSION });
		expect(target.architecture).toBe("arm64");
		expect(target.href).toBe(`${BASE}/Centfox-${VERSION}-arm64.dmg`);
		expect(target.label).toBe("MAC ARM64 (APPLE SILICON)");
		expect(target.versionLabel).toBe(`v${VERSION} · DMG`);
	});

	it("Intel Mac 按架构提示拿无后缀的 x64 安装包并标注 Intel", () => {
		const target = resolveDownloadTarget({ userAgent: MAC_UA, architectureHint: "x86" }, { version: VERSION });
		expect(target.architecture).toBe("x64");
		expect(target.href).toBe(`${BASE}/Centfox-${VERSION}.dmg`);
		expect(target.label).toBe("MAC X64 (INTEL)");
	});

	it("本版没有 Intel 包时，Intel Mac 不拿死链、改去历史版本区", () => {
		// 回归用例：v0.1.18 起默认不打 x64，Intel 入口指向不存在的 DMG（404）。
		const target = resolveDownloadTarget(
			{ userAgent: MAC_UA, architectureHint: "x86" },
			{ version: VERSION, intelAvailable: false },
		);
		expect(target.architecture).toBe("x64");
		expect(target.href).toBe("#dlHistory");
		expect(target.versionLabel).toContain("未提供 Intel 包");
	});

	it("本版没有 Intel 包时，未知架构也不指路「其他版本」", () => {
		const target = resolveDownloadTarget(
			{ userAgent: MAC_SAFARI_UA },
			{ version: VERSION, intelAvailable: false },
		);
		expect(target.href).toBe(`${BASE}/Centfox-${VERSION}-arm64.dmg`);
		expect(target.versionLabel).not.toContain("Intel");
	});

	it("拿不到架构提示时（Safari）默认 arm64，并在版本标签里指路 Intel 版", () => {
		const target = resolveDownloadTarget({ userAgent: MAC_SAFARI_UA }, { version: VERSION });
		expect(target.architecture).toBe("unknown");
		expect(target.href).toBe(`${BASE}/Centfox-${VERSION}-arm64.dmg`);
		expect(target.versionLabel).toContain("Intel");
	});

	it("Windows 与 Linux 走各自的无架构歧义安装包", () => {
		const windows = resolveDownloadTarget({ userAgent: WINDOWS_UA }, { version: VERSION });
		expect(windows.href).toBe(`${BASE}/Centfox-${VERSION}-win-x64.exe`);
		expect(windows.label).toBe("WINDOWS X64");
		expect(windows.versionLabel).not.toContain("Intel");

		const linux = resolveDownloadTarget({ userAgent: LINUX_UA }, { version: VERSION });
		expect(linux.href).toBe(`${BASE}/Centfox-${VERSION}.AppImage`);
		expect(linux.label).toBe("LINUX X64");
	});

	it("沿用调用方给定的产物根地址", () => {
		const target = resolveDownloadTarget(
			{ userAgent: MAC_UA, architectureHint: "arm" },
			{ version: VERSION, base: "https://example.test/app" },
		);
		expect(target.href).toBe(`https://example.test/app/Centfox-${VERSION}-arm64.dmg`);
	});
});

describe("平台识别高亮与未签名提示", () => {
	it("识别标签明示平台与芯片，未识别芯片时说明默认", () => {
		expect(resolveDetectedPlatformLabel(resolveDownloadTarget({ userAgent: WINDOWS_UA }, { version: VERSION }))).toEqual({
			zh: "Windows x64",
			en: "Windows x64",
		});
		expect(
			resolveDetectedPlatformLabel(
				resolveDownloadTarget({ userAgent: MAC_UA, architectureHint: "x86" }, { version: VERSION }),
			).zh,
		).toBe("macOS Intel");
		expect(resolveDetectedPlatformLabel(resolveDownloadTarget({ userAgent: MAC_SAFARI_UA }, { version: VERSION })).zh).toContain(
			"芯片未识别",
		);
	});

	it("macOS 未签名提示前置右键打开与隐私设置兜底，中英齐全", () => {
		const hint = resolveUnsignedInstallHint("macos");
		expect(hint?.body.zh).toContain("右键");
		expect(hint?.body.zh).toContain("仍要打开");
		expect(hint?.body.en).toContain("right-click");
		expect(hint?.body.en).toContain("Open Anyway");
	});

	it("Windows 未签名提示前置 SmartScreen 仍要运行，中英齐全", () => {
		const hint = resolveUnsignedInstallHint("windows");
		expect(hint?.body.zh).toContain("SmartScreen");
		expect(hint?.body.zh).toContain("仍要运行");
		expect(hint?.body.en).toContain("Run anyway");
	});

	it("Linux 与手机没有同类系统拦截，不给未签名提示", () => {
		expect(resolveUnsignedInstallHint("linux")).toBeUndefined();
		expect(resolveUnsignedInstallHint("mobile")).toBeUndefined();
	});
});
