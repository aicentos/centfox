// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildAicentosInjectScript } from "./inject-script";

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

function stubFetch(items: unknown[]): ReturnType<typeof vi.fn> {
	const fetchMock = vi.fn(async (path: string, init?: { method?: string }) => {
		if (path === "/api/user/auth/refresh") {
			return jsonResponse({
				success: true,
				data: { access_token: "test-access-token", access_expires_at: Math.floor(Date.now() / 1000) + 3600 },
			});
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

beforeEach(() => {
	document.body.innerHTML = "";
	window.history.replaceState(null, "", "/keys");
	const win = window as GuestWindow;
	win.__centfoxAicentosInjected = undefined;
	win.__centfoxPendingImport = undefined;
});

afterEach(() => {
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

	it("不在 /keys 页时不注入", async () => {
		stubFetch([{ id: 1, name: "主力", key: "abcd****wxyz" }]);
		window.history.replaceState(null, "", "/dashboard");
		document.body.innerHTML = `<table><tbody><tr><td>主力</td><td>sk-abcd****wxyz</td><td></td></tr></tbody></table>`;
		inject();
		await new Promise((resolve) => setTimeout(resolve, 500));
		expect(document.querySelector("[data-centfox-import-id]")).toBeNull();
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
