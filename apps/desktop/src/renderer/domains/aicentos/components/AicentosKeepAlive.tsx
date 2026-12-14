import { cn } from "@shared/lib/utils";
import { useLocation } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useState } from "react";

const AicentosPage = lazy(async () => ({
	default: (await import("./AicentosPage")).AicentosPage,
}));

/**
 * Aicentos 内嵌页保活：webview 首次进入 /aicentos 后常驻根布局，
 * 切走只隐藏不销毁，切回直接显示已加载页面，不再白屏全量重载。
 * 未访问过不挂载（不预加载，避免没用过此页的用户也常驻一个 guest 进程）。
 * 隐藏用 invisible 而非 display:none：guest 保持原尺寸，切回无需重排重绘；
 * 代价是隐藏期间 guest 仍占内存，注入扫描与宿主轮询由 active 暂停（见 model）。
 */
export function AicentosKeepAlive(): JSX.Element | null {
	const { pathname } = useLocation();
	const active = pathname === "/aicentos";
	const [visited, setVisited] = useState(active);

	useEffect(() => {
		if (active) setVisited(true);
	}, [active]);

	if (!visited && !active) return null;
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
