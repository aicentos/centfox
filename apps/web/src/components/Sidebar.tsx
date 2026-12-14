import { MessageSquare, PanelLeftClose, Pin, Plus, RefreshCw, Unplug } from "lucide-react";
import type { MessageKey } from "../lib/i18n";
import type { AppState } from "../lib/store";
import type { LinkStatus } from "../lib/supervisor";

interface SidebarProps {
	readonly t: Record<MessageKey, string>;
	readonly state: AppState;
	readonly onSelect: (sessionId: string) => void;
	readonly onCreate: () => void;
	readonly onReconnect: () => void;
	readonly onTakeoverTab: () => void;
	readonly onUnpair: () => void;
	/** 桌面内嵌/抽屉打开时传入：头部显示收起按钮；移动全屏列表不传。 */
	readonly onCollapse?: () => void;
	/** 语言切换放侧边栏底部，避免右上角浮层在窄屏遮挡会话头。 */
	readonly onToggleLang?: () => void;
}

const STATUS_KEYS: Record<LinkStatus, MessageKey> = {
	idle: "statusIdle",
	connecting: "statusConnecting",
	online: "statusOnline",
	"peer-offline": "statusPeerOffline",
	reconnecting: "statusReconnecting",
	replaced: "statusReplaced",
	revoked: "statusRevoked",
	failed: "statusFailed",
};

export function Sidebar({
	t,
	state,
	onSelect,
	onCreate,
	onReconnect,
	onTakeoverTab,
	onUnpair,
	onCollapse,
	onToggleLang,
}: SidebarProps) {
	const { link, sessions, activeSessionId, device, deviceStatus, tabRole } = state;
	const online = link.status === "online";
	const otherTab = tabRole === "follower";
	const electing = tabRole === "electing";
	return (
		<aside className="sidebar">
			<header className="sidebar-head">
				{onCollapse ? (
					<button
						type="button"
						className="icon-button sidebar-collapse"
						onClick={onCollapse}
						aria-label={t.collapseSidebar}
						aria-expanded="true"
						title={`${t.collapseSidebar} (Ctrl/⌘+B)`}
					>
						<PanelLeftClose size={17} aria-hidden />
					</button>
				) : null}
				<div className="brand small">
					<img src="/favicon-32.png" alt="" width={24} height={24} />
					<strong>{t.appName}</strong>
				</div>
				<button type="button" className="icon-button" onClick={onCreate} disabled={!online} title={t.newSession}>
					<Plus size={16} aria-hidden />
					<span>{t.newSession}</span>
				</button>
			</header>

			<div className={`status-pill status-${otherTab ? "replaced" : electing ? "connecting" : link.status}`} role="status">
				<span className="status-dot" aria-hidden />
				<span>
					{otherTab ? t.statusOtherTab : electing ? t.statusElecting : t[STATUS_KEYS[link.status]]}
					{device ? ` · ${deviceStatus?.deviceName ?? device.desktopName}` : ""}
					{online && link.rttMs !== undefined ? ` · ${link.rttMs}ms` : ""}
				</span>
			</div>
			{otherTab ? (
				<>
					<p className="muted small pad">{t.otherTabHint}</p>
					<button type="button" className="ghost pad" onClick={onTakeoverTab}>
						<RefreshCw size={14} aria-hidden /> {t.takeOverTab}
					</button>
				</>
			) : null}
			{link.status === "peer-offline" ? <p className="muted small pad">{t.peerOfflineHint}</p> : null}
			{link.status === "replaced" ? <p className="muted small pad">{t.replacedHint}</p> : null}
			{otherTab || electing ? null : (
			<p className="muted small pad diag">
				{t.diagDeviceStatus}: {state.deviceStatusAt ? t.diagArrived : t.diagNotArrived}
				{link.lastCloseCode !== undefined || link.lastCloseReason
					? ` · ${t.diagLastClose}: ${link.lastCloseCode ?? ""} ${link.lastCloseReason ?? ""}`.trimEnd()
					: ""}
				{link.lastError ? ` · ${t.diagLastError}: ${link.lastError}` : ""}
			</p>
			)}
			{link.status === "revoked" ? <p className="muted small pad">{t.revokedHint}</p> : null}
			{link.status === "failed" ? <p className="muted small pad">{t.failedHint}</p> : null}
			{!online && !otherTab && !electing && link.status !== "revoked" && link.status !== "failed" ? (
				<button type="button" className="ghost pad" onClick={onReconnect}>
					<RefreshCw size={14} aria-hidden /> {t.reconnectNow}
				</button>
			) : null}

			<nav className="session-list" aria-label={t.sessions}>
				{!state.sessionsLoaded ? <p className="muted small pad">{t.loadingSessions}</p> : null}
				{state.sessionsLoaded && sessions.length === 0 ? <p className="muted small pad">{t.noSessions}</p> : null}
				{sessions.map((session) => (
					<button
						key={session.id}
						type="button"
						className={`session-item${session.id === activeSessionId ? " active" : ""}`}
						onClick={() => onSelect(session.id)}
					>
						<MessageSquare size={15} aria-hidden className="session-icon" />
						<span className="session-main">
							<span className="session-title">
								{session.pinnedAt ? <Pin size={12} aria-label={t.pinned} /> : null}
								{session.title || session.projectName}
							</span>
							<span className="session-sub">
								{session.projectName}
								{session.status === "running" || session.status === "thinking" ? ` · ${t.running}` : ""}
								{session.status === "waiting_input" ? ` · ${t.waitingInput}` : ""}
							</span>
							{session.preview ? <span className="session-preview">{session.preview}</span> : null}
						</span>
						{session.status === "running" || session.status === "thinking" ? (
							<span className="running-dot" aria-label={t.running} />
						) : null}
					</button>
				))}
			</nav>

			<footer className="sidebar-foot">
				<button type="button" className="ghost danger" onClick={onUnpair}>
					<Unplug size={14} aria-hidden /> {t.unpair}
				</button>
				{onToggleLang ? (
					<button type="button" className="ghost lang-in-sidebar" onClick={onToggleLang}>
						{t.langToggle}
					</button>
				) : null}
			</footer>
		</aside>
	);
}
