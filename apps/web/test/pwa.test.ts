import { describe, expect, it, vi } from "vitest";
import { registerServiceWorker } from "../src/lib/pwa";

function fakeNavigator() {
	const listeners: Record<string, Array<() => void>> = {};
	const on = (key: string, cb: () => void) => {
		if (!listeners[key]) listeners[key] = [];
		listeners[key].push(cb);
	};
	const worker = {
		state: "installing",
		postMessage: vi.fn(),
		addEventListener: (type: string, cb: () => void) => {
			on(`worker:${type}`, cb);
		},
	};
	const registration = {
		waiting: null as typeof worker | null,
		installing: worker as typeof worker | null,
		addEventListener: (type: string, cb: () => void) => {
			on(`reg:${type}`, cb);
		},
	};
	const serviceWorker = {
		controller: {} as object | null,
		register: vi.fn(async () => registration),
		addEventListener: (type: string, cb: () => void) => {
			on(`sw:${type}`, cb);
		},
	};
	const emit = (key: string) => {
		for (const cb of listeners[key] ?? []) cb();
	};
	return { nav: { serviceWorker } as never, worker, registration, serviceWorker, emit };
}

describe("registerServiceWorker", () => {
	it("开发环境不注册", () => {
		const { nav, serviceWorker } = fakeNavigator();
		registerServiceWorker(() => undefined, { production: false, navigatorLike: nav });
		expect(serviceWorker.register).not.toHaveBeenCalled();
	});

	it("新版 installed 且有旧 controller 时提示，applyUpdate 发 SKIP_WAITING", async () => {
		const { nav, worker, emit } = fakeNavigator();
		const onUpdate = vi.fn();
		registerServiceWorker(onUpdate, { production: true, navigatorLike: nav, reload: () => undefined });
		await vi.waitFor(() => expect(emit).toBeDefined());
		await Promise.resolve();
		emit("reg:updatefound");
		worker.state = "installed";
		emit("worker:statechange");
		expect(onUpdate).toHaveBeenCalledOnce();
		onUpdate.mock.calls[0][0].applyUpdate();
		expect(worker.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
	});

	it("首次安装无 controller 不提示更新", async () => {
		const { nav, worker, serviceWorker, emit } = fakeNavigator();
		serviceWorker.controller = null;
		const onUpdate = vi.fn();
		registerServiceWorker(onUpdate, { production: true, navigatorLike: nav, reload: () => undefined });
		await Promise.resolve();
		emit("reg:updatefound");
		worker.state = "installed";
		emit("worker:statechange");
		expect(onUpdate).not.toHaveBeenCalled();
	});
});
