/**
 * PWA 安装壳注册：只在生产环境注册同源 /sw.js（CSP script-src 'self'
 * 允许）。新版 SW 进入 waiting 时回调 onUpdate，由 UI 提示用户刷新；
 * 用户确认后 applyUpdate 发 SKIP_WAITING，controllerchange 后整页刷新，
 * 不在会话中途静默换版。开发环境不注册，免得 HMR 被缓存壳干扰。
 */
export interface PwaUpdateHandle {
	applyUpdate(): void;
}

export function registerServiceWorker(
	onUpdate: (handle: PwaUpdateHandle) => void,
	env?: {
		readonly production?: boolean;
		readonly navigatorLike?: Navigator;
		readonly reload?: () => void;
	},
): void {
	const production = env?.production ?? import.meta.env.PROD;
	const nav = env?.navigatorLike ?? (typeof navigator !== "undefined" ? navigator : undefined);
	if (!production || !nav || !("serviceWorker" in nav)) return;
	const reload = env?.reload ?? (() => window.location.reload());
	let reloading = false;
	nav.serviceWorker.addEventListener("controllerchange", () => {
		if (reloading) return;
		reloading = true;
		reload();
	});
	void nav.serviceWorker
		.register("/sw.js", { scope: "/" })
		.then((registration) => {
			const notify = (worker: ServiceWorker) =>
				onUpdate({ applyUpdate: () => worker.postMessage({ type: "SKIP_WAITING" }) });
			if (registration.waiting && nav.serviceWorker.controller) notify(registration.waiting);
			registration.addEventListener("updatefound", () => {
				const installing = registration.installing;
				if (!installing) return;
				installing.addEventListener("statechange", () => {
					// 有旧 controller 在管页面时，新 worker installed 才是「有新版」；
					// 首次安装没有 controller，不提示。
					if (installing.state === "installed" && nav.serviceWorker.controller) notify(installing);
				});
			});
		})
		.catch(() => undefined);
}
