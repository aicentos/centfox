import { cn } from "@shared/lib/utils";
import { useLocation } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useState } from "react";

const CanvasPage = lazy(async () => ({
	default: (await import("./CanvasPage")).CanvasPage,
}));

/**
 * CentCanvas 内嵌页保活：首次进入才挂载（画布较重，不做启动预挂载），
 * 挂载后常驻根布局，切走只隐藏不销毁，画布状态/素材不丢、切回不重载。
 * 隐藏用 invisible 而非 display:none：guest 保持原尺寸，切回无需重排重绘。
 */
export function CanvasKeepAlive(): JSX.Element | null {
	const { pathname } = useLocation();
	const active = pathname === "/canvas";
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
				<CanvasPage />
			</Suspense>
		</div>
	);
}
