import { lazy, Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ArrowLeft, PanelLeftOpen } from "lucide-react";
import { messages, type MessageKey } from "./lib/i18n";
import {
	backToList,
	closeDrawer,
	INITIAL_SIDEBAR_STATE,
	isToggleSidebarShortcut,
	type LayoutMode,
	layoutModeForWidth,
	loadSidebarCollapsed,
	openSessionPane,
	saveSidebarCollapsed,
	type SidebarState,
	sidebarStateOnModeChange,
	sidebarVisibility,
	toggleSidebar,
} from "./lib/layout";
import type { ErrorKind } from "./lib/errors";
import { AppStore } from "./lib/store";
import {
	buildMigrationUrl,
	consumeMigrateHash,
	loadMigrationDismissed,
	saveMigrationDismissed,
	shouldShowMigrationBanner,
} from "./lib/migration";
import { consumePairHash, type PairHashParams, subscribePairHash } from "./lib/pairing";
import { loadLang, saveLang, type Lang } from "./lib/storage";
import {
	diffSessionAlerts,
	loadNotificationsEnabled,
	type NotificationLike,
	type NotificationPermissionState,
	notificationPermission,
	notificationToggleState,
	saveNotificationsEnabled,
	type SessionAlertKind,
	shouldNotify,
	showSessionNotification,
} from "./lib/notifications";
import type { RemoteSessionSummary } from "@centfox/remote-control";
import { preloadMarkdown } from "./components/LazyMarkdown";
import { type PwaUpdateHandle, registerServiceWorker } from "./lib/pwa";
// PairingView 不懒加载：未配对首屏就是它，懒加载只会给首屏加一次
// 瀑布请求；它本身只有几 KB，且 pairing/storage 等依赖本就在首包。
import { PairingView } from "./components/PairingView";
import { Sidebar } from "./components/Sidebar";

/**
 * 会话视图懒加载：未配对首屏、已配对但没选会话、次标签/离线时都不
 * 需要下载它（连同 Markdown 分包）。Sidebar 常驻首包，连接状态与
 * 会话列表先可用。加载失败（如打开期间发了新版）降级为刷新提示，
 * 不让整页崩掉。
 */
const DesktopView = lazy(() =>
	import("./components/DesktopView")
		.then((module) => ({ default: module.DesktopView }))
		.catch(() => ({ default: SessionViewLoadFailed })),
);

const SessionView = lazy(() =>
	import("./components/SessionView")
		.then((module) => ({ default: module.SessionView }))
		.catch(() => ({ default: SessionViewLoadFailed })),
);

const ALERT_BODY_KEYS: Record<SessionAlertKind, MessageKey> = {
	"needs-input": "notifyQuestion",
	finished: "notifyFinished",
	failed: "notifyFailed",
};

const NOTICE_KEYS: Record<ErrorKind, MessageKey> = {
	timeout: "errTimeout",
	"peer-offline": "errPeerOffline",
	"transport-closed": "errTransportClosed",
	"link-not-ready": "errLinkNotReady",
	replaced: "errReplaced",
	revoked: "errRevoked",
	remote: "errRemote",
	"not-found": "errNotFound",
	"file-unavailable": "errFileUnavailable",
	unknown: "errUnknown",
};

function SessionViewLoadFailed({ t }: { readonly t: Record<MessageKey, string> }) {
	return (
		<section className="session-view empty">
			<p className="muted">{t.viewLoadFailed}</p>
			<button type="button" className="ghost" onClick={() => window.location.reload()}>
				{t.reloadPage}
			</button>
		</section>
	);
}

/**
 * 并行预加载会话视图与 Markdown 两个分包：连接上线、选中/新建会话
 * 时触发。两者同时起跑，避免 SessionView 渲染出消息后才开始拉
 * Markdown 的双层 Suspense 瀑布。重复调用由模块缓存去重。
 */
function preloadSessionView(): void {
	preloadMarkdown();
	void import("./components/SessionView").catch(() => undefined);
}

export function App() {
	const store = useMemo(() => new AppStore(), []);
	const state = useSyncExternalStore(store.subscribe, store.getState);
	const [lang, setLang] = useState<Lang>(() => loadLang());
	const [confirmUnpair, setConfirmUnpair] = useState(false);
	// 一键授权链接：启动即领取 fragment 参数并清除 hash，凭据不留地址栏/历史。
	const [linkPair, setLinkPair] = useState<PairHashParams | undefined>(() => consumePairHash());
	const [confirmLinkPair, setConfirmLinkPair] = useState(false);
	// 域名迁移：新域名启动领取 fragment 里的配对凭据并立即清除 hash；
	// 旧域名已配对时显示迁移横幅（可关闭并记住）。
	const [migratedDevice, setMigratedDevice] = useState(() => consumeMigrateHash());
	const [confirmMigrate, setConfirmMigrate] = useState(false);
	const [migrationDismissed, setMigrationDismissed] = useState(() => loadMigrationDismissed());
	// 本地通知：开关记住，权限只在点开关时申请（不进页面就弹）。
	const [notifyEnabled, setNotifyEnabled] = useState(() => loadNotificationsEnabled());
	const [notifyPermission, setNotifyPermission] = useState<NotificationPermissionState>(() =>
		notificationPermission(),
	);
	const [desktopOpen, setDesktopOpen] = useState(false);
	const prevSessionsRef = useRef<readonly RemoteSessionSummary[]>([]);
	const openNotificationsRef = useRef(new Map<string, NotificationLike>());
	const [pwaUpdate, setPwaUpdate] = useState<PwaUpdateHandle | undefined>();
	// 自适应布局：断点模式 + 侧边栏状态（桌面收起偏好从 localStorage 恢复）。
	const [mode, setMode] = useState<LayoutMode>(() => layoutModeForWidth(window.innerWidth));
	const [sidebar, setSidebar] = useState<SidebarState>(() => ({
		...INITIAL_SIDEBAR_STATE,
		collapsed: loadSidebarCollapsed(),
	}));
	const t = messages(lang);

	useEffect(() => {
		registerServiceWorker(setPwaUpdate);
		store.init();
		// 回到前台/网络恢复立刻重连，不等退避（休眠唤醒后 socket 常半开）。
		const wake = () => {
			if (document.visibilityState === "visible") store.reconnectNow();
		};
		document.addEventListener("visibilitychange", wake);
		window.addEventListener("online", wake);
		return () => {
			document.removeEventListener("visibilitychange", wake);
			window.removeEventListener("online", wake);
		};
	}, [store]);

	// 页面已打开时再点一键授权链接只改 hash、不重载：监听领取新邀请，
	// 覆盖配对表单里的旧码（或已配对时走下面的确认弹窗）。
	useEffect(() => subscribePairHash(setLinkPair), []);

	useEffect(() => {
		// 已配对时打开授权链接不静默覆盖，先确认再解除旧配对走新领取。
		if (linkPair && state.device) setConfirmLinkPair(true);
	}, [linkPair, state.device]);

	useEffect(() => {
		if (!migratedDevice) return;
		if (!state.device) {
			// 未配对直接导入迁移凭据，无需重新配对。
			store.pair(migratedDevice);
			setMigratedDevice(undefined);
		} else if (state.device.pairingId === migratedDevice.pairingId) {
			setMigratedDevice(undefined);
		} else {
			// 已有不同配对不静默覆盖，先确认。
			setConfirmMigrate(true);
		}
	}, [migratedDevice, state.device, store]);

	useEffect(() => {
		document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
		saveLang(lang);
	}, [lang]);

	// 连接上线后用户大概率马上打开会话：后台并行预加载会话/Markdown
	// 分包，点开时已就绪。离线/次标签不上线，不白下载。
	const online = state.link.status === "online";
	useEffect(() => {
		if (online) preloadSessionView();
	}, [online]);

	// 视口跨档（缩放窗口/旋转屏幕）时切换布局模式并对齐侧边栏状态。
	useEffect(() => {
		let current = layoutModeForWidth(window.innerWidth);
		const onResize = () => {
			const next = layoutModeForWidth(window.innerWidth);
			if (next === current) return;
			current = next;
			setMode(next);
			setSidebar((prev) =>
				sidebarStateOnModeChange(prev, next, Boolean(store.getState().activeSessionId)),
			);
		};
		window.addEventListener("resize", onResize);
		window.addEventListener("orientationchange", onResize);
		return () => {
			window.removeEventListener("resize", onResize);
			window.removeEventListener("orientationchange", onResize);
		};
	}, [store]);

	// 桌面收起偏好持久化；抽屉开合与移动面板不记（每次进入按模式默认）。
	useEffect(() => {
		saveSidebarCollapsed(sidebar.collapsed);
	}, [sidebar.collapsed]);

	// 会话被打开（选中/新建完成）后：移动切会话面板，抽屉收起。
	const activeSessionId = state.activeSessionId;
	useEffect(() => {
		if (activeSessionId) setSidebar((prev) => openSessionPane(prev, mode));
	}, [activeSessionId, mode]);

	// Cmd/Ctrl+B 切换侧边栏；Esc 关抽屉。未配对时不拦截。
	useEffect(() => {
		if (!state.device) return;
		const onKeyDown = (event: KeyboardEvent) => {
			if (isToggleSidebarShortcut(event)) {
				event.preventDefault();
				setSidebar((prev) => {
					// 移动档没选会话时切到会话面板没有意义。
					if (mode === "mobile" && prev.mobilePane === "list" && !store.getState().activeSessionId) {
						return prev;
					}
					return toggleSidebar(prev, mode);
				});
			} else if (event.key === "Escape") {
				setSidebar((prev) => closeDrawer(prev));
			}
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [state.device, mode, store]);

	// 会话状态转换 → 本地通知。正在看的会话不打扰；点击打开对应会话。
	// lang/t 只影响正文语言，不进依赖免得切语言重 diff（prev 已推进，
	// 重跑也无新 alert，但保持依赖最小更清楚）。
	// biome-ignore lint/correctness/useExhaustiveDependencies: t 随 lang 变，正文语言以触发时刻为准
	useEffect(() => {
		const alerts = diffSessionAlerts(prevSessionsRef.current, state.sessions);
		prevSessionsRef.current = state.sessions;
		for (const alert of alerts) {
			if (
				!shouldNotify({
					enabled: notifyEnabled,
					permission: notifyPermission,
					pageVisible: document.visibilityState === "visible",
					pageFocused: document.hasFocus(),
					activeSessionId: state.activeSessionId,
					alertSessionId: alert.sessionId,
				})
			) {
				continue;
			}
			const detail =
				alert.kind === "needs-input"
					? state.questionBySession[alert.sessionId]?.questions[0]?.question
					: undefined;
			const notification = showSessionNotification({
				alert,
				detail,
				body: t[ALERT_BODY_KEYS[alert.kind]],
				onOpen: (sessionId) => {
					openNotificationsRef.current.delete(sessionId);
					setDesktopOpen(false);
					preloadSessionView();
					setSidebar((prev) => openSessionPane(prev, mode));
					void store.openSession(sessionId);
				},
			});
			if (notification) openNotificationsRef.current.set(alert.sessionId, notification);
		}
	}, [state.sessions, state.activeSessionId, state.questionBySession, notifyEnabled, notifyPermission, mode, store]);

	// 解除配对后关掉桌面视图，重新配对不自动接管画面。
	useEffect(() => {
		if (!state.device) setDesktopOpen(false);
	}, [state.device]);

	// 会话被打开（点通知或侧栏）后收回它的通知，不留过期提醒。
	useEffect(() => {
		if (!state.activeSessionId) return;
		openNotificationsRef.current.get(state.activeSessionId)?.close();
		openNotificationsRef.current.delete(state.activeSessionId);
	}, [state.activeSessionId]);

	async function toggleNotifications(): Promise<void> {
		const toggleState = notificationToggleState(notifyEnabled, notifyPermission);
		if (toggleState === "on") {
			setNotifyEnabled(false);
			saveNotificationsEnabled(false);
			return;
		}
		if (toggleState === "unsupported" || toggleState === "denied") return;
		// off / needs-permission：这次点击就是申请权限的用户手势。
		setNotifyEnabled(true);
		saveNotificationsEnabled(true);
		if (notifyPermission === "default" && typeof Notification !== "undefined") {
			try {
				setNotifyPermission(await Notification.requestPermission());
			} catch {
				setNotifyPermission(notificationPermission());
			}
		}
	}

	if (!state.device) {
		return (
			<>
				<button
					type="button"
					className="lang-toggle"
					onClick={() => setLang(lang === "zh" ? "en" : "zh")}
				>
					{t.langToggle}
				</button>
				{pwaUpdate ? (
					<div className="migration-banner update-banner" role="status">
						<span>{t.updateAvailable}</span>
						<button type="button" className="primary" onClick={() => pwaUpdate.applyUpdate()}>
							{t.reloadPage}
						</button>
						<button type="button" className="ghost" onClick={() => setPwaUpdate(undefined)}>
							{t.cancel}
						</button>
					</div>
				) : null}
				<PairingView t={t} initialPair={linkPair} onPaired={(device) => store.pair(device)} />
			</>
		);
	}

	const visibility = sidebarVisibility(sidebar, mode);
	const showFloatingToggle =
		visibility === "collapsed" || visibility === "drawer-closed" || visibility === "mobile-session";

	return (
		<div className={`layout sidebar-${visibility}${showFloatingToggle ? " has-floating-toggle" : ""}`}>
			<Sidebar
				t={t}
				lang={lang}
				state={state}
				onSelect={(sessionId) => {
					setDesktopOpen(false);
					// 与 session.open RPC 并行拉分包，不等历史回来才开始。
					preloadSessionView();
					setSidebar((prev) => openSessionPane(prev, mode));
					void store.openSession(sessionId);
				}}
				onCreate={(projectCwd) => {
					preloadSessionView();
					void store.createSession(projectCwd).catch(() => undefined);
				}}
				onReconnect={() => store.reconnectNow()}
				onTakeoverTab={() => store.takeoverTab()}
				onUnpair={() => setConfirmUnpair(true)}
				onCollapse={
					visibility === "inline" || visibility === "drawer-open"
						? () => setSidebar((prev) => toggleSidebar(prev, mode))
						: undefined
				}
				onToggleLang={() => setLang(lang === "zh" ? "en" : "zh")}
				notifyState={notificationToggleState(notifyEnabled, notifyPermission)}
				onToggleNotify={() => void toggleNotifications()}
				desktopOpen={desktopOpen}
				onOpenDesktop={() => {
					setDesktopOpen(true);
					setSidebar((prev) => openSessionPane(prev, mode));
				}}
			/>
			{visibility === "drawer-open" ? (
				<button
					type="button"
					className="drawer-mask"
					aria-label={t.collapseSidebar}
					onClick={() => setSidebar((prev) => closeDrawer(prev))}
				/>
			) : null}
			{visibility === "mobile-session" ? (
				<button
					type="button"
					className="floating-toggle back"
					aria-label={t.backToSessions}
					onClick={() => {
						setDesktopOpen(false);
						setSidebar((prev) => backToList(prev));
					}}
				>
					<ArrowLeft size={17} aria-hidden />
					<span>{t.sessions}</span>
				</button>
			) : showFloatingToggle ? (
				<button
					type="button"
					className="floating-toggle"
					aria-label={t.expandSidebar}
					aria-expanded="false"
					title={`${t.expandSidebar} (Ctrl/⌘+B)`}
					onClick={() => setSidebar((prev) => toggleSidebar(prev, mode))}
				>
					<PanelLeftOpen size={17} aria-hidden />
				</button>
			) : null}
			{desktopOpen ? (
				<Suspense
					fallback={
						<section className="session-view empty" aria-busy="true">
							<p className="muted">{t.desktopConnecting}</p>
						</section>
					}
				>
					<DesktopView t={t} state={state} store={store} onClose={() => setDesktopOpen(false)} />
				</Suspense>
			) : state.activeSessionId ? (
				<Suspense
					fallback={
						<section className="session-view empty" aria-busy="true">
							<p className="muted">{t.loadingSession}</p>
						</section>
					}
				>
					<SessionView t={t} state={state} store={store} />
				</Suspense>
			) : (
				// 没选会话时不挂载懒加载视图，静态占位与 SessionView 空态一致。
				<section className="session-view empty">
					<p className="muted">{t.selectSession}</p>
				</section>
			)}
			{shouldShowMigrationBanner({
				hostname: window.location.hostname,
				paired: Boolean(state.device),
				dismissed: migrationDismissed,
			}) && state.device ? (
				<div className="migration-banner" role="status">
					<span>
						<strong>{t.migrateTitle}</strong>
						<small className="notice-detail">{t.migrateHint}</small>
					</span>
					<a className="primary migration-action" href={buildMigrationUrl(state.device)}>
						{t.migrateAction}
					</a>
					<button
						type="button"
						className="ghost"
						onClick={() => {
							saveMigrationDismissed();
							setMigrationDismissed(true);
						}}
					>
						{t.migrateDismiss}
					</button>
				</div>
			) : null}
			{pwaUpdate ? (
				<div className="migration-banner update-banner" role="status">
					<span>{t.updateAvailable}</span>
					<button type="button" className="primary" onClick={() => pwaUpdate.applyUpdate()}>
						{t.reloadPage}
					</button>
					<button type="button" className="ghost" onClick={() => setPwaUpdate(undefined)}>
						{t.cancel}
					</button>
				</div>
			) : null}
			{state.notice ? (
				<div className="notice" role="alert">
					<span>
						{t[NOTICE_KEYS[state.notice.kind]]}
						{/* 原始英文细节降级为诊断小字，不直出为主文案。 */}
						<small className="notice-detail">
							{t.diagLastError}: {state.notice.detail}
						</small>
					</span>
					<button type="button" className="ghost" onClick={() => store.dismissNotice()}>
						{t.cancel}
					</button>
				</div>
			) : null}
			{confirmUnpair ? (
				<div className="modal-backdrop" role="presentation">
					<div className="modal" role="alertdialog" aria-modal="true" aria-label={t.unpair}>
						<strong>{t.unpair}</strong>
						<p className="muted">{t.unpairConfirm}</p>
						<div className="modal-actions">
							<button type="button" className="ghost" onClick={() => setConfirmUnpair(false)}>
								{t.cancel}
							</button>
							<button
								type="button"
								className="primary danger-bg"
								onClick={() => {
									setConfirmUnpair(false);
									store.unpair();
								}}
							>
								{t.confirm}
							</button>
						</div>
					</div>
				</div>
			) : null}
			{confirmMigrate && migratedDevice ? (
				<div className="modal-backdrop" role="presentation">
					<div className="modal" role="alertdialog" aria-modal="true" aria-label={t.migrateConfirmTitle}>
						<strong>{t.migrateConfirmTitle}</strong>
						<p className="muted">{t.migrateConfirm}</p>
						<div className="modal-actions">
							<button
								type="button"
								className="ghost"
								onClick={() => {
									setConfirmMigrate(false);
									setMigratedDevice(undefined);
								}}
							>
								{t.cancel}
							</button>
							<button
								type="button"
								className="primary"
								onClick={() => {
									setConfirmMigrate(false);
									store.pair(migratedDevice);
									setMigratedDevice(undefined);
								}}
							>
								{t.confirm}
							</button>
						</div>
					</div>
				</div>
			) : null}
			{confirmLinkPair ? (
				<div className="modal-backdrop" role="presentation">
					<div className="modal" role="alertdialog" aria-modal="true" aria-label={t.linkPairTitle}>
						<strong>{t.linkPairTitle}</strong>
						<p className="muted">{t.linkPairConfirm}</p>
						<div className="modal-actions">
							<button
								type="button"
								className="ghost"
								onClick={() => {
									setConfirmLinkPair(false);
									setLinkPair(undefined);
								}}
							>
								{t.cancel}
							</button>
							<button
								type="button"
								className="primary"
								onClick={() => {
									setConfirmLinkPair(false);
									store.unpair();
								}}
							>
								{t.confirm}
							</button>
						</div>
					</div>
				</div>
			) : null}
		</div>
	);
}
