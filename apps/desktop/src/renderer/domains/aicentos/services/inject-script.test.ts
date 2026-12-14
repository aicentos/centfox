// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildAicentosInjectScript, buildSetScanPausedScript } from "./inject-script";

const LABELS = { import: "导入到 Centfox", importing: "导入中…", imported: "已发送", failed: "失败" };

interface GuestWindow extends Window {
	__centfoxAicentosInjected?: boolean;
	__centfoxPendingImport?: unknown;
}

function jsonResponse(body: unknown, status = 200): Response {
	return {
		ok: status >= 200 && status < 300,
		status,
		json: async () => body,
	} as Response;
}

const DEFAULT_GROUPS = {
	default: { ratio: 1, desc: "默认分组" },
	vip: { ratio: 2, desc: "VIP 分组" },
};

/** groups 传 "fail" 模拟接口不可用（旧版站点无此路由），传其他值原样作为 data 返回。 */
function stubFetch(items: unknown[], groups: unknown = DEFAULT_GROUPS): ReturnType<typeof vi.fn> {
	const fetchMock = vi.fn(async (path: string, init?: { method?: string }) => {
		if (path === "/api/user/auth/refresh") {
			return jsonResponse({
				success: true,
				data: { access_token: "test-access-token", access_expires_at: Math.floor(Date.now() / 1000) + 3600 },
			});
		}
		if (path === "/api/user/self/groups") {
			if (groups === "fail") return jsonResponse({ success: false }, 404);
			return jsonResponse({ success: true, data: groups });
		}
		if (path.startsWith("/api/token/?")) {
			return jsonResponse({ success: true, data: { items, total: items.length } });
		}
		const keyMatch = path.match(/^\/api\/token\/(\d+)\/key$/);
		if (keyMatch && init?.method === "POST") {
			return jsonResponse({ success: true, data: { key: `fullkey${keyMatch[1]}abcdef` } });
		}
		return jsonResponse({ success: false }, 404);
	});
	vi.stubGlobal("fetch", fetchMock);
	return fetchMock;
}

/** 模拟宿主 executeJavaScript：在页面上下文执行注入脚本。 */
function inject(): void {
	// biome-ignore lint/security/noGlobalEval: 测试需要以 guest 页面上下文执行注入脚本，模拟 webview executeJavaScript
	window.eval(buildAicentosInjectScript(LABELS));
}

async function flush(): Promise<void> {
	await vi.waitFor(() => {
		expect(document.querySelector("[data-centfox-import-id]")).not.toBeNull();
	});
}

// 注入脚本会挂 MutationObserver + 轮询 interval；记录下来在每个用例后清理，
// 否则旧闭包的 scan 会跨用例删/加按钮（真实页面只有一个闭包）。
const liveIntervals: number[] = [];
const liveObservers: MutationObserver[] = [];
const realSetInterval = window.setInterval.bind(window);
const RealMutationObserver = window.MutationObserver;

beforeEach(() => {
	document.body.innerHTML = "";
	window.history.replaceState(null, "", "/keys");
	const win = window as GuestWindow;
	win.__centfoxAicentosInjected = undefined;
	win.__centfoxPendingImport = undefined;
	(window as unknown as { __centfoxScanPaused?: boolean }).__centfoxScanPaused = undefined;
	vi.stubGlobal("setInterval", (handler: TimerHandler, timeout?: number, ...args: unknown[]) => {
		const id = realSetInterval(handler, timeout, ...args);
		liveIntervals.push(id);
		return id;
	});
	vi.stubGlobal(
		"MutationObserver",
		class extends RealMutationObserver {
			constructor(callback: MutationCallback) {
				super(callback);
				liveObservers.push(this);
			}
		},
	);
});

afterEach(() => {
	for (const id of liveIntervals.splice(0)) window.clearInterval(id);
	for (const observer of liveObservers.splice(0)) observer.disconnect();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe("aicentos 注入脚本", () => {
	it("给每行 token 注入导入按钮且幂等", async () => {
		stubFetch([
			{ id: 1, name: "主力", key: "abcd****wxyz" },
			{ id: 2, name: "备用", key: "efgh****1234" },
		]);
		document.body.innerHTML = `
			<table><tbody>
				<tr><td>主力</td><td><span>sk-abcd****wxyz</span></td><td><button>复制</button></td></tr>
				<tr><td>备用</td><td><span>sk-efgh****1234</span></td><td><button>复制</button></td></tr>
				<tr><td>无关行</td><td>没有 key</td><td></td></tr>
			</tbody></table>`;
		inject();
		await flush();
		expect(document.querySelectorAll("[data-centfox-import-id]")).toHaveLength(2);
		const first = document.querySelector('[data-centfox-import-id="1"]');
		expect(first?.textContent).toBe("导入到 Centfox");
		// 品牌蓝小按钮：类名 + 一次性样式表（含深色适配）+ 内联图标。
		expect(first?.classList.contains("centfox-import-btn")).toBe(true);
		expect(first?.querySelector("svg")).not.toBeNull();
		expect(document.querySelectorAll("style[data-centfox-import-style]")).toHaveLength(1);
		expect(document.querySelector("style[data-centfox-import-style]")?.textContent).toContain("html.dark");

		// 重复注入（宿主在导航事件里会多次调用）不产生重复按钮。
		inject();
		await new Promise((resolve) => setTimeout(resolve, 500));
		expect(document.querySelectorAll("[data-centfox-import-id]")).toHaveLength(2);
	});

	it("点击后用页面登录态拿完整 key 并交给宿主", async () => {
		const fetchMock = stubFetch([{ id: 3, name: "主力", key: "abcd****wxyz" }]);
		document.body.innerHTML = `
			<table><tbody>
				<tr><td>主力</td><td><span>sk-abcd****wxyz</span></td><td><button>复制</button></td></tr>
			</tbody></table>`;
		inject();
		await flush();

		const button = document.querySelector<HTMLButtonElement>('[data-centfox-import-id="3"]');
		button?.click();
		await vi.waitFor(() => {
			expect((window as GuestWindow).__centfoxPendingImport).toEqual({
				type: "centfox:aicentos-import",
				key: "sk-fullkey3abcdef",
				name: "主力",
				tokenId: 3,
			});
		});
		// 完整 key 只经 reveal 接口获取，请求带 Bearer 且不出现在 URL 里。
		const keyCall = fetchMock.mock.calls.find(([path]) => String(path).includes("/key"));
		expect(keyCall?.[0]).toBe("/api/token/3/key");
		expect(JSON.stringify(keyCall)).not.toContain("fullkey3abcdef");
	});

	it("禁用/过期/欠费/无分组的行不注入按钮", async () => {
		const past = Math.floor(Date.now() / 1000) - 3600;
		stubFetch([
			{ id: 1, name: "正常", key: "aaaa****1111", status: 1, remain_quota: 100, group: "default" },
			{ id: 2, name: "已禁用", key: "bbbb****2222", status: 2, remain_quota: 100, group: "default" },
			{
				id: 3,
				name: "已过期",
				key: "cccc****3333",
				status: 1,
				expired_time: past,
				remain_quota: 100,
				group: "default",
			},
			{ id: 4, name: "欠费", key: "dddd****4444", status: 4, remain_quota: 0, group: "default" },
			{ id: 5, name: "额度耗尽", key: "eeee****5555", status: 1, remain_quota: 0, group: "default" },
			{ id: 6, name: "无分组", key: "ffff****6666", status: 1, remain_quota: 100, group: "" },
			{
				id: 7,
				name: "无限额度",
				key: "gggg****7777",
				status: 1,
				remain_quota: 0,
				unlimited_quota: true,
				group: "vip",
			},
		]);
		const rows = [
			["正常", "aaaa****1111"],
			["已禁用", "bbbb****2222"],
			["已过期", "cccc****3333"],
			["欠费", "dddd****4444"],
			["额度耗尽", "eeee****5555"],
			["无分组", "ffff****6666"],
			["无限额度", "gggg****7777"],
		]
			.map(([name, key]) => `<tr><td>${name}</td><td>sk-${key}</td><td><button>复制</button></td></tr>`)
			.join("");
		document.body.innerHTML = `<table><tbody>${rows}</tbody></table>`;
		inject();
		await flush();
		await new Promise((resolve) => setTimeout(resolve, 500));
		const ids = Array.from(document.querySelectorAll("[data-centfox-import-id]")).map((el) =>
			el.getAttribute("data-centfox-import-id"),
		);
		expect(ids.sort()).toEqual(["1", "7"]);
	});

	it("同行已有多个残留按钮时只保留一个", async () => {
		stubFetch([{ id: 1, name: "主力", key: "abcd****wxyz", status: 1, remain_quota: 100, group: "default" }]);
		document.body.innerHTML = `
			<table><tbody>
				<tr><td>主力</td><td>sk-abcd****wxyz</td><td>
					<button class="centfox-import-btn" data-centfox-import-id="1">导入到 Centfox</button>
					<button class="centfox-import-btn" data-centfox-import-id="1">导入到 Centfox</button>
					<button class="centfox-import-btn" data-centfox-import-id="99">导入到 Centfox</button>
				</td></tr>
			</tbody></table>`;
		inject();
		await new Promise((resolve) => setTimeout(resolve, 800));
		expect(document.querySelectorAll("[data-centfox-import-id]")).toHaveLength(1);
		expect(document.querySelector('[data-centfox-import-id="1"]')).not.toBeNull();
	});

	it("行节点被复用换数据后按钮绑定更新到新 token", async () => {
		stubFetch([
			{ id: 1, name: "旧行", key: "aaaa****1111", status: 1, remain_quota: 100, group: "default" },
			{ id: 2, name: "新行", key: "bbbb****2222", status: 1, remain_quota: 100, group: "default" },
		]);
		document.body.innerHTML = `
			<table><tbody>
				<tr><td data-name>旧行</td><td data-key>sk-aaaa****1111</td><td><button>复制</button></td></tr>
			</tbody></table>`;
		inject();
		await flush();
		expect(document.querySelector('[data-centfox-import-id="1"]')).not.toBeNull();

		// 模拟 React 复用同一 <tr> 渲染另一个 token（注入的按钮节点残留）。
		const nameCell = document.querySelector("[data-name]");
		const keyCell = document.querySelector("[data-key]");
		if (nameCell) nameCell.textContent = "新行";
		if (keyCell) keyCell.textContent = "sk-bbbb****2222";
		await vi.waitFor(() => {
			expect(document.querySelector('[data-centfox-import-id="2"]')).not.toBeNull();
		});
		expect(document.querySelectorAll("[data-centfox-import-id]")).toHaveLength(1);
		expect(document.querySelector('[data-centfox-import-id="1"]')).toBeNull();

		document.querySelector<HTMLButtonElement>('[data-centfox-import-id="2"]')?.click();
		await vi.waitFor(() => {
			expect((window as GuestWindow).__centfoxPendingImport).toMatchObject({ tokenId: 2, name: "新行" });
		});
	});

	it("不在 /keys 页时不注入", async () => {
		stubFetch([{ id: 1, name: "主力", key: "abcd****wxyz" }]);
		window.history.replaceState(null, "", "/dashboard");
		document.body.innerHTML = `<table><tbody><tr><td>主力</td><td>sk-abcd****wxyz</td><td></td></tr></tbody></table>`;
		inject();
		await new Promise((resolve) => setTimeout(resolve, 500));
		expect(document.querySelector("[data-centfox-import-id]")).toBeNull();
	});

	it("保活隐藏暂停扫描，恢复后立即补注入且不重复", async () => {
		stubFetch([{ id: 1, name: "主力", key: "abcd****wxyz" }]);
		document.body.innerHTML = `<table><tbody><tr><td>主力</td><td>sk-abcd****wxyz</td><td></td></tr></tbody></table>`;
		// 隐藏期间注入+暂停：扫描不跑，按钮不出现。
		inject();
		// biome-ignore lint/security/noGlobalEval: 同 inject()，模拟宿主 executeJavaScript
		window.eval(buildSetScanPausedScript(true));
		await new Promise((resolve) => setTimeout(resolve, 600));
		expect(document.querySelector("[data-centfox-import-id]")).toBeNull();
		// 切回恢复：立即扫一轮补按钮，且只有一个。
		// biome-ignore lint/security/noGlobalEval: 同 inject()，模拟宿主 executeJavaScript
		window.eval(buildSetScanPausedScript(false));
		await flush();
		expect(document.querySelectorAll("[data-centfox-import-id]")).toHaveLength(1);
	});

	it("分组已删（不在用户可用分组）的行不注入按钮", async () => {
		stubFetch(
			[
				{ id: 1, name: "正常", key: "aaaa****1111", status: 1, remain_quota: 100, group: "default" },
				{ id: 2, name: "分组已删", key: "bbbb****2222", status: 1, remain_quota: 100, group: "deleted-group" },
				{ id: 3, name: "auto 分组", key: "cccc****3333", status: 1, remain_quota: 100, group: "auto" },
			],
			{
				default: { ratio: 1, desc: "默认分组" },
				auto: { ratio: "auto", desc: "自动分组" },
			},
		);
		document.body.innerHTML = `
			<table><tbody>
				<tr><td>正常</td><td>sk-aaaa****1111</td><td><button>复制</button></td></tr>
				<tr><td>分组已删</td><td>sk-bbbb****2222</td><td><button>复制</button></td></tr>
				<tr><td>auto 分组</td><td>sk-cccc****3333</td><td><button>复制</button></td></tr>
			</tbody></table>`;
		inject();
		await flush();
		await new Promise((resolve) => setTimeout(resolve, 500));
		const ids = Array.from(document.querySelectorAll("[data-centfox-import-id]")).map((el) =>
			el.getAttribute("data-centfox-import-id"),
		);
		expect(ids.sort()).toEqual(["1", "3"]);
	});

	it("可用分组接口不可用或形状不对时降级：不据此拦截", async () => {
		const items = [{ id: 1, name: "主力", key: "aaaa****1111", status: 1, remain_quota: 100, group: "default" }];
		document.body.innerHTML = `<table><tbody><tr><td>主力</td><td>sk-aaaa****1111</td><td></td></tr></tbody></table>`;

		// 接口 404（旧版站点无此路由）：按钮照常注入。
		stubFetch(items, "fail");
		inject();
		await flush();
		expect(document.querySelectorAll("[data-centfox-import-id]")).toHaveLength(1);
	});

	it("可用分组返回非对象形状时降级：不据此拦截", async () => {
		stubFetch(
			[{ id: 1, name: "主力", key: "aaaa****1111", status: 1, remain_quota: 100, group: "default" }],
			["default"],
		);
		document.body.innerHTML = `<table><tbody><tr><td>主力</td><td>sk-aaaa****1111</td><td></td></tr></tbody></table>`;
		inject();
		await flush();
		expect(document.querySelectorAll("[data-centfox-import-id]")).toHaveLength(1);
	});

	it("DOM 里找不到对应行时静默跳过", async () => {
		stubFetch([{ id: 9, name: "不存在", key: "zzzz****9999" }]);
		document.body.innerHTML = `<div>空页面</div>`;
		inject();
		await new Promise((resolve) => setTimeout(resolve, 500));
		expect(document.querySelector("[data-centfox-import-id]")).toBeNull();
		expect(document.body.textContent).toContain("空页面");
	});
});
