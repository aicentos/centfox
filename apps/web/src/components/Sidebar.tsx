import { useEffect, useMemo, useState } from "react";
import { Bell, BellOff, BellRing, MessageSquare, Monitor, PanelLeftClose, Pin, Plus, RefreshCw, Search, Unplug, X } from "lucide-react";
import type { MessageKey } from "../lib/i18n";
import type { NotificationToggleState } from "../lib/notifications";
import { filterSessions, formatSessionDate, projectFacets, relativeTime } from "../lib/session-list";
import type { Lang } from "../lib/storage";
import type { AppState } from "../lib/store";
import type { LinkStatus } from "../lib/supervisor";

interface SidebarProps {
	readonly t: Record<MessageKey, string>;
	readonly lang: Lang;
	readonly state: AppState;
	readonly onSelect: (sessionId: string) => void;
	/** projectCwd 为筛选选中的项目（新建默认该项目），未选则桌面默认项目。 */
	readonly onCreate: (projectCwd?: string) => void;
	readonly onReconnect: () => void;
	readonly onTakeoverTab: () => void;
	readonly onUnpair: () => void;
	/** 桌面内嵌/抽屉打开时传入：头部显示收起按钮；移动全屏列表不传。 */
	readonly onCollapse?: () => void;
	/** 语言切换放侧边栏底部，避免右上角浮层在窄屏遮挡会话头。 */
	readonly onToggleLang?: () => void;
	/** 本地通知开关态；unsupported 时不渲染。点击才申请权限。 */
	readonly notifyState: NotificationToggleState;
	readonly onToggleNotify: () => void;
	/** 远程桌面入口；次标签不持有控制通道时禁用并靠状态区说明。 */
	readonly desktopOpen: boolean;
	readonly onOpenDesktop: () => void;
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
	lang,
	state,
	onSelect,
	onCreate,
	onReconnect,
	onTakeoverTab,
	onUnpair,
	onCollapse,
	onToggleLang,
	notifyState,
	onToggleNotify,
	desktopOpen,
	onOpenDesktop,
}: SidebarProps) {
	const { link, sessions, projects, activeSessionId, device, deviceStatus, tabRole } = state;
	const online = link.status === "online";
	const otherTab = tabRole === "follower";
	const electing = tabRole === "electing";
	// 项目筛选与搜索是列表本地状态；筛选选中项目时新建默认该项目。
	const [projectCwd, setProjectCwd] = useState<string | undefined>();
	const [query, setQuery] = useState("");
	// 相对时间每分钟刷新一档（刚刚→x 分钟前），不逐秒重渲染列表。
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 60_000);
		return () => clearInterval(timer);
	}, []);
	const facets = useMemo(() => projectFacets(projects, sessions), [projects, sessions]);
	// 筛选的项目从列表消失（桌面删了/会话拉取变化）时回落全部，不卡空列表。
	const selectedProject = facets.find((facet) => facet.cwd === projectCwd);
	const visible = useMemo(
		() => filterSessions(sessions, { projectCwd: selectedProject?.cwd, query }),
		[sessions, selectedProject?.cwd, query],
	);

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
				<button
					type="button"
					className="icon-button"
					onClick={() => onCreate(selectedProject?.cwd)}
					disabled={!online}
					title={
						selectedProject ? t.newSessionInProject.replace("{project}", selectedProject.name) : t.newSession
					}
				>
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

			<button
				type="button"
				className={`desktop-entry${desktopOpen ? " active" : ""}`}
				onClick={onOpenDesktop}
				disabled={otherTab || electing}
				aria-pressed={desktopOpen}
				title={otherTab ? t.statusOtherTab : t.remoteDesktop}
			>
				<Monitor size={15} aria-hidden />
				<span>{t.remoteDesktop}</span>
			</button>

			{state.sessionsLoaded && sessions.length > 0 ? (
				<div className="session-tools">
					<label className="session-search">
						<Search size={15} aria-hidden />
						<input
							type="search"
							value={query}
							onChange={(event) => setQuery(event.target.value)}
							placeholder={t.searchSessions}
							aria-label={t.searchSessions}
						/>
						{query ? (
							<button
								type="button"
								className="search-clear"
								onClick={() => setQuery("")}
								aria-label={t.clearFilter}
							>
								<X size={14} aria-hidden />
							</button>
						) : null}
					</label>
					{facets.length > 1 ? (
						<div className="project-chips" role="group" aria-label={t.sessions}>
							<button
								type="button"
								className={`project-chip${!selectedProject ? " active" : ""}`}
								aria-pressed={!selectedProject}
								onClick={() => setProjectCwd(undefined)}
							>
								{t.allProjects} <span className="chip-count">{sessions.length}</span>
							</button>
							{facets.map((facet) => (
								<button
									key={facet.cwd}
									type="button"
									className={`project-chip${selectedProject?.cwd === facet.cwd ? " active" : ""}`}
									aria-pressed={selectedProject?.cwd === facet.cwd}
									title={facet.cwd}
									onClick={() => setProjectCwd(facet.cwd)}
								>
									{facet.name} <span className="chip-count">{facet.count}</span>
								</button>
							))}
						</div>
					) : null}
				</div>
			) : null}

			<nav className="session-list" aria-label={t.sessions}>
				{!state.sessionsLoaded ? <p className="muted small pad">{t.loadingSessions}</p> : null}
				{state.sessionsLoaded && sessions.length === 0 ? <p className="muted small pad">{t.noSessions}</p> : null}
				{state.sessionsLoaded && sessions.length > 0 && visible.length === 0 ? (
					<>
						<p className="muted small pad">{t.noMatchingSessions}</p>
						<button
							type="button"
							className="ghost pad"
							onClick={() => {
								setQuery("");
								setProjectCwd(undefined);
							}}
						>
							{t.clearFilter}
						</button>
					</>
				) : null}
				{visible.map((session) => (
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
								{session.projectName} · {relativeLabel(t, lang, session.updatedAt, now)}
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

			{notifyState === "denied" ? <p className="muted small pad">{t.notifyDenied}</p> : null}
			<footer className="sidebar-foot">
				<button type="button" className="ghost danger" onClick={onUnpair}>
					<Unplug size={14} aria-hidden /> {t.unpair}
				</button>
				{notifyState !== "unsupported" ? (
					<button
						type="button"
						className="ghost notify-toggle"
						onClick={onToggleNotify}
						aria-pressed={notifyState === "on"}
						title={notifyState === "on" ? t.notifyDisable : t.notifyEnable}
					>
						{notifyState === "on" ? (
							<BellRing size={14} aria-hidden />
						) : notifyState === "needs-permission" ? (
							<Bell size={14} aria-hidden />
						) : (
							<BellOff size={14} aria-hidden />
						)}
						{t.notify}
					</button>
				) : null}
				{onToggleLang ? (
					<button type="button" className="ghost lang-in-sidebar" onClick={onToggleLang}>
						{t.langToggle}
					</button>
				) : null}
			</footer>
		</aside>
	);
}

function relativeLabel(t: Record<MessageKey, string>, lang: Lang, updatedAt: number, now: number): string {
	const relative = relativeTime(updatedAt, now);
	switch (relative.kind) {
		case "justNow":
			return t.justNow;
		case "minutesAgo":
			return t.minutesAgo.replace("{n}", String(relative.minutes));
		case "hoursAgo":
			return t.hoursAgo.replace("{n}", String(relative.hours));
		case "yesterday":
			return t.yesterday;
		case "date":
			return formatSessionDate(relative.at, now, lang);
	}
}
