/**
 * 注入到内嵌 aicentos.com 页面的脚本（宿主经 webview.executeJavaScript 注入）。
 *
 * 只在 /keys 页工作：用页面自己的登录态调 new-api 现有接口
 * （POST /api/user/auth/refresh 换 access token → GET /api/token/ 列 token →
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
}

interface GuestWindow extends Window {
	__centfoxAicentosInjected?: boolean;
	__centfoxPendingImport?: unknown;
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
				const item = raw as { id?: unknown; name?: unknown; key?: unknown };
				if (typeof item.id === "number" && typeof item.key === "string" && item.key) {
					collected.push({
						id: item.id,
						name: typeof item.name === "string" ? item.name : "",
						key: item.key,
					});
				}
			}
			const total = typeof data?.total === "number" ? data.total : collected.length;
			if (collected.length >= total || pageItems.length === 0) break;
		}
		items = collected;
		itemsFetchedAt = Date.now();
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

	function injectButton(item: GuestTokenItem): void {
		if (win.document.querySelector(`[${BUTTON_ATTR}="${item.id}"]`)) return;
		const container = findRowContainer(item);
		if (!container) return;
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
			void handleImport(item, button);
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
		if (!isKeysPage()) return;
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
		for (const item of items) {
			try {
				injectButton(item);
			} catch {
				// 单行匹配失败不影响其他行，更不影响页面本身。
			}
		}
	}

	function scheduleScan(): void {
		if (scanTimer !== undefined) win.clearTimeout(scanTimer);
		scanTimer = win.setTimeout(() => {
			scanTimer = undefined;
			void scan();
		}, 300);
	}

	const observer = new win.MutationObserver(scheduleScan);
	observer.observe(win.document.documentElement, { childList: true, subtree: true });
	win.addEventListener("popstate", scheduleScan);
	// SPA 路由切换不一定触发 DOM 大变化，低频轮询兜底；scan 本身幂等。
	win.setInterval(scheduleScan, 2000);
	scheduleScan();
}
