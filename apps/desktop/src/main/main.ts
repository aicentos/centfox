import "./telemetry/bootstrap.js";
import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { URL } from "node:url";
import { app, BrowserWindow, dialog, ipcMain, nativeTheme, powerMonitor, protocol, session, shell } from "electron";
import type { ExternalApplicationKind } from "../preload/api-types/system.js";
import { resolveAppUserModelId } from "../shared/app-icon.js";
import { APP_RUNTIME_NAME } from "../shared/app-identity.js";
import { isCloudBuildEnabled } from "../shared/feature-flags.js";
import { PLUGIN_PACKAGE_OPEN_EVENT } from "../shared/plugin-ipc.js";
import { configureRendererCdp } from "./app-debug/ui/renderer-cdp.js";
import { registerAppLifecycleIpc } from "./app-lifecycle.js";
import { getAppVersion } from "./app-version.js";
import { CENTFOX_HOME_ENV, getCentfoxHomePath } from "./centfox-home.js";
import { detectCliMode } from "./cli/detect-cli-mode.js";
import type { CloudMainHandle } from "./cloud/index.js";
import { startLocalCrashReporter } from "./crash-dumps.js";
import { ensureCentfoxCommandShim, ensureDevCentfoxCliShim, ensureDevCliShim } from "./dev-cli-shim.js";
import { getDiagnosticsLogPath, installChromiumFetchForMain, installMainDiagnostics } from "./diagnostics.js";
import { listExternalApplications, openPathWithApplication, openPathWithDefaultApplication } from "./external-apps.js";
import { revealItemInFolder } from "./filesystem/reveal-item.js";
import { fixPathAsync } from "./fix-path.js";
import { initAppLanguage } from "./i18n/index.js";
import type { IpcTeardown } from "./ipc/index.js";
import { syncQuickPanelTrigger } from "./ipc/quickpanel.js";
import type { DesktopLocalRpcServerHandle } from "./local-rpc/server.js";
import { getAppLogger } from "./logger.js";
import { parseMarketplaceDeepLink } from "./marketplace-deep-link.js";
import { createMemorySampler } from "./memory/memory-sampler.js";
import { NOTIFICATION_NAVIGATE_CHANNEL } from "./notifications/notification-service.js";
import { openExternalUrl } from "./open-external.js";
import { pluginPackageOpenQueue } from "./plugins/plugin-package-open-queue.js";
import {
	APP_ASSET_PROTOCOL_PRIVILEGE,
	FILE_PROTOCOL_PRIVILEGE,
	MEDIA_PROTOCOL_PRIVILEGE,
	PLUGIN_PROTOCOL_PRIVILEGES,
	THEME_PROTOCOL_PRIVILEGE,
} from "./protocol-privileges.js";
import { createQuickPanelWindow } from "./quickpanel-window.js";
import { executeBeforeQuit, setQuitCleanup } from "./quit-cleanup.js";
import { configureRemoteVideoEncoding } from "./remote-control/remote-video-encoding.js";
import { acquireSingleInstanceLockWithRetry } from "./single-instance-lock.js";
import { createStartupTrace } from "./startup-trace.js";
import { initializeMainTelemetry, shutdownMainTelemetry } from "./telemetry/index.js";
import {
	createTray,
	getHideToTrayOnClose,
	getTray,
	rebuildTrayContextMenu,
	setHideToTrayOnClose,
} from "./tray-manager.js";
import { resetUiZoom, stepUiZoom } from "./ui-zoom/ui-zoom-service.js";
import { consumePendingUpdateRelaunch, hasPendingUpdateRelaunch } from "./update-relaunch-marker.js";
import { applyWindowBackgroundColor } from "./window-background.js";
import {
	createWindow,
	getMainWindow,
	loadMainWindow,
	markMainWindowBootPainted,
	markMainWindowRendererReady,
	revealMainWindow,
	setMainWindow,
	setRendererSuspendedListener,
	setRendererSuspensionBlocked,
	setRendererSuspensionBlocker,
	showMainWindow,
	waitForMainWindowRendererReady,
	wakeSuspendedMainWindowRenderer,
} from "./window-manager.js";

configureRemoteVideoEncoding(app.commandLine, process.platform, process.versions.chrome ?? "");

// 启动早期异步修复 GUI 进程的 PATH(补回 homebrew 等登录 shell 路径),不阻塞
// app.whenReady() 和首屏窗口创建。详见 fix-path.ts。
void fixPathAsync();

const PROTOCOL = "centfox";
// AppUserModelID 定义在 shared/app-icon：图标服务绑定窗口时用的是同一份。
// 三处（打包 appId、安装器、窗口绑定）不一致时任务栏会把同一个应用当成两个。
// registerSchemesAsPrivileged 整个进程只能调用一次且须在 ready 前：
// 所有自定义 scheme（插件、主题、应用资源、媒体流）的特权声明在此合并注册。
protocol.registerSchemesAsPrivileged([
	...PLUGIN_PROTOCOL_PRIVILEGES,
	THEME_PROTOCOL_PRIVILEGE,
	MEDIA_PROTOCOL_PRIVILEGE,
	FILE_PROTOCOL_PRIVILEGE,
	APP_ASSET_PROTOCOL_PRIVILEGE,
]);
const isMac = process.platform === "darwin";
const appRoot = app.isPackaged ? app.getAppPath() : process.cwd();
const devMainEntryPath = join(appRoot, "dist/main/index.js");
const packagedCliBinaryName = process.platform === "win32" ? "centfox.exe" : "centfox";
const packagedCliPlatformTag = `${process.platform}-${process.arch}`;
const packagedCliAppPath = join(process.resourcesPath, "cli-app", "bin", packagedCliPlatformTag, packagedCliBinaryName);
// 仅扫描 argv 判断是否 one-shot CLI / agent-rpc，不提前加载各 CLI 实现模块；
// 具体的 parse/run 在 app.whenReady 对应分支里按需动态导入。
const cliMode = detectCliMode(process.argv);
const isCliMode = cliMode !== null;

initializeMainTelemetry({ enabled: !isCliMode });

// 给 V8 老生代一个明确上限：超过会抛 `RangeError: Invalid string length` /
// JS heap out of memory，能被 uncaughtException 接到并落盘栈；否则任 RSS 自然
// 膨胀，最终被 Linux OOM Killer SIGKILL，进程静默消失、连一行日志都来不及写。
// 4096MB 是当前桌面端图片/PDF/批量任务工作集的经验上限，未来如果常驻数据更大
// 再上调；CLI 模式跑短任务，沿用默认值即可。
if (!isCliMode) {
	app.commandLine.appendSwitch("js-flags", "--max-old-space-size=4096");
	if (isMac) {
		// Electron 37 (Chromium 138) 在 macOS 上默认启用 SkiaGraphite，在毛玻璃窗口 +
		// 全屏 backdrop-filter 浮层（SplashPanel）上会触发严重 GPU 合成卡顿；回退到 Ganesh Metal。
		const disabled = app.commandLine
			.getSwitchValue("disable-features")
			.split(",")
			.map((value) => value.trim())
			.filter(Boolean);
		if (!disabled.some((value) => value.split(/[<:]/)[0] === "SkiaGraphite")) {
			app.commandLine.appendSwitch("disable-features", [...disabled, "SkiaGraphite"].join(","));
		}
	}
	// 尽早启动，覆盖 ready 之前就可能发生的原生崩溃（例如拉起 GPU / 渲染进程时 Chromium 自己 CHECK 失败）。
	startLocalCrashReporter();
}

// agent-rpc mode talks to its parent over stdout via the coding-agent
// RPC protocol (NDJSON). Two console-related hazards we have to defuse:
//
//   1) installMainDiagnostics() monkey-patches console.log into a file
//      logger. coding-agent's RPC output goes through `console.log` so
//      the patch would swallow every response and the sidecar hangs on
//      handshake. Skip it.
//   2) Other main-process modules (installChromiumFetchForMain,
//      registerLocalNetworkAccess, sandbox probes…) call `console.log`
//      for status. With (1) skipped, those land on raw stdout and
//      interleave with RPC NDJSON, corrupting the protocol. Redirect
//      every console method to stderr in agent-rpc mode so the only
//      thing on stdout is coding-agent's own JSON.
if (cliMode === "agent-rpc") {
	const writeStderr = (level: string, args: unknown[]) => {
		const line = args.map((a) => (typeof a === "string" ? a : JSON.stringify(a, null, 0))).join(" ");
		process.stderr.write(`[${level}] ${line}\n`);
	};
	console.log = (...args: unknown[]) => writeStderr("log", args);
	console.info = (...args: unknown[]) => writeStderr("info", args);
	console.warn = (...args: unknown[]) => writeStderr("warn", args);
	console.error = (...args: unknown[]) => writeStderr("error", args);
	console.debug = (...args: unknown[]) => writeStderr("debug", args);
	// Quietly swallow stdin errors so a parent-side EPIPE / ECONNRESET
	// doesn't surface as a Node unhandledException before readline has
	// a chance to attach its own listeners. Deliberately do NOT call
	// resume() here — that would drain bytes the downstream readline
	// expects to read as the handshake line.
	if (process.stdin) {
		process.stdin.on("error", () => {});
	}
} else {
	installMainDiagnostics();
}
const mainLog = getAppLogger("main");
/**
 * 启动阶段打点：每个阶段一行 `[startup] <label> at=…ms delta=…ms`。
 * Windows「启动后无响应 / 闪退」只有用户日志能定性，所以这里覆盖到首屏与真实内容可见为止，
 * 并把进程启动前的 Electron 引导、单实例锁等待一起算进 at。
 */
const startupTrace = createStartupTrace({ log: mainLog });
startupTrace.mark("main-module-loaded");
/** 项目自建的 Cloudflare 中继；用户可在配置里改成自己的部署。换托管时改这个域名的指向，不改地址。 */
const DEFAULT_REMOTE_RELAY_BASE_URL = "wss://relay.centfox.aicentos.com";
/** 以前的默认中继：之前配对的手机还记着它，电脑在那里也等着，直到告诉过手机新地址。 */
const LEGACY_REMOTE_RELAY_BASE_URLS: readonly string[] = [];
const rendererCdp = configureRendererCdp({
	isCliMode,
	isPackaged: app.isPackaged,
	devServerUrl: process.env.CENTFOX_DESKTOP_DEV_URL,
	portValue: process.env.CENTFOX_DEBUG_CDP_PORT,
});
process.env[CENTFOX_HOME_ENV] = getCentfoxHomePath();

if (isCliMode) {
	const cliUserDataDir =
		cliMode === "ocr"
			? "centfox-ocr-cli"
			: cliMode === "pdf"
				? "centfox-pdf-cli"
				: cliMode === "action"
					? `centfox-action-cli-${process.pid}`
					: cliMode === "help"
						? `centfox-help-cli-${process.pid}`
						: `centfox-agent-rpc-${process.pid}`;
	app.setPath("userData", join(tmpdir(), cliUserDataDir));
	app.commandLine.appendSwitch("disable-gpu");
	app.commandLine.appendSwitch("disable-gpu-shader-disk-cache");
	app.commandLine.appendSwitch("disk-cache-size", "0");
	// Linux: the CLI/agent-rpc child is a headless Electron spawned from
	// within the parent Electron (im-gateway → coding-agent-spec bin =
	// process.execPath + --agent-rpc). Chromium's setuid/namespace sandbox
	// frequently fails to initialize for such a nested spawn (no suid
	// chrome-sandbox, restricted unprivileged user namespaces), and
	// `app.whenReady()` then never resolves — the IM host sees a 10s
	// "handshake timed out" with no child stderr because runAgentRpcCommand
	// runs inside whenReady(). The child renders no untrusted web content,
	// so disabling the sandbox here is safe. `disable-dev-shm-usage` avoids
	// the related /dev/shm-too-small hang on minimal Linux setups.
	if (process.platform === "linux") {
		app.commandLine.appendSwitch("no-sandbox");
		app.commandLine.appendSwitch("disable-dev-shm-usage");
	}
	// CLI mode is agent-driven: keep stderr clean of Electron's dev-time
	// security advisories so callers can rely on stderr being structured
	// NDJSON progress + errors only.
	process.env.ELECTRON_DISABLE_SECURITY_WARNINGS = "true";
}

// app 名字必须在任何 safeStorage 调用之前固定，且开发态与打包版取同一个值：
// safeStorage 按 app 名字定位主密钥，名字分叉会让两侧各持一把密钥，
// 共享 ~/.centfox 时表现为凭据"丢失"并互相覆盖（见 shared/app-identity.ts）。
app.name = APP_RUNTIME_NAME;

let ipcTeardown: IpcTeardown | undefined;
let teardownSchedulerIpc: (() => void) | undefined;
let teardownBatchTasksIpc: (() => void) | undefined;
let stopPresetAutoSync: (() => void) | undefined;
let stopWorktreeAutoCleanup: (() => void) | undefined;
let stopWorkingCopyCleanup: (() => void) | undefined;
let localRpcServer: DesktopLocalRpcServerHandle | undefined;
let appMonitorInitializationPromise: Promise<void> | undefined;
let teardownAllIpcRef: typeof import("./ipc/index.js").teardownAllIpc | undefined;
let registerSchedulerIpcRef: typeof import("./ipc/index.js").registerSchedulerIpc | undefined;
let terminalIpcModule: typeof import("./ipc/terminal.js") | undefined;
let sharedRuntimeModule: typeof import("./runtime.js") | undefined;

function ensureAppMonitorInitialized(): Promise<void> {
	appMonitorInitializationPromise ??= import("./app-monitor/app-monitor-service.js").then((module) =>
		module.initializeAppMonitor(),
	);
	return appMonitorInitializationPromise;
}

function attachMainWindowLifecycle(mainWindow: BrowserWindow): void {
	const sendWindowMaximizedChanged = () => {
		mainWindow.webContents.send("centfox:window:maximized-changed", mainWindow.isMaximized());
	};
	mainWindow.on("maximize", sendWindowMaximizedChanged);
	mainWindow.on("unmaximize", sendWindowMaximizedChanged);

	// 全屏不进最大化事件序列（macOS 上两者完全独立），需要单独广播，
	// 否则宿主标签栏的全屏切换按钮无法跟着系统行为（Esc / 绿灯）同步状态。
	const sendWindowFullScreenChanged = () => {
		mainWindow.webContents.send("centfox:window:full-screen-changed", mainWindow.isFullScreen());
	};
	mainWindow.on("enter-full-screen", sendWindowFullScreenChanged);
	mainWindow.on("leave-full-screen", sendWindowFullScreenChanged);

	// On macOS: close button hides window (follows macOS platform convention)
	// On Windows/Linux: close button hides to tray
	mainWindow.on("close", (event) => {
		if (isMac) {
			const appAny = app as typeof app & { isQuitting?: boolean };
			if (!appAny.isQuitting) {
				event.preventDefault();
				getMainWindow()?.hide();
				return;
			}
		} else if (getHideToTrayOnClose() && getTray()) {
			const appAny = app as typeof app & { isQuitting?: boolean };
			if (!appAny.isQuitting) {
				event.preventDefault();
				getMainWindow()?.hide();
				rebuildTrayContextMenu();
			}
		}
	});

	mainWindow.on("closed", () => {
		setMainWindow(null);
		if (ipcTeardown) {
			teardownAllIpcRef?.(ipcTeardown);
			ipcTeardown = undefined;
		}
		if (teardownSchedulerIpc) {
			teardownSchedulerIpc();
			teardownSchedulerIpc = undefined;
		}
		if (teardownBatchTasksIpc) {
			teardownBatchTasksIpc();
			teardownBatchTasksIpc = undefined;
		}
		stopWorktreeAutoCleanup?.();
		stopWorktreeAutoCleanup = undefined;
		stopWorkingCopyCleanup?.();
		stopWorkingCopyCleanup = undefined;
		if (stopPresetAutoSync) {
			stopPresetAutoSync();
			stopPresetAutoSync = undefined;
		}
	});
}

// Register the centfox:// protocol for pairing invites and other deep links.
// Deferred until after renderer content paint (with isDefaultProtocolClient guard)
// so Windows cold start avoids synchronous HKCU registry writes before app.whenReady().
function registerProtocolClient(): void {
	if (isCliMode) return;
	if (!app.isPackaged && process.platform === "win32") {
		if (!app.isDefaultProtocolClient(PROTOCOL, process.execPath, [devMainEntryPath])) {
			app.setAsDefaultProtocolClient(PROTOCOL, process.execPath, [devMainEntryPath]);
		}
		return;
	}
	if (!app.isDefaultProtocolClient(PROTOCOL)) {
		app.setAsDefaultProtocolClient(PROTOCOL);
	}
}

// 云服务模块句柄：lite 构建（CENTFOX_CLOUD_ENABLED=false）恒为 null。
let cloudMain: CloudMainHandle | null = null;

function handleProtocolUrl(rawUrl: string): void {
	// 官网能力市场安装深链：打开对应条目详情；install 意图由 renderer 弹权限确认后安装。
	const marketplace = parseMarketplaceDeepLink(rawUrl);
	if (marketplace) {
		void waitForMainWindowRendererReady(30_000).then(() => {
			const mainWindow = getMainWindow();
			if (mainWindow && !mainWindow.webContents.isDestroyed()) {
				mainWindow.webContents.send(NOTIFICATION_NAVIGATE_CHANNEL, {
					type: "marketplace-detail",
					abilityType: marketplace.type,
					slug: marketplace.slug,
					install: marketplace.install,
				});
			}
		});
		return;
	}
	try {
		const parsed = new URL(rawUrl);
		// OAuth 回调（centfox://oauth/callback）由 cloud 模块处理；
		// lite 构建没有 cloud 模块，深链直接忽略。
		cloudMain?.handleProtocolUrl(parsed);
	} catch {
		// Ignore malformed URLs
	}
}

function receiveProtocolUrl(rawUrl: string): void {
	handleProtocolUrl(rawUrl);
	const mainWindow = getMainWindow();
	if (mainWindow) {
		if (mainWindow.isMinimized()) mainWindow.restore();
		// loopback 回调时前台是浏览器，只 focus 窗口不足以把应用抢回来。
		if (isMac) app.focus({ steal: true });
		mainWindow.focus();
	}
}

// macOS: app may already be running when protocol URL is opened
app.on("open-url", (event, url) => {
	event.preventDefault();
	receiveProtocolUrl(url);
});

// Windows/Linux: second instance passes URL via argv
// 更新交棒后新进程可能在旧进程还没释放锁的时候就启动（Electron 在 shutdown 期间才
// spawn relaunch 目标，Windows 看门狗还会自行拉起一次）。此时直接放弃会走 exit(0)
// 静默消失，用户看到的是「点了重启，桌面没有应用」——所以只在更新重启时有限重试。
const relaunchingAfterUpdate = !isCliMode && hasPendingUpdateRelaunch(getCentfoxHomePath());
startupTrace.mark("single-instance-lock-check-start");
const gotSingleLock = isCliMode
	? true
	: acquireSingleInstanceLockWithRetry(() => app.requestSingleInstanceLock(), {
			retry: relaunchingAfterUpdate,
		});
startupTrace.mark("single-instance-lock-check-end");
if (!isCliMode) {
	pluginPackageOpenQueue.enqueueFromArgv(process.argv);
}
// Windows/Linux 冷启动：深链在 argv 里（macOS 走 open-url，二实例走 second-instance）。
const coldStartProtocolUrl = process.argv.find((arg) => arg.startsWith(`${PROTOCOL}://marketplace/`));
if (coldStartProtocolUrl && gotSingleLock) handleProtocolUrl(coldStartProtocolUrl);

// macOS Finder sends associated files through open-file. The queue holds
// startup events until the window can show the install authorization.
app.on("open-file", (event, filePath) => {
	if (!pluginPackageOpenQueue.enqueue(filePath)) return;
	event.preventDefault();
});

if (!gotSingleLock) {
	// 锁被另一个活着的实例持有：Electron 已经把这次启动转交给它（second-instance），
	// 本进程必须退出。旧代码只 exit(0)，用户在任务管理器里看到「启动一下又没了」，
	// 日志里却什么都没有。这里留下可检索的痕迹，用来区分「被转交」和「真的崩了」。
	mainLog.warn("[startup] single instance lock not acquired; exiting", {
		relaunchingAfterUpdate,
		cliMode: isCliMode,
	});
	startupTrace.mark("single-instance-lock-missing-exit");
	app.exit(0);
} else {
	app.on("second-instance", (_event, argv) => {
		const protocolUrl = argv.find((arg) => arg.startsWith(`${PROTOCOL}://`));
		if (protocolUrl) {
			handleProtocolUrl(protocolUrl);
		}
		pluginPackageOpenQueue.enqueueFromArgv(argv);
		showMainWindow();
	});
	/*
	 * Windows 只在「同一 AppUserModelID」上把窗口、任务栏按钮和固定到任务栏的快捷方式
	 * 认成同一个应用。不设时 Electron 用自己的默认 id，用户把应用固定到任务栏后，那个
	 * 快捷方式与运行中的窗口分属两个应用，图标只能退到 Electron 的内建图（看起来像
	 * React 图标）。安装器的 [Icons] 段写同一个 id，两边才对齐。
	 *
	 * 同一个 id 也意味着「同一个任务栏按钮只有一张图」：开发壳跑的是 electron.exe，跟已安装
	 * 的正式版共用一个 id 时会被并到一起，图标取系统给那个 id 记住的那张。所以开发壳用
	 * `.dev` 的独立 id（见 resolveAppUserModelId），它才能跟在设置里选的图标走。
	 */
	if (process.platform === "win32") app.setAppUserModelId(resolveAppUserModelId(app.isPackaged));

	app.whenReady().then(async () => {
		startupTrace.mark("app-ready");
		if (cliMode === "ocr") {
			const { parseOcrCliCommand, runOcrCliCommand } = await import("./cli/ocr-command.js");
			const command = parseOcrCliCommand(process.argv);
			const exitCode = command ? await runOcrCliCommand(command) : 1;
			app.exit(exitCode);
			return;
		}

		if (cliMode === "action") {
			const { parseActionCliCommand, runActionCliCommand } = await import("./cli/action-command.js");
			const command = parseActionCliCommand(process.argv);
			const exitCode = command ? await runActionCliCommand(command) : 1;
			app.exit(exitCode);
			return;
		}

		if (cliMode === "pdf") {
			const { parsePdfCliCommand, runPdfCliCommand } = await import("./cli/pdf-command.js");
			const command = parsePdfCliCommand(process.argv);
			const exitCode = command ? await runPdfCliCommand(command) : 1;
			// `app.quit()` does not honour `process.exitCode` reliably on macOS —
			// the graceful-quit flow can race with stdio flush and end up reporting
			// 0. Use `app.exit()` for headless one-shot CLI invocations.
			app.exit(exitCode);
			return;
		}

		if (cliMode === "help") {
			const { runHelpCliCommand } = await import("./cli/help-command.js");
			const exitCode = runHelpCliCommand();
			app.exit(exitCode);
			return;
		}

		if (cliMode === "agent-rpc") {
			// agent-rpc 子进程会发出 LLM 网络请求；macOS 15 Local Network
			// Privacy 会拦截 Node 默认 fetch 对私网地址的访问。改为直接使用
			// electron.net.fetch（Chromium 网络栈），不在启动时发送探测连接，
			// 避免拉起 macOS 本地网络授权弹窗。PDF / OCR CLI 不需要这条，
			// 因为它们不发跨进程网络请求。
			installChromiumFetchForMain();
			const [{ setClientVersion }, { parseAgentRpcCommand, runAgentRpcCommand }] = await Promise.all([
				import("@centfox/ai"),
				import("./cli/agent-rpc-command.js"),
			]);
			setClientVersion(getAppVersion());
			const exitCode = await runAgentRpcCommand(parseAgentRpcCommand(process.argv) ?? []);
			app.exit(exitCode);
			return;
		}

		// 内存工作集采样：把「用久了占多少内存、哪个进程涨的」变成可导出的证据。
		// 只在非 CLI 模式启动；CLI 是短任务且已在上方 return，不会走到这里。
		createMemorySampler({ log: mainLog });
		const { setClientVersion } = await import("@centfox/ai");
		setClientVersion(getAppVersion());

		mainLog.info("diagnostics log", getDiagnosticsLogPath());
		mainLog.info("ready", {
			isPackaged: app.isPackaged,
			appPath: app.getAppPath(),
			resourcesPath: process.resourcesPath,
			execPath: process.execPath,
			argv: process.argv,
		});

		// 在创建任何窗口/托盘菜单之前同步定语言：读 desktop-config.language
		//（system | zh | en；缺省 = system）。托盘菜单与系统通知据此取文案。
		initAppLanguage();
		// 必须在 initAppLanguage 之后：菜单文案在构建期解析。不装配则 mac 会沿用
		// Electron 默认菜单，打包版把 Reload / DevTools 直接暴露给终端用户。
		const { installApplicationMenu } = await import("./app-menu.js");
		installApplicationMenu();
		// 必须在 createWindow 之前注册：renderer preload 一加载就 sendSync 取初值，
		// 若晚于 createWindow 注册会与异步 page-load 抢跑、读到 undefined 回落错语言（首帧闪）。
		// i18n IPC 与具体窗口无关（广播给全部窗口），故脱离 registerAllIpc 独立早注册、app 级常驻。
		const { registerI18nIpc } = await import("./ipc/i18n.js");
		registerI18nIpc();
		const appLifecycle = registerAppLifecycleIpc({
			onRendererSuspensionBlocked: (blocked) => setRendererSuspensionBlocked(blocked),
			onRendererBootPainted: () => markMainWindowBootPainted(),
			onRendererIpcReady: () => markMainWindowRendererReady(),
		});

import { ensureCentfoxCommandShim, ensureDevCentfoxCliShim, ensureDevCliShim } from "./dev-cli-shim.js";
import { getDiagnosticsLogPath, installChromiumFetchForMain, installMainDiagnostics } from "./diagnostics.js";

				// 共享 runtime 懒初始化 + 应用级 MCP 预热放在首屏内容绘制后，避免阻塞 markReady()。
				ipcTeardown?.warmSessionRuntime();
				void import("./agent-runtime/composition.js").then(({ prewarmDesktopApplicationMcp }) =>
					prewarmDesktopApplicationMcp(),
				);

				// 预设服务商模型列表每 12 小时自动同步一次，延后到首屏内容绘制后启动。
				if (!stopPresetAutoSync) {
					void import("./models/presets/sync.js").then(({ startPresetModelsAutoSync }) => {
						stopPresetAutoSync ??= startPresetModelsAutoSync();
					});
				}

				// 按「设置 → 存储」里的规则自动清理 Centfox 建的 worktree（#165）；首次在启动两分钟后。
				void import("./worktrees/worktree-auto-cleanup-host.js").then(({ startDesktopWorktreeAutoCleanup }) => {
					stopWorktreeAutoCleanup ??= startDesktopWorktreeAutoCleanup();
				});
				// 蜂群工蜂的工作副本同样只增不减：删掉长期没用、又没有未落地改动的。
				void Promise.all([
					import("./working-copies/desktop-working-copies.js"),
					import("./working-copies/working-copy-cleanup.js"),
				]).then(([{ getDesktopWorkingCopies }, { startWorkingCopyCleanup }]) => {
					stopWorkingCopyCleanup ??= startWorkingCopyCleanup(getDesktopWorkingCopies());
				});

				// 语音识别宿主（Windows 上加载 sherpa-onnx DLL + Zipformer 权重）改为按需拉起：
				// 首次点击语音输入时由 start() 初始化，录音结束后空闲 5 分钟或窗口挂起时自动回收，
				// 避免未使用语音输入的用户常驻 100-300 MB 原生权重内存。

				// App Monitor 是纯旁路能力：迁移和历史统计读取不得阻塞 renderer 或业务 IPC。
				void ensureAppMonitorInitialized().catch((error: unknown) => {
					mainLog.warn("app monitor background initialization failed", error);
				});

				// 旧 Agent Team 数据退役是侧栏任何一次列表的前置条件；拖到用户点开项目才算，
				// 耗时就全落在第一个列表里。放到首帧之后立即开跑，与用户读首屏的时间重叠。
				void import("./conversations/desktop-conversation-service.js")
					.then(({ prewarmLegacyAgentDataRetirement }) => prewarmLegacyAgentDataRetirement())
					.catch((error: unknown) => {
						mainLog.warn("legacy agent data retirement prewarm failed", error);
					});

				const deferredStartupTimer = setTimeout(() => {
					void Promise.all([initializeManagedRuntimeAndCli(), initializeSandbox()]).catch((error: unknown) => {
						mainLog.error("deferred startup initialization failed", error);
					});
				}, 500);
				deferredStartupTimer.unref?.();

				void import("./pet-window.js").then(({ initializePetWindow }) => initializePetWindow());
				void import("./pet/pet-idle-guard.js").then(({ startPetIdleGuard }) => startPetIdleGuard());
				// 快捷面板：预创建隐藏窗口（按需 show/hide，不每次重建），随后据配置启停双击功能键监听。
				// registerAllIpc 已注册快捷面板 IPC（含 RELOAD_HOTKEY），这里仅补窗口与初次触发器同步。
				createQuickPanelWindow();
				void syncQuickPanelTrigger().catch((err) => {
					mainLog.error("failed to sync quick panel trigger", err);
				});
				// Appshot：据配置启停「双键同按」手势监听（与快捷面板共享 uiohook 单例）。
				void import("./ipc/appshot.js")
					.then(({ syncAppshotGesture }) => syncAppshotGesture())
					.catch((err) => {
						mainLog.error("failed to sync appshot gesture", err);
					});

				// 启动 Updater：绑定主窗口并在打包环境后台检查一次
				void import("./updater.js").then(({ runUpgradeE2e, updaterService }) => {
					updaterService.setMainWindow(mainWindow);
					void updaterService.onAppReady();
					void runUpgradeE2e();
				});

				void import("./knowledge/poller.js")
					.then(({ reloadKnowledgePoller }) => reloadKnowledgePoller())
					.catch((err) => {
						mainLog.error("failed to start knowledge poller:", err);
					});

				// Bootstrap IM bridge subsystem (im-gateway sidecar). Errors during
				// bootstrap are non-fatal — IM is an opt-in feature and the rest of
				// the desktop-app must keep working.
				void import("./im-host/index.js")
					.then(({ getImHost }) => getImHost().bootstrap())
					.catch((err: unknown) => {
						mainLog.error("im-host bootstrap failed", err);
					});
			})
			.catch((error: unknown) => {
				mainLog.error("post-renderer startup failed", error);
			});
	});
}

app.on("window-all-closed", () => {
	if (isCliMode) return;
	if (process.platform !== "darwin") {
		app.quit();
	}
});

// Critical: ensure IM sidecar is killed before the main process exits.
// 先发起 Knowledge 中止，再等待本地 RPC 关闭。进行中的 `knowledge.manage`
// Action 会因 Session abort 自然结束，避免 server.close() 等待活动请求而与
// Knowledge shutdown 形成环形等待。
// 清理实现注册到 quit-cleanup 模块，更新安装路径会在把控制权交给 Squirrel.Mac
// 之前先调用它——原因见该模块的注释。
setQuitCleanup(async () => {
	mainLog.info("quit cleanup started");
	// 远程 SSH 监听、端口转发巡检与连接最先同步中止：既不让本地 ssh / helper / 转发子进程
	// 残留，也立刻解除可能卡在 SSH I/O 或口令等待上的远程访问、会话创建与 disposeSharedRuntime。
	const [
		{ disposeAllRemoteDirectoryWatchers },
		{ disposeSshPortForwardService },
		{ disposeSshRuntime },
		{ shutdownDesktopRemoteAccess },
		{ stopDesktopRemoteDesktopHost },
		{ shutdownKnowledgePoller },
		{ stopAllUiohookConsumers },
		{ stopAllPluginDevWatches },
		{ stopAllPluginSpawns },
	] = await Promise.all([
		import("./ipc/fs.js"),
		import("./ssh/port-forward-service.js"),
		import("./ssh/ssh-runtime.js"),
		import("./remote-control/desktop-remote-access-instance.js"),
		import("./remote-control/desktop-remote-desktop-host.js"),
		import("./knowledge/poller.js"),
		import("./quickpanel-trigger.js"),
		import("./plugins/plugin-dev-watch.js"),
		import("./plugins/command-spawner.js"),
	]);
	disposeAllRemoteDirectoryWatchers();
	disposeSshPortForwardService();
	disposeSshRuntime();
	await shutdownDesktopRemoteAccess();
	await stopDesktopRemoteDesktopHost();
	sharedRuntimeModule?.beginSharedRuntimeShutdown();
	const knowledgeShutdown = shutdownKnowledgePoller();
	if (teardownSchedulerIpc) {
		teardownSchedulerIpc();
		teardownSchedulerIpc = undefined;
	}
	if (teardownBatchTasksIpc) {
		teardownBatchTasksIpc();
		teardownBatchTasksIpc = undefined;
	}
	stopWorktreeAutoCleanup?.();
	stopWorktreeAutoCleanup = undefined;
	stopWorkingCopyCleanup?.();
	stopWorkingCopyCleanup = undefined;
	if (stopPresetAutoSync) {
		stopPresetAutoSync();
		stopPresetAutoSync = undefined;
	}

	// 退出前注销全部全局键盘监听消费者
	// 必须等它完成：uiohook worker 要自己跑完 uIOhook.stop()，否则进程退出时
	// uiohook-napi 的 env cleanup hook 会 SIGTRAP（macOS「意外退出」弹窗）。
	const uiohookShutdown = stopAllUiohookConsumers();

	// 停掉插件开发会话和插件命令拉起的长驻进程。
	stopAllPluginDevWatches();
	stopAllPluginSpawns();

	// 终端里跑着的东西同样是我们拉起来的进程，退出时必须收掉：不收的话用户看到应用关了、
	// 面板没了，dev server 还占着端口在后台跑。同步、且排在所有 await 之前——后面任何
	// 一步卡住，都不该连累到「关掉我启动的进程」这件事。
	terminalIpcModule?.disposeAllTerminals();

	const consumerShutdownResults = await Promise.allSettled([
		import("./scheduler/scheduler.js").then(({ shutdownScheduler }) => shutdownScheduler()),
		import("./batch-tasks/batch-task-executor.js").then(({ shutdownBatchTaskExecutor }) =>
			shutdownBatchTaskExecutor(),
		),
		import("./browser-automation/index.js").then(({ shutdownBrowserAutomationService }) =>
			shutdownBrowserAutomationService(),
		),
		import("./abilities/open-marketplace/open-marketplace-mcp-runtime-host.js").then(
			({ stopAllOpenMarketplaceMcpRuntimes }) => stopAllOpenMarketplaceMcpRuntimes(),
		),
		knowledgeShutdown,
		uiohookShutdown,
	]);
	for (const result of consumerShutdownResults) {
		if (result.status === "rejected") {
			mainLog.error("agent consumer shutdown failed", result.reason);
		}
	}

	const { getImHost } = await import("./im-host/index.js");
	const host = getImHost();
	if (host.getStatus().sidecarPid) {
		try {
			await host.shutdownForQuit();
		} catch (err) {
			mainLog.error("im-host shutdown failed", err);
		}
	}
	// 退出前统一释放共享 RuntimeHost 持有的所有 session 文件锁，
	// 避免 .lock 残留，下次启动还要靠 stale-detection 才能回收。
	if (localRpcServer) {
		try {
			await localRpcServer.close();
		} catch (err) {
			mainLog.error("local RPC server shutdown failed", err);
		}
		localRpcServer = undefined;
	}
	if (sharedRuntimeModule) {
		try {
			await sharedRuntimeModule.disposeSharedRuntime();
		} catch (err) {
			mainLog.error("disposeSharedRuntime failed", err);
		}
	}
	try {
		await ensureAppMonitorInitialized();
		const { shutdownAppMonitor } = await import("./app-monitor/app-monitor-service.js");
		await shutdownAppMonitor();
	} catch (err) {
		mainLog.warn("app monitor shutdown failed", err);
	}
	await shutdownMainTelemetry();
	mainLog.info("quit cleanup finished");
});

// `before-quit` runs before window destruction, giving us a hook to wait on
// graceful child shutdown.
//
// 清理已由更新安装路径跑过时必须直通：那条路径需要标准的 Electron 退出流程，
// 硬 exit 会抢在 Squirrel.Mac 拉起 ShipIt 之前打死进程（见 quit-cleanup.ts）。
app.on("before-quit", async (event) => {
	if (isCliMode) return;
	await executeBeforeQuit({
		preventDefault: () => event.preventDefault(),
		markQuitting: () => {
			(app as typeof app & { isQuitting?: boolean }).isQuitting = true;
		},
		hideWindows: () => {
			for (const win of BrowserWindow.getAllWindows()) {
				if (!win.isDestroyed()) win.hide();
			}
		},
		onTimeout: (timeoutMs) => {
			mainLog.warn("quit cleanup timed out; forcing exit", { timeoutMs });
		},
		exit: (code) => app.exit(code),
	});
});
