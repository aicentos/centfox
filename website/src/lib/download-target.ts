/**
 * 官网下载入口的平台 / 架构解析（纯函数，便于直接单元测试）。
 *
 * macOS 的 UA 字符串被浏览器冻结成 `Macintosh; Intel Mac OS X`，Apple Silicon
 * 机器同样如此，所以不能据此判成 x64；可用的真实信号只有 Chromium 的 UA-CH
 * 架构提示。拿不到提示（Safari / Firefox）时按装机量多数派默认 Apple 芯片。
 * 当前版本不一定有 Intel 包（v0.1.18 起默认不打 x64），调用方按真实资产
 * 传入 intelAvailable：没有时不指路「其他版本」，Intel 设备的主按钮改带
 * 用户去历史版本区，而不是给一条 404 死链。
 */

export const DESKTOP_DOWNLOAD_BASE = "https://dl.centfox.aicentos.com/app";

export type DownloadOs = "macos" | "windows" | "linux" | "mobile";

export type DownloadArchitecture = "arm64" | "x64" | "unknown";

export interface DownloadSignals {
	/** navigator.userAgent */
	readonly userAgent: string;
	/** UA-CH `architecture` 提示（Chromium 提供，形如 "arm" / "x86"），拿不到则为 undefined。 */
	readonly architectureHint?: string | undefined;
}

export interface DownloadTargetOptions {
	readonly version: string;
	/** 版本号只出现在文件名中，所有桌面安装包共用下载目录。 */
	readonly base?: string;
	/** 架构未知时是否在版本标签里指路 Intel 版，默认 true；无 Intel 包时自动不指路。 */
	readonly intelHint?: boolean;
	/** 当前版本是否真有 macOS Intel 包（按 Release 资产核对），默认 true。 */
	readonly intelAvailable?: boolean;
}

export interface DownloadTarget {
	readonly os: DownloadOs;
	readonly architecture: DownloadArchitecture;
	readonly href: string;
	/** 主按钮文案，沿用全站大写英文风格。 */
	readonly label: string;
	/** 主按钮下方的版本标签。 */
	readonly versionLabel: string;
}

/** 中英成对文案，与 app/lang 的 LocalizedText 同形；lib 不反向依赖 app 层。 */
export interface DownloadText {
	readonly zh: string;
	readonly en: string;
}

/** 首屏明示「识别到了什么平台」，让推荐结果可核对，而不是只给一个按钮。 */
export function resolveDetectedPlatformLabel(target: DownloadTarget): DownloadText {
	if (target.os === "mobile") return { zh: "手机", en: "Mobile device" };
	if (target.os === "windows") return { zh: "Windows x64", en: "Windows x64" };
	if (target.os === "linux") return { zh: "Linux x64", en: "Linux x64" };
	if (target.architecture === "arm64") return { zh: "macOS Apple Silicon", en: "macOS Apple Silicon" };
	if (target.architecture === "x64") return { zh: "macOS Intel", en: "macOS Intel" };
	return {
		zh: "macOS（芯片未识别，默认 Apple Silicon）",
		en: "macOS (chip not detected, defaulting to Apple Silicon)",
	};
}

export interface UnsignedInstallHint {
	readonly title: DownloadText;
	readonly body: DownloadText;
}

/**
 * 未签名安装提示：macOS / Windows 首启都会拦，必须在下载按钮旁前置说明，
 * 不能等用户装不上再去页底 FAQ 找。Linux / 手机没有同类系统拦截，不给提示。
 */
export function resolveUnsignedInstallHint(os: DownloadOs): UnsignedInstallHint | undefined {
	if (os === "macos") {
		return {
			title: { zh: "未签名提示 · macOS", en: "Unsigned build · macOS" },
			body: {
				zh: "安装包尚未签名，首次打开可能提示「无法验证开发者」：右键（或 Control 点击）Centfox 选择「打开」，再点「打开」确认；若仍被拦，到「系统设置 → 隐私与安全性」点「仍要打开」。只对从本页下载的安装包这样做。",
				en: "This build is not code-signed yet, so macOS may say the developer cannot be verified on first launch: right-click (or Control-click) Centfox, choose “Open”, then confirm “Open”. If it is still blocked, use System Settings → Privacy & Security → “Open Anyway”. Only do this for installers downloaded from this page.",
			},
		};
	}
	if (os === "windows") {
		return {
			title: { zh: "未签名提示 · Windows", en: "Unsigned build · Windows" },
			body: {
				zh: "安装包尚未签名，SmartScreen 可能弹窗拦截：点「更多信息」→「仍要运行」即可继续。只对从本页下载的安装包这样做，来源不明时请取消安装。",
				en: "This build is not code-signed yet, so SmartScreen may block it: click “More info” → “Run anyway” to continue. Only do this for installers downloaded from this page; cancel if the source is unclear.",
			},
		};
	}
	return undefined;
}

const ARM_TOKEN = /arm64|aarch64|armv8|(?:^|[^a-z])arm(?:$|[^a-z])/i;
const X86_TOKEN = /x86|i[3-6]86|amd64|x64|intel/i;

export function resolveDownloadOs(userAgent: string): DownloadOs {
	// 手机/平板装不了桌面包，得先单独归类：iPhone 的 UA 带 "Mac OS X"，不拦就拿到 dmg；
	// Android 的 UA 带 "Linux"，不拦就拿到 AppImage。
	if (/iPhone|iPad|iPod|Android/i.test(userAgent)) return "mobile";
	if (/Mac/i.test(userAgent)) return "macos";
	if (/Win/i.test(userAgent)) return "windows";
	return "linux";
}

export function resolveMacArchitecture(signals: DownloadSignals): DownloadArchitecture {
	const hint = signals.architectureHint?.trim();
	if (hint) {
		if (ARM_TOKEN.test(hint)) return "arm64";
		if (X86_TOKEN.test(hint)) return "x64";
	}
	// UA 兜底只认 ARM 字样："Intel Mac OS X" 在两种芯片上都会出现，不能当作 x64。
	return ARM_TOKEN.test(signals.userAgent) ? "arm64" : "unknown";
}

export function resolveDownloadTarget(
	signals: DownloadSignals,
	{ version, base = DESKTOP_DOWNLOAD_BASE, intelHint = true, intelAvailable = true }: DownloadTargetOptions,
): DownloadTarget {
	const os = resolveDownloadOs(signals.userAgent);

	if (os === "mobile") {
		// 手机上的主按钮不下载安装包，只把用户带到本页的手机端安装说明。
		return {
			os,
			architecture: "unknown",
			href: "#dlMobile",
			label: "查看手机安装方式",
			versionLabel: "iPhone 需 iOS 26+ · Android 直接装",
		};
	}

	if (os === "windows") {
		return {
			os,
			architecture: "x64",
			href: `${base}/Centfox-${version}-win-x64.exe`,
			label: "WINDOWS X64",
			versionLabel: `v${version} · EXE`,
		};
	}

	if (os === "linux") {
		return {
			os,
			architecture: "x64",
			href: `${base}/Centfox-${version}.AppImage`,
			label: "LINUX X64",
			versionLabel: `v${version} · AppImage`,
		};
	}

	const architecture = resolveMacArchitecture(signals);
	if (architecture === "x64") {
		if (!intelAvailable) {
			// 本版没有 Intel 包：arm64 包在 Intel 机器上装不了，不拿它冒充推荐；
			// 带用户去历史版本区，那里有真打过 Intel 包的旧版。
			return {
				os,
				architecture,
				href: "#dlHistory",
				label: "MAC X64 (INTEL)",
				versionLabel: `v${version} · 本版未提供 Intel 包，可在下方历史版本下载`,
			};
		}
		return {
			os,
			architecture,
			href: `${base}/Centfox-${version}.dmg`,
			label: "MAC X64 (INTEL)",
			versionLabel: `v${version} · DMG`,
		};
	}

	return {
		os,
		architecture,
		href: `${base}/Centfox-${version}-arm64.dmg`,
		label: "MAC ARM64 (APPLE SILICON)",
		versionLabel:
			architecture === "unknown" && intelHint && intelAvailable
				? `v${version} · DMG · Intel 芯片请选「其他版本」`
				: `v${version} · DMG`,
	};
}
