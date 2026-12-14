import { cn } from "@shared/lib/utils";
import { useLocation } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useState } from "react";

const AicentosPage = lazy(async () => ({
	default: (await import("./AicentosPage")).AicentosPage,
}));

/** 启动后先等首屏与会话恢复让出主线程，再等空闲才预挂载，避免和启动争资源。 */
const PRELOAD_DELAY_MS = 2_500;
/** 一直不空闲时的兜底上限：到点仍预挂载，保证首次点开大概率已加载。 */
const PRELOAD_IDLE_TIMEOUT_MS = 5_000;

/**
 * Aicentos 内嵌页保活：webview 挂载后常驻根布局，
 * 切走只隐藏不销毁，切回直接显示已加载页面，不再白屏全量重载。
 * 首次进入前先在启动空闲时后台预挂载隐藏 webview（延迟 + requestIdleCallback，
 * 不拖慢启动），用户首次点开即已加载；代价是每个会话常驻一个 guest 进程占内存。
 * 隐藏用 invisible 而非 display:none：guest 保持原尺寸，切回无需重排重绘；
 * 隐藏期间注入扫描与宿主轮询由 active=false 暂停（见 model），预挂载同样走这条路。
 */
export function AicentosKeepAlive(): JSX.Element | null {
	const { pathname } = useLocation();
	const active = pathname === "/aicentos";
	const [visited, setVisited] = useState(active);
	const [preloaded, setPreloaded] = useState(false);

	useEffect(() => {
		if (active) setVisited(true);
	}, [active]);

	// 空闲预挂载：已访问/正在看/已预挂载都不再调度；卸载或提前进入时取消待执行的预挂载。
	useEffect(() => {
		if (visited || active || preloaded) return;
		let cancelled = false;
		let timerId: number | null = null;
		let idleCallbackId: number | null = null;
		const preload = (): void => {
			if (!cancelled) setPreloaded(true);
		};
		const scheduleIdle = (): void => {
			timerId = null;
			if (typeof window.requestIdleCallback === "function") {
				idleCallbackId = window.requestIdleCallback(preload, { timeout: PRELOAD_IDLE_TIMEOUT_MS });
				return;
			}
			// 无 requestIdleCallback 的环境：启动延迟本身就是兜底，到点直接预挂载。
			preload();
		};
		timerId = window.setTimeout(scheduleIdle, PRELOAD_DELAY_MS);
		return () => {
			cancelled = true;
			if (timerId !== null) window.clearTimeout(timerId);
			if (idleCallbackId !== null) window.cancelIdleCallback(idleCallbackId);
		};
	}, [active, preloaded, visited]);

	if (!visited && !active && !preloaded) return null;
	return (
		<div
			aria-hidden={!active}
			className={cn("absolute inset-0 z-[3] flex", !active && "invisible pointer-events-none")}
		>
			<Suspense fallback={null}>
				<AicentosPage active={active} />
			</Suspense>
		</div>
	);
}
