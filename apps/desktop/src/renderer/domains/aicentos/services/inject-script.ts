/**
 * 注入到内嵌 aicentos.com 页面的脚本（宿主经 webview.executeJavaScript 注入）。
 *
 * 只在 /keys 页工作：用页面自己的登录态调 new-api 现有接口
 * （POST /api/user/auth/refresh 换 access token → GET /api/token/ 列 token →
 * GET /api/user/self/groups 核对分组是否仍可用 →
 * POST /api/token/{id}/key 拿完整 key，接口形状已从线上前端 chunk 核实），
 * 给每行 token 注入「导入到 Centfox」按钮。点击后完整 key 只写进
 * `window.__centfoxPendingImport` 等宿主取走，不进 URL、不打日志。
 *
 * guest 函数必须自包含（会被 toString 序列化后在 guest 里执行），
 * 不得引用模块作用域的任何东西。DOM 匹配失败一律静默跳过，不破坏页面。
 */

export interface AicentosInjectLabels {
	import: string;
	importing: string;
	imported: string;
	failed: string;
}

/**
 * 保活隐藏时暂停 guest 注入扫描（observer/轮询回调直接返回），恢复时立即扫一轮。
 * 暂停标志挂 window：宿主重复注入脚本会被 __centfoxAicentosInjected 挡下，标志不丢；
 * guest 整页导航后新 window 无标志，宿主在注入后按 active 状态补发一次。
 */
export function buildSetScanPausedScript(paused: boolean): string {
	return `(() => { window.__centfoxScanPaused = ${paused ? "true" : "false"}; if (!window.__centfoxScanPaused) window.__centfoxScheduleScan?.(); })()`;
}

/** 宿主取走待导入请求并立即清掉 guest 侧的副本。 */
export const TAKE_PENDING_IMPORT_SCRIPT =
	"(() => { const p = window.__centfoxPendingImport; window.__centfoxPendingImport = null; return p || null; })()";

export function buildAicentosInjectScript(labels: AicentosInjectLabels): string {
	return `(${aicentosGuestMain.toString()})(${JSON.stringify(labels)})`;
}

interface GuestTokenItem {
	id: number;
	name: string;
	key: string;
	/** new-api token 状态：1 启用，2 禁用，3 过期，4 额度耗尽。缺失时不据此拦截。 */
	status?: number;
	/** 过期时间（秒级时间戳，<=0 表示不过期）。 */
	expiredTime?: number;
	/** 剩余额度（quota 单位）；unlimitedQuota 为 true 时不看此值。 */
	remainQuota?: number;
	unlimitedQuota?: boolean;
	/** 所属分组名；接口明确返回空串表示无分组。缺失时不据此拦截。 */
	group?: string;
}

interface GuestWindow extends Window {
	__centfoxAicentosInjected?: boolean;
	__centfoxPendingImport?: unknown;
	__centfoxScanPaused?: boolean;
	__centfoxScheduleScan?: () => void;
	MutationObserver: typeof MutationObserver;
}

function aicentosGuestMain(labels: AicentosInjectLabels): void {
	const win = window as GuestWindow;
	if (win.__centfoxAicentosInjected) return;
	win.__centfoxAicentosInjected = true;

	const BUTTON_ATTR = "data-centfox-import-id";
	let accessToken: string | null = null;
	let accessExpiresAt = 0;
	let items: GuestTokenItem[] = [];
	let itemsFetchedAt = 0;
	let itemsFetchFailedAt = 0;
	// 用户可用分组名集合；null 表示还没拿到可靠数据（未拉/拉失败/形状不对），此时不据此拦截。
	let usableGroups: Set<string> | null = null;
	let groupsFetchedAt = 0;
	let groupsFetchFailedAt = 0;
	let scanTimer: number | undefined;

	function isKeysPage(): boolean {
		return win.location.pathname === "/keys" || win.location.pathname === "/keys/";
	}

	async function refreshAccessToken(): Promise<string> {
		const res = await win.fetch("/api/user/auth/refresh", {
			method: "POST",
			credentials: "include",
			headers: { "Cache-Control": "no-cache, no-store" },
		});
		const body: unknown = await res.json().catch(() => null);
		const data =
			body && typeof body === "object"
				? (body as { data?: { access_token?: unknown; access_expires_at?: unknown } }).data
				: undefined;
		if (!res.ok || !data || typeof data.access_token !== "string" || !data.access_token) {
			throw new Error("auth refresh failed");
		}
		accessToken = data.access_token;
		accessExpiresAt = typeof data.access_expires_at === "number" ? data.access_expires_at : 0;
		return accessToken;
	}

	async function api(path: string, init?: { method?: string }): Promise<unknown> {
		if (!accessToken || (accessExpiresAt > 0 && accessExpiresAt <= Math.floor(Date.now() / 1000) + 30)) {
			await refreshAccessToken();
		}
		const doFetch = (): Promise<Response> =>
			win.fetch(path, {
				method: init?.method ?? "GET",
				credentials: "include",
				headers: {
					"Cache-Control": "no-cache, no-store",
					Authorization: `Bearer ${accessToken}`,
				},
			});
		let res = await doFetch();
		if (res.status === 401) {
			await refreshAccessToken();
			res = await doFetch();
		}
		const body: unknown = await res.json().catch(() => null);
		if (!res.ok || !body || typeof body !== "object" || (body as { success?: unknown }).success !== true) {
			throw new Error(`api failed: ${path}`);
		}
		return (body as { data?: unknown }).data;
	}

	async function fetchItems(): Promise<void> {
		const collected: GuestTokenItem[] = [];
		// 分页拉全（上限 5 页 × 100），够覆盖绝大多数账号；拉不到就静默放弃本次注入。
		for (let page = 1; page <= 5; page++) {
			const data = (await api(`/api/token/?p=${page}&size=100`)) as { items?: unknown; total?: unknown } | undefined;
			const pageItems = Array.isArray(data?.items) ? data.items : [];
			for (const raw of pageItems) {
				if (!raw || typeof raw !== "object") continue;
				const item = raw as {
					id?: unknown;
					name?: unknown;
					key?: unknown;
					status?: unknown;
					expired_time?: unknown;
					remain_quota?: unknown;
					unlimited_quota?: unknown;
					group?: unknown;
				};
				if (typeof item.id === "number" && typeof item.key === "string" && item.key) {
					collected.push({
						id: item.id,
						name: typeof item.name === "string" ? item.name : "",
						key: item.key,
						status: typeof item.status === "number" ? item.status : undefined,
						expiredTime: typeof item.expired_time === "number" ? item.expired_time : undefined,
						remainQuota: typeof item.remain_quota === "number" ? item.remain_quota : undefined,
						unlimitedQuota: typeof item.unlimited_quota === "boolean" ? item.unlimited_quota : undefined,
						group: typeof item.group === "string" ? item.group : undefined,
					});
				}
			}
			const total = typeof data?.total === "number" ? data.total : collected.length;
			if (collected.length >= total || pageItems.length === 0) break;
		}
		items = collected;
		itemsFetchedAt = Date.now();
	}

	/**
	 * 拉用户可用分组：GET /api/user/self/groups 返回
	 * { success, data: { [分组名]: { ratio, desc } } }（new-api 上游前端
	 * web/src/lib/api.ts 的 getUserGroups 与 controller/group.go 已核实；
	 * data 的键是「分组倍率表 ∩ 用户可用分组」外加 auto）。
	 * 分组被删除后不再出现在键里，token.group 对不上即视为已删分组。
	 * 拉取失败或 data 不是普通对象（旧版站点无此路由/形状变化）时抛错，
	 * 调用方保留旧集合或继续为 null，降级为不据此拦截，避免误杀正常 key。
	 */
	async function fetchGroups(): Promise<void> {
		const data: unknown = await api("/api/user/self/groups");
		if (!data || typeof data !== "object" || Array.isArray(data)) {
			throw new Error("unexpected groups shape");
		}
		usableGroups = new Set(Object.keys(data));
		groupsFetchedAt = Date.now();
	}

	/**
	 * 可导入判断以 /api/token/ 数据为准：禁用/过期/额度耗尽（status 非 1）、
	 * 已过 expired_time、非无限额度且 remain_quota<=0、无分组，任一命中不注入；
	 * 分组名非空但不在用户可用分组里（分组已删/权限已收回）同样不注入。
	 * 字段缺失（接口形状变化）或可用分组没拿到可靠数据时不据此拦截，避免误杀正常 key。
	 */
	function isImportable(item: GuestTokenItem): boolean {
		if (item.status !== undefined && item.status !== 1) return false;
		if (item.expiredTime !== undefined && item.expiredTime > 0 && item.expiredTime * 1000 <= Date.now()) return false;
		if (item.unlimitedQuota !== true && item.remainQuota !== undefined && item.remainQuota <= 0) return false;
		if (item.group !== undefined && item.group.trim() === "") return false;
		if (usableGroups !== null && item.group !== undefined && !usableGroups.has(item.group.trim())) return false;
		return true;
	}

	// 按钮点击时按 id 取最新 item：React 复用行节点换数据后，旧闭包不能导错 key/备注名。
	const itemById = new Map<number, GuestTokenItem>();

	/**
	 * 每轮 scan 对账已有按钮：不可导入/已不存在的移除；同一 id 只留一个；
	 * 按钮所在行已不含该 token 的脱敏 key（React 复用节点换行数据）视为过期绑定，移除待重注入。
	 */
	function reconcileButtons(importable: Map<number, GuestTokenItem>): void {
		const kept = new Set<number>();
		for (const button of Array.from(win.document.querySelectorAll(`[${BUTTON_ATTR}]`))) {
			const id = Number(button.getAttribute(BUTTON_ATTR));
			const item = importable.get(id);
			if (!item || kept.has(id)) {
				button.remove();
				continue;
			}
			const row = button.closest("tr") ?? button.parentElement;
			if (row && !(row.textContent ?? "").includes(`sk-${item.key}`)) {
				button.remove();
				continue;
			}
			kept.add(id);
		}
	}

	/** 按脱敏 key 文本（页面渲染为 `sk-<key>`）定位 token 所在行/卡片，找不到返回 null。 */
	function findRowContainer(item: GuestTokenItem): Element | null {
		const masked = `sk-${item.key}`;
		const rows = Array.from(win.document.querySelectorAll("tr")).filter((row) =>
			(row.textContent ?? "").includes(masked),
		);
		if (rows.length === 1) return rows[0];
		if (rows.length > 1 && item.name) {
			const named = rows.filter((row) => (row.textContent ?? "").includes(item.name));
			if (named.length === 1) return named[0];
			return null;
		}
		// 移动端卡片布局没有 <tr>：找只含脱敏 key 的最小元素，再向上找带按钮的容器。
		let best: Element | null = null;
		for (const el of Array.from(win.document.querySelectorAll("span, div, code"))) {
			const text = (el.textContent ?? "").trim();
			if (text === masked) {
				best = el;
				break;
			}
		}
		if (!best) return null;
		let current: Element | null = best;
		for (let depth = 0; depth < 8 && current; depth++) {
			if (current.querySelector("button")) return current;
			current = current.parentElement;
		}
		return best.parentElement;
	}

	function appendTarget(container: Element): Element {
		if (container.tagName === "TR") {
			const cells = container.querySelectorAll("td");
			if (cells.length > 0) return cells[cells.length - 1];
		}
		return container;
	}

	/** 按钮样式只注入一次：浅蓝底蓝字小按钮，与 new-api 主色协调；深色靠 html.dark / 系统偏好切换。 */
	function ensureButtonStyle(): void {
		if (win.document.querySelector("style[data-centfox-import-style]")) return;
		const style = win.document.createElement("style");
		style.setAttribute("data-centfox-import-style", "");
		style.textContent = [
			".centfox-import-btn{display:inline-flex;align-items:center;gap:4px;height:24px;margin-left:6px;padding:0 8px;",
			"border-radius:6px;border:1px solid rgba(47,107,255,.35);background:#eaf1ff;color:#2f6bff;",
			"font-size:12px;line-height:1;font-weight:500;white-space:nowrap;cursor:pointer;vertical-align:middle;",
			"transition:background .15s,color .15s,border-color .15s,opacity .15s}",
			".centfox-import-btn:hover:not(:disabled){background:#2f6bff;color:#fff;border-color:#2f6bff}",
			".centfox-import-btn:disabled{cursor:default;opacity:.75}",
			".centfox-import-btn svg{width:12px;height:12px;flex:none}",
			'.centfox-import-btn[data-state="imported"]{background:#e7f6ec;color:#1a9e4b;border-color:rgba(26,158,75,.4)}',
			'.centfox-import-btn[data-state="failed"]{background:#fdecec;color:#d93a3a;border-color:rgba(217,58,58,.4)}',
			"html.dark .centfox-import-btn{background:rgba(47,107,255,.18);color:#7aa5ff;border-color:rgba(122,165,255,.45)}",
			"html.dark .centfox-import-btn:hover:not(:disabled){background:#2f6bff;color:#fff}",
			'html.dark .centfox-import-btn[data-state="imported"]{background:rgba(26,158,75,.18);color:#4ade80;border-color:rgba(74,222,128,.4)}',
			'html.dark .centfox-import-btn[data-state="failed"]{background:rgba(217,58,58,.18);color:#f87171;border-color:rgba(248,113,113,.4)}',
			"@media (prefers-color-scheme:dark){html:not(.light) .centfox-import-btn{background:rgba(47,107,255,.18);color:#7aa5ff;border-color:rgba(122,165,255,.45)}",
			"html:not(.light) .centfox-import-btn:hover:not(:disabled){background:#2f6bff;color:#fff}}",
		].join("");
		win.document.head.appendChild(style);
	}

	const DOWNLOAD_ICON =
		'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="m6.5 10.5 5.5 5.5 5.5-5.5"/><path d="M4 21h16"/></svg>';

	function setButtonLabel(button: HTMLButtonElement, text: string, state: string): void {
		button.setAttribute("data-state", state);
		const label = button.querySelector("[data-centfox-import-label]");
		if (label) label.textContent = text;
	}

	function injectButton(item: GuestTokenItem, claimed: Set<Element>): void {
		const container = findRowContainer(item);
		if (!container || claimed.has(container)) return;
		claimed.add(container);
		// 每行只保留一个按钮：清掉本行里绑定其他 token 的残留（React 复用节点累积），
		// 以及同一 token 在别处的重复按钮；本行已有正确按钮则只更新绑定数据。
		let existing: Element | null = null;
		for (const button of Array.from(container.querySelectorAll(`[${BUTTON_ATTR}]`))) {
			if (button.getAttribute(BUTTON_ATTR) === String(item.id) && !existing) {
				existing = button;
			} else {
				button.remove();
			}
		}
		for (const button of Array.from(win.document.querySelectorAll(`[${BUTTON_ATTR}="${item.id}"]`))) {
			if (button !== existing) button.remove();
		}
		if (existing) return;
		ensureButtonStyle();
		const button = win.document.createElement("button");
		button.type = "button";
		button.className = "centfox-import-btn";
		button.setAttribute(BUTTON_ATTR, String(item.id));
		button.setAttribute("data-state", "idle");
		// 内联下载图标 + 文案 span：状态切换只改 span，不丢图标。
		button.innerHTML = `${DOWNLOAD_ICON}<span data-centfox-import-label></span>`;
		setButtonLabel(button, labels.import, "idle");
		button.addEventListener("click", () => {
			void handleImport(itemById.get(item.id) ?? item, button);
		});
		const target = appendTarget(container);
		// 操作列不换行：按钮与行内图标同排对齐，不撑高行、不遮额度列（表格横向滚动）。
		if (target.tagName === "TD") (target as HTMLElement).style.whiteSpace = "nowrap";
		target.appendChild(button);
	}

	async function handleImport(item: GuestTokenItem, button: HTMLButtonElement): Promise<void> {
		if (button.disabled) return;
		button.disabled = true;
		setButtonLabel(button, labels.importing, "importing");
		try {
			const data = (await api(`/api/token/${item.id}/key`, { method: "POST" })) as { key?: unknown } | undefined;
			if (!data || typeof data.key !== "string" || !data.key) throw new Error("empty key");
			const key = data.key.startsWith("sk-") ? data.key : `sk-${data.key}`;
			win.__centfoxPendingImport = {
				type: "centfox:aicentos-import",
				key,
				name: item.name,
				tokenId: item.id,
			};
			setButtonLabel(button, labels.imported, "imported");
		} catch {
			setButtonLabel(button, labels.failed, "failed");
		} finally {
			win.setTimeout(() => {
				button.disabled = false;
				setButtonLabel(button, labels.import, "idle");
			}, 3000);
		}
	}

	async function scan(): Promise<void> {
		if (win.__centfoxScanPaused || !isKeysPage()) return;
		const now = Date.now();
		const stale = now - itemsFetchedAt > 20000;
		const recentlyFailed = now - itemsFetchFailedAt < 10000;
		if ((items.length === 0 || stale) && !recentlyFailed) {
			try {
				await fetchItems();
			} catch {
				itemsFetchFailedAt = Date.now();
				return;
			}
		}
		// 可用分组与 token 列表同节奏刷新；拉不到只降级为不拦截分组，不挡按钮注入。
		const groupsStale = now - groupsFetchedAt > 20000;
		const groupsRecentlyFailed = now - groupsFetchFailedAt < 10000;
		if ((usableGroups === null || groupsStale) && !groupsRecentlyFailed) {
			try {
				await fetchGroups();
			} catch {
				groupsFetchFailedAt = Date.now();
			}
		}
		const importable = new Map<number, GuestTokenItem>();
		for (const item of items) {
			itemById.set(item.id, item);
			if (isImportable(item)) importable.set(item.id, item);
		}
		// 先对账清掉重复/过期绑定/已不可导入的按钮，再给可导入行补齐，scan 幂等。
		reconcileButtons(importable);
		const claimed = new Set<Element>();
		for (const item of importable.values()) {
			try {
				injectButton(item, claimed);
			} catch {
				// 单行匹配失败不影响其他行，更不影响页面本身。
			}
		}
	}

	function scheduleScan(): void {
		if (win.__centfoxScanPaused) return;
		if (scanTimer !== undefined) win.clearTimeout(scanTimer);
		scanTimer = win.setTimeout(() => {
			scanTimer = undefined;
			void scan();
		}, 300);
	}

	win.__centfoxScheduleScan = scheduleScan;
	const observer = new win.MutationObserver(scheduleScan);
	observer.observe(win.document.documentElement, { childList: true, subtree: true });
	win.addEventListener("popstate", scheduleScan);
	// SPA 路由切换不一定触发 DOM 大变化，低频轮询兜底；scan 本身幂等。
	win.setInterval(scheduleScan, 2000);
	scheduleScan();
}
